# Contrat API Diapos (V10.6) — source de vérité

Toutes les réponses sont JSON. Codes d'erreur serveur : champ `error` (code machine) +
`message` (français, affichable). Le navigateur utilise la couche centralisée
`site/assets/api.js` (window.DiaAPI) — aucune page ne fait de fetch brut.

## Conventions

- **Redirections/URLs** : `{ ok: true, url: "…" }` — jamais `checkoutUrl`/`portalUrl`.
- **Statut de paiement** : `{ activated: boolean, pending: boolean }` — `activated` ne
  devient vrai qu'après le webhook Stripe traité ; jamais sur simple redirection.
- **401** : non connecté / session expirée (`error: "non-connecte"`) — l'API client
  émet l'événement `diapos:session-expiree` (hors /me et /login).
- **402** : quota ou fonctionnalité Premium (`error: "quota-atteint" | "premium-requis"`,
  champ `upgrade: true`).
- **403** : e-mail non vérifié (`email-non-verifie`) ou origine refusée (`origine-refusee`).
- **404** : ressource inexistante ou n'appartenant pas à l'utilisateur (`introuvable`).
- **409** : conflit (`email-deja-utilise`, `deja-premium`, `essai-deja-utilise`, `pas-de-client`).
- **413** : document trop volumineux (`trop-volumineux`).
- **429** : trop de tentatives / limite IA (`trop-de-tentatives`, `limite-atteinte`).
- **503** : service non configuré — JAMAIS simulé (`stripe-non-configure`, `ia-non-configuree`).
- **502** : service amont en échec (`stripe-erreur`, `ia-indisponible`, `envoi-impossible`,
  `resiliation-impossible` — suppression de compte bloquée car Stripe n'a pas confirmé la
  résiliation ; le compte, l'abonnement et les données sont conservés).
- **409 `conflit-revision`** (V10.7, projets) : la révision envoyée est périmée — réponse
  `{ error, currentRevision, expectedRevision, message }`. Jamais d'écrasement silencieux.

## Concurrency (projets cloud, V10.7)

- Chaque projet porte une `revision` (entier, commence à 1, incrémentée par le serveur à
  chaque PUT). `POST` et `GET` renvoient la révision ; `GET /api/projects/:id` ajoute un
  en-tête `ETag: W/"rev-N"`.
- `PUT /api/projects/:id` accepte `expectedRevision` (dans le corps JSON) ou l'en-tête
  `If-Match`. Si la révision distante est plus récente → **409 `conflit-revision`** avec
  `currentRevision`. Sans révision attendue : accepté (compatibilité anciens clients).
- Le navigateur (saas-bridge.js) propose alors trois choix : conserver la version locale
  (créée en copie séparée), récupérer la version cloud, ou créer une copie séparée.

## Auth (`/api/auth`)

| Route | Méthode | Réponse |
|---|---|---|
| `/api/auth/register` | POST | 201 `{ ok, message, emailDelivery }` |
| `/api/auth/verify?token=` | GET | 302 → `/connexion.html?verifie=1\|0` |
| `/api/auth/login` | POST | 200 `{ ok, user, entitlements }` (401 générique) |
| `/api/auth/logout` | POST | 200 `{ ok }` |
| `/api/auth/me` | GET | 200 `{ user, entitlements }` / 401 |
| `/api/auth/forgot` | POST | toujours 200 (anti-énumération) |
| `/api/auth/reset` | POST | 200 `{ ok, message }` |
| `/api/auth/profile` | PATCH | 200 `{ ok, user }` |
| `/api/auth/password` | POST | 200 `{ ok, message }` (autres sessions déconnectées, nouvelle session posée) |
| `/api/auth` | DELETE | 200 `{ ok, subscriptionCancelled, message }` — résilie chaque abonnement via Stripe et exige sa CONFIRMATION avant suppression ; 502 `resiliation-impossible` sinon (compte conservé), conserve les factures |

`user` = `{ id, email, firstName, lastName, emailVerified, marketingOptin, createdAt }`.

## Webhook Stripe (`/api/billing/stripe/webhook`)

- Corps brut requis (vérification de signature) ; 400 si signature invalide.
- **Synchrone (V10.7)** : 200 `{ received: true, processed: true }` UNIQUEMENT après
  traitement réussi (`processed_at` posé) ; échec de traitement → **500**
  `{ received: true, processed: false, error: "traitement-echoue" }` (Stripe rejoue,
  erreur enregistrée dans `process_error`) ; événement déjà traité → 200 avec
  `duplicate: true` (aucun effet secondaire) ; deux livraisons simultanées du même
  événement partagent le même traitement (promesse partagée).

## Facturation (`/api/billing`)

| Route | Méthode | Réponse |
|---|---|---|
| `/plans` | GET | `{ plans, stripeConfigured, message }` |
| `/entitlements` | GET | entitlements (voir ci-dessous) |
| `/trial/activate` | POST | 200 `{ ok, trialEndsAt, message }` |
| `/trial/remind` | POST | `{ ok, reminded, reason? }` |
| `/checkout` | POST | 200 `{ ok, url, sessionId }` / 503 `stripe-non-configure` |
| `/checkout-status?session_id=` | GET | `{ activated, pending, paymentStatus?, entitlements? }` |
| `/portal` | POST | 200 `{ ok, url }` / 409 / 503 |
| `/invoices` | GET | `{ invoices: [{ stripe_invoice_id, amount_total (centimes), currency, status, … }] }` |
| `/stripe/webhook` | POST | 200 `{ received }` / 200 `{ received, duplicate }` / 400 signature |

**Entitlements** (calculés serveur uniquement) :
`{ plan: 'free'|'premium', premium, source: 'subscription'|'trial'|'none',
subscription?: { planCode, status ('active'|'past_due'|'canceled'), startedAt,
currentPeriodEnd, cancelAtPeriodEnd, pendingPayment, canManage },
trial: { used, active, endsAt }, limits: { maxProjects (null = illimité) }, features: {…} }`

États couverts : essai non commencé / actif / expiré · abonnement actif / en impayé
temporaire (`past_due`, accès conservé pendant la période payée) / résiliation
programmée (`cancelAtPeriodEnd`) / terminé (`canceled` → retour Free).

## Projets (`/api/projects`) — chaque projet appartient à son propriétaire

| Route | Méthode | Réponse |
|---|---|---|
| `/` | GET | `{ projects, count, maxProjects, plan }` |
| `/:id` | GET | 200 `{ project: { id, title, data (JSON string), sizeBytes, createdAt, updatedAt } }` / 404 |
| `/` | POST | 201 `{ ok, id, count, maxProjects }` / 402 quota / 413 |
| `/:id` | PUT | 200 `{ ok, updatedAt (UTC) }` / 404 / 413 |
| `/:id` | DELETE | 200 `{ ok }` / 404 (projet inexistant ou d'un autre utilisateur) |

Conflits de sauvegarde : dernier-écrit-gagne avec horodatage serveur (`updatedAt` UTC,
retourné par PUT) conservé par le pont éditeur.

## IA (`/api/ai`)

| Route | Méthode | Réponse |
|---|---|---|
| `/generate` | POST | 200 `{ content }` / 402 `premium-requis` / 429 / 503 `ia-non-configuree` / 502 |

La clé Mistral reste exclusivement côté serveur (variables d'environnement).

## Config publique

`GET /api/config` → `{ baseUrl, trialDays, plans, premiumFeatures, pricesAreTtc, ttcNote,
operator, flags: { stripeConfigured, smtpConfigured, aiConfigured } }` — aucun secret.
