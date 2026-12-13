'use strict';

/*
 * DIAPOS — SERVEUR SAAS
 *   /            → site public (site/)
 *   /app/        → éditeur de présentations (fichiers racine, inchangés)
 *   /api/…       → auth, facturation, projets, IA
 *
 * Démarrage : node index.js  (voir docs/SAAS.md pour les variables d'environnement)
 */

const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const { publicConfig, missingEnv } = require('./src/config');

const ROOT = path.join(__dirname, '..');
const SITE = path.join(__dirname, '..', 'site');
const PORT = Number(process.env.PORT || 8787);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

/*
 * SÉCURITÉ (V10.7) — LISTE BLANCHE DES FICHIERS SERVIS.
 * La V10.6 publiait TOUT le dossier du projet sous /app/ (express.static(ROOT)) :
 * le code serveur, la documentation, les tests, les archives et potentiellement la
 * base SQLite étaient accessibles publiquement. Corrigé : seuls les fichiers
 * nécessaires à l'éditeur sont servis, nom par nom.
 */
const EDITOR_FILES = new Set(['index.html', 'app.js', 'styles.css', 'saas-bridge.js', 'saas-bridge.css']);

/* Base SQLite : jamais dans un dossier servi. Vérification au démarrage. */
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'diapos.db');
(function guardDatabaseLocation() {
  try {
    const dbReal = fs.realpathSync(path.dirname(DB_PATH));
    const rootReal = fs.realpathSync(ROOT);
    if (dbReal === rootReal || dbReal.startsWith(rootReal + path.sep)) {
      if (IS_PRODUCTION) {
        throw new Error(
          `Démarrage refusé : la base de données (${DB_PATH}) se trouve dans le dossier du projet. ` +
          'En production, placez-la hors de tout dossier du code source (ex. DB_PATH=/var/lib/diapos/diapos.db).');
      }
      console.warn('[sécurité] la base SQLite est dans le dossier du projet : elle n\'est PAS servie (liste blanche), ' +
        'mais placez DB_PATH hors du code source en production.');
    }
  } catch (err) {
    if (err.message && err.message.startsWith('Démarrage refusé')) throw err;
    /* Le dossier n'existe pas encore : il sera créé par db.js. */
  }
})();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

/* Corps JSON pour toutes les routes API (limite alignée sur la taille max des projets),
   SAUF le webhook Stripe qui doit recevoir le corps brut pour vérifier la signature. */
app.use('/api', (req, res, next) => {
  if (req.path.startsWith('/billing/stripe/webhook')) return next();
  express.json({ limit: '8mb' })(req, res, next);
});

/* Parseur de cookies minimal (évite une dépendance) : alimente req.cookies. */
app.use((req, res, next) => {
  req.cookies = {};
  const header = req.headers.cookie;
  if (header) {
    for (const part of header.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) req.cookies[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  next();
});

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

/*
 * CSP (V10.7 — Phase 6).
 * CSP_MODE = 'report' (défaut) : Content-Security-Policy-Report-Only, les
 * violations sont enregistrées mais ne cassent rien — permet de vérifier en
 * conditions réelles avant d'appliquer. CSP_MODE = 'enforce' : politique
 * appliquée. CSP_MODE = 'off' : aucun en-tête (dépannage uniquement).
 * La politique n'utilise PAS 'unsafe-inline' pour les scripts : tous les
 * scripts des pages du site sont externalisés dans site/assets/pages/.
 */
const CSP_MODE = ['report', 'enforce', 'off'].includes(process.env.CSP_MODE) ? process.env.CSP_MODE : 'report';
const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", /* styles (attributs + CSS injectés par l'éditeur) */
  "img-src 'self' data: blob:",       /* images de l'éditeur + icônes data: des CSS */
  "font-src 'self' data:",
  "connect-src 'self' https://api.mistral.ai", /* l'IA passe par /api/ai ; api.mistral.ai reste autorisé UNIQUEMENT pour la clé fournie par l'utilisateur (mode Pages), jamais une clé du serveur */
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');
app.use((req, res, next) => {
  if (CSP_MODE === 'report') res.setHeader('Content-Security-Policy-Report-Only', CSP_POLICY);
  else if (CSP_MODE === 'enforce') res.setHeader('Content-Security-Policy', CSP_POLICY);
  next();
});
/* Réception des rapports de violation (mode report). Ne rien exposer : log seulement. */
app.post('/api/csp-report', express.json({ type: 'application/csp-report', limit: '64kb' }), (req, res) => {
  const report = req.body && req.body['csp-report'];
  if (report) console.warn('[csp] violation :', report['violated-directive'], '<-', report['document-uri'], report['source-file'] || '', report['line-number'] || '');
  res.status(204).end();
});

/* Fichiers de base de données et fichiers cachés : JAMAIS servis, quelle que soit la route. */
app.use((req, res, next) => {
  const p = req.path.toLowerCase();
  if (p.endsWith('.db') || p.endsWith('.db-wal') || p.endsWith('.db-shm') || p.includes('/.')) {
    return res.status(404).end();
  }
  next();
});

/* Anti-CSRF : pour toute mutation (POST/PATCH/PUT/DELETE), l'origine de la requête,
   si elle est envoyée par le navigateur, doit correspondre à l'hôte servi. */
app.use((req, res, next) => {
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next(); /* clients non navigateurs (curl, webhooks Stripe) */
  try {
    const o = new URL(origin);
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (o.host !== host) {
      console.warn('[sécurité] origine rejetée :', origin, '≠', host);
      return res.status(403).json({ error: 'origine-refusee', message: 'Requête cross-origin non autorisée.' });
    }
  } catch {
    return res.status(403).json({ error: 'origine-refusee', message: 'Origine invalide.' });
  }
  next();
});

app.get('/api/config', (req, res) => res.json(publicConfig()));

/* Rappel automatique de fin d'essai (toutes les heures). */
require('./src/trials').startTrialReminderScheduler();

app.use('/api/auth', require('./src/routes/auth').router);
app.use('/api/billing', require('./src/routes/billing').router);
app.use('/api/projects', require('./src/routes/projects').router);
app.use('/api/ai', require('./src/routes/ai').router);

app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'route-inconnue' });
  next();
});

/* Éditeur : LISTE BLANCHE stricte (V10.7). Aucun autre fichier du projet n'est servi. */
app.use('/app', (req, res) => {
  let rel;
  try { rel = decodeURIComponent(req.path); } catch { return res.status(404).end(); }
  if (rel === '/' || rel === '') rel = '/index.html';
  rel = path.posix.normalize(rel);
  if (rel.includes('..') || rel.includes('\\') || rel.startsWith('/.')) return res.status(404).end();
  const name = rel.slice(1);
  if (!EDITOR_FILES.has(name)) return res.status(404).end();
  res.sendFile(path.join(ROOT, name), { dotfiles: 'deny' }, (err) => {
    if (err && !res.headersSent) res.status(err.statusCode === 404 ? 404 : 500).end();
  });
});

/* Site public */
if (!fs.existsSync(SITE)) console.warn('[serveur] dossier site/ introuvable — le site public ne sera pas servi.');
app.use(express.static(SITE, { extensions: ['html'], dotfiles: 'deny' }));
app.get('/', (req, res) => res.sendFile(path.join(SITE, 'index.html')));

/* 404 */
app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'route-inconnue' });
  res.status(404).sendFile(path.join(SITE, '404.html'));
});

/* Erreurs */
app.use((err, req, res, next) => {
  console.error('[serveur] erreur :', err.message);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'erreur-serveur', message: 'Une erreur interne est survenue.' });
});

if (missingEnv.stripe.length || missingEnv.smtp.length || missingEnv.ai.length) {
  console.log('[configuration] Variables manquantes (fonctionnalités correspondantes désactivées, aucune simulation) :');
  if (missingEnv.stripe.length) console.log('  - Paiement Stripe (TEST) :', missingEnv.stripe.join(', '));
  if (missingEnv.smtp.length) console.log('  - Envoi d’e-mails réels :', missingEnv.smtp.join(', '), '→ e-mails conservés dans la table outbox (mode développement)');
  if (missingEnv.ai.length) console.log('  - Assistant IA serveur :', missingEnv.ai.join(', '));
  console.log('  Voir docs/SAAS.md pour la configuration.');
}

app.listen(PORT, () => {
  console.log(`Diapos serveur démarré sur ${publicConfig().baseUrl} (port ${PORT})`);
});
