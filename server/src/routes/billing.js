'use strict';

/*
 * ROUTES FACTURATION.
 * - Essai gratuit 7 jours (sans carte, un seul par compte, e-mail vérifié requis).
 * - Entitlements (source de vérité serveur).
 * - Stripe Checkout + Portail client + Webhooks (mode TEST uniquement).
 * - Idempotence des webhooks via la table stripe_events.
 * - Un abonnement n'est JAMAIS activé sur la seule redirection de succès :
 *   seule la confirmation par webhook signé active un abonnement.
 */

const express = require('express');
const Stripe = require('stripe');
const { queries, now } = require('../db');
const { STRIPE, PLANS, BASE_URL, stripeConfigured } = require('../config');
const { requireAuth, COOKIE } = require('./auth');
const { setSessionCookie } = require('./auth');
const { entitlementsFor, startTrial, activeSubscription } = require('../entitlements');
const { paymentFailedEmail, trialEndingEmail } = require('../mailer');

const router = express.Router();
let stripe = null;
if (STRIPE.secretKey) stripe = new Stripe(STRIPE.secretKey);

const PREMIUM_PLANS = Object.values(PLANS).filter((p) => p.premium);

/* ---------- Formules publiques ---------- */
router.get('/plans', (req, res) => {
  res.json({ plans: PLANS, stripeConfigured, message: stripeConfigured ? null : 'Stripe n’est pas encore configuré (variables manquantes). Voir docs/SAAS.md.' });
});

/* ---------- Entitlements (connecté) ---------- */
router.get('/entitlements', requireAuth, (req, res) => {
  res.json(entitlementsFor(req.user));
});

/* ---------- Essai gratuit 7 jours ---------- */
router.post('/trial/activate', requireAuth, async (req, res) => {
  if (!req.user.email_verified) {
    return res.status(403).json({ error: 'email-non-verifie', message: 'Confirmez votre adresse e-mail avant d’activer l’essai gratuit.' });
  }
  if (activeSubscription(req.user.id)) {
    return res.status(409).json({ error: 'deja-premium', message: 'Vous bénéficiez déjà d’un abonnement Premium actif.' });
  }
  const ent = entitlementsFor(req.user);
  if (ent.trial.used) {
    return res.status(409).json({ error: 'essai-deja-utilise', message: 'Votre essai gratuit a déjà été utilisé. Vous pouvez souscrire un abonnement à tout moment.' });
  }
  const endsAt = startTrial(req.user);
  res.json({ ok: true, trialEndsAt: endsAt, message: `Essai Premium activé jusqu’au ${new Date(endsAt).toLocaleDateString('fr-FR')}. Aucune carte bancaire n’est demandée, aucun prélèvement n’aura lieu.` });
});

/* Rappel avant la fin de l'essai (appelable par une tâche planifiée ; sans effet si déjà envoyé récemment). */
router.post('/trial/remind', requireAuth, async (req, res) => {
  const ent = entitlementsFor(req.user);
  if (!ent.trial.active) return res.json({ ok: true, reminded: false, reason: 'pas-d-essai-en-cours' });
  const endsAt = new Date(ent.trial.endsAt);
  const hoursLeft = (endsAt.getTime() - Date.now()) / 3600000;
  if (hoursLeft > 48) return res.json({ ok: true, reminded: false, reason: 'trop-tot' });
  try { await trialEndingEmail(req.user.email, endsAt.toLocaleString('fr-FR')); } catch (err) {
    return res.status(502).json({ error: 'envoi-impossible', message: err.message });
  }
  res.json({ ok: true, reminded: true });
});

/* ---------- Session Stripe Checkout ---------- */
router.post('/checkout', requireAuth, (req, res) => {
  const planCode = String((req.body || {}).plan || '');
  const plan = PLANS[planCode];
  if (!plan || !plan.premium) return res.status(400).json({ error: 'formule-inconnue', message: 'Formule d’abonnement inconnue.' });
  if (!stripeConfigured) {
    return res.status(503).json({
      error: 'stripe-non-configure',
      message: 'Le paiement n’est pas encore configuré sur ce serveur (variables d’environnement Stripe manquantes). Aucun paiement ne peut être encaissé.',
    });
  }
  void (async () => {
    try {
      let customerId = req.user.stripe_customer_id;
      if (!customerId) {
        const customer = await stripe.customers.create({
          email: req.user.email,
          name: `${req.user.first_name} ${req.user.last_name}`,
          metadata: { diaposUserId: String(req.user.id) },
        });
        queries.setStripeCustomer.run(customer.id, now(), req.user.id);
        customerId = customer.id;
      }
      const priceId = STRIPE.priceIds[planCode];
      if (!priceId) return res.status(503).json({ error: 'stripe-non-configure', message: 'Le tarif Stripe de cette formule n’est pas configuré.' });
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        customer: customerId,
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: `${BASE_URL}/facturation/attente.html?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${BASE_URL}/tarifs.html?annule=1`,
        subscription_data: { metadata: { diaposUserId: String(req.user.id), planCode } },
        metadata: { diaposUserId: String(req.user.id), planCode },
      });
      res.json({ ok: true, checkoutUrl: session.url, sessionId: session.id });
    } catch (err) {
      console.error('[stripe] checkout :', err.message);
      res.status(502).json({ error: 'stripe-erreur', message: 'La création de la session de paiement a échoué.' });
    }
  })();
});

/* Statut d'une session Checkout — indicatif uniquement ; l'activation reste liée au webhook. */
router.get('/checkout-status', requireAuth, (req, res) => {
  const sessionId = String(req.query.session_id || '');
  if (!stripeConfigured || !sessionId.startsWith('cs_')) return res.json({ confirmed: false, pending: true });
  void (async () => {
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      const sub = queries.activeSubForUser.get(req.user.id);
      res.json({
        confirmed: Boolean(sub) && session.payment_status === 'paid',
        pending: !sub,
        entitlements: entitlementsFor(queries.userById.get(req.user.id)),
      });
    } catch { res.json({ confirmed: false, pending: true }); }
  })();
});

/* ---------- Portail client Stripe ---------- */
router.post('/portal', requireAuth, (req, res) => {
  if (!stripeConfigured) return res.status(503).json({ error: 'stripe-non-configure', message: 'Le portail client n’est pas encore configuré.' });
  void (async () => {
    try {
      if (!req.user.stripe_customer_id) return res.status(409).json({ error: 'pas-de-client', message: 'Aucun abonnement à gérer pour le moment.' });
      const portal = await stripe.billingPortal.sessions.create({
        customer: req.user.stripe_customer_id,
        return_url: `${BASE_URL}/compte.html`,
      });
      res.json({ ok: true, portalUrl: portal.url });
    } catch (err) {
      console.error('[stripe] portail :', err.message);
      res.status(502).json({ error: 'stripe-erreur', message: 'L’ouverture du portail client a échoué.' });
    }
  })();
});

/* ---------- Historique de facturation ---------- */
router.get('/invoices', requireAuth, (req, res) => {
  res.json({ invoices: queries.invoicesForUser.all(req.user.id) });
});

/* ---------- Webhook Stripe (signature vérifiée) ---------- */
router.post('/stripe/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  if (!stripeConfigured) return res.status(503).send('Stripe non configuré');
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], STRIPE.webhookSecret);
  } catch (err) {
    console.error('[stripe] signature webhook invalide :', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }
  if (queries.eventSeen.get(event.id)) return res.json({ received: true, duplicate: true });
  queries.recordEvent.run(event.id, event.type, now());

  void (async () => {
    try {
      switch (event.type) {
        case 'checkout.session.completed': {
          const session = event.data.object;
          if (session.mode !== 'subscription') break;
          const sub = await stripe.subscriptions.retrieve(session.subscription);
          await applySubscription(sub);
          break;
        }
        case 'customer.subscription.updated':
        case 'customer.subscription.created':
          await applySubscription(event.data.object);
          break;
        case 'customer.subscription.deleted': {
          const s = event.data.object;
          const existing = queries.subByStripeId.get(s.id);
          if (existing) {
            queries.upsertSubscription.run(existing.user_id, existing.plan_code, 'canceled', s.id, s.customer, null, 0, now(), now());
          }
          break;
        }
        case 'invoice.payment_failed': {
          const invoice = event.data.object;
          const userId = invoice.metadata?.diaposUserId || (invoice.subscription ? (queries.subByStripeId.get(invoice.subscription)?.user_id) : null);
          if (userId) {
            queries.upsertSubscription.run(+userId, queries.subByStripeId.get(invoice.subscription)?.plan_code || 'premium_monthly', 'past_due', invoice.subscription, invoice.customer, null, 0, now(), now());
            const user = queries.userById.get(+userId);
            if (user) { try { await paymentFailedEmail(user.email, `${BASE_URL}/compte.html`); } catch (e) { console.error('[mail] échec :', e.message); } }
          }
          break;
        }
        case 'invoice.paid': {
          const invoice = event.data.object;
          const subRow = invoice.subscription ? queries.subByStripeId.get(invoice.subscription) : null;
          if (subRow) {
            queries.insertInvoice.run(subRow.user_id, invoice.id, invoice.amount_total, invoice.currency, invoice.status,
              invoice.hosted_invoice_url || null,
              invoice.period_start ? new Date(invoice.period_start * 1000).toISOString() : null,
              invoice.period_end ? new Date(invoice.period_end * 1000).toISOString() : null,
              now());
          }
          break;
        }
        default:
          break;
      }
      console.log(`[stripe] événement traité : ${event.type} (${event.id})`);
    } catch (err) {
      console.error(`[stripe] traitement de ${event.type} échoué :`, err.message);
    }
  })();

  res.json({ received: true });
});

async function applySubscription(sub) {
  const userId = +(sub.metadata?.diaposUserId || 0);
  const planCode = sub.metadata?.planCode || 'premium_monthly';
  if (!userId) {
    console.error('[stripe] abonnement sans metadata diaposUserId :', sub.id);
    return;
  }
  const status = ['active', 'past_due', 'canceled', 'incomplete', 'trialing'].includes(sub.status) ? sub.status : 'active';
  queries.upsertSubscription.run(
    userId, planCode, status, sub.id, sub.customer,
    sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null,
    sub.cancel_at_period_end ? 1 : 0, now(), now(),
  );
  queries.setStripeCustomer.run(sub.customer, now(), userId);
}

module.exports = { router, PREMIUM_PLANS };
