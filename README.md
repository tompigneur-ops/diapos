# Diapos studio

Application de présentation type Canva : éditeur 100 % statique (aucun build) **et** plateforme SaaS complète (comptes, essai Premium 7 jours, abonnements Stripe TEST, sauvegarde cloud, assistant IA serveur).

## Diapos en SaaS (V10.7) — fiabilisé et sécurisé

V10.7 corrige les failles critiques de la V10.6 sans refonte graphique ni perte de
fonctionnalité : liste blanche des fichiers servis (plus aucune exposition du code
serveur/de la base), webhooks Stripe synchrones (200 seulement après traitement, rejeu
en cas d'échec), suppression de compte exigeant la confirmation de Stripe, révisions de
projets + 409 (plus d'écrasement silencieux des versions), CSP sans `unsafe-inline`,
rappels d'essai fiabilisés. Détails : **[docs/AUDIT-V107.md](docs/AUDIT-V107.md)** et
**[docs/DROITS-V107.md](docs/DROITS-V107.md)**.

```bash
cd server
npm install
APP_BASE_URL=http://localhost:8787 node index.js
# Site public : http://localhost:8787/
# Éditeur (connecté aux comptes) : http://localhost:8787/app/
```

Le parcours complet fonctionne de bout en bout : site → inscription → **vérification e-mail** → connexion → essai Premium (sans carte) → éditeur → **sauvegarde cloud** → abonnement → Premium activé **par le webhook Stripe uniquement** (jamais sur simple redirection).

Sans configuration Stripe/SMTP/Mistral, le serveur démarre quand même et **désactive** les fonctionnalités correspondantes (jamais de simulation). Variables d'environnement, configuration Stripe/SMTP/Mistral, migrations SQLite et déploiement Node réel (un hébergement statique ne peut PAS exécuter le serveur) : voir **[docs/SAAS.md](docs/SAAS.md)**. Contrat complet de l'API : **[docs/API.md](docs/API.md)**.

### Comptes dans l'éditeur (`saas-bridge.js`)

L'éditeur historique est inchangé : un pont (`saas-bridge.js`, chargé après `app.js`) ajoute, uniquement quand une session existe —

- détection du compte, chip compte + formule (Free/Premium/essai) dans la barre supérieure ;
- **sauvegarde cloud automatique** de chaque projet (proprieté serveur, isolation par utilisateur), file d'attente hors ligne et reprise après reconnexion ;
- **import guidé des projets locaux à la première connexion** : doublons détectés, copies vérifiées, originaux locaux JAMAIS supprimés ;
- panneau « Mes projets cloud » (ouvrir, supprimer) ;
- quotas et IA appliqués **côté serveur** : dépassement de quota ou IA hors Premium → fenêtre d'upsell élégante (jamais de blocage brutal) ;
- l'IA Premium passe par le serveur (`/api/ai/generate`) — aucune clé Mistral dans le navigateur. Sans compte, la clé personnelle historique reste utilisable.

Sur un hébergement statique (GitHub Pages), le pont reste totalement silencieux : l'éditeur fonctionne exactement comme avant.

### Tests (tous exécutés, résultats dans le rapport V10.7)

```bash
# Serveur : 46 tests (auth, essai, quotas, isolation, webhooks synchrones + rejeu,
# suppression de compte avec API Stripe simulée, CSRF, IA, migrations 1→7 non
# destructives, exposition des fichiers, traversées, révisions/409, CSP, rappels d'essai)
cd server && node --test "test/*.test.js"

# Navigateur (Playwright, serveur requis sur :8787 avec base vierge) :
# tests/e2e-journey.js  — parcours bout-en-bout (18 vérifications)
# tests/bridge-e2e.js   — pont éditeur ⇄ comptes (21 vérifications)

# Non-régression éditeur : 122 tests (tests/v91-suite.js, v92-suite.js, v10-suite.js)
```

## Éditeur seul (statique)

- **En local** : double-cliquez sur `index.html`, ou servez le dossier :
  ```bash
  python3 -m http.server 8123
  # puis http://localhost:8123
  ```
- **En ligne** : hébergez les fichiers sur n'importe quel service statique (GitHub Pages, Netlify, etc.) — sans comptes ni paiements, l'éditeur garde tout son fonctionnement historique.

## Fonctionnalités

### ✨ Refonte de l'expérience (v9)

- **Nouvelle identité visuelle claire** : fond blanc cassé, surfaces blanches, accent violet maîtrisé, ombres légères, coins arrondis, transitions douces — fini le thème sombre
- **Accueil applicatif complet** : navigation latérale (Accueil, Mes présentations, Modèles, Favoris, **Corbeille**), projets récents avec miniatures, galerie de modèles par catégories, recherche
- **Suppression non destructive** : les projets supprimés vont dans la corbeille, restaurables ou supprimables définitivement
- **Éditeur repensé** : barre supérieure épurée (retour, titre, **état de sauvegarde en direct**, annuler/rétablir, partager, exporter, présenter), **rail latéral** (Modèles, Texte, Éléments, Images, Fonds), bandeau de diapositives horizontal en bas
- **Menus simplifiés** : 12 menus → 6 (Fichier, Éditer, Insérer, Diapositive, Affichage, Paramètres) ; les fonctions avancées restent accessibles dans le panneau de propriétés contextuel (texte, forme, position, calques, **animations**) et les menus contextuels
- **Responsive réel** : aucun débordement horizontal testé à 1440 / 1024 / 768 / 390 px ; panneaux superposés sur tablette, rail en barre basse sur mobile
- **Fiabilité renforcée** : bandeau d'avertissement en cas de modification depuis un autre onglet, détection des erreurs JavaScript, alerte si IndexedDB est indisponible, historique plafonné en mémoire (~6 Mo) en plus des 100 niveaux

### 🛡️ Stockage fiable et récupération (v8)

- **Double stockage** : IndexedDB (données complètes, images incluses) + miroir localStorage (léger) — fini les pertes par manque d'espace
- **Fin des suppressions destructrices** : en cas de stockage plein, rien n'est effacé — avertissement à l'utilisateur et invitation à exporter
- **Sauvegarde débouncée** : écriture groupée ~0,5 s après les modifications, plus d'écritures inutiles à chaque geste
- **Récupération automatique** : après une fermeture inattendue (crash, coupure), la session non enregistrée est retrouvée et proposée à la restauration au démarrage
- **Sauvegarde de secours exportable** : menu Fichier → « Sauvegarde complète (tous les projets)… » exporte tous vos projets + versions + document courant en un JSON
- **Effacement ciblé** : « Effacer les données » ne supprime que les clés de Diapos, jamais celles des autres sites, avec confirmation explicite
- **Historique étendu** : 100 niveaux d'annulation, toutes les actions passent par l'historique (Ctrl+Z / Ctrl+Y)

### 🗂️ Barre de menus complète (v7)

- **12 menus déroulants** façon logiciel professionnel : Fichier, Modifier, Affichage, Insérer, Texte, Éléments, Position, Animations, Présentation, Partager, Exporter, Paramètres
- Sous-menus en cascade (polices, dégradés, ordre d'apparition, transitions), raccourcis affichés, coches d'état, éléments désactivés quand l'action ne s'applique pas
- Navigation au survol d'un menu à l'autre, fermeture par Échap ou clic extérieur

### 📁 Gestionnaire de projets « Mes présentations » (v7)

- Créer, ouvrir, **enregistrer sous**, renommer, dupliquer, supprimer
- **Versions automatiques** : jusqu'à 8 instantanés par projet, restaurables en un clic
- **Dossiers**, recherche, tri (modification / création / nom), **favoris**
- **Miniatures** des diapositives sur chaque carte de projet
- Sauvegarde automatique permanente dans le navigateur (menu Fichier → Mes présentations, ou Ctrl+O)

### ✋ Édition avancée (v7)

- **Multi-sélection** : Ctrl+clic pour ajouter des éléments à la sélection, tout déplacer / aligner / supprimer d'un coup
- **Groupes** : Ctrl+G pour grouper, Ctrl+Maj+G pour dégrouper — cliquer un élément sélectionne tout son groupe
- **Verrouiller** un élément (plus cliquable, contour pointillé)
- **Copier / coller le style** (Ctrl+Maj+C / Ctrl+Maj+V) : la mise en forme d'un texte s'applique à une forme et inversement
- Panneau latéral intelligent : chaque élément affiche ses propres propriétés (les textes gagnent **interligne** et **espacement** des lettres)

### 🧱 Nouveaux éléments (v7)

- **Ligne, flèche, losange** (rendu vectoriel net)
- **Tableau 3 × 3** éditable cellule par cellule
- **Diagramme en barres** avec valeurs modifiables
- **Numéro de page** automatique et **arrière-plans dégradés** depuis le menu Insérer
- Export PNG / PDF fidèle : tableaux, graphiques et dégradés inclus

### 🎬 Animations des éléments (v6)

- **9 effets en un clic** : Fondu, Apparition (montée), Glissement, Zoom, Rebond, Machine à écrire, Dévoilement, Flottement
- **Ordre d'apparition** : décalez chaque effet (« +1 temps », « +2 temps »…) pour une entrée harmonieuse
- **▶ Aperçu** immédiat sur la diapositive, sans lancer la présentation
- Les animations jouent **uniquement en mode présentation**, jamais dans l'éditeur
- **Ombre portée** en un clic sur textes, formes et images

### 🖌️ Fonds dégradés (v6)

- 8 dégradés prêts à l'emploi (Aurore, Océan, Forêt, Coucher, Graphite, Pêche, Menthe, Soleil) dans le panneau Diapositive

### 📚 Packs de modèles (v6)

- 4 identités complètes de 5 diapositives cohérentes : **Minimaliste**, **Startup**, **Sombre élégant**, **Créatif**
- Chaque pack a ses couleurs, ses typographies, ses compositions **et ses animations déjà réglées**
- **Galerie d'accueil** avec vignettes, recherche et catégories — cliquez, la présentation est prête

### ✨ Assistant IA (Mistral)

- **Générer une diapositive** : décrivez votre sujet, l'IA construit titre + points clés
- **Présentation complète** : 5 diapositives structurées d'un coup (intro → conclusion)
- **Améliorer le texte sélectionné** : réécriture percutante en un clic
- **Connecté avec un compte Premium/essai** : l'IA passe par le serveur Diapos (`/api/ai/generate`, clé `MISTRAL_API_KEY` en variable d'environnement — jamais dans le navigateur)
- **Sans compte** : clé API Mistral à coller dans l'assistant ; elle reste dans votre navigateur (localStorage), jamais dans le code
- Modèle : `mistral-small-latest`

### 🏠 Accueil guidé

- Écran de bienvenue au premier lancement : **galerie de packs** avec recherche et catégories, créer avec l'IA, voir un exemple complet, ou partir de zéro
- Présentation d'exemple prête à modifier en 1 clic

- **Éditeur** : titres, textes, formes (rectangle, ellipse, triangle, étoile…), images
- **Modèles de mise en page** : Titre, Titre + texte, Deux colonnes, Citation, Chiffre clé, Compte rendu, Vierge
- **6 thèmes de couleurs** : Aurore, Océan, Forêt, Coucher, Graphite, Lumineux
- **Édition de texte** : double-clic sur un texte pour l'éditer, Entrée ou Échap pour valider
- **Double-clic sur le fond** : crée une zone de texte à cet endroit, prête à taper
- **Copier / couper / coller** : Ctrl+C, Ctrl+X, Ctrl+V (presse-papiers interne, collage décalé)
- **Magnétisme** : les éléments s'aimantent aux bords et centres de la diapositive et des autres éléments, avec repères visuels
- **Calques au clavier** : `[` recule, `]` avance l'élément sélectionné
- **Images** : cadrage (couvrir / contenir / remplir) et coins arrondis réglables
- **Zoom** : Ctrl+molette ou boutons − / % / + en bas à droite, « Ajusté » remet à l'écran
- **Menu contextuel** : clic droit sur un élément (dupliquer, copier, supprimer, calques, centrage)
- **Pastilles de couleurs** : 12 couleurs rapides sous chaque sélecteur de couleur
- **Aide intégrée** : bouton « ? » ou touche F1 pour la liste des raccourcis
- **Interface v4** : design sombre raffiné, effets de verre, animations douces, états de survol partout, indication sur diapositive vide
- **Manipulation** : glisser pour déplacer, poignées pour redimensionner, Alt + glisser pour dupliquer, flèches pour ajuster au pixel (Maj + flèches = pas de 10)
- **Calques** : passer un élément à l'arrière-plan / premier plan
- **Diapositives** : ajout, duplication, suppression, réordonnancement par glisser-déposer des miniatures
- **Transitions** : fondu, glissement, zoom… configurables par diapositive
- **Mode présentation** : plein écran, navigation flèches / Espace / clic
- **Export PNG** de la diapositive courante
- **Undo / redo** illimité (Ctrl+Z / Ctrl+Y), historique persisté
- **Sauvegarde automatique** dans le navigateur (localStorage) + export/import du document en JSON

## Raccourcis

| Raccourci | Action |
|---|---|
| Ctrl+Z / Ctrl+Y | Annuler / rétablir |
| Ctrl+D | Dupliquer la sélection |
| Suppr | Supprimer la sélection |
| Flèches (+ Maj) | Déplacer de 1 px (10 px) |
| Entrée / Échap | Valider / quitter l'édition de texte |
| Ctrl+C / Ctrl+X / Ctrl+V | Copier / couper / coller |
| Ctrl+Maj+C / Ctrl+Maj+V | Copier / coller le style |
| Ctrl+A | Tout sélectionner |
| Ctrl+G / Ctrl+Maj+G | Grouper / dégrouper |
| Ctrl+S | Enregistrer |
| Ctrl+O | Mes présentations |
| `[` / `]` | Reculer / avancer le calque |
| Double-clic (fond) | Nouvelle zone de texte |
| F1 ou ? | Aide raccourcis |
| Clic droit | Menu contextuel de l'élément |
| Ctrl + molette | Zoom |
| Échap | Ferme aide / assistant / menus |
| F5 | Lancer / quitter la présentation |

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Structure et barre d'outils |
| `styles.css` | Mise en forme de l'éditeur et du mode présentation |
| `app.js` | Logique complète (document, rendu, historique, export) |
| `saas-bridge.js` / `saas-bridge.css` | Pont éditeur ⇄ comptes (session, cloud, import, upsell, IA serveur) |
| `server/` | Serveur Node/Express + SQLite : comptes, essai, Stripe TEST, projets, IA |
| `site/` | Site public : landing, inscription, connexion, tarifs, compte, pages légales |
| `docs/` | SAAS.md (déploiement, variables), API.md (contrat), AUDIT-V107.md (sécurité), DROITS-V107.md (permissions), LEGAL-A-RENSEIGNER.md |
| `tests/` | Suites de non-régression éditeur + parcours SaaS Playwright |
