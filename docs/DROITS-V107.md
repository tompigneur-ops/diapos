# Diapos V10.7 — Audit des droits Free / Trial / Premium

Objectif : dire, pour chaque fonctionnalité annoncée dans les formules, ce qui est
réellement contrôlé côté serveur, ce qui est contrôlé côté interface, et ce qui peut être
contourné. Les entitlements sont calculés UNIQUEMENT côté serveur
(`server/src/entitlements.js`) à partir de la base ; l'éditeur ne peut jamais
s'accorder lui-même des droits.

## Tableau des fonctionnalités

| Fonctionnalité | Fonctionnement réel | Contrôle serveur | Contrôle interface | Contournement possible ? |
|---|---|---|---|---|
| Projets cloud (création) | `POST /api/projects` | **OUI** — quota vérifié en base ; 402 `quota-atteint` + `upgrade: true` au 4ᵉ projet Free | Modal d'upsell élégante ; compteur du panneau cloud | Non (le compteur est serveur) |
| Projets cloud (lecture/écriture) | `GET/PUT/DELETE /api/projects/:id` | **OUI** — propriété vérifiée (`user_id`) ; révisions + 409 sur conflit | Résolution de conflit à 3 choix | Non |
| Assistant IA | `POST /api/ai/generate` (proxy serveur → api.mistral.ai) | **OUI** — 402 `premium-requis` si non premium ; 503 si `MISTRAL_API_KEY` absente (jamais simulé) ; 60 req/h/utilisateur | Upsell au retour 402 ; bouton IA jamais masqué brutalement | Non pour le proxy serveur. ⚠ L'éditeur conserve le mode « clé personnelle » (l'utilisateur colle SA clé dans son navigateur, stockée en localStorage, jamais envoyée au serveur Diapos) : ce n'est pas un contournement du service payant, la clé et le coût sont ceux de l'utilisateur |
| Modèles complets (Premium) | 100 % navigateur (`applyTemplate` dans app.js) | **NON contrôlable** (aucun appel serveur) | Mécanisme en place : tout modèle marqué `premium: true` déclenche l'upsell si les entitlements serveur disent non-premium | **OUI** (JS client modifiable) — assumé et documenté |
| Thèmes exclusifs (Premium) | 100 % navigateur (`applyTheme`) | **NON contrôlable** | Idem modèles | **OUI** — assumé et documenté |
| Outils graphiques avancés / export avancé | 100 % navigateur (canvas, export PNG/PDF) | **NON contrôlable** | Aucun à ce jour : AUCUN contenu n'est marqué premium (rien n'a été retiré à Free) | **OUI** — assumé et documenté |
| Modèles gratuits / outils essentiels (Free) | navigateur | Sans objet | Accessibles à tous | — |
| Essai Premium 7 jours | `POST /api/billing/trial/activate` | **OUI** — e-mail vérifié exigé, un seul essai par compte, dates serveur UTC | Compte affiche l'état | Non (2ᵉ essai refusé serveur) |
| Abonnement Premium | Checkout Stripe + webhooks signés | **OUI** — activation UNIQUEMENT par webhook vérifié et traité ; jamais sur redirection | Statut lu via `/api/billing/entitlements` | Non |
| Résiliation / portail | Portail client Stripe | **OUI** — via Stripe | Bouton « Gérer mon abonnement » | Non |

## Formules

- **Free** : 3 projets actifs (serveur), modèles gratuits, outils essentiels, export de
  base. Aucun paiement, aucune carte.
- **Trial** : accès Premium 7 jours sans carte ; retour automatique Free à l'échéance
  (calculée serveur, UTC) ; un seul essai par compte ; rappel e-mail avant la fin.
- **Premium** : projets illimités, assistant IA (proxy serveur), bibliothèque complète de
  modèles et thèmes exclusifs (dès que ces contenus existent — mécanisme prêt), outils
  avancés, export avancé.

## Constat honnête sur les contenus 100 % navigateur

L'éditeur Diapos est un logiciel qui s'exécute dans le navigateur. Une fonctionnalité qui
ne communique avec aucun serveur (appliquer un thème, exporter un PNG) ne peut pas être
« protégée par le serveur » : toute affirmation contraire serait fausse. La stratégie
V10.7 est donc :

1. Tout ce qui touche au serveur (projets, IA, abonnements) est contrôlé côté serveur —
   fait et testé.
2. Les contenus Premium futurs (modèles/thèmes marqués `premium: true`) seront filtrés
   par les entitlements serveur dans l'interface (mécanisme en place et testé), en
   sachant qu'un utilisateur technique pourrait contourner un filtrage client : c'est une
   limitation structurelle de toute application 100 % navigateur, comparable aux
   protections côté client des autres éditeurs web.
3. Rien n'a été retiré aux utilisateurs Free : aucun modèle/thème existant n'est marqué
   premium.
