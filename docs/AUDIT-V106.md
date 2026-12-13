# Audit V10.6 — problèmes identifiés avant modification (Phase 1)

Audit réalisé sur la base V10.5 (commit `31eca04`) avant tout changement.
Baseline vérifiée avant modifications : 122/122 tests éditeur (v91 59, v92 41, v10 22)
+ 16/16 tests serveur. Sauvegarde : `/workspace/backups/diapos-v10-5-avant-V106-*.tar.gz`.

## Problèmes bloquants (corrigés dans cette version)

1. **Contrat API incohérent navigateur/serveur** — 3 parcours cassés :
   - `POST /api/billing/checkout` renvoie `{ checkoutUrl }`, la page Tarifs attend `url` ;
   - `POST /api/billing/portal` renvoie `{ portalUrl }`, Mon compte attend `url` ;
   - `GET /api/billing/checkout-status` renvoie `{ confirmed }`, la page d'attente attend `activated`.
   → Contrat unique défini dans `docs/API.md` et appliqué partout.

2. **Webhook Stripe : événement marqué traité avant traitement** — `recordEvent` était
   exécuté avant le `switch` et la réponse `200` était envoyée immédiatement, même si le
   traitement échouait. Un échec (crash, erreur DB) perdait définitivement l'événement.
   → Cycle « reçu → traité → confirmé » avec colonne `processed_at` ; un événement reçu
   mais non traité peut être rejoué (Stripe renvoie ses webhooks) ; la confirmation n'est
   renvoyée qu'après traitement réussi. Anti-double-traitement par upsert idempotent.

3. **`GET /api/projects/:id` inexistant** — impossible de recharger un projet cloud.
   → Route ajoutée (contrôle strict du propriétaire).

4. **Éditeur 100 % déconnecté des comptes** — aucun profil, aucune sauvegarde cloud,
   aucune importation des projets locaux.
   → Pont complet `saas-bridge.js` (Phase 5) : détection session, import guidé des projets
   locaux (jamais supprimés), sauvegarde/chargement cloud, file d'attente hors ligne,
   reprise après reconnexion.

5. **Assistant IA** : l'éditeur n'appelait jamais le serveur (clé utilisateur stockée en
   clair dans localStorage et envoyée à api.mistral.ai). La clé **serveur** n'a jamais été
   exposée ; le pont redirige désormais l'IA via `/api/ai/generate` (Premium, 60 req/h)
   quand une session existe, avec repli sur la clé personnelle si l'utilisateur n'est pas
   connecté (fonctionnalité historique conservée).

6. **Suppression de compte dangereuse** — les factures étaient effacées en cascade
   (obligation de conservation non respectée) et l'abonnement Stripe n'était pas résilié
   (facturation future possible). → Abonnement résilié via l'API Stripe si configuré,
   factures conservées anonymisées (table reconstruite sans CASCADE), données
   personnelles supprimées, confirmation affichée.

7. **Entitlements `past_due`** — un abonnement en impayé temporaire perdait l'accès
   alors que sa période payée court encore. → Accès maintenu pendant la période payée,
   statut visible dans Mon compte.

8. **Pas de migrations versionnées** — ajout d'un système de migrations séquentielles
   (table `schema_migrations`), jamais destructif, exécuté au démarrage.

9. **Sécurité** — ajout d'un contrôle d'origine (anti-CSRF) sur toutes les mutations API,
   cookie `Secure` quand la requête est HTTPS, journal d'actions (`action_log`).

10. **Rappel de fin d'essai** — l'endpoint manuel existait mais aucun envoi automatique.
    → Planificateur horaire côté serveur (colonne `trial_reminded_at`, e-mail à J-2 au
    plus tôt, outbox si SMTP non configuré).

## Problèmes mineurs documentés (non bloquants)

- `projectsList` sans pagination (limité à un usage personnel ; pagination prévue si besoin).
- Conflits de sauvegarde cloud : dernier-écrit-gagne avec horodatage serveur ; un
  contrôle de version optimiste complet (ETag/If-Match) reste à ajouter.
- CSP non posée (pages utilisant des scripts inline) ; en-têtes nosniff/XFO/Referrer
  déjà en place.
- Vercel/Netlify incompatibles avec SQLite : hébergement Node requis (docs/SAAS.md).

## Audit de sécurité (Phase 9) — relevé vérifié par les tests

| Point | État | Preuve |
|---|---|---|
| Sessions opaques 32 octets en DB (jamais de JWT signé côté client) | ✅ | `src/util.js` — test n° 5/6 |
| Cookie `HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS (`req.secure` / `X-Forwarded-Proto`) | ✅ | `setSessionCookie`, test n° 5 |
| Connexion : limite anti-force-brute (10 essais / 15 min) | ✅ | `tooManyAttempts` |
| Réponses de connexion/forgot génériques (anti-énumération) | ✅ | tests n° 5/7 |
| Protection CSRF : en-tête `Origin` vérifié contre l'hôte sur toute mutation (403 `origine-refusee`) | ✅ | test n° 21 |
| Validation des entrées (e-mail, mot de passe, noms, tailles) | ✅ | `src/util.js`, tests n° 2/9 |
| Injections SQL : uniquement des requêtes préparées (`node:sqlite` prepare) | ✅ | `src/db.js` (aucune concaténation avec saisie utilisateur) |
| Permissions : chaque projet lié à `user_id`, contrôle dans la requête SQL | ✅ | test d'isolation n° 16 (GET/PUT/DELETE croisés → 404) |
| Routes privées : `requireAuth` sur projets/facturation/IA | ✅ | 401 sans session (tests) |
| Webhook : signature obligatoire (`constructEvent`), idempotence, rejeu si échec | ✅ | tests n° 12/13/19 |
| Quotas et Premium calculés et appliqués SERVEUR (402) | ✅ | tests n° 9/22 |
| Clés secrètes jamais exposées au navigateur (`sk_live` refusé, IA proxy) | ✅ | test n° 23, refus `sk_live` au démarrage |
| Mots de passe : scrypt + sel, jamais en clair ni dans les pages | ✅ | tests n° 3/23 |
| Journal des actions sensibles (`action_log`) | ✅ | migration 5, webhooks + suppression de compte journalisés |
| Headers : `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` | ✅ | test n° 23 |
| Isolation e-mail : suppression de compte → factures conservées, données personnelles effacées | ✅ | test n° 20 |
