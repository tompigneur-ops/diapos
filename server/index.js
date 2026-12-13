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

/* Éditeur (fichiers racine, tels quels — même code que GitHub Pages) */
app.use('/app', express.static(ROOT, { index: 'index.html', extensions: ['html'] }));

/* Site public */
if (!fs.existsSync(SITE)) console.warn('[serveur] dossier site/ introuvable — le site public ne sera pas servi.');
app.use(express.static(SITE, { extensions: ['html'] }));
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
