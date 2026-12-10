# Diapos studio

Application de présentation type Canva, 100 % statique (aucune dépendance, aucun build) : ouvrez `index.html` dans un navigateur et c'est parti.

## Lancer

- **En local** : double-cliquez sur `index.html`, ou servez le dossier :
  ```bash
  python3 -m http.server 8123
  # puis http://localhost:8123
  ```
- **En ligne** : hébergez les 3 fichiers sur n'importe quel service statique (GitHub Pages, Netlify, etc.).

## Fonctionnalités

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
- Clé API Mistral à coller dans l'assistant : elle reste dans votre navigateur (localStorage), jamais dans le code
- Modèle : `mistral-small-latest` via api.mistral.ai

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
