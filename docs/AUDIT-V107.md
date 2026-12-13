# Diapos V10.7 — Rapport d'audit de sécurité

Audit réalisé avant correction (lecture intégrale du code V10.6 + vérification directe
dans le code, sans considérer les anciens rapports comme acquis), puis corrections et
tests. Chaque point indique : gravité, constat, correction, test qui le prouve.

## Risques identifiés et état

| # | Risque | Gravité | État V10.7 | Preuve (test exécuté) |
|---|---|---|---|---|
| 1 | `express.static(ROOT)` publiait tout le projet sous `/app/` : code serveur, base SQLite, docs, tests, archives accessibles | **Critique** | Corrigé : liste blanche de 5 fichiers éditeur ; refus global des `.db`/`.db-wal`/`.db-shm` et fichiers cachés | `v107-security.test.js` — 7 chemins obligatoires → 404 ; traversées encodées → 404 ; fichiers éditeur → 200 |
| 2 | Base SQLite dans le dossier du projet (défaut `server/data/`) | Critique (prod) | Garde-fou au démarrage : refus en production si `DB_PATH` est dans le dossier servi ; avertissement en développement | `exposition : en production, le démarrage est REFUSÉ…` |
| 3 | Traversée de répertoires (`..`, encodages `%2e%2e`, backslash, double encodage) | Élevée | `decodeURIComponent` + `path.posix.normalize` + rejet de `..`, `\`, points initiaux ; nom final vérifié dans la liste blanche | `exposition : traversées de répertoires refusées` (10 tentatives) |
| 4 | Webhook Stripe : traitement asynchrone + 200 immédiat → Stripe ne rejouait jamais les échecs (événements perdus) | Élevée | Traitement SYNCHRONE : 200 seulement après succès, 5xx + `process_error` sinon, `processed_at` après succès, anti-concurrence (promesse partagée), doublons sans effet | 4 tests webhook (échec→500, rejeu→200+doublon, signature→400) |
| 5 | Suppression de compte possible même si Stripe refuse la résiliation → facturation future | Élevée | Résiliation confirmée par Stripe (`cancel_at_period_end=true` renvoyé) pour CHAQUE abonnement actif avant suppression ; sinon 502, compte conservé | 5 tests suppression (mock Stripe : acceptée / refusée / indisponible / multiples / un-refus-bloque) |
| 6 | « Dernier écrit gagne » : écrasement possible d'une version plus récente d'un projet | Élevée | Révisions + `ETag W/"rev-N"` ; PUT avec révision périmée → 409 `conflit-revision` + `currentRevision` ; client propose 3 résolutions ; jamais d'écrasement silencieux | 4 tests révisions + vérification contenu distant intact |
| 7 | Absence de CSP | Moyenne | CSP sans `unsafe-inline` pour les scripts (tous les scripts inline des pages du site externalisés) ; `CSP_MODE=report` par défaut, `enforce` vérifié | Tests CSP report/enforce + parcours Playwright : 0 violation, 0 ressource bloquée |
| 8 | CSRF (mutations cross-origin) | Faible (déjà traité V10.6) | Vérification d'origine sur POST/PATCH/PUT/DELETE ; cookie `HttpOnly`, `SameSite=Lax`, `Secure` si HTTPS | `CSRF : une origine étrangère est refusée` |
| 9 | Force brute / rate limiting | Faible (déjà traité) | Anti-force-brute en mémoire (login), limite d'inscriptions par IP, limite IA 60/h/utilisateur | tests serveur existants (429) |
| 10 | Injections SQL | Faible | 100 % des requêtes via `node:sqlite` avec statements préparés (aucune concaténation de valeurs utilisateur) | revue de code `src/db.js` (aucune interpolation d'entrée utilisateur) |
| 11 | Isolation entre utilisateurs | Faible (déjà traité) | Toutes les requêtes projets filtrées par `user_id` de session ; 404 (pas 403) sur projet d'autrui | tests serveur existants + `v107-security.test.js` (révisions) |
| 12 | Clés/secrets côté navigateur | Faible (déjà traité) | Aucun secret dans le JS public ; clés serveur via variables d'environnement uniquement ; `/api/config` sans secret | test `GET /api/config … sans secret` |
| 13 | Mots de passe | Faible (déjà traité) | scrypt (N=16384, r=8, p=1), format `scrypt$N$r$p$salt$hex`, jamais en clair ni en log | tests serveur existants |
| 14 | Rappels d'essai : double `setTimeout` au démarrage, risques de double envoi | Faible | Un seul `setTimeout` initial + un cycle horaire ; verrou `running` ; `trial_reminded_at` posé seulement après succès ; rien après expiration/suppression | test `rappels d'essai` (cycles concurrents → 1 seul envoi) |

## Vérifications supplémentaires effectuées

- En-têtes : `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options`,
  `Content-Security-Policy(-Report-Only)`.
- Cookies de session : opaques (32 octets aléatoires), stockés en base, TTL 30 j,
  régénérés après changement de mot de passe, toutes sessions révocables.
- Les erreurs serveur ne renvoient jamais de stack trace au client
  (`{ error: 'erreur-serveur' }` générique) — détail en log serveur uniquement.
- Aucune clé live acceptée : une clé `sk_live_…` est refusée au démarrage (log explicite).

## Ce qui reste ouvert (honnête)

- Le gating Premium des contenus 100 % navigateur (modèles complets, thèmes exclusifs,
  export avancé) ne peut pas être « protégé par le serveur » : ces fonctions ne touchent
  aucun serveur. Mécanisme d'upsell en place côté interface, mais aucun contenu premium
  n'existe encore (voir `docs/DROITS-V107.md`).
- Les informations légales exploitant sont « À RENSEIGNER » (jamais inventées) : la mise
  en production commerciale doit rester bloquée tant qu'elles ne sont pas fournies et que
  les documents n'ont pas été validés juridiquement.
- Anti-CSRF basé sur l'origine (pas de jeton CSRF) : suffisant pour ce contexte
  (cookies SameSite=Lax + vérification d'origine), à garder à l'esprit si ajout de
  sous-domaines.
