# Diapos SaaS — Guide de déploiement et de configuration

Ce document décrit l'architecture SaaS de Diapos (V10.6) : site public, comptes
utilisateurs, essai Premium, abonnements Stripe (mode TEST), sauvegarde cloud de
l'éditeur et permissions serveur.

---

## 1. Architecture

```
diapos/
├── index.html, app.js, styles.css   → ÉDITEUR (inchangé, vanilla JS, servi sur /app/)
├── saas-bridge.js / saas-bridge.css → Pont éditeur ⇄ comptes (session, cloud, import, upsell, IA)
├── server/                          → Serveur Node.js (Express 4, Node ≥ 22.5)
│   ├── index.js                     → Démarrage, anti-CSRF (origine), montage des routes
│   ├── src/config.js                → SOURCE UNIQUE : prix, formules, exploitant, essai
│   ├── src/db.js                    → SQLite (node:sqlite, WAL) + migrations versionnées 1→6
│   ├── src/util.js                  → scrypt, sessions opaques, validations, anti-force-brute
│   ├── src/mailer.js                → Envoi d'e-mails (nodemailer) ou outbox en développement
│   ├── src/entitlements.js          → Permissions calculées CÔTÉ SERVEUR uniquement
│   ├── src/trials.js                → Rappels de fin d'essai (planificateur horaire)
│   ├── src/routes/auth.js           → Inscription, vérification, connexion, reset, compte, suppression
│   ├── src/routes/billing.js        → Formules, essai, Checkout, portail, webhooks Stripe (rejeu)
│   ├── src/routes/projects.js       → Projets cloud + quotas (Free : 3, Premium : illimité)
│   ├── src/routes/ai.js             → Proxy IA (Premium requis, clé MISTRAL_API_KEY serveur)
│   └── test/                        → 24 tests node --test (serveur + migrations)
├── site/                            → Site public (landing, inscription, connexion, tarifs,
│                                      compte, pages légales, attente de paiement, 404)
│   └── assets/api.js                → Couche API centralisée navigateur (window.DiaAPI)
└── tests/                           → Parcours Playwright (e2e-journey.js, bridge-e2e.js)
```

- **Aucune dépendance native** : la base de données utilise le module intégré `node:sqlite`.
- **Aucun secret côté navigateur** : toutes les clés restent dans les variables
  d'environnement du serveur.
- **Aucun abonnement activé sur simple redirection** : l'activation vient uniquement d'un
  webhook Stripe signé, avec idempotence (table `stripe_events`). Un événement n'est
  marqué « traité » qu'APRÈS la réussite du traitement (`processed_at`) : un échec
  laisse l'événement rejouable (par Stripe ou l'opérateur), sans double activation.
- **Migrations non destructives** : au démarrage, `src/db.js` applique les migrations
  versionnées 1 → 6 (table `schema_migrations`). Une base V10.5 existante est migrée
  sans perte (testé automatiquement, `test/migrations.test.js`). Sauvegardez `DB_PATH`
  avant chaque mise à jour (simple copie du fichier, SQLite en mode WAL).
- **Rappels de fin d'essai** : planificateur horaire (`src/trials.js`) envoyant un e-mail
  aux comptes dont l'essai finit dans moins de 48 h (une seule fois, `trial_reminded_at`).
- **Suppression de compte** : l'abonnement Stripe est d'abord résilié (aucune facturation
  future), les factures sont **conservées** (obligation légale, dissociées du compte),
  puis les données personnelles sont supprimées. Confirmation affichée à l'utilisateur.

## 2. Démarrage local

```bash
cd server
npm install
APP_BASE_URL=http://localhost:8787 node index.js
```

- Site public : http://localhost:8787/
- Éditeur (tel quel, sans compte requis) : http://localhost:8787/app/
- API : http://localhost:8787/api/config

Sans configuration Stripe/SMTP/IA, le serveur démarre quand même, affiche les variables
manquantes et **désactive** les fonctionnalités correspondantes (aucune simulation) :
- Checkout / portail → 503 `stripe-non-configure`
- E-mails → conservés dans la table `outbox` de la base + journal console
- IA serveur → 503

## 3. Variables d'environnement

| Variable | Rôle | Requis pour |
|---|---|---|
| `APP_BASE_URL` | URL publique du service (liens e-mails, URLs de retour Stripe) | toujours |
| `PORT` | Port d'écoute (défaut 8787) | — |
| `DB_PATH` | Chemin du fichier SQLite (défaut `server/data/diapos.db`) | — |
| `REGISTER_RATE_MAX` | Limite d'inscriptions par IP / 15 min (défaut 8) | — |
| `STRIPE_SECRET_KEY` | Clé secrète Stripe **mode TEST** (`sk_test_…`) | paiements |
| `STRIPE_WEBHOOK_SECRET` | Secret de signature du webhook (`whsec_…`) | paiements |
| `STRIPE_PUBLISHABLE_KEY` | Clé publique (information, non utilisée côté serveur) | — |
| `STRIPE_PRICE_MONTHLY` | Price ID de l'abonnement mensuel 4,99 € | paiements |
| `STRIPE_PRICE_QUARTERLY` | Price ID trimestriel 12,99 € | paiements |
| `STRIPE_PRICE_ANNUAL` | Price ID annuel 39,99 € | paiements |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | Envoi réel des e-mails | e-mails |
| `SMTP_SECURE` | `1` pour TLS direct (port 465) | e-mails |
| `MAIL_FROM` | Expéditeur des e-mails (ex. `Diapos <no-reply@exemple.fr>`) | e-mails |
| `MISTRAL_API_KEY` | Clé du proxy IA serveur (Premium uniquement) | assistant IA |

## 4. Configuration Stripe (mode TEST)

1. Créer/mode **Test** dans le tableau Stripe.
2. Produit « Diapos Premium » avec **3 prix récurrents** (EUR, TTC affiché par Stripe selon
   vos réglages de taxes) :
   - Mensuel : 4,99 € / mois
   - Trimestriel : 12,99 € / 3 mois
   - Annuel : 39,99 € / an
3. Récupérer les `price_…` et les mettre dans `STRIPE_PRICE_*`.
4. Créer un **endpoint de webhook** pointant vers `https://VOTRE-DOMAINE/api/billing/stripe/webhook`
   avec les événements : `checkout.session.completed`, `customer.subscription.created`,
   `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`,
   `invoice.payment_failed`. Copier le `whsec_…` dans `STRIPE_WEBHOOK_SECRET`.
5. Activer le **portail client** (Brandings & Customer portal) avec modifications
   d'abonnement et moyens de paiement autorisés.
6. Cartes de test : `4242 4242 4242 4242` (succès), `4000 0000 0000 0341` (échec).
   **Aucun paiement réel n'est possible en mode TEST.**

## 5. Permissions (vérifiées côté serveur)

| | Free | Essai (7 j) | Premium |
|---|---|---|---|
| Projets actifs | 3 (402 au-delà) | illimités | illimités |
| Modèles | gratuits | complets | complets |
| Assistant IA | non | oui | oui |
| Thèmes exclusifs / export avancé | non | oui | oui |

Les entitlements sont calculés dans `server/src/entitlements.js` et contrôlés sur chaque
route protégée (ex. `POST /api/projects` renvoie 402 `quota-atteint`, `POST /api/ai/generate`
renvoie 402 `premium-requis`). Cacher des boutons côté client n'est qu'un confort, jamais
la sécurité.

## 6. Hébergement

Le site public + l'API nécessitent un **hébergeur Node.js persistant** (Render, Railway,
VPS…). GitHub Pages continue de servir l'éditeur statique, mais ne peut pas exécuter le
serveur. Sur Render/Railway :

- Build : `cd server && npm install`
- Start : `node index.js`
- Variables d'environnement : voir §3 (dont `APP_BASE_URL=https://votre-domaine`)
- Disque **persistant** monté sur le dossier de la base SQLite (ou passer `DB_PATH` vers
  ce disque). Sans disque persistant, les comptes disparaissent au redéploiement.
- **Vercel/Netlify (serverless) ne conviennent pas en l'état** : SQLite exige un système de
  fichiers persistant et le serveur est un processus long. Il faudrait une base externe
  (ex. Postgres/Neon/SQLite Cloud) — non implémenté à ce jour.

HTTPS : placer le service derrière TLS (fourni par défaut sur Render/Railway). Le cookie
de session est `HttpOnly`, `SameSite=Lax`, et passe en `Secure` si `X-Forwarded-Proto: https`.

## 7. Informations légales — À RENSEIGNER

Toutes les informations d'exploitant (dénomination, adresse, SIREN/BCE, TVA, hébergeur,
contacts) sont volontairement à **« À RENSEIGNER »** dans `server/src/config.js` (`OPERATOR`)
et dans les pages `site/legal/*.html`. **Elles n'ont jamais été inventées.** Les documents
légaux fournis sont des modèles **non validés juridiquement** : faites-les relire par un
professionnel du droit avant toute mise en production commerciale.

## 8. Tests

```bash
# Suite serveur + migrations (24 tests : auth, essai, quotas, isolation entre
# utilisateurs, webhooks signature/idempotence/REJEU, suppression de compte avec
# factures conservées, CSRF, IA, migrations non destructives)
cd server && node --test test/server.test.js test/migrations.test.js

# Parcours navigateur (Playwright, serveur requis sur :8787 avec base vierge) :
#   tests/e2e-journey.js — parcours bout-en-bout (18 vérifications, captures incluses)
#   tests/bridge-e2e.js  — pont éditeur ⇄ comptes (19 vérifications)

# Non-régression éditeur : 122 tests (tests/v91-suite.js, v92-suite.js, v10-suite.js)
```

## 9. Limites connues (honnêtes)

- Les e-mails ne partent pas tant que SMTP n'est pas configuré (outbox + console).
- Le paiement n'est pas actif tant que Stripe n'est pas configuré (503, jamais simulé).
- Les factures Stripe sont enregistrées localement ; l'export PDF complet des factures
  conformes reste à configurer (Stripe Invoicing).
- Conflits de sauvegarde cloud : dernier-écrit-gagne (horodatage serveur) ; un contrôle
  optimiste complet (ETag/If-Match) reste à ajouter.
- Gating Premium des modèles complets / thèmes exclusifs / export avancé : annoncés dans
  l'upsell, non encore vérifiés côté serveur (seuls les projets et l'IA le sont).
- Les mots de passe sont hachés avec scrypt (jamais en clair) ; pensez à une politique de
  sauvegarde chiffrée de `DB_PATH` en production.
