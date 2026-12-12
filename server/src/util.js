'use strict';

/*
 * UTILITAIRES SÉCURITÉ : hachage de mots de passe (scrypt), sessions opaques,
 * validation des entrées, anti-force-brute en mémoire.
 * Aucun mot de passe n'est stocké en clair.
 */

const crypto = require('node:crypto');
const { queries, now } = require('./db');

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
const VERIFY_TTL_MS = 24 * 3600 * 1000;
const RESET_TTL_MS = 3600 * 1000;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt}$${derived.toString('hex')}`;
}

function verifyPassword(password, stored) {
  try {
    const [scheme, N, r, p, salt, hex] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const derived = crypto.scryptSync(password, salt, hex.length / 2, { N: +N, r: +r, p: +p });
    return crypto.timingSafeEqual(derived, Buffer.from(hex, 'hex'));
  } catch {
    return false;
  }
}

const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');

/* --- Validation --- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const COMMON_PASSWORDS = new Set(['password', 'password1', 'password123', 'motdepasse', 'motdepasse1', '12345678', '123456789', '1234567890', 'azerty123', 'azertyuiop', 'qwertyuiop', 'qwerty123', 'iloveyou', 'diapos123', 'admin1234', 'bienvenue1', 'soleil123', 'loulou123']);

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Le mot de passe doit contenir au moins 8 caractères.';
  if (password.length > 200) return 'Le mot de passe est trop long (200 caractères maximum).';
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) return 'Le mot de passe doit contenir au moins une lettre et un chiffre.';
  if (COMMON_PASSWORDS.has(password.toLowerCase())) return 'Ce mot de passe est trop courant, choisissez-en un autre.';
  return null;
}

const validateEmail = (email) => (typeof email === 'string' && email.length <= 254 && EMAIL_RE.test(email) ? null : 'Adresse e-mail invalide.');

const cleanName = (v, field) => {
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/\s+/g, ' ');
  if (t.length < 1 || t.length > 60) return null;
  return t;
};

/* --- Sessions --- */
function createSession(userId, ip, userAgent) {
  const id = randomToken(32);
  const expires = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  queries.createSession.run(id, userId, now(), expires, ip || '', String(userAgent || '').slice(0, 200));
  return { id, expiresAt: expires };
}

function getSessionUser(token) {
  if (!token) return null;
  const session = queries.sessionById.get(token);
  if (!session) return null;
  if (new Date(session.expires_at).getTime() < Date.now()) {
    queries.deleteSession.run(token);
    return null;
  }
  return queries.userById.get(session.user_id) || null;
}

function destroySession(token) { if (token) queries.deleteSession.run(token); }

/* --- Anti-force-brute (en mémoire, suffisant à cette échelle) --- */
const attempts = new Map();
function tooManyAttempts(key, max = 10, windowMs = 15 * 60 * 1000) {
  const nowMs = Date.now();
  const entry = attempts.get(key) || { count: 0, reset: nowMs + windowMs };
  if (nowMs > entry.reset) { entry.count = 0; entry.reset = nowMs + windowMs; }
  entry.count += 1;
  attempts.set(key, entry);
  return entry.count > max;
}

module.exports = {
  hashPassword, verifyPassword, randomToken,
  validateEmail, validatePassword, cleanName,
  createSession, getSessionUser, destroySession,
  tooManyAttempts,
  VERIFY_TTL_MS, RESET_TTL_MS,
};
