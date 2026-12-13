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
if (STRIPE.secretKey) {
  /* RÈGLE ABSOLUE : uniquement des clés de TEST en développement. */
  if (STRIPE.secretKey.startsWith('sk_live')) {
    console.error('[stripe] REFUS : une clé LIVE (sk_live…) est configurée. Le serveur démarre sans paiement. Utilisez des clés sk_test_… tant que le service n\'est pas validé.');
  } else {
    /* STRIPE_API_HOST/PORT/PROTOCOL : redirection facultative de l'API Stripe
       (tests d'intégration avec API simulée uniquement — jamais en production). */
    const opts = {};
    if (process.env.STRIPE_API_HOST) {
      opts.host = process.env.STRIPE_API_HOST;
      opts.port = Number(process.env.STRIPE_API_PORT || 443);
      opts.protocol = process.env.STRIPE_API_PROTOCOL || 'http';
    }
    stripe = new Stripe(STRIPE.secretKey, opts);
  }
}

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
      /* Contrat API (docs/API.md) : { ok, url, sessionId } — le champ checkoutUrl V10.5 n'existe plus. */
      res.json({ ok: true, url: session.url, sessionId: session.id });
    } catch (err) {
      console.error('[stripe] checkout :', err.message);
      /* Diagnostic : renvoie le motif exact renvoyé par Stripe (aucun secret dans ces champs). */
      const detail = [err.type, err.code, err.message].filter(Boolean).join(' — ');
      res.status(502).json({ error: 'stripe-erreur', message: `La création de la session de paiement a échoué. Motif exact : ${detail || 'inconnu'}` });
    }
  })();
});

/* Statut d'une session Checkout — indicatif uniquement ; l'activation reste liée au webhook. */
router.get('/checkout-status', requireAuth, (req, res) => {
  const sessionId = String(req.query.session_id || '');
  if (!stripeConfigured || !sessionId.startsWith('cs_')) {
    return res.json({ activated: false, pending: true, message: stripeConfigured ? null : 'Stripe non configuré.' });
  }
  void (async () => {
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      const sub = queries.activeSubForUser.get(req.user.id);
      /* Contrat API : `activated` = l'abonnement est réellement actif côté serveur
         (webhook reçu et traité). `pending` tant que le webhook n'est pas arrivé. */
      res.json({
        activated: Boolean(sub) && sub.status === 'active' && session.payment_status === 'paid',
        pending: !sub,
        paymentStatus: session.payment_status,
        entitlements: entitlementsFor(queries.userById.get(req.user.id)),
      });
    } catch { res.json({ activated: false, pending: true }); }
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
      /* Contrat API : { ok, url } */
      res.json({ ok: true, url: portal.url });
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

/*
 * ---------- Webhook Stripe (signature vérifiée, traitement SYNCHRONE) ----------
 * V10.7 : le traitement est achevé AVANT la réponse HTTP. Stripe peut ainsi
 * détecter les échecs et rejouer l'événement.
 *   1. vérification de la signature (400 si invalide) ;
 *   2. enregistrement « reçu » (stripe_events) ;
 *   3. traitement complet (await) — verrou anti-concurrence par event_id ;
 *   4. 200 UNIQUEMENT après confirmation (processed_at renseigné) ;
 *   5. en cas d'échec : erreur enregistrée + réponse 5xx → Stripe rejouera.
 * Les événements déjà traités répondent « duplicate » sans nouvel effet
 * (upserts idempotents : jamais de double activation ni de double facturation).
 * NB : le verrou est local au processus ; en déploiement multi-instances, les
 * upserts idempotents restent la garantie anti-double-effet.
 */
const processingEvents = new Map(); /* event_id → Promise de traitement en cours */

async function processStripeEvent(event) {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object;
      if (session.mode === 'subscription' && session.subscription) {
        const sub = await stripe.subscriptions.retrieve(session.subscription);
        await applySubscription(sub);
      }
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
        queries.upsertSubscription.run(existing.user_id, existing.plan_code, 'canceled', s.id, stripeId(s.customer),
          existing.current_period_start || null, null, 0, now(), now());
      }
      break;
    }
    case 'invoice.payment_failed': {
      const invoice = event.data.object;
      const invoiceSubId = stripeId(invoice.subscription);
      const subRow = invoiceSubId ? queries.subByStripeId.get(invoiceSubId) : null;
      const userId = Number(invoice.metadata?.diaposUserId || subRow?.user_id || 0);
      if (userId) {
        queries.upsertSubscription.run(
          userId, subRow?.plan_code || 'premium_monthly', 'past_due', invoiceSubId, stripeId(invoice.customer),
          subRow?.current_period_start || null,
          subRow?.current_period_end || (invoice.period_end ? new Date(invoice.period_end * 1000).toISOString() : null),
          0, now(), now());
        const user = queries.userById.get(userId);
        if (user) { try { await paymentFailedEmail(user.email, `${BASE_URL}/compte.html`); } catch (e) { console.error('[mail] échec :', e.message); } }
      }
      break;
    }
    case 'invoice.paid': {
      const invoice = event.data.object;
      const paidSubId = stripeId(invoice.subscription);
      const subRow = paidSubId ? queries.subByStripeId.get(paidSubId) : null;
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
}

router.post('/stripe/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  if (!stripeConfigured) return res.status(503).send('Stripe non configuré');
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], STRIPE.webhookSecret);
  } catch (err) {
    console.error('[stripe] signature webhook invalide :', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  const seen = queries.eventSeen.get(event.id);
  if (seen && seen.processed_at) return res.json({ received: true, processed: true, duplicate: true });
  if (!seen) queries.recordEvent.run(event.id, event.type, now());

  /* Anti-concurrence : deux livraisons simultanées du même événement partagent
     la MÊME promesse — le traitement n'a lieu qu'une fois. */
  let running = processingEvents.get(event.id);
  if (!running) {
    running = (async () => {
      try {
        await processStripeEvent(event);
        /* Confirmation UNIQUEMENT après traitement réussi. */
        queries.eventMarkProcessed.run(now(), event.id);
        queries.logAction.run(null, 'stripe-event', event.type + ' ' + event.id, null, now());
        console.log(`[stripe] événement traité : ${event.type} (${event.id})`);
        return { ok: true };
      } catch (err) {
        /* PAS de processed_at : Stripe rejouera l'événement. */
        queries.eventMarkError.run(String(err.message).slice(0, 500), event.id);
        console.error(`[stripe] traitement de ${event.type} échoué (rejeu attendu) :`, err.message);
        return { ok: false, error: err.message };
      } finally {
        processingEvents.delete(event.id);
      }
    })();
    processingEvents.set(event.id, running);
  }

  const outcome = await running;
  if (!outcome.ok) {
    return res.status(500).json({ received: true, processed: false, error: 'traitement-echoue', message: 'Le traitement de l\'événement a échoué : il sera rejoué.' });
  }
  res.json({ received: true, processed: true });
});

/* La nouvelle API Stripe (2025-02-24.acacia+) renvoie customer/subscription comme
   des objets complets (expansion automatique) au lieu d'identifiants. SQLite ne
   peut lier que des valeurs scalaires : on extrait l'ID de façon sûre partout. */
function stripeId(v) {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object' && typeof v.id === 'string') return v.id;
  return null;
}

async function applySubscription(sub) {
  const userId = +(sub.metadata?.diaposUserId || 0);
  const planCode = sub.metadata?.planCode || 'premium_monthly';
  if (!userId) {
    console.error('[stripe] abonnement sans metadata diaposUserId :', sub.id);
    return;
  }
  const status = ['active', 'past_due', 'canceled', 'incomplete', 'trialing', 'incomplete_expired', 'unpaid'].includes(sub.status) ? sub.status : 'active';
  /* Selon les versions d'API, la période est au niveau de l'abonnement ou de son item. */
  const item0 = Array.isArray(sub.items?.data) ? sub.items.data[0] : null;
  const periodStart = sub.current_period_start ?? item0?.current_period_start ?? null;
  const periodEnd = sub.current_period_end ?? item0?.current_period_end ?? null;
  queries.upsertSubscription.run(
    userId, planCode, status, sub.id, stripeId(sub.customer),
    periodStart ? new Date(periodStart * 1000).toISOString() : null,
    periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    sub.cancel_at_period_end ? 1 : 0, now(), now(),
  );
  const customerId = stripeId(sub.customer);
  if (customerId) queries.setStripeCustomer.run(customerId, now(), userId);
}

/* Résiliation programmatique (suppression de compte) : annule à la fin de la période
   payée via l'API Stripe si configuré ; marque localement la résiliation programmée. */
/*
 * Résiliation avant suppression de compte (V10.7 — Phase 4).
 * Stripe DOIT confirmer chaque résiliation : on vérifie que l'objet renvoyé
 * porte bien cancel_at_period_end = true. En cas d'échec ou d'indisponibilité
 * de l'API, on LÈVE une erreur : le compte n'est PAS supprimé et aucune
 * « résiliation » n'est annoncée. Aucune résiliation locale n'est enregistrée
 * tant que Stripe n'a pas confirmé (source de vérité).
 * Sans Stripe configuré (aucun paiement possible sur cette instance), la
 * résiliation est purement locale : il n'existe aucun abonnement réel à annuler.
 */
async function cancelSubscriptionsForUser(userId) {
  const { db } = require('../db');
  const rows = db.prepare("SELECT * FROM subscriptions WHERE user_id = ? AND status IN ('active', 'past_due')").all(userId);
  const results = [];
  for (const row of rows) {
    let confirmedByStripe = false;
    if (stripe && row.stripe_subscription_id) {
      let updated = null;
      try {
        updated = await stripe.subscriptions.update(row.stripe_subscription_id, { cancel_at_period_end: true });
      } catch (err) {
        console.error('[stripe] résiliation refusée/indisponible pour', row.stripe_subscription_id, ':', err.message);
        throw new Error(`stripe-resiliation-impossible: ${row.stripe_subscription_id} (${err.message})`);
      }
      /* Confirmation EXPLICITE : Stripe doit renvoyer l'abonnement avec
         cancel_at_period_end = true. Sans cela, on considère l'opération échouée. */
      if (!updated || updated.id !== row.stripe_subscription_id || updated.cancel_at_period_end !== true) {
        console.error('[stripe] résiliation NON confirmée pour', row.stripe_subscription_id);
        throw new Error(`stripe-resiliation-non-confirmee: ${row.stripe_subscription_id}`);
      }
      confirmedByStripe = true;
    }
    /* Seulement après confirmation (ou sans Stripe configuré) : mise à jour locale. */
    queries.upsertSubscription.run(
      row.user_id, row.plan_code, 'canceled', row.stripe_subscription_id, row.stripe_customer_id,
      row.current_period_start, row.current_period_end, 1, row.created_at, now());
    results.push({ subscriptionId: row.stripe_subscription_id, cancelledViaStripe: confirmedByStripe });
  }
  return results;
}

module.exports = { router, PREMIUM_PLANS, cancelSubscriptionsForUser };
