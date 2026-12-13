'use strict';

/*
 * ROUTES AUTHENTIFICATION ET COMPTE.
 * Inscription avec vérification d'e-mail, connexion, réinitialisation,
 * profil, changement de mot de passe, suppression de compte.
 */

const express = require('express');
const crypto = require('node:crypto');
const { db, queries, now } = require('../db');
const { BASE_URL } = require('../config');
const {
  hashPassword, verifyPassword, randomToken,
  validateEmail, validatePassword, cleanName,
  createSession, getSessionUser, destroySession, tooManyAttempts,
  VERIFY_TTL_MS, RESET_TTL_MS,
} = require('../util');
const { verifyEmail, resetEmail } = require('../mailer');
const { entitlementsFor } = require('../entitlements');

const router = express.Router();

const COOKIE = 'diapos_session';
function setSessionCookie(req, res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    /* Secure dès que la requête réelle est HTTPS (proxy/termination TLS gérée par trust proxy). */
    secure: req.secure || BASE_URL.startsWith('https'),
    path: '/',
    maxAge: 30 * 24 * 3600 * 1000,
  });
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    emailVerified: Boolean(user.email_verified),
    marketingOptin: Boolean(user.marketing_optin),
    createdAt: user.created_at,
  };
}

function requireAuth(req, res, next) {
  const user = getSessionUser(req.cookies[COOKIE]);
  if (!user) return res.status(401).json({ error: 'non-connecte', message: 'Vous devez être connecté.' });
  req.user = user;
  req.sessionToken = req.cookies[COOKIE];
  next();
}

/* ---------- Inscription ---------- */
router.post('/register', async (req, res) => {
  const body = req.body || {};
  if (tooManyAttempts('reg:' + (req.ip || ''), Number(process.env.REGISTER_RATE_MAX || 8))) {
    return res.status(429).json({ error: 'trop-de-tentatives', message: 'Trop de tentatives, réessayez dans quelques minutes.' });
  }
  const first = cleanName(body.firstName, 'firstName');
  const last = cleanName(body.lastName, 'lastName');
  const emailError = validateEmail(body.email);
  const passwordError = validatePassword(body.password);
  if (!first) return res.status(400).json({ error: 'champ-invalide', field: 'firstName', message: 'Indiquez votre prénom (60 caractères maximum).' });
  if (!last) return res.status(400).json({ error: 'champ-invalide', field: 'lastName', message: 'Indiquez votre nom (60 caractères maximum).' });
  if (emailError) return res.status(400).json({ error: 'email-invalide', field: 'email', message: emailError });
  if (passwordError) return res.status(400).json({ error: 'mot-de-passe-faible', field: 'password', message: passwordError });
  if (body.acceptCgus !== true) return res.status(400).json({ error: 'cgus-requises', field: 'acceptCgus', message: 'Vous devez accepter les conditions générales pour créer un compte.' });

  const email = String(body.email).trim().toLowerCase();
  if (queries.userByEmail.get(email)) {
    return res.status(409).json({ error: 'email-deja-utilise', field: 'email', message: 'Cette adresse e-mail est déjà utilisée. Connectez-vous ou réinitialisez votre mot de passe.' });
  }
  const info = queries.createUser.run(email, hashPassword(body.password), first, last, body.marketing === true ? 1 : 0, now(), now());
  const user = queries.userById.get(info.lastInsertRowid);

  const token = randomToken(24);
  queries.setVerifyToken.run(token, new Date(Date.now() + VERIFY_TTL_MS).toISOString(), now(), user.id);
  const link = `${BASE_URL}/api/auth/verify?token=${token}`;
  let mailMode = 'dev-outbox';
  try { const r = await verifyEmail(email, link); mailMode = r.mode; } catch (err) {
    console.error('[auth] envoi e-mail de vérification échoué :', err.message);
  }
  res.status(201).json({
    ok: true,
    message: 'Compte créé. Confirmez votre adresse e-mail via le message qui vous a été envoyé.',
    emailDelivery: mailMode,
  });
});

/* ---------- Vérification d'e-mail (lien) ---------- */
router.get('/verify', (req, res) => {
  const token = String(req.query.token || '');
  const user = token ? queries.userByVerifyToken.get(token) : null;
  const ok = user && user.verify_expires_at && new Date(user.verify_expires_at).getTime() >= Date.now();
  if (ok) queries.markVerified.run(now(), user.id);
  res.redirect(`${BASE_URL}/connexion.html?verifie=${ok ? '1' : '0'}`);
});

/* ---------- Connexion ---------- */
router.post('/login', (req, res) => {
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  if (tooManyAttempts('login:' + email + ':' + (req.ip || ''), 10)) {
    return res.status(429).json({ error: 'trop-de-tentatives', message: 'Trop de tentatives de connexion, réessayez dans quelques minutes.' });
  }
  const user = validateEmail(email) ? null : queries.userByEmail.get(email);
  if (!user || !verifyPassword(String(body.password || ''), user.password_hash)) {
    return res.status(401).json({ error: 'identifiants-invalides', message: 'E-mail ou mot de passe incorrect.' });
  }
  const session = createSession(user.id, req.ip, req.headers['user-agent']);
  setSessionCookie(req, res, session.id);
  res.json({ ok: true, user: publicUser(user), entitlements: entitlementsFor(user) });
});

/* ---------- Déconnexion ---------- */
router.post('/logout', (req, res) => {
  destroySession(req.cookies[COOKIE]);
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

/* ---------- Qui suis-je ---------- */
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user), entitlements: entitlementsFor(req.user) });
});

/* ---------- Mot de passe oublié ---------- */
router.post('/forgot', async (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  const generic = { ok: true, message: 'Si cette adresse existe, un e-mail de réinitialisation vient d’être envoyé.' };
  if (validateEmail(email)) return res.json(generic);
  const user = queries.userByEmail.get(email);
  if (!user) return res.json(generic);
  const token = randomToken(24);
  queries.setResetToken.run(token, new Date(Date.now() + RESET_TTL_MS).toISOString(), now(), user.id);
  const link = `${BASE_URL}/reinitialiser.html?token=${token}`;
  try { await resetEmail(email, link); } catch (err) { console.error('[auth] envoi reset échoué :', err.message); }
  res.json(generic);
});

/* ---------- Réinitialisation ---------- */
router.post('/reset', (req, res) => {
  const { token, password } = req.body || {};
  const passwordError = validatePassword(password);
  if (passwordError) return res.status(400).json({ error: 'mot-de-passe-faible', message: passwordError });
  const user = queries.userByResetToken.get(String(token || ''));
  if (!user || !user.reset_expires_at || new Date(user.reset_expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'lien-invalide', message: 'Ce lien est invalide ou a expiré. Demandez un nouveau message de réinitialisation.' });
  }
  queries.setPassword.run(hashPassword(password), now(), user.id);
  queries.clearResetToken.run(now(), user.id);
  queries.deleteSessionsForUser.run(user.id);
  res.json({ ok: true, message: 'Mot de passe modifié. Vous pouvez vous connecter.' });
});

/* ---------- Profil ---------- */
router.patch('/profile', requireAuth, (req, res) => {
  const body = req.body || {};
  const first = cleanName(body.firstName, 'firstName');
  const last = cleanName(body.lastName, 'lastName');
  if (body.firstName !== undefined && !first) return res.status(400).json({ error: 'champ-invalide', field: 'firstName', message: 'Prénom invalide.' });
  if (body.lastName !== undefined && !last) return res.status(400).json({ error: 'champ-invalide', field: 'lastName', message: 'Nom invalide.' });
  queries.setProfile.run(first ?? req.user.first_name, last ?? req.user.last_name, now(), req.user.id);
  if (body.marketing !== undefined) queries.setMarketing.run(body.marketing === true ? 1 : 0, now(), req.user.id);
  res.json({ ok: true, user: publicUser(queries.userById.get(req.user.id)) });
});

/* ---------- Changement de mot de passe ---------- */
router.post('/password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!verifyPassword(String(currentPassword || ''), req.user.password_hash)) {
    return res.status(400).json({ error: 'mot-de-passe-actuel-invalide', message: 'Le mot de passe actuel est incorrect.' });
  }
  const err = validatePassword(newPassword);
  if (err) return res.status(400).json({ error: 'mot-de-passe-faible', message: err });
  queries.setPassword.run(hashPassword(newPassword), now(), req.user.id);
  queries.deleteSessionsForUser.run(req.user.id);
  const session = createSession(req.user.id, req.ip, req.headers['user-agent']);
  setSessionCookie(req, res, session.id);
  res.json({ ok: true, message: 'Mot de passe modifié. Les autres sessions ont été déconnectées.' });
});

/* ---------- Suppression du compte ----------
 * Ordre strict : 1) résilier l'abonnement Stripe (aucune facturation future),
 * 2) conserver les factures (obligation légale, anonymisées), 3) supprimer les
 * données personnelles, 4) confirmer. Le compte n'est supprimé qu'après tout ça. */
router.delete('/', requireAuth, async (req, res) => {
  const { password } = req.body || {};
  if (!verifyPassword(String(password || ''), req.user.password_hash)) {
    return res.status(400).json({ error: 'mot-de-passe-invalide', message: 'Confirmez votre mot de passe pour supprimer définitivement le compte.' });
  }
  const userId = req.user.id;
  let subscriptionCancelled = false;
  /* V10.7 : la résiliation Stripe doit être CONFIRMÉE avant toute suppression.
     En cas d'échec (refus Stripe, API indisponible), le compte, l'abonnement et
     les données sont CONSERVÉS et une erreur compréhensible est renvoyée. */
  try {
    const { cancelSubscriptionsForUser } = require('./billing');
    const results = await cancelSubscriptionsForUser(userId);
    subscriptionCancelled = results.some((r) => r.subscriptionId);
  } catch (err) {
    console.error('[compte] suppression BLOQUÉE : résiliation non confirmée :', err.message);
    return res.status(502).json({
      error: 'resiliation-impossible',
      message: 'Votre abonnement n\'a pas pu être résilié auprès du service de paiement. Votre compte n\'a PAS été supprimé ; réessayez dans quelques instants ou contactez le support.',
    });
  }
  /* Suppression du compte : sessions, projets et abonnements partent en CASCADE ;
     les factures sont automatiquement dissociées (ON DELETE SET NULL, migration 4). */
  queries.logAction.run(userId, 'compte-supprime', `email-hash=${crypto.createHash('sha256').update(req.user.email).digest('hex').slice(0, 12)}`, req.ip, now());
  queries.deleteUser.run(userId);
  res.clearCookie(COOKIE, { path: '/' });
  res.json({
    ok: true,
    subscriptionCancelled,
    message: 'Compte supprimé. Vos projets et données personnelles ont été effacés ; vos factures sont conservées selon les obligations légales.' +
      (subscriptionCancelled ? ' Votre abonnement a été résilié auprès du service de paiement : aucune facturation future n\'aura lieu.' : ''),
  });
});

module.exports = { router, requireAuth, COOKIE, setSessionCookie, publicUser };
