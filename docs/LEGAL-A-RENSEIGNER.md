# Informations légales manquantes — À RENSEIGNER (V10.7)

Les pages `site/legal/*.html` et la configuration `server/src/config.js` (`OPERATOR`)
contiennent volontairement des champs **« À RENSEIGNER »**. Aucune information
d'exploitant n'a été inventée. Tant que cette liste n'est pas soldée, le site ne doit PAS
être mis en production commerciale et les documents ne se présentent pas comme
définitifs (bandeau d'avertissement « modèle non validé juridiquement » présent sur les
7 pages).

## Liste des informations à fournir

| Information | Où elle manque | Notes |
|---|---|---|
| Dénomination sociale / nom de l'éditeur | mentions-legales (3 champs), cgv, cgu, confidentialite | Personne physique ou morale |
| Forme juridique | mentions-legales | SAS, EI, etc. |
| Adresse du siège | mentions-legales, confidentialite, retractation | |
| Numéro d'immatriculation (SIREN/SIRET ; BCE si Belgique) | mentions-legales | |
| Numéro de TVA intracommunautaire | mentions-legales, cgv | |
| Adresse e-mail de contact | mentions-legales, contact (5 champs), confidentialite, cgv, cgu | |
| Numéro de téléphone (facultatif mais recommandé) | mentions-legales, contact | |
| Identité de l'hébergeur (nom, adresse, téléphone) | mentions-legales | Dépend du choix d'hébergement Node (Render, Railway, VPS…) |
| Coordonnées du DPO ou du responsable de traitement (si applicable) | confidentialite | RGPD |
| Autorité de contrôle compétente (CNIL ou équivalent) | confidentialite, cookies | |
| Modalités de remboursement / rétractation spécifiques aux abonnements numériques | retractation, cgv | Droit applicable selon pays des consommateurs |
| Médiateur de la consommation (si obligation applicable) | cgv | |
| Mentions de médiation/réclamation | cgv | |

## Ce qui est déjà en place

- Bandeau d'avertissement identique sur les 7 pages : « modèle fourni à titre indicatif…
  n'a pas été validé par un professionnel du droit… faites-le relire avant publication ».
- Les prix, la durée de l'essai et les conditions de renouvellement/résiliation affichés
  sur le site viennent de la configuration centrale (`server/src/config.js`) : ils sont
  cohérents d'une page à l'autre et modifiables sans toucher au code des pages.
- Mécanismes techniques conformes déjà implémentés : consentement cookies
  (accepter/refuser/personnaliser, modifiable à tout moment), suppression de compte,
  export des factures conservées après suppression.

## Blocage de mise en production

La mise en production commerciale exige : (1) toutes les informations ci-dessus
renseignées dans `site/legal/*.html` et `server/src/config.js`, (2) validation des
documents par un professionnel du droit, (3) Stripe configuré en mode réel après tests,
(4) SMTP configuré, (5) hébergement Node avec base hors dossier public.
