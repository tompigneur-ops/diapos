'use strict';

const SLIDE_W = 960;
const SLIDE_H = 540;
const MIN_SIZE = 12;
const STORAGE_KEY = 'diapos-doc-v1';
const THUMB_W = 186;

const FONT_OPTIONS = ['Arial', 'Verdana', 'Georgia', 'Times New Roman', 'Courier New', 'Trebuchet MS', 'Impact', 'sans-serif'];

const TRANSITIONS = [
  ['none', 'Aucune'],
  ['fade', 'Fondu'],
  ['slide-left', 'Glissement gauche'],
  ['slide-up', 'Glissement haut'],
  ['zoom', 'Zoom'],
];

const THEMES = [
  { name: 'Aurore', bg: '#1d1130', text: '#f4eefe', accent: '#8b5cf6', accent2: '#f59e0b', fontTitle: 'Georgia', fontBody: 'Verdana' },
  { name: 'Océan', bg: '#0c2431', text: '#e6f4fa', accent: '#22b8cf', accent2: '#f6c344', fontTitle: 'Trebuchet MS', fontBody: 'Arial' },
  { name: 'Forêt', bg: '#12291b', text: '#eaf6ee', accent: '#34c98e', accent2: '#e8b04b', fontTitle: 'Georgia', fontBody: 'Arial' },
  { name: 'Coucher', bg: '#2d0f1e', text: '#fdeef4', accent: '#f43f5e', accent2: '#fb923c', fontTitle: 'Verdana', fontBody: 'Arial' },
  { name: 'Graphite', bg: '#17181c', text: '#eef0f4', accent: '#8e95a5', accent2: '#d0d6e2', fontTitle: 'Arial', fontBody: 'Verdana' },
  { name: 'Lumineux', bg: '#f7f4ec', text: '#26221c', accent: '#7c5cd6', accent2: '#e05c7a', fontTitle: 'Georgia', fontBody: 'Verdana' },
];

let activeTheme = THEMES[0];

const CUSTOM_THEMES_KEY = 'diapos-custom-themes';

function loadCustomThemes() {
  try {
    const raw = localStorage.getItem(CUSTOM_THEMES_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter((t) => t && typeof t === 'object' && t.name && t.bg && t.text && t.accent && t.accent2);
  } catch (err) { return []; }
}

function persistCustomThemes() {
  try { localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(customThemes)); } catch (err) {}
}

let customThemes = loadCustomThemes();

function allThemes() {
  return THEMES.concat(customThemes);
}

function deleteCustomTheme(name) {
  if (!window.confirm('Supprimer le thème personnalisé « ' + name + ' » ?\n\nLes présentations déjà créées ne sont pas modifiées.')) return;
  customThemes = customThemes.filter((t) => t.name !== name);
  persistCustomThemes();
  refreshThemeUI();
  toast('Thème « ' + name + ' » supprimé.');
}

const TEMPLATES = [
  { name: 'Titre', build: (t) => ({ background: t.bg, elements: [
    shape('rect', 96, 210, 96, 10, t.accent),
    text('Un titre percutant', 96, 240, 768, 90, t.text, 'Georgia', 56, true),
    text('Sous-titre ou accroche en une phrase', 96, 340, 640, 50, t.text, 'Arial', 22, false, .75),
  ] }) },
  { name: 'Titre + texte', build: (t) => ({ background: t.bg, elements: [
    text('Titre de section', 96, 80, 640, 70, t.text, 'Georgia', 40, true),
    shape('rect', 96, 158, 72, 6, t.accent),
    text('Votre contenu ici.\nDouble-cliquez pour le modifier.\nChaque élément reste déplaçable.', 96, 210, 620, 220, t.text, 'Arial', 24, false, .9),
    shape('ellipse', 700, 300, 170, 170, t.accent2),
  ] }) },
  { name: 'Deux colonnes', build: (t) => ({ background: t.bg, elements: [
    text('Comparatif', 96, 80, 500, 60, t.text, 'Georgia', 40, true),
    shape('rect', 96, 150, 76, 6, t.accent),
    text('Colonne A\n— Point clé\n— Point clé\n— Point clé', 96, 210, 330, 220, t.text, 'Arial', 22, false, .9),
    text('Colonne B\n— Point clé\n— Point clé\n— Point clé', 530, 210, 330, 220, t.text, 'Arial', 22, false, .9),
    shape('rect', 477, 210, 3, 210, t.accent2),
  ] }) },
  { name: 'Citation', build: (t) => ({ background: t.bg, elements: [
    shape('ellipse', 100, 96, 64, 64, t.accent),
    text('« Une idée vaut mieux quand elle est bien présentée. »', 130, 190, 700, 170, t.text, 'Georgia', 40, false, 1, true),
    text('— Auteur, fonction', 130, 380, 400, 40, t.text, 'Arial', 20, false, .7),
  ] }) },
  { name: 'Chiffre clé', build: (t) => ({ background: t.bg, elements: [
    shape('rect', 96, 96, 120, 10, t.accent2),
    text('98 %', 96, 140, 500, 150, t.accent, 'Impact', 110, false),
    text('de satisfaction après la présentation', 96, 310, 460, 60, t.text, 'Arial', 24, false, .85),
    shape('ellipse', 640, 170, 240, 240, t.accent),
    shape('ellipse', 700, 110, 120, 120, t.accent2),
  ] }) },
  { name: 'Compte rendu', build: (t) => ({ background: t.bg, elements: [
    text('Compte rendu de réunion', 96, 72, 700, 60, t.text, 'Georgia', 38, true),
    text('Date : __ / __ / ____   ·   Participants : ', 96, 140, 700, 36, t.text, 'Arial', 18, false, .7),
    shape('rect', 96, 186, 250, 8, t.accent),
    text('Ordre du jour\n— Sujet abordé\n— Sujet abordé', 96, 226, 380, 160, t.text, 'Arial', 21, false, .9),
    text('Décisions\n— Décision prise\n— Décision prise', 530, 226, 330, 160, t.text, 'Arial', 21, false, .9),
    shape('rect', 96, 412, 768, 2, t.accent2),
    text('Actions   Qui ? Pour quand ?\n— Action 1\n— Action 2', 96, 434, 700, 80, t.text, 'Arial', 19, false, .8),
  ] }) },
  { name: 'Liste', build: (t) => ({ background: t.bg, elements: [
    text('Les points essentiels', 96, 80, 640, 60, t.text, 'Georgia', 40, true),
    shape('rect', 96, 150, 72, 6, t.accent),
    text('— Premier point\n— Deuxième point\n— Troisième point\n— Quatrième point', 130, 200, 620, 240, t.text, 'Arial', 26, false, .9),
    shape('rect', 96, 210, 14, 14, t.accent2),
  ] }) },
  { name: 'Comparaison', build: (t) => ({ background: t.bg, elements: [
    text('Face à face', 96, 64, 500, 56, t.text, 'Georgia', 38, true),
    shape('rect', 96, 140, 360, 44, t.accent),
    text('Option A', 116, 148, 200, 30, t.bg, 'Arial', 22, true),
    text('— Avantage\n— Avantage\n— Limite', 110, 208, 320, 150, t.text, 'Arial', 21, false, .9),
    shape('rect', 504, 140, 360, 44, t.accent2),
    text('Option B', 524, 148, 200, 30, t.bg, 'Arial', 22, true),
    text('— Avantage\n— Avantage\n— Limite', 518, 208, 320, 150, t.text, 'Arial', 21, false, .9),
    text('Le critère décisif en une phrase.', 96, 420, 700, 40, t.text, 'Arial', 20, false, .7, true),
  ] }) },
  { name: 'Frise chronologique', build: (t) => ({ background: t.bg, elements: [
    text('Frise chronologique', 96, 64, 600, 56, t.text, 'Georgia', 38, true),
    shape('rect', 96, 300, 768, 6, t.accent2),
    shape('ellipse', 120, 288, 30, 30, t.accent),
    shape('ellipse', 320, 288, 30, 30, t.accent),
    shape('ellipse', 520, 288, 30, 30, t.accent),
    shape('ellipse', 720, 288, 30, 30, t.accent),
    text('Étape 1', 96, 220, 160, 36, t.accent, 'Arial', 24, true),
    text('Étape 2', 296, 220, 160, 36, t.accent, 'Arial', 24, true),
    text('Étape 3', 496, 220, 160, 36, t.accent, 'Arial', 24, true),
    text('Étape 4', 696, 220, 160, 36, t.accent, 'Arial', 24, true),
    text('Description courte', 96, 340, 170, 60, t.text, 'Arial', 18, false, .8),
    text('Description courte', 296, 340, 170, 60, t.text, 'Arial', 18, false, .8),
    text('Description courte', 496, 340, 170, 60, t.text, 'Arial', 18, false, .8),
    text('Description courte', 696, 340, 170, 60, t.text, 'Arial', 18, false, .8),
  ] }) },
  { name: 'Image légendée', build: (t) => ({ background: t.bg, elements: [
    text('Titre de la diapositive', 96, 64, 600, 56, t.text, 'Georgia', 38, true),
    shape('rect', 96, 150, 560, 300, t.accent),
    text('Emplacement de l\'image — importez-la depuis le panneau Images.', 196, 270, 360, 60, t.bg, 'Arial', 22, false, .9),
    text('Légende : décrivez l\'image en une phrase.', 696, 150, 170, 300, t.text, 'Arial', 19, false, .85),
  ] }) },
  { name: 'Sommaire', build: (t) => ({ background: t.bg, elements: [
    text('Sommaire', 96, 80, 400, 70, t.text, 'Georgia', 48, true),
    shape('rect', 96, 165, 72, 6, t.accent),
    text('01   Première partie\n02   Deuxième partie\n03   Troisième partie\n04   Conclusion', 96, 215, 600, 220, t.text, 'Arial', 26, false, .9),
    shape('ellipse', 680, 300, 190, 190, t.accent2),
  ] }) },
  { name: 'Conclusion', build: (t) => ({ background: t.bg, elements: [
    shape('rect', 96, 140, 96, 10, t.accent2),
    text('En résumé', 96, 180, 700, 90, t.text, 'Georgia', 52, true),
    text('Retenez une idée principale et deux ou trois points d\'action.', 96, 290, 620, 60, t.text, 'Arial', 26, false, .9),
    text('Merci de votre attention — place aux questions.', 96, 420, 620, 40, t.accent, 'Arial', 21, true),
  ] }) },
  { name: 'Vierge', build: (t) => ({ background: t.bg, elements: [] }) },
];

function text(content, x, y, w, h, color, fontFamily, fontSize, bold, opacity, italic) {
  return { id: uid(), type: 'text', x, y, w, h, rotation: 0, opacity: opacity === undefined ? 1 : opacity, text: content, fontFamily, fontSize, color, bold: Boolean(bold), italic: Boolean(italic), underline: false, align: 'left', lineHeight: 1.25, letterSpacing: 0 };
}

function shape(type, x, y, w, h, fill) {
  return { id: uid(), type, x, y, w, h, rotation: 0, opacity: 1, fill, stroke: '', strokeWidth: 0, borderRadius: 10 };
}

const ELEMENT_DEFAULTS = {
  text: () => ({
    x: 300, y: 230, w: 360, h: 80, rotation: 0, opacity: 1,
    text: 'Votre texte', fontFamily: 'Arial', fontSize: 32,
    color: '#1d1130', bold: false, italic: false, underline: false, align: 'left',
  }),
  rect: () => ({ x: 360, y: 190, w: 240, h: 160, rotation: 0, opacity: 1, fill: '#8b5cf6', stroke: '#3b2a63', strokeWidth: 0, borderRadius: 10 }),
  ellipse: () => ({ x: 370, y: 160, w: 220, h: 220, rotation: 0, opacity: 1, fill: '#f59e0b', stroke: '#7c4a03', strokeWidth: 0 }),
  triangle: () => ({ x: 380, y: 170, w: 200, h: 200, rotation: 0, opacity: 1, fill: '#10b981', stroke: '#065f46', strokeWidth: 0 }),
  star: () => ({ x: 380, y: 170, w: 200, h: 200, rotation: 0, opacity: 1, fill: '#f43f5e', stroke: '#881337', strokeWidth: 0 }),
  line: () => ({ x: 320, y: 280, w: 320, h: 10, rotation: 0, opacity: 1, fill: 'none', stroke: '#1d1130', strokeWidth: 4, borderRadius: 0 }),
  arrow: () => ({ x: 340, y: 240, w: 220, h: 70, rotation: 0, opacity: 1, fill: '#8b5cf6', stroke: '', strokeWidth: 0 }),
  diamond: () => ({ x: 360, y: 190, w: 200, h: 200, rotation: 0, opacity: 1, fill: '#22b8cf', stroke: '', strokeWidth: 0 }),
  table: () => ({ x: 220, y: 150, w: 520, h: 240, rotation: 0, opacity: 1, rows: 3, cols: 3, data: ['Titre', 'Titre', 'Titre', '', '', '', '', '', ''], color: '#1d1130', fontFamily: 'Arial', fontSize: 18, borderColor: '#c9c2d8', headerFill: '#efe9fb' }),
  chart: () => ({ x: 180, y: 120, w: 600, h: 300, rotation: 0, opacity: 1, color: '#8b5cf6', fontFamily: 'Arial', fontSize: 16, data: [['Item 1', 8], ['Item 2', 5], ['Item 3', 3]] }),
  image: () => ({ x: 300, y: 135, w: 360, h: 270, rotation: 0, opacity: 1, src: '', fit: 'cover' }),
};

const SHAPE_TYPES = new Set(['rect', 'ellipse', 'triangle', 'star']);
const STROKE_SHAPES = new Set(['line', 'arrow', 'diamond']);
const ALL_SHAPES = new Set(['rect', 'ellipse', 'triangle', 'star', 'line', 'arrow', 'diamond']);

const ELEMENT_ANIMS = [
  ['none', 'Aucune'],
  ['fade', 'Fondu'],
  ['rise', 'Apparition'],
  ['slide', 'Glissement'],
  ['zoom', 'Zoom'],
  ['bounce', 'Rebond'],
  ['typewriter', 'Machine à écrire'],
  ['reveal', 'Dévoilement'],
  ['float', 'Flottement'],
];

const GRADIENTS = [
  ['Aurore', 'linear-gradient(135deg, #1d1130 0%, #3b1d6e 55%, #8b5cf6 100%)'],
  ['Océan', 'linear-gradient(135deg, #0c2431 0%, #134e5e 60%, #22b8cf 100%)'],
  ['Forêt', 'linear-gradient(135deg, #0f2a1a 0%, #1d5c3a 60%, #34c98e 100%)'],
  ['Coucher', 'linear-gradient(135deg, #2d0f1e 0%, #7a1f3d 55%, #f43f5e 100%)'],
  ['Graphite', 'linear-gradient(135deg, #101114 0%, #2a2d36 60%, #4a5060 100%)'],
  ['Pêche', 'linear-gradient(135deg, #fff1eb 0%, #ffd3a5 100%)'],
  ['Menthe', 'linear-gradient(135deg, #f0fff4 0%, #a8e6cf 100%)'],
  ['Soleil', 'linear-gradient(135deg, #fef9d7 0%, #f6d365 55%, #fda085 100%)'],
];

function anim(el, name, order) {
  el.anim = name;
  el.animOrder = order || 0;
  return el;
}

const PACKS = [
  {
    id: 'minimal',
    name: 'Minimaliste',
    category: 'Créativité',
    description: 'Blanc cassé, serif et respirations. Pour raconter avec sobriété.',
    theme: { name: 'Minimal', bg: '#faf8f4', text: '#211d17', accent: '#1c1917', accent2: '#c2410c' , fontTitle: 'Georgia', fontBody: 'Arial' },
    build: (t) => ({ title: 'Minimaliste', slides: [
      { background: t.bg, transition: 'fade', elements: [
        anim(shape('rect', 96, 226, 56, 4, t.accent2), 'zoom', 0),
        anim(text('L’essentiel, simplement.', 96, 248, 740, 84, t.text, 'Georgia', 52, true), 'rise', 1),
        anim(text('Une présentation sobre, des mots choisis, beaucoup d’air.', 96, 348, 560, 40, t.text, 'Arial', 19, false, .6), 'rise', 2),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Sommaire', 96, 84, 400, 60, t.text, 'Georgia', 40, true), 'rise', 0),
        anim(shape('rect', 96, 152, 48, 3, t.accent2), 'fade', 1),
        anim(text('01 — Le constat\n02 — L’approche\n03 — Les prochaines étapes', 96, 200, 560, 180, t.text, 'Arial', 24, false, .85), 'rise', 2),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('Deux idées, une page', 96, 84, 600, 60, t.text, 'Georgia', 38, true), 'rise', 0),
        anim(text('Le contexte\n— Un fait marquant\n— Un second constat\n— Une conséquence', 96, 196, 330, 220, t.text, 'Arial', 21, false, .85), 'slide', 1),
        anim(shape('rect', 478, 200, 2, 210, t.accent2), 'fade', 2),
        anim(text('La proposition\n— Une réponse claire\n— Un bénéfice direct\n— Une preuve', 530, 196, 330, 220, t.text, 'Arial', 21, false, .85), 'rise', 3),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('« La simplicité est la sophistication suprême. »', 130, 190, 700, 170, t.text, 'Georgia', 38, false, 1, true), 'reveal', 0),
        anim(text('— Léonard de Vinci', 130, 384, 400, 40, t.text, 'Arial', 19, false, .6), 'fade', 1),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(text('Merci.', 96, 190, 500, 130, t.text, 'Georgia', 88, true), 'typewriter', 0),
        anim(text('Des questions ? Écrivez-nous.', 96, 350, 460, 40, t.text, 'Arial', 20, false, .6), 'rise', 1),
        anim(shape('rect', 96, 330, 48, 3, t.accent2), 'fade', 1),
      ] },
    ] }) },
  {
    id: 'startup',
    name: 'Startup',
    category: 'Entreprise',
    description: 'Dégradés violets, gros chiffres et énergie. Pour convaincre vite.',
    theme: { name: 'Startup', bg: 'linear-gradient(135deg, #12082b 0%, #2a1065 60%, #4c1d95 100%)', text: '#f5f3ff', accent: '#a78bfa', accent2: '#22d3ee' , fontTitle: 'Trebuchet MS', fontBody: 'Arial' },
    build: (t) => ({ title: 'Startup', slides: [
      { background: t.bg, transition: 'zoom', elements: [
        anim(shape('ellipse', 660, 70, 240, 240, t.accent), 'float', 0),
        anim(shape('ellipse', 820, 40, 90, 90, t.accent2), 'float', 1),
        anim(text('SEED · 2025', 96, 96, 220, 40, t.accent2, 'Trebuchet MS', 17, true), 'fade', 0),
        anim(text('Une idée. Trois clics.', 96, 236, 740, 90, t.text, 'Trebuchet MS', 58, true), 'rise', 1),
        anim(text('Nous rendons la data accessible à toute l’équipe, sans analyste.', 96, 344, 580, 50, t.text, 'Arial', 21, false, .8), 'rise', 2),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Le problème → notre solution', 96, 84, 740, 66, t.text, 'Trebuchet MS', 38, true), 'rise', 0),
        anim(text('Aujourd’hui\n— Des exports partout\n— Des chiffres jamais à jour\n— Des décisions au flair', 96, 200, 360, 220, t.text, 'Arial', 21, false, .88), 'slide', 1),
        anim(text('Avec nous\n— Une question, une réponse\n— Des données en direct\n— Des décisions chiffrées', 530, 200, 360, 220, t.text, 'Arial', 21, false, .88), 'rise', 2),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('×3', 96, 130, 420, 160, t.accent2, 'Impact', 120), 'zoom', 0),
        anim(text('de croissance en 6 mois, portée par 40 clients pilotes', 96, 316, 480, 60, t.text, 'Arial', 23, false, .85), 'rise', 1),
        anim(shape('rect', 96, 420, 250, 14, t.accent), 'rise', 2),
        anim(shape('rect', 366, 420, 250, 14, t.accent), 'rise', 3),
        anim(shape('rect', 636, 420, 250, 14, t.accent2), 'rise', 4),
      ] },
      { background: t.bg, transition: 'slide-up', elements: [
        anim(text('La feuille de route', 96, 84, 640, 66, t.text, 'Trebuchet MS', 38, true), 'rise', 0),
        anim(shape('rect', 110, 296, 720, 4, t.accent), 'fade', 1),
        anim(shape('ellipse', 110, 284, 28, 28, t.accent2), 'bounce', 1),
        anim(shape('ellipse', 466, 284, 28, 28, t.accent2), 'bounce', 2),
        anim(shape('ellipse', 802, 284, 28, 28, t.accent2), 'bounce', 3),
        anim(text('Bêta privée\nJuillet', 60, 340, 180, 70, t.text, 'Arial', 19, false, .85), 'rise', 2),
        anim(text('Lancement public\nSeptembre', 420, 340, 200, 70, t.text, 'Arial', 19, false, .85), 'rise', 3),
        anim(text('Version équipe\nDécembre', 760, 340, 190, 70, t.text, 'Arial', 19, false, .85), 'rise', 4),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(shape('star', 700, 110, 150, 150, t.accent2), 'bounce', 1),
        anim(text('Rejoignez l’aventure', 96, 220, 620, 80, t.text, 'Trebuchet MS', 50, true), 'rise', 0),
        anim(text('hello@notrestartup.fr — on répond en moins de 24 h.', 96, 326, 560, 44, t.text, 'Arial', 20, false, .8), 'rise', 1),
      ] },
    ] }) },
  {
    id: 'sombre',
    name: 'Sombre élégant',
    category: 'Portfolio',
    description: 'Nuit profonde et touches dorées. Pour un rendu haut de gamme.',
    theme: { name: 'Nuit dorée', bg: '#0e0f13', text: '#eef0f4', accent: '#d4af37', accent2: '#8e95a5' , fontTitle: 'Georgia', fontBody: 'Verdana' },
    build: (t) => ({ title: 'Sombre élégant', slides: [
      { background: t.bg, transition: 'fade', elements: [
        anim(shape('rect', 96, 96, 768, 2, t.accent), 'fade', 0),
        anim(text('Élégance & précision', 96, 216, 740, 90, t.text, 'Georgia', 54, true), 'reveal', 1),
        anim(text('Un dossier présenté avec soin, du premier mot au dernier.', 96, 326, 600, 44, t.text, 'Georgia', 21, false, .7, true), 'slide', 2),
        anim(shape('rect', 836, 418, 28, 28, t.accent), 'zoom', 2),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('01', 96, 130, 260, 170, t.accent, 'Georgia', 120, false, .9), 'zoom', 0),
        anim(text('Le premier chapitre', 380, 226, 480, 60, t.text, 'Georgia', 36, true), 'rise', 1),
        anim(text('Un sous-titre discret pour guider la lecture.', 380, 296, 460, 44, t.text, 'Arial', 19, false, .65), 'rise', 2),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('Un propos structuré', 96, 84, 640, 60, t.text, 'Georgia', 38, true), 'rise', 0),
        anim(shape('rect', 96, 168, 4, 240, t.accent), 'fade', 1),
        anim(text('Chaque idée tient une ligne.\nChaque ligne sert la suivante.\nLe doré souligne, jamais plus.', 130, 190, 620, 220, t.text, 'Arial', 22, false, .88), 'slide', 2),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(shape('ellipse', 100, 96, 56, 56, t.accent), 'zoom', 0),
        anim(text('« Le luxe, c’est l’absence du superflu. »', 130, 190, 700, 170, t.text, 'Georgia', 40, false, 1, true), 'reveal', 1),
        anim(text('— Une conviction, pas une citation', 130, 384, 460, 40, t.text, 'Arial', 18, false, .6), 'fade', 2),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(text('Merci de votre attention', 96, 220, 700, 80, t.text, 'Georgia', 44, true), 'typewriter', 0),
        anim(shape('rect', 96, 330, 120, 2, t.accent), 'fade', 1),
        anim(text('Restons en contact.', 96, 356, 400, 40, t.text, 'Arial', 19, false, .65), 'rise', 2),
      ] },
    ] }) },
  {
    id: 'creatif',
    name: 'Créatif',
    category: 'Créativité',
    description: 'Formes joueuses et couleurs franches. Pour un projet qui déborde d’idées.',
    theme: { name: 'Créatif', bg: '#fff7ed', text: '#1f2937', accent: '#f43f5e', accent2: '#06b6d4' , fontTitle: 'Verdana', fontBody: 'Arial' },
    build: (t) => ({ title: 'Créatif', slides: [
      { background: t.bg, transition: 'zoom', elements: [
        anim(shape('star', 690, 90, 160, 160, t.accent), 'bounce', 1),
        anim(shape('triangle', 590, 260, 110, 110, t.accent2), 'float', 2),
        anim(text('Des idées qui claquent', 96, 200, 560, 160, t.text, 'Trebuchet MS', 54, true), 'rise', 0),
        anim(text('Un projet, trois ateliers, zéro slide ennuyeuse.', 96, 380, 480, 44, t.text, 'Arial', 20, false, .75), 'rise', 1),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Ce qu’on va voir', 96, 80, 560, 66, t.text, 'Trebuchet MS', 40, true), 'rise', 0),
        anim(shape('rect', 96, 180, 26, 26, t.accent), 'bounce', 1),
        anim(text('Le point de départ', 140, 178, 500, 34, t.text, 'Arial', 23, true), 'rise', 1),
        anim(shape('rect', 96, 250, 26, 26, t.accent2), 'bounce', 2),
        anim(text('Ce qu’on a testé', 140, 248, 500, 34, t.text, 'Arial', 23, true), 'rise', 2),
        anim(shape('rect', 96, 320, 26, 26, t.accent), 'bounce', 3),
        anim(text('Ce qu’on propose', 140, 318, 500, 34, t.text, 'Arial', 23, true), 'rise', 3),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('90 %', 96, 130, 460, 160, t.accent, 'Impact', 116), 'zoom', 0),
        anim(text('des participants refont leur prochaine présentation avec Diapos', 96, 316, 460, 60, t.text, 'Arial', 22, false, .85), 'rise', 1),
        anim(shape('star', 640, 150, 210, 210, t.accent2), 'float', 2),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(shape('ellipse', 100, 96, 60, 60, t.accent2), 'bounce', 0),
        anim(text('« On a arrêté de s’ennuyer en réunion. »', 130, 190, 700, 170, t.text, 'Georgia', 38, false, 1, true), 'reveal', 1),
        anim(text('— Un participant, probablement vous', 130, 384, 460, 40, t.text, 'Arial', 18, false, .6), 'fade', 2),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(shape('triangle', 120, 120, 90, 90, t.accent), 'bounce', 0),
        anim(text('À très vite !', 96, 210, 600, 110, t.text, 'Trebuchet MS', 62, true), 'bounce', 1),
        anim(text('Ouvrez l’éditeur et amusez-vous.', 96, 340, 460, 44, t.text, 'Arial', 20, false, .7), 'rise', 2),
        anim(shape('star', 740, 340, 100, 100, t.accent2), 'float', 3),
      ] },
    ] }) },
  {
    id: 'cours',
    name: 'Cours & Leçons',
    category: 'Éducation',
    description: 'Bleu nuit, définitions encadrées et récapitulatifs. Pour enseigner clairement.',
    theme: { name: 'Salle de classe', bg: '#103049', text: '#eef6fc', accent: '#4cc3ff', accent2: '#ffd166' , fontTitle: 'Trebuchet MS', fontBody: 'Arial' },
    build: (t) => ({ title: 'Cours & Leçons', slides: [
      { background: t.bg, transition: 'fade', elements: [
        anim(shape('rect', 96, 130, 64, 4, t.accent2), 'zoom', 0),
        anim(text('Matière : Histoire des sciences', 96, 160, 700, 40, t.accent2, 'Arial', 18, true), 'fade', 1),
        anim(text('Chapitre 3\nLa découverte de la peniciline', 96, 216, 740, 140, t.text, 'Georgia', 46, true), 'rise', 2),
        anim(text('Cours de Mme Laurent — Classe de 4e B', 96, 380, 560, 40, t.text, 'Arial', 19, false, .65), 'rise', 3),
        anim(shape('ellipse', 760, 360, 120, 120, t.accent), 'float', 1),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Objectifs du chapitre', 96, 84, 640, 60, t.text, 'Georgia', 40, true), 'rise', 0),
        anim(shape('rect', 96, 156, 48, 3, t.accent2), 'fade', 1),
        anim(text('1.  Comprendre le contexte de la découverte\n2.  Identifier les acteurs principaux\n3.  Expliquer le mécanisme en 3 phrases\n4.  Situer les dates clés', 96, 200, 720, 200, t.text, 'Arial', 23, false, .9), 'rise', 2),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('Définition à retenir', 96, 84, 600, 50, t.text, 'Georgia', 34, true), 'rise', 0),
        anim(shape('rect', 96, 156, 768, 150, t.accent), 'zoom', 1),
        anim(text('La peniciline est un antibiotique naturel produit par un champignon, capable de détruire de nombreuses bactéries sans nuire aux cellules humaines.', 130, 180, 700, 110, t.bg, 'Arial', 22, true), 'reveal', 2),
        anim(text('Synonyme utile : « antibiose » — opposition entre deux êtres vivants.', 96, 348, 720, 44, t.text, 'Arial', 19, false, .7), 'fade', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Un exemple concret', 96, 84, 600, 60, t.text, 'Georgia', 40, true), 'rise', 0),
        anim(shape('rect', 96, 176, 330, 240, t.accent2), 'zoom', 1),
        anim(text('Collage d\u2019illustration', 110, 270, 300, 40, t.bg, 'Arial', 20, true, .85), 'fade', 2),
        anim(text('1928 — Fleming observe\nque ses boîtes de culture\nsont vidées de leurs bactéries\nautour d\u2019une moisissure.', 470, 196, 380, 180, t.text, 'Arial', 21, false, .88), 'rise', 2),
        anim(text('→ La moisissure sécrete une substance qui tue : c\u2019est le point de départ de tout.', 470, 390, 400, 60, t.accent2, 'Arial', 19, true), 'rise', 3),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(text('À retenir', 96, 84, 400, 60, t.text, 'Georgia', 40, true), 'rise', 0),
        anim(text('— 1928 : la découverte\n— 1942 : premiers traitements\n— Aujourd\u2019hui : des vies sauvées chaque jour', 96, 180, 680, 160, t.text, 'Arial', 24, false, .9), 'rise', 1),
        anim(shape('rect', 96, 370, 768, 2, t.accent2), 'fade', 2),
        anim(text('Question pour la prochaine séance : pourquoi la résistance aux antibiotiques est-elle un problème ?', 96, 396, 768, 60, t.text, 'Arial', 19, false, .75), 'fade', 3),
      ] },
    ] }) },
  {
    id: 'corporate',
    name: 'Corporate',
    category: 'Entreprise',
    description: 'Fond clair, bleu sobre et données nettes. Pour un rapport qui inspire confiance.',
    theme: { name: 'Corporate bleu', bg: '#f4f6f9', text: '#1a2332', accent: '#1e5eff', accent2: '#0a8f6c' , fontTitle: 'Arial', fontBody: 'Verdana' },
    build: (t) => ({ title: 'Corporate', slides: [
      { background: t.bg, transition: 'fade', elements: [
        anim(shape('rect', 96, 96, 768, 3, t.accent), 'fade', 0),
        anim(text('RAPPORT ANNUEL — 2025', 96, 140, 500, 36, t.accent, 'Arial', 17, true), 'fade', 1),
        anim(text('Une année de croissance maîtrisée', 96, 196, 760, 90, t.text, 'Arial', 48, true), 'rise', 2),
        anim(text('Direction générale — Comité de janvier', 96, 310, 520, 40, t.text, 'Arial', 20, false, .65), 'rise', 3),
        anim(shape('rect', 96, 420, 768, 3, t.accent), 'fade', 2),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Résultats consolidés', 96, 84, 560, 60, t.text, 'Arial', 40, true), 'rise', 0),
        anim(text('Chiffre d\u2019affaires (M€)', 96, 156, 400, 34, t.text, 'Arial', 18, false, .6), 'fade', 1),
        anim(text('+18 %', 96, 196, 300, 120, t.accent, 'Arial', 84, true), 'zoom', 1),
        anim(text('— 2023 : 4,2 M€\n— 2024 : 5,1 M€\n— 2025 : 6,0 M€', 560, 200, 300, 140, t.text, 'Arial', 22, false, .9), 'slide', 2),
        anim(shape('rect', 96, 360, 768, 2, '#d4dbe6'), 'fade', 2),
        anim(text('Marge opérationnelle portée à 12,4 % (9,8 % en 2024), malgré l\u2019inflation des coûts de production.', 96, 384, 768, 60, t.text, 'Arial', 20, false, .8), 'rise', 3),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('Deux axes stratégiques', 96, 84, 600, 60, t.text, 'Arial', 40, true), 'rise', 0),
        anim(shape('rect', 96, 170, 360, 260, t.accent), 'zoom', 1),
        anim(text('AXE 1\nIndustrialiser\nnos opérations', 120, 210, 310, 180, '#ffffff', 'Arial', 26, true), 'rise', 2),
        anim(shape('rect', 504, 170, 360, 260, t.accent2), 'zoom', 2),
        anim(text('AXE 2\nÉlargir\nau marché européen', 528, 210, 310, 180, '#ffffff', 'Arial', 26, true), 'rise', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Feuille de route 2026', 96, 84, 600, 60, t.text, 'Arial', 40, true), 'rise', 0),
        anim(shape('rect', 120, 288, 720, 4, '#d4dbe6'), 'fade', 1),
        anim(shape('ellipse', 120, 276, 28, 28, t.accent), 'zoom', 1),
        anim(text('T1\nCertification ISO', 96, 200, 200, 60, t.text, 'Arial', 20, true), 'rise', 1),
        anim(shape('ellipse', 380, 276, 28, 28, t.accent), 'zoom', 2),
        anim(text('T2\nNouvelle usine', 356, 200, 200, 60, t.text, 'Arial', 20, true), 'rise', 2),
        anim(shape('ellipse', 640, 276, 28, 28, t.accent2), 'zoom', 3),
        anim(text('T4\nLancement UE', 616, 200, 200, 60, t.text, 'Arial', 20, true), 'rise', 3),
        anim(text('Chaque jalon dispose d\u2019un budget dédié et d\u2019un responsable nommé.', 96, 370, 720, 60, t.text, 'Arial', 20, false, .75), 'fade', 4),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(text('Merci', 96, 200, 400, 100, t.text, 'Arial', 72, true), 'typewriter', 0),
        anim(shape('rect', 96, 320, 96, 6, t.accent), 'fade', 1),
        anim(text('Questions & échanges — direction@exemple.fr', 96, 356, 620, 44, t.text, 'Arial', 21, false, .7), 'rise', 2),
      ] },
    ] }) },
  {
    id: 'tech',
    name: 'Futuriste',
    category: 'Technologie',
    description: 'Dégradé nuit, néons et métriques vivantes. Pour un produit qui sort de l\u2019ordinaire.',
    theme: { name: 'Néon', bg: 'linear-gradient(135deg, #050a1f 0%, #0b1b3f 60%, #123a7a 100%)', text: '#e6f0ff', accent: '#00e5a0', accent2: '#7c5cff' , fontTitle: 'Impact', fontBody: 'Arial' },
    build: (t) => ({ title: 'Futuriste', slides: [
      { background: t.bg, transition: 'zoom', elements: [
        anim(shape('ellipse', 700, 90, 200, 200, t.accent2), 'float', 0),
        anim(shape('rect', 96, 120, 56, 4, t.accent), 'zoom', 0),
        anim(text('KEYNOTE — BUILD 2025', 96, 148, 420, 36, t.accent, 'Trebuchet MS', 16, true), 'fade', 1),
        anim(text('L\u2019infra qui\nse pilote toute seule', 96, 200, 760, 150, t.text, 'Trebuchet MS', 52, true), 'rise', 2),
        anim(text('Plateforme d\u2019automatisation pour équipes produit', 96, 380, 560, 44, t.text, 'Arial', 20, false, .7), 'rise', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Architecture en trois couches', 96, 84, 740, 60, t.text, 'Trebuchet MS', 38, true), 'rise', 0),
        anim(shape('rect', 96, 170, 768, 84, t.accent2), 'fade', 1),
        anim(text('COUCHE 1  ·  Ingestion temps réel — 40 000 événements / seconde', 130, 196, 700, 36, '#0b1b3f', 'Trebuchet MS', 20, true), 'rise', 2),
        anim(shape('rect', 96, 266, 768, 84, t.accent), 'fade', 2),
        anim(text('COUCHE 2  ·  Moteur de règles auto-adaptatif', 130, 292, 700, 36, '#050a1f', 'Trebuchet MS', 20, true), 'rise', 3),
        anim(shape('rect', 96, 362, 768, 84, t.accent2), 'fade', 3),
        anim(text('COUCHE 3  ·  Tableaux de bord multi-équipes', 130, 388, 700, 36, '#0b1b3f', 'Trebuchet MS', 20, true), 'rise', 4),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('Ce que ça change', 96, 84, 560, 56, t.text, 'Trebuchet MS', 38, true), 'rise', 0),
        anim(text('×8', 96, 160, 220, 120, t.accent, 'Trebuchet MS', 88, true), 'zoom', 1),
        anim(text('déploiements plus rapides', 96, 292, 240, 60, t.text, 'Arial', 18, false, .75), 'rise', 1),
        anim(text('−63 %', 360, 160, 280, 120, t.accent2, 'Trebuchet MS', 88, true), 'zoom', 2),
        anim(text('d\u2019incidents en production', 360, 292, 280, 60, t.text, 'Arial', 18, false, .75), 'rise', 2),
        anim(text('99,98 %', 664, 160, 220, 120, t.accent, 'Trebuchet MS', 72, true), 'zoom', 3),
        anim(text('de disponibilité mesurée', 664, 292, 220, 60, t.text, 'Arial', 18, false, .75), 'rise', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Roadmap publique', 96, 84, 560, 56, t.text, 'Trebuchet MS', 38, true), 'rise', 0),
        anim(text('S1 2025\n— Connecteurs natifs\n— Mode hors-ligne', 96, 180, 380, 170, t.text, 'Arial', 22, false, .9), 'slide', 1),
        anim(shape('rect', 478, 184, 2, 160, t.accent), 'fade', 2),
        anim(text('S2 2025\n— Agents autonomes\n— Marketplace', 530, 180, 340, 170, t.text, 'Arial', 22, false, .9), 'rise', 2),
        anim(text('Un chantier public : les liens de suivi sont ouverts à tous.', 96, 388, 720, 44, t.text, 'Arial', 18, false, .65), 'fade', 3),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(shape('ellipse', 620, 130, 260, 260, t.accent), 'float', 0),
        anim(text('Essayez dès demain', 96, 200, 560, 80, t.text, 'Trebuchet MS', 54, true), 'rise', 1),
        anim(text('app.exemple.fr — sandbox gratuite, sans carte bancaire.', 96, 310, 520, 44, t.accent, 'Arial', 20, false, .85), 'rise', 2),
      ] },
    ] }) },
  {
    id: 'histoire',
    name: 'Frise du temps',
    category: 'Histoire',
    description: 'Parchemin, serif et gravure. Pour un exposé d\u2019histoire qui sent le vécu.',
    theme: { name: 'Parchemin', bg: '#efe6d4', text: '#3b2a17', accent: '#8c5a2b', accent2: '#7a1f2b' , fontTitle: 'Georgia', fontBody: 'Times New Roman' },
    build: (t) => ({ title: 'Frise du temps', slides: [
      { background: t.bg, transition: 'fade', elements: [
        anim(shape('rect', 96, 110, 768, 2, t.accent), 'fade', 0),
        anim(shape('rect', 96, 400, 768, 2, t.accent), 'fade', 0),
        anim(text('CHAPITRE PREMIER', 96, 150, 400, 36, t.accent2, 'Georgia', 18, true), 'fade', 1),
        anim(text('1476 — L\u2019invention\nqui change tout', 96, 200, 760, 130, t.text, 'Georgia', 52, true), 'rise', 2),
        anim(text('Exposé d\u2019histoire moderne · Classe de 3e', 96, 350, 560, 40, t.text, 'Georgia', 20, false, .75, true), 'rise', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Trois dates, une révolution', 96, 84, 700, 60, t.text, 'Georgia', 40, true), 'rise', 0),
        anim(shape('rect', 120, 280, 720, 3, t.accent), 'fade', 1),
        anim(shape('ellipse', 144, 268, 26, 26, t.accent2), 'zoom', 1),
        anim(text('1450\nL\u2019atelier de Mayence\nimprime ses premiers livres', 96, 150, 230, 110, t.text, 'Arial', 18, true), 'rise', 1),
        anim(shape('ellipse', 420, 268, 26, 26, t.accent2), 'zoom', 2),
        anim(text('1463\nLes premières\nimprimeries urbaines', 372, 150, 230, 110, t.text, 'Arial', 18, true), 'rise', 2),
        anim(shape('ellipse', 700, 268, 26, 26, t.accent2), 'zoom', 3),
        anim(text('1500\nPlus de 20 millions\nd\u2019ouvrages circulent', 640, 150, 230, 110, t.text, 'Arial', 18, true), 'rise', 3),
        anim(text('En un demi-siècle, le livre passe d\u2019objet rare à bien courant : les idées circulent plus vite que jamais.', 96, 340, 768, 70, t.text, 'Georgia', 21, false, .9, true), 'fade', 4),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('Un personnage : Gutenberg', 96, 84, 700, 60, t.text, 'Georgia', 40, true), 'rise', 0),
        anim(shape('rect', 96, 170, 220, 280, t.accent), 'zoom', 1),
        anim(text('Portrait', 140, 290, 130, 40, t.bg, 'Georgia', 22, true, .9), 'fade', 2),
        anim(text('Orfèvre de Mayence, Johannes Gutenberg met au point vers 1450 la presse à caractères mobiles métalliques : chaque lettre devient réutilisable à l\u2019infini.', 360, 180, 500, 170, t.text, 'Arial', 21, false, .9), 'rise', 2),
        anim(text('« Ce n\u2019est pas l\u2019encre qui a changé le monde, c\u2019est la répétition. »', 360, 368, 500, 70, t.accent2, 'Georgia', 20, false, 1, true), 'rise', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Ce que ça a débloqué', 96, 84, 640, 60, t.text, 'Georgia', 40, true), 'rise', 0),
        anim(text('20 M', 96, 170, 320, 130, t.accent2, 'Georgia', 96, true), 'zoom', 1),
        anim(text('d\u2019ouvrages imprimés\navant l\u2019an 1500', 96, 316, 320, 70, t.text, 'Arial', 20, false, .8), 'rise', 1),
        anim(text('— L\u2019alphabétisation des villes\n— La Réforme qui se diffuse\n— La science qui se publie et se discute', 480, 180, 380, 180, t.text, 'Arial', 21, false, .9), 'rise', 2),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(text('Merci de votre écoute', 96, 190, 700, 80, t.text, 'Georgia', 46, true), 'typewriter', 0),
        anim(shape('rect', 96, 296, 140, 2, t.accent2), 'fade', 1),
        anim(text('Sources : Musée de l\u2019imprimerie · Encyclopédie Universalis · Manuel p. 112-118', 96, 330, 720, 40, t.text, 'Georgia', 18, false, .7, true), 'rise', 2),
      ] },
    ] }) },
  {
    id: 'sciences',
    name: 'Méthode',
    category: 'Sciences',
    description: 'Vert profond, protocole en étapes et graphiques sobres. Pour une démarche qui tient la route.',
    theme: { name: 'Laboratoire', bg: '#f2f7f5', text: '#12332b', accent: '#0f766e', accent2: '#d97706' , fontTitle: 'Verdana', fontBody: 'Arial' },
    build: (t) => ({ title: 'Méthode scientifique', slides: [
      { background: t.bg, transition: 'fade', elements: [
        anim(text('TP — Sciences physiques', 96, 120, 420, 36, t.accent, 'Verdana', 16, true), 'fade', 0),
        anim(text('La densité des liquides\ndépend-elle de la température ?', 96, 176, 780, 150, t.text, 'Verdana', 40, true), 'rise', 1),
        anim(shape('rect', 96, 350, 120, 8, t.accent2), 'zoom', 2),
        anim(text('Hypothèse, protocole, résultats, conclusion.', 96, 392, 560, 40, t.text, 'Verdana', 19, false, .7), 'rise', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Hypothèse', 96, 84, 400, 56, t.text, 'Verdana', 38, true), 'rise', 0),
        anim(shape('rect', 96, 160, 4, 200, t.accent), 'fade', 1),
        anim(text('Nous supposons que la masse volumique de l\u2019eau diminue quand la température augmente : un même volume pèsera donc moins lourd à chaud.', 130, 180, 700, 160, t.text, 'Verdana', 22, false, .9), 'rise', 2),
        anim(text('Prévision vérifiable : le picéometre indiquera une densité plus faible à 80 °C qu\u2019à 10 °C.', 130, 356, 700, 60, t.accent, 'Verdana', 20, true), 'rise', 3),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('Protocole', 96, 84, 500, 56, t.text, 'Verdana', 38, true), 'rise', 0),
        anim(text('Étape 1\nMesurer 200 mL d\u2019eau à 10 °C, peser.', 96, 170, 400, 90, t.text, 'Verdana', 20, false, .9), 'slide', 1),
        anim(text('Étape 2\nChauffer à 40 °C puis 80 °C, peser à chaque fois.', 520, 170, 360, 90, t.text, 'Verdana', 20, false, .9), 'rise', 2),
        anim(text('Étape 3\nRecommencer 3 fois, calculer la moyenne.\nConstantes : volume fixe, balance au centigramme.', 96, 290, 780, 100, t.text, 'Verdana', 20, false, .9), 'fade', 3),
        anim(shape('rect', 96, 410, 768, 2, '#cfe3dc'), 'fade', 4),
        anim(text('Sécurité : gants + lunettes, bec électrique sous surveillance.', 96, 430, 700, 40, t.accent2, 'Verdana', 18, true), 'fade', 4),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Résultats', 96, 84, 500, 56, t.text, 'Verdana', 38, true), 'rise', 0),
        anim(text('Masse de 200 mL (g)', 96, 152, 500, 30, t.text, 'Verdana', 16, false, .6), 'fade', 1),
        anim(text('10 °C → 199,8 g\n40 °C → 197,4 g\n80 °C → 193,9 g', 96, 192, 420, 140, t.text, 'Verdana', 24, false, .92), 'rise', 2),
        anim(text('−0,6 %', 560, 192, 300, 110, t.accent, 'Verdana', 64, true), 'zoom', 2),
        anim(text('de masse pour +70 °C', 560, 312, 300, 40, t.text, 'Verdana', 18, false, .75), 'rise', 3),
        anim(text('L\u2019écart dépasse largement l\u2019incertitude de mesure (±0,05 g).', 96, 380, 768, 44, t.text, 'Verdana', 19, false, .8), 'fade', 4),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(text('Conclusion', 96, 96, 400, 60, t.text, 'Verdana', 40, true), 'rise', 0),
        anim(text('L\u2019hypothèse est validée : la densité de l\u2019eau diminue bien avec la température, car l\u2019agitation thermique augmente la distance moyenne entre molécules.', 96, 180, 768, 130, t.text, 'Verdana', 23, false, .92), 'rise', 1),
        anim(text('Ouverture : que se passe-t-il entre 0 et 4 °C, où le comportement s\u2019inverse ?', 96, 340, 700, 60, t.accent, 'Verdana', 21, true), 'rise', 2),
      ] },
    ] }) },
  {
    id: 'marketing',
    name: 'Campagne',
    category: 'Marketing',
    description: 'Violet éclatant, cibles et KPI assumés. Pour vendre une idée à une direction marketing.',
    theme: { name: 'Éclat', bg: '#3b0764', text: '#fdf4ff', accent: '#f472b6', accent2: '#facc15' , fontTitle: 'Trebuchet MS', fontBody: 'Verdana' },
    build: (t) => ({ title: 'Campagne', slides: [
      { background: t.bg, transition: 'zoom', elements: [
        anim(shape('star', 720, 80, 150, 150, t.accent), 'bounce', 1),
        anim(text('CAMPAGNE Q3', 96, 130, 300, 36, t.accent2, 'Arial', 17, true), 'fade', 0),
        anim(text('Cible 18-25 :\nles toucher où ils sont', 96, 186, 780, 150, t.text, 'Arial', 50, true), 'rise', 1),
        anim(text('Plan média, budget et objectifs de la saison', 96, 366, 560, 44, t.text, 'Arial', 20, false, .75), 'rise', 2),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Qui vise-t-on ?', 96, 84, 460, 60, t.text, 'Arial', 40, true), 'rise', 0),
        anim(shape('rect', 96, 170, 350, 280, t.accent), 'zoom', 1),
        anim(text('Le cœur de cible\n18-25 ans, urbains,\n3 h/jour sur les réseaux,\nsensible aux preuves\net aux avis entre pairs.', 120, 200, 310, 220, '#3b0764', 'Arial', 20, true), 'rise', 2),
        anim(text('— 68 % découvrent via une vidéo courte\n— 41 % achètent après un avis créateur\n— 12 % seulement voient la TV', 500, 190, 370, 200, t.text, 'Arial', 21, false, .92), 'rise', 3),
        anim(text('→ Priorité aux formats courts et aux partenariats créateurs.', 500, 404, 370, 60, t.accent2, 'Arial', 19, true), 'rise', 4),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('Deux canaux, un message', 96, 84, 700, 60, t.text, 'Arial', 40, true), 'rise', 0),
        anim(text('Réseaux sociaux\n— Vidéos créateurs (60 % du budget)\n— Interactions en direct', 96, 180, 380, 180, t.text, 'Arial', 21, false, .9), 'slide', 1),
        anim(shape('rect', 478, 184, 2, 170, t.accent), 'fade', 2),
        anim(text('Événementiel\n— Pop-ups dans 4 villes (40 %)\n— Échantillons et jeux', 530, 180, 340, 180, t.text, 'Arial', 21, false, .9), 'rise', 2),
        anim(text('Même accroche partout : « Essaye, dis-nous. »', 96, 392, 720, 44, t.accent2, 'Arial', 20, true), 'fade', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Objectifs chiffrés', 96, 84, 560, 60, t.text, 'Arial', 40, true), 'rise', 0),
        anim(text('5 M', 96, 170, 240, 120, t.accent, 'Arial', 84, true), 'zoom', 1),
        anim(text('vues cumulées visées', 96, 300, 260, 40, t.text, 'Arial', 18, false, .75), 'rise', 1),
        anim(text('+25 k', 372, 170, 260, 120, t.accent2, 'Arial', 84, true), 'zoom', 2),
        anim(text('nouveaux abonnés', 372, 300, 260, 40, t.text, 'Arial', 18, false, .75), 'rise', 2),
        anim(text('×2,4', 660, 170, 220, 120, t.accent, 'Arial', 76, true), 'zoom', 3),
        anim(text('retour sur investissement attendu', 660, 300, 220, 60, t.text, 'Arial', 18, false, .75), 'rise', 3),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(shape('ellipse', 660, 300, 200, 200, t.accent2), 'float', 0),
        anim(text('Lancer en juin', 96, 190, 560, 90, t.text, 'Arial', 60, true), 'rise', 1),
        anim(text('Validation budget demandée avant le 30 mai.', 96, 306, 520, 44, t.accent2, 'Arial', 21, false, .85), 'rise', 2),
      ] },
    ] }) },
  {
    id: 'portfolio',
    name: 'Portfolio',
    category: 'Portfolio',
    description: 'Noir profond, dorures et grandes images. Pour laisser parler vos réalisations.',
    theme: { name: 'Galerie', bg: '#111113', text: '#f5f5f4', accent: '#d6c7a1', accent2: '#8e95a5' , fontTitle: 'Georgia', fontBody: 'Arial' },
    build: (t) => ({ title: 'Portfolio', slides: [
      { background: t.bg, transition: 'fade', elements: [
        anim(shape('rect', 96, 132, 768, 2, t.accent), 'fade', 0),
        anim(text('CAMILLE DUPONT', 96, 170, 600, 40, t.accent, 'Georgia', 20, true), 'fade', 1),
        anim(text('Design produit,\navec exigence.', 96, 226, 760, 150, t.text, 'Georgia', 54, true), 'rise', 2),
        anim(text('Sélection de projets 2023 — 2025', 96, 400, 500, 40, t.text, 'Georgia', 19, false, .65, true), 'fade', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('À propos', 96, 84, 400, 60, t.text, 'Georgia', 40, true), 'rise', 0),
        anim(shape('rect', 96, 164, 4, 230, t.accent), 'fade', 1),
        anim(text('Sept ans de design produit entre Lyon et Berlin. J\u2019accompagne les équipes de l\u2019idée au produit livré, avec une obsession : la simplicité d\u2019usage.', 130, 180, 640, 150, t.text, 'Georgia', 24, false, .92), 'rise', 2),
        anim(text('Design d\u2019interface · Recherche utilisateur · Design system', 130, 356, 640, 40, t.accent, 'Georgia', 19, false, .8, true), 'fade', 3),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('Projet 01 — Application bancaire', 96, 84, 760, 56, t.text, 'Georgia', 36, true), 'rise', 0),
        anim(shape('rect', 96, 160, 480, 290, t.accent), 'zoom', 1),
        anim(text('Aperçu projet', 240, 290, 200, 40, t.bg, 'Georgia', 20, true, .9), 'fade', 2),
        anim(text('+42 %', 616, 180, 250, 90, t.accent, 'Georgia', 58, true), 'zoom', 2),
        anim(text('d\u2019ouvertures de compte\naprès refonte du parcours', 616, 286, 250, 70, t.text, 'Arial', 17, false, .8), 'rise', 3),
        anim(text('Rôle : direction design · Équipe de 5 · 6 mois', 616, 380, 250, 60, t.text, 'Arial', 16, false, .6), 'fade', 4),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Projet 02 — Refonte e-commerce', 96, 84, 760, 56, t.text, 'Georgia', 36, true), 'rise', 0),
        anim(text('Un catalogue de 12 000 références clarifié :\nnavigation à deux niveaux, recherche unifiée, fiche produit repensée.', 96, 170, 420, 150, t.text, 'Arial', 21, false, .9), 'slide', 1),
        anim(shape('rect', 560, 160, 304, 290, t.accent2), 'zoom', 2),
        anim(text('Aperçu projet', 600, 290, 220, 40, t.bg, 'Georgia', 20, true, .9), 'fade', 3),
        anim(text('Panier moyen +18 % · Abandon −23 %', 96, 350, 420, 44, t.accent, 'Georgia', 19, true, .9), 'rise', 3),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(text('Travaillons ensemble', 96, 200, 700, 80, t.text, 'Georgia', 50, true), 'typewriter', 0),
        anim(shape('rect', 96, 306, 120, 2, t.accent), 'fade', 1),
        anim(text('camille@exemple.fr · camilledupont.design', 96, 338, 600, 40, t.accent, 'Georgia', 20, false, .85), 'rise', 2),
      ] },
    ] }) },
  {
    id: 'personnel',
    name: 'Qui suis-je',
    category: 'Présentation personnelle',
    description: 'Crème, ocre et chaleur. Pour se présenter sans se prendre au sérieux.',
    theme: { name: 'Atelier', bg: '#fffbeb', text: '#292524', accent: '#d97706', accent2: '#0f766e' , fontTitle: 'Georgia', fontBody: 'Verdana' },
    build: (t) => ({ title: 'Qui suis-je', slides: [
      { background: t.bg, transition: 'zoom', elements: [
        anim(shape('ellipse', 700, 90, 170, 170, t.accent2), 'float', 0),
        anim(text('Bonjour !', 96, 170, 400, 90, t.text, 'Trebuchet MS', 64, true), 'bounce', 1),
        anim(text('Je m\u2019appelle Lucas, j\u2019ai 15 ans\net trois passions un peu bizarres.', 96, 290, 620, 100, t.text, 'Trebuchet MS', 24, false, .85), 'rise', 2),
        anim(shape('rect', 96, 410, 90, 6, t.accent), 'fade', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Mon parcours en 3 dates', 96, 84, 700, 60, t.text, 'Trebuchet MS', 40, true), 'rise', 0),
        anim(shape('rect', 120, 300, 720, 4, t.accent), 'fade', 1),
        anim(shape('ellipse', 132, 288, 28, 28, t.accent), 'zoom', 1),
        anim(text('2019\nPremier robot\nen carton', 96, 210, 210, 80, t.text, 'Arial', 19, true), 'rise', 1),
        anim(shape('ellipse', 400, 288, 28, 28, t.accent), 'zoom', 2),
        anim(text('2022\nClub échecs\nde la ville', 364, 210, 210, 80, t.text, 'Arial', 19, true), 'rise', 2),
        anim(shape('ellipse', 668, 288, 28, 28, t.accent2), 'zoom', 3),
        anim(text('2024\nStage dans\nune start-up', 632, 210, 210, 80, t.text, 'Arial', 19, true), 'rise', 3),
        anim(text('Chaque étape m\u2019a appris la même chose : on progresse en fabriquant.', 96, 360, 768, 60, t.text, 'Trebuchet MS', 20, false, .8), 'fade', 4),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('Ce que j\u2019aime (vraiment)', 96, 84, 700, 60, t.text, 'Trebuchet MS', 40, true), 'rise', 0),
        anim(text('Les robots\n— Je construis des petits automates\n— Championnat régional 2024', 96, 180, 380, 150, t.text, 'Arial', 21, false, .9), 'slide', 1),
        anim(shape('rect', 478, 184, 2, 150, t.accent), 'fade', 2),
        anim(text('Les échecs\n— 4e du championnat départemental\n— J\u2019anime l\u2019atelier du mercredi', 530, 180, 350, 150, t.text, 'Arial', 21, false, .9), 'rise', 2),
        anim(text('Le fil rouge : comprendre comment ça marche, puis l\u2019expliquer aux autres.', 96, 372, 768, 60, t.accent, 'Trebuchet MS', 21, true), 'rise', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Mon projet cette année', 96, 84, 700, 60, t.text, 'Trebuchet MS', 40, true), 'rise', 0),
        anim(shape('rect', 96, 170, 768, 130, t.accent2), 'zoom', 1),
        anim(text('Créer un robot qui range la salle de technologie. Objectif : un prototype fonctionnel avant les vacances de février.', 130, 200, 700, 80, '#fffbeb', 'Trebuchet MS', 23, true), 'reveal', 2),
        anim(text('Ce dont j\u2019ai besoin : un budget de 60 € et un binôme motivé. Postulez !', 96, 340, 720, 60, t.text, 'Trebuchet MS', 21, false, .85), 'rise', 3),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(text('Merci !', 96, 180, 400, 100, t.text, 'Trebuchet MS', 72, true), 'bounce', 0),
        anim(text('Des questions ? C\u2019est le moment.', 96, 310, 500, 44, t.text, 'Trebuchet MS', 24, false, .75), 'rise', 1),
        anim(shape('star', 680, 330, 130, 130, t.accent), 'float', 2),
      ] },
    ] }) },
  {
    id: 'expose',
    name: 'Exposé',
    category: 'Projet scolaire',
    description: 'Indigo clair, plan limpide et sources citées. Pour un projet de classe bien noté.',
    theme: { name: 'Cahier', bg: '#eef2ff', text: '#1e1b4b', accent: '#4f46e5', accent2: '#ea580c' , fontTitle: 'Trebuchet MS', fontBody: 'Arial' },
    build: (t) => ({ title: 'Exposé', slides: [
      { background: t.bg, transition: 'fade', elements: [
        anim(shape('rect', 96, 120, 90, 8, t.accent), 'zoom', 0),
        anim(text('Exposé de SVT', 96, 152, 400, 40, t.accent, 'Arial', 18, true), 'fade', 1),
        anim(text('Le recyclage du papier\nfonctionne-t-il vraiment ?', 96, 208, 780, 140, t.text, 'Arial', 46, true), 'rise', 2),
        anim(text('Par Inès et Malo · 3e C · Mars 2025', 96, 372, 560, 40, t.text, 'Arial', 19, false, .7), 'rise', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Notre plan', 96, 84, 400, 60, t.text, 'Arial', 40, true), 'rise', 0),
        anim(text('1.  Le problème : combien de papier gaspillé ?\n2.  L\u2019expérience : fabriquer du papier recyclé\n3.  Les résultats : ce que ça change vraiment\n4.  Notre conclusion et nos sources', 96, 180, 740, 200, t.text, 'Arial', 24, false, .92), 'rise', 1),
        anim(shape('rect', 96, 400, 768, 2, t.accent), 'fade', 2),
      ] },
      { background: t.bg, transition: 'fade', elements: [
        anim(text('Le problème', 96, 84, 400, 60, t.text, 'Arial', 40, true), 'rise', 0),
        anim(text('17 kg', 96, 170, 300, 120, t.accent, 'Arial', 84, true), 'zoom', 1),
        anim(text('de papier par an et par collégien, dont la moitié finit à la poubelle.', 96, 306, 340, 70, t.text, 'Arial', 20, false, .85), 'rise', 2),
        anim(text('— 1 tonne de papier recyclé = 17 arbres épargnés\n— Mais recycler consomme aussi de l\u2019eau et de l\u2019énergie\n— Alors, quel est le vrai bilan ?', 480, 180, 390, 200, t.text, 'Arial', 21, false, .92), 'rise', 3),
      ] },
      { background: t.bg, transition: 'slide-left', elements: [
        anim(text('Notre expérience', 96, 84, 700, 60, t.text, 'Arial', 40, true), 'rise', 0),
        anim(text('Semaine 1\n— Collecte de 2 kg de vieux papiers\n— Mixage, trempage, pressage', 96, 170, 400, 150, t.text, 'Arial', 21, false, .9), 'slide', 1),
        anim(text('Résultat\n— 14 feuilles obtenues\n— Qualité : correcte pour le brouillon\n— Coût en eau : 8 litres', 540, 170, 330, 150, t.text, 'Arial', 21, false, .9), 'rise', 2),
        anim(shape('rect', 96, 348, 768, 2, t.accent), 'fade', 2),
        anim(text('Photos de l\u2019expérience à insérer ici.', 96, 370, 500, 40, t.accent2, 'Arial', 18, true), 'fade', 3),
      ] },
      { background: t.bg, transition: 'zoom', elements: [
        anim(text('Conclusion', 96, 110, 400, 60, t.text, 'Arial', 40, true), 'rise', 0),
        anim(text('Recycler fonctionne, mais le meilleur déchet reste celui qu\u2019on ne produit pas : imprimer moins, réutiliser plus.', 96, 190, 768, 100, t.text, 'Arial', 24, false, .92), 'rise', 1),
        anim(shape('rect', 96, 320, 768, 2, t.accent), 'fade', 2),
        anim(text('Sources : ADEME (ademe.fr) · Livret SVT 3e, chapitre 4 · Interview du gardien, expert en papier du collège', 96, 348, 768, 60, t.text, 'Arial', 17, false, .7), 'fade', 3),
        anim(text('Merci de votre attention !', 96, 428, 500, 44, t.accent, 'Arial', 24, true), 'bounce', 2),
      ] },
    ] }) },
];

let doc = null;
let current = 0;
let selectedId = null;
let selectionIds = [];
let editingTextId = null;
let lastTextClick = { id: null, time: 0, x: 0, y: 0 };
let viewScale = 1;
let history = [];
let historyIndex = -1;
let drag = null;
let pendingImageReplace = null;
let presentIndex = 0;
let clipboard = null;
let pasteCount = 0;
let userZoom = null;
let contextTargetId = null;

const SWATCHES = ['#ffffff', '#f1eaff', '#1d1130', '#0f0a1a', '#8b5cf6', '#6366f1', '#3b82f6', '#10b981', '#f59e0b', '#f43f5e', '#ec4899', '#000000'];
let idCounter = 0;

const $ = (selector) => document.querySelector(selector);

function uid() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  idCounter += 1;
  return 'id-' + Date.now() + '-' + idCounter;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function defaultDoc() {
  return {
    title: 'Présentation sans titre',
    slides: [
      {
        id: uid(),
        background: '#ffffff',
        transition: 'none',
        elements: [
          { id: uid(), type: 'rect', x: 96, y: 96, w: 96, h: 10, rotation: 0, opacity: 1, fill: '#8b5cf6', stroke: '#3b2a63', strokeWidth: 0, borderRadius: 5 },
          { id: uid(), type: 'text', x: 96, y: 150, w: 760, h: 100, rotation: 0, opacity: 1, text: 'Votre présentation', fontFamily: 'Georgia', fontSize: 64, color: '#1d1130', bold: true, italic: false, underline: false, align: 'left' },
          { id: uid(), type: 'text', x: 96, y: 268, w: 640, h: 60, rotation: 0, opacity: 1, text: 'Double-cliquez pour modifier ce texte.\nInsérez des formes et des images depuis la barre du haut.', fontFamily: 'Arial', fontSize: 20, color: '#6b5f85', bold: false, italic: false, underline: false, align: 'left' },
        ],
      },
      {
        id: uid(),
        background: '#1d1130',
        transition: 'fade',
        elements: [
          { id: uid(), type: 'star', x: 96, y: 96, w: 120, h: 120, rotation: 0, opacity: 1, fill: '#f59e0b', stroke: '', strokeWidth: 0 },
          { id: uid(), type: 'text', x: 96, y: 240, w: 700, h: 70, rotation: 0, opacity: 1, text: 'Deuxième diapositive', fontFamily: 'Arial', fontSize: 44, color: '#ffffff', bold: true, italic: false, underline: false, align: 'left' },
          { id: uid(), type: 'ellipse', x: 700, y: 330, w: 160, h: 160, rotation: 0, opacity: .9, fill: '#8b5cf6', stroke: '', strokeWidth: 0 },
        ],
      },
    ],
  };
}

function currentSlide() {
  return doc.slides[current];
}

function findElement(id) {
  return currentSlide().elements.find((el) => el.id === id) || null;
}

function saveDoc() {
  scheduleFlush(500);
}

function snapshot() {
  return JSON.stringify(doc.slides);
}

function commit() {
  history = history.slice(0, historyIndex + 1);
  history.push(snapshot());
  historyIndex = history.length - 1;
  if (history.length > 100) {
    history.shift();
    historyIndex -= 1;
  }
  let historyBytes = 0;
  for (const snap of history) historyBytes += snap.length;
  while (historyBytes > 6000000 && history.length > 2) {
    historyBytes -= history[0].length;
    history.shift();
    historyIndex -= 1;
  }
  saveDoc();
  persistProject();
  scheduleRecovery();
  updateUndoButtons();
}

function restore(index) {
  doc.slides = JSON.parse(history[index]);
  historyIndex = index;
  current = clamp(current, 0, doc.slides.length - 1);
  selectedId = null;
  selectionIds = [];
  editingTextId = null;
  renderAll();
  saveDoc();
}

function undo() {
  if (historyIndex > 0) restore(historyIndex - 1);
}

function redo() {
  if (historyIndex < history.length - 1) restore(historyIndex + 1);
}

function updateUndoButtons() {
  $('#btn-undo').disabled = historyIndex <= 0;
  $('#btn-redo').disabled = historyIndex >= history.length - 1;
}

function renderElement(el, options) {
  const div = document.createElement('div');
  div.className = 'el' + (options.selected ? ' selected' : '');
  div.dataset.id = el.id;
  div.style.left = el.x + 'px';
  div.style.top = el.y + 'px';
  div.style.width = el.w + 'px';
  div.style.height = el.h + 'px';
  div.style.opacity = el.opacity;
  if (el.rotation) div.style.transform = 'rotate(' + el.rotation + 'deg)';
  if (el.shadow) div.style.filter = 'drop-shadow(0 10px 18px rgba(12, 6, 24, .35))';
  if (el.locked) div.classList.add('locked');

  if (el.type === 'text') {
    const text = document.createElement('div');
    text.className = 'el-text';
    text.textContent = el.text;
    text.style.fontFamily = el.fontFamily;
    text.style.fontSize = el.fontSize + 'px';
    text.style.color = el.color;
    text.style.fontWeight = el.bold ? '700' : '400';
    text.style.fontStyle = el.italic ? 'italic' : 'normal';
    text.style.textDecoration = el.underline ? 'underline' : 'none';
    text.style.textAlign = el.align;
    text.style.lineHeight = el.lineHeight || 1.25;
    text.style.letterSpacing = (el.letterSpacing || 0) + 'px';
    div.appendChild(text);
    text.addEventListener('blur', () => finishTextEdit(div, el.id));
    text.addEventListener('keydown', (event) => {
      if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Escape') {
        event.preventDefault();
        text.blur();
      }
    });
  } else if (SHAPE_TYPES.has(el.type)) {
    div.appendChild(buildShapeSvg(el));
  } else if (STROKE_SHAPES.has(el.type)) {
    div.appendChild(buildShapeSvg(el));
  } else if (el.type === 'table') {
    div.appendChild(buildTableDom(el));
  } else if (el.type === 'chart') {
    div.appendChild(buildChartSvg(el));
  } else if (el.type === 'image') {
    if (el.borderRadius) {
      div.style.overflow = 'hidden';
      div.style.borderRadius = el.borderRadius + 'px';
    }
    const img = document.createElement('img');
    img.src = el.src;
    img.style.objectFit = el.fit || 'cover';
    img.draggable = false;
    div.appendChild(img);
  }

  if (options.selected && options.solo !== false) {
    for (const dir of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
      const handle = document.createElement('div');
      handle.className = 'handle ' + dir;
      handle.dataset.dir = dir;
      div.appendChild(handle);
    }
  }
  return div;
}

function buildShapeSvg(el) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  svg.setAttribute('viewBox', '0 0 ' + Math.max(el.w, 1) + ' ' + Math.max(el.h, 1));

  const stroke = el.strokeWidth > 0 && el.stroke ? el.stroke : 'none';
  const halfStroke = el.strokeWidth > 0 ? el.strokeWidth / 2 : 0;
  let shape;
  if (el.type === 'rect') {
    shape = document.createElementNS(NS, 'rect');
    shape.setAttribute('x', halfStroke);
    shape.setAttribute('y', halfStroke);
    shape.setAttribute('width', Math.max(el.w - el.strokeWidth, 1));
    shape.setAttribute('height', Math.max(el.h - el.strokeWidth, 1));
    shape.setAttribute('rx', clamp(el.borderRadius || 0, 0, Math.min(el.w, el.h) / 2));
  } else if (el.type === 'ellipse') {
    shape = document.createElementNS(NS, 'ellipse');
    shape.setAttribute('cx', el.w / 2);
    shape.setAttribute('cy', el.h / 2);
    shape.setAttribute('rx', Math.max(el.w / 2 - halfStroke, 1));
    shape.setAttribute('ry', Math.max(el.h / 2 - halfStroke, 1));
  } else if (el.type === 'triangle') {
    shape = document.createElementNS(NS, 'polygon');
    shape.setAttribute('points', el.w / 2 + ',' + halfStroke + ' ' + (el.w - halfStroke) + ',' + (el.h - halfStroke) + ' ' + halfStroke + ',' + (el.h - halfStroke));
  } else if (el.type === 'diamond') {
    shape = document.createElementNS(NS, 'polygon');
    shape.setAttribute('points', el.w / 2 + ',' + halfStroke + ' ' + (el.w - halfStroke) + ',' + el.h / 2 + ' ' + el.w / 2 + ',' + (el.h - halfStroke) + ' ' + halfStroke + ',' + el.h / 2);
  } else if (el.type === 'arrow') {
    shape = document.createElementNS(NS, 'polygon');
    const shaftTop = el.h * 0.36;
    const shaftBottom = el.h * 0.64;
    const headTop = el.h * 0.14;
    const headBottom = el.h * 0.86;
    const neck = el.w * 0.68;
    shape.setAttribute('points', '0,' + shaftTop + ' ' + neck + ',' + shaftTop + ' ' + neck + ',' + headTop + ' ' + (el.w - halfStroke) + ',' + el.h / 2 + ' ' + neck + ',' + headBottom + ' ' + neck + ',' + shaftBottom + ' 0,' + shaftBottom);
  } else if (el.type === 'line') {
    const line = document.createElementNS(NS, 'line');
    line.setAttribute('x1', 0);
    line.setAttribute('y1', el.h / 2);
    line.setAttribute('x2', el.w);
    line.setAttribute('y2', el.h / 2);
    line.setAttribute('stroke', el.stroke || el.fill || '#1d1130');
    line.setAttribute('stroke-width', Math.max(el.strokeWidth || 4, 1));
    line.setAttribute('stroke-linecap', 'round');
    svg.appendChild(line);
    return svg;
  } else {
    shape = document.createElementNS(NS, 'polygon');
    shape.setAttribute('points', starPoints(el.w, el.h));
  }
  shape.setAttribute('fill', el.fill || 'none');
  shape.setAttribute('stroke', stroke);
  shape.setAttribute('stroke-width', stroke === 'none' ? 0 : el.strokeWidth);
  svg.appendChild(shape);
  return svg;
}

function buildTableDom(el) {
  const table = document.createElement('div');
  table.style.display = 'grid';
  table.style.gridTemplateColumns = 'repeat(' + el.cols + ', 1fr)';
  table.style.gridTemplateRows = 'repeat(' + el.rows + ', 1fr)';
  table.style.width = '100%';
  table.style.height = '100%';
  table.style.fontFamily = el.fontFamily;
  table.style.fontSize = el.fontSize + 'px';
  table.style.color = el.color;
  const data = Array.isArray(el.data) ? el.data : [];
  for (let i = 0; i < el.rows * el.cols; i += 1) {
    const cell = document.createElement('div');
    cell.textContent = data[i] || '';
    cell.style.display = 'flex';
    cell.style.alignItems = 'center';
    cell.style.justifyContent = 'center';
    cell.style.border = '1px solid ' + (el.borderColor || '#c9c2d8');
    cell.style.padding = '4px 6px';
    cell.style.textAlign = 'center';
    cell.style.overflow = 'hidden';
    if (i < el.cols) {
      cell.style.fontWeight = '700';
      if (el.headerFill) cell.style.background = el.headerFill;
    }
    table.appendChild(cell);
  }
  return table;
}

function buildChartSvg(el) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  svg.setAttribute('viewBox', '0 0 ' + Math.max(el.w, 1) + ' ' + Math.max(el.h, 1));
  const data = (Array.isArray(el.data) ? el.data : []).filter((d) => Array.isArray(d));
  if (!data.length) return svg;
  const max = Math.max.apply(null, data.map((d) => Math.abs(Number(d[1]) || 0)).concat([1]));
  const pad = el.fontSize + 16;
  const plotH = Math.max(el.h - pad - 26, 10);
  const baseY = plotH + 4;
  const step = (el.w - 60) / data.length;
  const barW = Math.min(step * 0.55, 90);
  const axis = document.createElementNS(NS, 'line');
  axis.setAttribute('x1', 30);
  axis.setAttribute('y1', baseY);
  axis.setAttribute('x2', el.w - 20);
  axis.setAttribute('y2', baseY);
  axis.setAttribute('stroke', 'rgba(128, 120, 148, .55)');
  axis.setAttribute('stroke-width', 1);
  svg.appendChild(axis);
  data.forEach((d, i) => {
    const value = Number(d[1]) || 0;
    const barH = Math.max(2, (Math.abs(value) / max) * plotH);
    const x = 40 + i * step + (step - barW) / 2;
    const rect = document.createElementNS(NS, 'rect');
    rect.setAttribute('x', x);
    rect.setAttribute('y', baseY - barH);
    rect.setAttribute('width', barW);
    rect.setAttribute('height', barH);
    rect.setAttribute('rx', Math.min(6, barW / 4));
    rect.setAttribute('fill', el.color);
    svg.appendChild(rect);
    const label = document.createElementNS(NS, 'text');
    label.setAttribute('x', 40 + i * step + step / 2);
    label.setAttribute('y', baseY + el.fontSize + 6);
    label.setAttribute('text-anchor', 'middle');
    label.setAttribute('font-size', el.fontSize);
    label.setAttribute('font-family', el.fontFamily);
    label.setAttribute('fill', el.color);
    label.setAttribute('fill-opacity', '.72');
    label.textContent = String(d[0] || '');
    svg.appendChild(label);
  });
  return svg;
}

function starPoints(w, h) {
  const points = [];
  const cx = w / 2;
  const cy = h / 2;
  const outer = 0.48;
  const inner = 0.2;
  for (let i = 0; i < 10; i += 1) {
    const angle = -Math.PI / 2 + i * (Math.PI / 5);
    const radius = i % 2 === 0 ? outer : inner;
    points.push((cx + radius * w * Math.cos(angle)).toFixed(2) + ',' + (cy + radius * h * Math.sin(angle)).toFixed(2));
  }
  return points.join(' ');
}

let typewriterTimers = [];
let typewriterDelays = [];

function clearTypewriters() {
  typewriterTimers.forEach((timer) => window.clearInterval(timer));
  typewriterDelays.forEach((timer) => window.clearTimeout(timer));
  typewriterTimers = [];
  typewriterDelays = [];
}

function runTypewriter(node, el) {
  const textNode = node.querySelector('.el-text');
  if (!textNode) return;
  const full = String(el.text);
  const step = clamp(2200 / Math.max(full.length, 1), 14, 60);
  let shown = 0;
  const timer = window.setInterval(() => {
    shown += 1;
    textNode.textContent = full.slice(0, shown);
    if (shown >= full.length) window.clearInterval(timer);
  }, step);
  typewriterTimers.push(timer);
}

function renderSlideInto(container, slide, interactive, animate) {
  container.innerHTML = '';
  container.style.background = slide.background;
  for (const el of slide.elements) {
    const node = renderElement(el, {
      interactive,
      selected: interactive && selectionIds.includes(el.id),
      solo: interactive && selectionIds.length <= 1,
    });
    if (animate && el.anim && el.anim !== 'none') {
      if (el.anim === 'typewriter') {
        const delay = window.setTimeout(() => runTypewriter(node, el), (el.animOrder || 0) * 350);
        typewriterDelays.push(delay);
      } else {
        node.classList.add('anim-' + el.anim);
        node.style.animationDelay = (el.animOrder || 0) * 0.35 + 's';
      }
    }
    container.appendChild(node);
  }
}

function renderSlide() {
  renderSlideInto($('#slide'), currentSlide(), true);
  appendSnapGuides();
  if (!currentSlide().elements.length) {
    const hint = document.createElement('div');
    hint.className = 'slide-empty-hint';
    hint.textContent = 'Diapositive vide — double-cliquez pour ajouter du texte, ou utilisez la barre Insérer ci-dessus';
    $('#slide').appendChild(hint);
  }
}

let thumbsRefreshTimer = 0;
function scheduleRenderThumbs() {
  /* Rafraîchit les miniatures après une modification d'élément, sans re-rendu
   * à chaque événement (débounce 250 ms) pour rester fluide pendant les glissements. */
  if (thumbsRefreshTimer) return;
  thumbsRefreshTimer = window.setTimeout(() => {
    thumbsRefreshTimer = 0;
    if (typeof renderThumbs === 'function') renderThumbs();
  }, 250);
}

function renderThumbs() {
  const holder = $('#thumbs');
  holder.innerHTML = '';
  const scale = THUMB_W / SLIDE_W;
  doc.slides.forEach((slide, index) => {
    const thumb = document.createElement('div');
    thumb.className = 'thumb' + (index === current ? ' active' : '');
    thumb.dataset.index = String(index);
    thumb.draggable = true;

    const canvas = document.createElement('div');
    canvas.className = 'thumb-canvas';
    const inner = document.createElement('div');
    inner.className = 'thumb-inner';
    inner.style.transform = 'scale(' + scale + ')';
    renderSlideInto(inner, slide, false);
    canvas.appendChild(inner);
    thumb.appendChild(canvas);

    const label = document.createElement('span');
    label.className = 'thumb-index';
    label.textContent = String(index + 1);
    thumb.appendChild(label);

    const bar = document.createElement('div');
    bar.className = 'thumb-bar';
    const dup = document.createElement('button');
    dup.innerHTML = svgIcon('copy');
    dup.title = 'Dupliquer';
    dup.addEventListener('pointerdown', (event) => event.stopPropagation());
    dup.addEventListener('click', (event) => {
      event.stopPropagation();
      duplicateSlide(index);
    });
    const del = document.createElement('button');
    del.innerHTML = svgIcon('x');
    del.title = 'Supprimer';
    del.addEventListener('pointerdown', (event) => event.stopPropagation());
    del.addEventListener('click', (event) => {
      event.stopPropagation();
      deleteSlide(index);
    });
    bar.appendChild(dup);
    bar.appendChild(del);
    thumb.appendChild(bar);

    thumb.addEventListener('click', () => goToSlide(index));
    thumb.addEventListener('dragstart', (event) => {
      event.dataTransfer.setData('text/plain', String(index));
    });
    thumb.addEventListener('dragover', (event) => event.preventDefault());
    thumb.addEventListener('drop', (event) => {
      event.preventDefault();
      const from = Number(event.dataTransfer.getData('text/plain'));
      if (!Number.isNaN(from) && from !== index) moveSlide(from, index);
    });

    holder.appendChild(thumb);
  });
}

function goToSlide(index) {
  current = clamp(index, 0, doc.slides.length - 1);
  selectedId = null;
  selectionIds = [];
  editingTextId = null;
  renderSlide();
  renderThumbs();
  renderProps();
}

function addSlide() {
  doc.slides.splice(current + 1, 0, { id: uid(), background: '#ffffff', transition: 'none', elements: [] });
  commit();
  goToSlide(current + 1);
}

function duplicateSlide(index) {
  const copy = deepClone(doc.slides[index]);
  copy.id = uid();
  copy.elements.forEach((el) => { el.id = uid(); });
  doc.slides.splice(index + 1, 0, copy);
  commit();
  goToSlide(index + 1);
}

function deleteSlide(index) {
  if (doc.slides.length <= 1) {
    toast('Impossible de supprimer la dernière diapositive.');
    return;
  }
  doc.slides.splice(index, 1);
  commit();
  goToSlide(Math.min(index, doc.slides.length - 1));
}

function moveSlide(from, to) {
  const [slide] = doc.slides.splice(from, 1);
  doc.slides.splice(to, 0, slide);
  commit();
  goToSlide(to);
}

function addElement(type, extra) {
  if (!ELEMENT_DEFAULTS[type]) return;
  if (type === 'image' && !(extra && extra.src)) return;
  const el = Object.assign(ELEMENT_DEFAULTS[type](), extra || {});
  el.type = type;
  el.id = uid();
  const jitter = extra && typeof extra.x === 'number' ? 0 : (currentSlide().elements.length % 5) * 16;
  el.x = clamp(el.x + jitter, 0, SLIDE_W - MIN_SIZE);
  el.y = clamp(el.y + jitter, 0, SLIDE_H - MIN_SIZE);
  currentSlide().elements.push(el);
  selectedId = el.id;
  selectionIds = [el.id];
  commit();
  renderSlide();
  renderProps();
  renderThumbs();
}

function duplicateSelected() {
  const targets = selectionElements();
  if (!targets.length) return;
  const newIds = targets.map((el) => cloneElement(el, 24, 24).id);
  selectedId = newIds[newIds.length - 1];
  selectionIds = newIds;
  commit();
  renderSlide();
  renderProps();
  renderThumbs();
}

function deleteSelected() {
  const targets = selectionElements();
  if (!targets.length) return;
  const elements = currentSlide().elements;
  targets.forEach((el) => {
    const index = elements.indexOf(el);
    if (index >= 0) elements.splice(index, 1);
  });
  selectedId = null;
  selectionIds = [];
  selectionIds = [];
  commit();
  renderSlide();
  renderProps();
  renderThumbs();
}

function patchElement(id, patch, options) {
  const el = findElement(id);
  if (!el) return;
  Object.assign(el, patch);
  saveDoc();
  renderSlide();
  scheduleRenderThumbs();
  if (!options || !options.skipProps) renderProps();
  if (options && options.commit) commit();
}

function reorderElement(id, offset) {
  const elements = currentSlide().elements;
  const index = elements.findIndex((el) => el.id === id);
  if (index < 0) return;
  const target = clamp(index + offset, 0, elements.length - 1);
  if (target === index) return;
  const [el] = elements.splice(index, 1);
  elements.splice(target, 0, el);
  commit();
  renderSlide();
}

function centerElement(el, axis) {
  if (axis === 'h') patchElement(el.id, { x: Math.round((SLIDE_W - el.w) / 2) }, { commit: true });
  else patchElement(el.id, { y: Math.round((SLIDE_H - el.h) / 2) }, { commit: true });
}

function cloneElement(el, dx, dy) {
  const copy = deepClone(el);
  copy.id = uid();
  copy.x += dx;
  copy.y += dy;
  currentSlide().elements.push(copy);
  return copy;
}

function copySelected() {
  const targets = selectionElements();
  if (!targets.length) return;
  clipboard = deepClone(targets);
  pasteCount = 0;
}

function selectionElements() {
  const ids = selectionIds.length ? selectionIds : (selectedId ? [selectedId] : []);
  return currentSlide().elements.filter((el) => ids.includes(el.id) && !el.locked);
}

function cutSelected() {
  if (!findElement(selectedId)) return;
  copySelected();
  deleteSelected();
}

function pasteClipboard() {
  if (!clipboard) return;
  pasteCount += 1;
  const copies = (Array.isArray(clipboard) ? clipboard : [clipboard]).map((source) => {
    const copy = deepClone(source);
    copy.id = uid();
    copy.x = clamp(copy.x + 24 * pasteCount, -copy.w + MIN_SIZE, SLIDE_W - MIN_SIZE);
    copy.y = clamp(copy.y + 24 * pasteCount, -copy.h + MIN_SIZE, SLIDE_H - MIN_SIZE);
    return copy;
  });
  currentSlide().elements.push.apply(currentSlide().elements, copies);
  selectionIds = copies.map((copy) => copy.id);
  selectedId = selectionIds[selectionIds.length - 1] || null;
  commit();
  renderSlide();
  renderProps();
}

function select(id, additive) {
  if (additive && id) {
    const index = selectionIds.indexOf(id);
    if (index >= 0) selectionIds.splice(index, 1);
    else selectionIds.push(id);
    selectedId = selectionIds[selectionIds.length - 1] || null;
  } else {
    selectedId = id;
    if (id) {
      const el = findElement(id);
      const gid = el && el.groupId;
      selectionIds = gid
        ? currentSlide().elements.filter((e) => e.groupId === gid).map((e) => e.id)
        : [id];
    } else {
      selectionIds = [];
    }
  }
  renderSlide();
  renderProps();
}

function alignSelection(mode) {
  const els = selectionElements();
  if (els.length < 2) return false;
  const minX = Math.min(...els.map((el) => el.x));
  const minY = Math.min(...els.map((el) => el.y));
  const maxX = Math.max(...els.map((el) => el.x + el.w));
  const maxY = Math.max(...els.map((el) => el.y + el.h));
  els.forEach((el) => {
    if (mode === 'left') el.x = minX;
    else if (mode === 'right') el.x = maxX - el.w;
    else if (mode === 'hcenter') el.x = (minX + maxX) / 2 - el.w / 2;
    else if (mode === 'top') el.y = minY;
    else if (mode === 'bottom') el.y = maxY - el.h;
    else if (mode === 'vcenter') el.y = (minY + maxY) / 2 - el.h / 2;
  });
  commit();
  renderSlide();
  renderThumbs();
  renderProps();
  return true;
}

function distributeSelection(axis) {
  const els = selectionElements();
  if (els.length < 3) return false;
  const sorted = els.slice().sort((a, b) => axis === 'h' ? a.x - b.x : a.y - b.y);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const start = axis === 'h' ? first.x : first.y;
  const end = axis === 'h' ? last.x + last.w : last.y + last.h;
  const totalSize = sorted.reduce((sum, el) => sum + (axis === 'h' ? el.w : el.h), 0);
  const gap = (end - start - totalSize) / (sorted.length - 1);
  let cursor = start;
  sorted.forEach((el) => {
    if (axis === 'h') { el.x = cursor; cursor += el.w + gap; }
    else { el.y = cursor; cursor += el.h + gap; }
  });
  commit();
  renderSlide();
  renderThumbs();
  renderProps();
  return true;
}

function selectAllElements() {
  selectionIds = currentSlide().elements.filter((el) => !el.locked).map((el) => el.id);
  selectedId = selectionIds[selectionIds.length - 1] || null;
  renderSlide();
  renderProps();
}

function groupSelected() {
  const targets = selectionElements();
  if (targets.length < 2) {
    toast('Sélectionnez au moins deux éléments (Ctrl+clic ou Ctrl+A) pour les grouper.');
    return;
  }
  const gid = uid();
  targets.forEach((el) => { el.groupId = gid; });
  commit();
  renderSlide();
  toast('Éléments groupés — ils se déplacent ensemble.');
}

function ungroupSelected() {
  let changed = false;
  selectionElements().forEach((el) => {
    if (el.groupId) { delete el.groupId; changed = true; }
  });
  if (!changed) return;
  commit();
  renderSlide();
  toast('Groupe séparé.');
}

function lockSelected() {
  const targets = selectionElements();
  if (!targets.length) return;
  targets.forEach((el) => { el.locked = true; });
  selectedId = null;
  selectionIds = [];
  selectionIds = [];
  commit();
  renderSlide();
  renderProps();
  toast('Verrouillé — Modifier → Déverrouiller tout pour libérer.');
}

function unlockAllElements() {
  let changed = false;
  currentSlide().elements.forEach((el) => {
    if (el.locked) { delete el.locked; changed = true; }
  });
  if (!changed) return;
  commit();
  renderSlide();
  renderProps();
  toast('Éléments déverrouillés.');
}

let styleClipboard = null;

function copyStyle() {
  const el = findElement(selectedId);
  if (!el) { toast('Sélectionnez un élément.'); return; }
  styleClipboard = {};
  ['fontFamily', 'fontSize', 'color', 'bold', 'italic', 'underline', 'align', 'lineHeight', 'letterSpacing', 'fill', 'stroke', 'strokeWidth', 'borderRadius', 'opacity', 'shadow', 'anim', 'animOrder'].forEach((key) => {
    if (el[key] !== undefined) styleClipboard[key] = el[key];
  });
  toast('Style copié — sélectionnez un élément et collez-le.');
}

function pasteStyle() {
  const el = findElement(selectedId);
  if (!el) { toast('Sélectionnez un élément.'); return; }
  if (!styleClipboard) { toast('Copiez d’abord un style (Ctrl+Maj+C).'); return; }
  const patch = {};
  Object.keys(styleClipboard).forEach((key) => { patch[key] = styleClipboard[key]; });
  if (SHAPE_TYPES.has(el.type) || STROKE_SHAPES.has(el.type)) {
    if (patch.color) { patch.fill = patch.color; delete patch.color; }
    delete patch.fontFamily; delete patch.fontSize; delete patch.bold; delete patch.italic;
    delete patch.underline; delete patch.align; delete patch.lineHeight; delete patch.letterSpacing;
  } else if (el.type === 'text') {
    if (patch.fill) { patch.color = patch.fill; delete patch.fill; }
    delete patch.stroke; delete patch.strokeWidth;
  }
  patchElement(el.id, patch, { commit: true });
  toast('Style appliqué.');
}

function startDrag(el, event, mode, dir) {
  const ids = mode === 'move' && selectionIds.includes(el.id) ? selectionIds.slice() : [el.id];
  const origs = {};
  ids.forEach((id) => {
    const target = findElement(id);
    if (target && !target.locked) origs[id] = { x: target.x, y: target.y, w: target.w, h: target.h };
  });
  drag = {
    mode,
    dir,
    id: el.id,
    startX: event.clientX,
    startY: event.clientY,
    orig: { x: el.x, y: el.y, w: el.w, h: el.h },
    origs,
  };
}

function applyDrag(event) {
  if (!drag) return;
  const el = findElement(drag.id);
  if (!el) return;
  const dx = (event.clientX - drag.startX) / viewScale;
  const dy = (event.clientY - drag.startY) / viewScale;
  const o = drag.orig;
  if (drag.mode === 'move') {
    const entries = Object.keys(drag.origs || {}).length ? Object.entries(drag.origs) : [[el.id, o]];
    entries.forEach(([id, orig]) => {
      const target = findElement(id);
      if (!target) return;
      target.x = clamp(Math.round(orig.x + dx), -target.w + MIN_SIZE, SLIDE_W - MIN_SIZE);
      target.y = clamp(Math.round(orig.y + dy), -target.h + MIN_SIZE, SLIDE_H - MIN_SIZE);
      if (id === el.id) snapMove(target);
      const node = $('#slide').querySelector('[data-id="' + id + '"]');
      if (node) {
        node.style.left = target.x + 'px';
        node.style.top = target.y + 'px';
      }
    });
    return;
  }
  if (drag.mode === 'resize') {
    let { x, y, w, h } = o;
    if (drag.dir.includes('e')) w = o.w + dx;
    if (drag.dir.includes('s')) h = o.h + dy;
    if (drag.dir.includes('w')) { w = o.w - dx; x = o.x + dx; }
    if (drag.dir.includes('n')) { h = o.h - dy; y = o.y + dy; }
    if (w < MIN_SIZE) { if (drag.dir.includes('w')) x = o.x + o.w - MIN_SIZE; w = MIN_SIZE; }
    if (h < MIN_SIZE) { if (drag.dir.includes('n')) y = o.y + o.h - MIN_SIZE; h = MIN_SIZE; }
    el.x = Math.round(x);
    el.y = Math.round(y);
    el.w = Math.round(w);
    el.h = Math.round(h);
  }
  const node = $('#slide').querySelector('[data-id="' + el.id + '"]');
  if (node) {
    node.style.left = el.x + 'px';
    node.style.top = el.y + 'px';
    node.style.width = el.w + 'px';
    node.style.height = el.h + 'px';
    if (SHAPE_TYPES.has(el.type)) {
      node.replaceChild(buildShapeSvg(el), node.querySelector('svg'));
    }
  }
}

function endDrag() {
  if (!drag) return;
  drag = null;
  showGuides(null, null);
  commit();
  renderSlide();
  renderProps();
}

const SNAP_THRESHOLD = 7;

function appendSnapGuides() {
  const slide = $('#slide');
  if (!slide || $('#snap-guide-v')) return;
  const v = document.createElement('div');
  v.id = 'snap-guide-v';
  v.className = 'snap-guide v';
  const h = document.createElement('div');
  h.id = 'snap-guide-h';
  h.className = 'snap-guide h';
  slide.appendChild(v);
  slide.appendChild(h);
}

function showGuides(x, y) {
  const v = $('#snap-guide-v');
  const h = $('#snap-guide-h');
  if (v) { v.style.display = x === null ? 'none' : 'block'; if (x !== null) v.style.left = x + 'px'; }
  if (h) { h.style.display = y === null ? 'none' : 'block'; if (y !== null) h.style.top = y + 'px'; }
}

function closestPair(candidates, targets) {
  let best = { d: Infinity, c: 0, t: 0 };
  candidates.forEach((c) => targets.forEach((t) => {
    const d = Math.abs(c - t);
    if (d < best.d) best = { d, c, t };
  }));
  return best;
}

function snapMove(el) {
  const xs = [0, SLIDE_W / 2, SLIDE_W];
  const ys = [0, SLIDE_H / 2, SLIDE_H];
  currentSlide().elements.forEach((other) => {
    if (other.id === el.id) return;
    xs.push(other.x, other.x + other.w / 2, other.x + other.w);
    ys.push(other.y, other.y + other.h / 2, other.y + other.h);
  });
  const v = closestPair([el.x, el.x + el.w / 2, el.x + el.w], xs);
  const h = closestPair([el.y, el.y + el.h / 2, el.y + el.h], ys);
  let snapX = null;
  let snapY = null;
  if (v.d <= SNAP_THRESHOLD) { el.x = Math.round(el.x + (v.t - v.c)); snapX = v.t; }
  if (h.d <= SNAP_THRESHOLD) { el.y = Math.round(el.y + (h.t - h.c)); snapY = h.t; }
  showGuides(snapX, snapY);
}

function startTextEdit(node, id) {
  editingTextId = id;
  const el = findElement(id);
  if (!el) return;
  node.contentEditable = 'true';
  node.classList.add('editing');
  node.focus();
  const range = document.createRange();
  range.selectNodeContents(node);
  range.collapse(false);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function finishTextEdit(node, id) {
  if (editingTextId !== id) return;
  const el = findElement(id);
  editingTextId = null;
  node.contentEditable = 'false';
  node.classList.remove('editing');
  if (el) {
    const text = node.innerText.replace(/\n+$/, '');
    if (text !== el.text) {
      patchElement(id, { text }, { skipProps: true, commit: true });
      return;
    }
  }
  saveDoc();
}

function onSlidePointerDown(event) {
  if (event.button !== 0) return;
  const handle = event.target.closest('.handle');
  if (handle) {
    const elDiv = handle.closest('.el');
    const el = findElement(elDiv.dataset.id);
    select(el.id);
    startDrag(el, event, 'resize', handle.dataset.dir);
    return;
  }
  const elDiv = event.target.closest('.el');
  if (elDiv) {
    const id = elDiv.dataset.id;
    if (editingTextId === id) return;
    let el = findElement(id);
    if (!el) return;
    if (el.type === 'text') {
      const now = Date.now();
      const dist = Math.hypot(event.clientX - lastTextClick.x, event.clientY - lastTextClick.y);
      if (lastTextClick.id === id && now - lastTextClick.time < 400 && dist < 5) {
        lastTextClick = { id: null, time: 0, x: 0, y: 0 };
        startTextEdit(elDiv.querySelector('.el-text'), el.id);
        return;
      }
      lastTextClick = { id, time: now, x: event.clientX, y: event.clientY };
    }
    if (event.altKey) {
      el = findElement(cloneElement(el, 0, 0).id);
      selectedId = el.id;
      selectionIds = [el.id];
      renderSlide();
      renderProps();
    } else if (event.ctrlKey || event.metaKey) {
      const wasSelected = selectionIds.includes(id);
      select(id, true);
      if (!wasSelected) startDrag(el, event, 'move');
      return;
    } else {
      select(id);
    }
    startDrag(el, event, 'move');
    return;
  }
  select(null);
}

function fitCanvas() {
  const editor = $('#editor');
  const wrap = $('#canvas-wrap');
  const availableWidth = editor.clientWidth - 48;
  const availableHeight = editor.clientHeight - 48;
  viewScale = Math.min(1, availableWidth / SLIDE_W, availableHeight / SLIDE_H);
  viewScale = Math.max(viewScale, 0.1);
  if (userZoom) viewScale = clamp(userZoom, 0.2, 3);
  $('#slide').style.transform = 'scale(' + viewScale + ')';
  wrap.style.width = SLIDE_W * viewScale + 'px';
  wrap.style.height = SLIDE_H * viewScale + 'px';
  const label = $('#zoom-label');
  if (label) label.textContent = userZoom ? Math.round(viewScale * 100) + ' %' : 'Ajusté';
}

function setZoom(delta) {
  userZoom = clamp((userZoom || viewScale) + delta, 0.2, 3);
  fitCanvas();
}

function resetZoom() {
  userZoom = null;
  fitCanvas();
}

function renderProps() {
  const holder = $('#props');
  holder.innerHTML = '';
  const el = findElement(selectedId);

  if (!el) {
    const slide = currentSlide();
    holder.appendChild(propGroup('Diapositive', [
      colorRow('Fond', slide.background, (value) => {
        currentSlide().background = value;
        saveDoc();
        renderSlide();
        renderThumbs();
      }, () => commit()),
      selectRow('Transition', slide.transition || 'none', TRANSITIONS.map(([value, label]) => [value, label]), (value) => {
        currentSlide().transition = value;
        commit();
      }),
    ]));
    holder.appendChild(propGroup('Fonds dégradés', [gradientGrid()]));
    holder.appendChild(propGroup('Modèles', [chipGrid(TEMPLATES.map((template) => ({
      label: template.name,
      onClick: () => applyTemplate(template),
    })))]));
    holder.appendChild(propGroup('Thème', [themeChipGrid()]));
    holder.appendChild(propGroup('Aide', [
      htmlRow('<p class="hint">Sélectionnez un élément sur la diapositive pour éditer ses propriétés.<br><br>Alt + glisser duplique un élément. Double-clic sur un texte : l’éditer. Double-clic sur le fond : créer un texte.<br><br>Ctrl+C / Ctrl+X / Ctrl+V pour copier, couper, coller. Les touches [ et ] changent l’ordre des calques.<br><br>Glissez-déposez les miniatures pour réordonner les diapositives.</p>'),
    ]));
    return;
  }

  holder.appendChild(propGroup('Position & taille', [
    numberRow('X', el.x, (value) => patchElement(el.id, { x: value })),
    numberRow('Y', el.y, (value) => patchElement(el.id, { y: value })),
    numberRow('Largeur', el.w, (value) => patchElement(el.id, { w: value })),
    numberRow('Hauteur', el.h, (value) => patchElement(el.id, { h: value })),
    numberRow('Rotation', el.rotation, (value) => patchElement(el.id, { rotation: value }), 0, 359),
    rangeRow('Opacité', el.opacity, 0, 1, 0.05, (value) => patchElement(el.id, { opacity: value }), () => commit()),
  ]));

  holder.appendChild(propGroup('Effets', [
    checkRow([['Ombre portée', el.shadow, (value) => patchElement(el.id, { shadow: value }, { commit: true })]]),
  ]));

  holder.appendChild(propGroup('Animation', [
    animGrid(el),
    selectRow('Ordre d’apparition', String(el.animOrder || 0), [
      ['0', 'Immédiat'],
      ['1', '+1 temps'],
      ['2', '+2 temps'],
      ['3', '+3 temps'],
    ], (value) => patchElement(el.id, { animOrder: Number(value) }, { commit: true })),
    actionRow([['▶ Aperçu', () => previewAnimation(findElement(el.id))]]),
  ]));

  if (el.type === 'text') {
    holder.appendChild(propGroup('Texte', [
      textareaRow('Contenu', el.text, (value) => patchElement(el.id, { text: value }), () => commit()),
      selectRow('Police', el.fontFamily, FONT_OPTIONS, (value) => patchElement(el.id, { fontFamily: value }, { commit: true })),
      numberRow('Taille', el.fontSize, (value) => patchElement(el.id, { fontSize: value }), 6, 300),
      colorRow('Couleur', el.color, (value) => patchElement(el.id, { color: value }), () => commit()),
      selectRow('Alignement', el.align, ['left', 'center', 'right'], (value) => patchElement(el.id, { align: value }, { commit: true })),
      checkRow([
        ['Gras', el.bold, (value) => patchElement(el.id, { bold: value }, { commit: true })],
        ['Italique', el.italic, (value) => patchElement(el.id, { italic: value }, { commit: true })],
        ['Souligné', el.underline, (value) => patchElement(el.id, { underline: value }, { commit: true })],
      ]),
      rangeRow('Interligne', el.lineHeight === undefined ? 1.25 : el.lineHeight, 0.8, 2.4, 0.05, (value) => patchElement(el.id, { lineHeight: value }), () => commit()),
      rangeRow('Espacement', el.letterSpacing === undefined ? 0 : el.letterSpacing, 0, 24, 0.5, (value) => patchElement(el.id, { letterSpacing: value }), () => commit()),
    ]));
  } else if (SHAPE_TYPES.has(el.type)) {
    const rows = [
      colorRow('Remplissage', el.fill, (value) => patchElement(el.id, { fill: value }), () => commit()),
      colorRow('Contour', el.stroke, (value) => patchElement(el.id, { stroke: value }), () => commit()),
      numberRow('Contour px', el.strokeWidth, (value) => patchElement(el.id, { strokeWidth: value }), 0, 60),
    ];
    if (el.type === 'rect') {
      rows.push(rangeRow('Arrondi', el.borderRadius, 0, 120, 1, (value) => patchElement(el.id, { borderRadius: value }), () => commit()));
    }
    holder.appendChild(propGroup('Forme', rows));
  } else if (el.type === 'image') {
    holder.appendChild(propGroup('Image', [
      selectRow('Cadrage', el.fit, ['cover', 'contain', 'fill'], (value) => patchElement(el.id, { fit: value }, { commit: true })),
      rangeRow('Arrondi', el.borderRadius || 0, 0, 200, 1, (value) => patchElement(el.id, { borderRadius: value }), () => commit()),
    ]));
    const group = propGroup('Remplacer', [htmlRow('<p class="hint">Chargez une image depuis votre ordinateur.</p>')]);
    const row = document.createElement('div');
    row.className = 'prop-actions';
    const btn = document.createElement('button');
    btn.textContent = 'Choisir une image…';
    btn.addEventListener('click', () => {
      pendingImageReplace = el.id;
      $('#file-image').click();
    });
    row.appendChild(btn);
    group.appendChild(row);
    holder.appendChild(group);
  }

  holder.appendChild(propGroup('Alignement', [
    actionRow([
      ['Centrer H', () => centerElement(el, 'h')],
      ['Centrer V', () => centerElement(el, 'v')],
    ]),
  ]));

  holder.appendChild(propGroup('Calques', [
    actionRow([
      ['Premier plan', () => reorderElement(el.id, 9999)],
      ['Avancer', () => reorderElement(el.id, 1)],
    ]),
    actionRow([
      ['Reculer', () => reorderElement(el.id, -1)],
      ['Arrière-plan', () => reorderElement(el.id, -9999)],
    ]),
  ]));

  holder.appendChild(propGroup('Actions', [
    actionRow([
      ['Dupliquer', duplicateSelected],
      ['Supprimer', deleteSelected, 'danger'],
    ]),
  ]));
}

function propGroup(title, rows) {
  const group = document.createElement('div');
  group.className = 'prop-group';
  const heading = document.createElement('h4');
  heading.textContent = title;
  group.appendChild(heading);
  rows.forEach((row) => group.appendChild(row));
  return group;
}

function propRow(labelText, control) {
  const row = document.createElement('div');
  row.className = 'prop-row';
  const label = document.createElement('label');
  label.textContent = labelText;
  row.appendChild(label);
  row.appendChild(control);
  return row;
}

function numberRow(label, value, onChange, min, max) {
  const input = document.createElement('input');
  input.type = 'number';
  input.value = value;
  if (min !== undefined) input.min = String(min);
  if (max !== undefined) input.max = String(max);
  input.addEventListener('input', () => {
    const parsed = Number(input.value);
    if (!Number.isNaN(parsed)) onChange(parsed);
  });
  input.addEventListener('change', () => {
    const parsed = Number(input.value);
    if (!Number.isNaN(parsed)) {
      input.value = parsed;
      onChange(parsed);
    }
    commit();
  });
  return propRow(label, input);
}

function rangeRow(label, value, min, max, step, onInput, onChange) {
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  input.addEventListener('input', () => onInput(Number(input.value)));
  if (onChange) input.addEventListener('change', () => onChange());
  return propRow(label, input);
}

function colorRow(label, value, onInput, onChange) {
  const input = document.createElement('input');
  input.type = 'color';
  input.value = normalizeColor(value);
  input.addEventListener('input', () => onInput(input.value));
  if (onChange) input.addEventListener('change', () => onChange());
  const row = propRow(label, input);
  row.style.flexWrap = 'wrap';
  const swatches = document.createElement('div');
  swatches.className = 'swatch-row';
  swatches.style.flex = '1 1 100%';
  SWATCHES.forEach((color) => {
    const swatch = document.createElement('button');
    swatch.className = 'swatch';
    swatch.type = 'button';
    swatch.title = color;
    swatch.style.background = color;
    swatch.addEventListener('click', () => {
      onInput(color);
      if (onChange) onChange();
      input.value = normalizeColor(color);
    });
    swatches.appendChild(swatch);
  });
  row.appendChild(swatches);
  return row;
}

function normalizeColor(value) {
  return /^#[0-9a-fA-F]{6}$/.test(value || '') ? value : '#000000';
}

function selectRow(label, value, options, onChange) {
  const input = document.createElement('select');
  options.forEach((option) => {
    const el = document.createElement('option');
    const pair = Array.isArray(option);
    el.value = pair ? option[0] : option;
    el.textContent = pair ? option[1] : option;
    if (el.value === value) el.selected = true;
    input.appendChild(el);
  });
  input.addEventListener('change', () => onChange(input.value));
  return propRow(label, input);
}

function gradientGrid() {
  const grid = document.createElement('div');
  grid.className = 'grad-grid';
  GRADIENTS.forEach(([name, css]) => {
    const chip = document.createElement('button');
    chip.className = 'grad-chip';
    chip.type = 'button';
    chip.title = name;
    chip.style.background = css;
    chip.addEventListener('click', () => {
      currentSlide().background = css;
      saveDoc();
      renderSlide();
      renderThumbs();
      commit();
    });
    grid.appendChild(chip);
  });
  return grid;
}

function animGrid(el) {
  const grid = document.createElement('div');
  grid.className = 'anim-grid';
  ELEMENT_ANIMS.forEach(([value, label]) => {
    const chip = document.createElement('button');
    chip.className = 'anim-chip' + ((el.anim || 'none') === value ? ' active' : '');
    chip.type = 'button';
    chip.textContent = label;
    chip.addEventListener('click', () => {
      patchElement(el.id, { anim: value }, { commit: true });
      const updated = findElement(el.id);
      if (updated) previewAnimation(updated);
    });
    grid.appendChild(chip);
  });
  return grid;
}

function previewAnimation(el) {
  if (!el || !el.anim || el.anim === 'none') {
    toast('Choisissez d’abord un effet d’animation.');
    return;
  }
  const node = $('#slide').querySelector('[data-id="' + el.id + '"]');
  if (!node) return;
  if (el.anim === 'typewriter') {
    clearTypewriters();
    runTypewriter(node, el);
    return;
  }
  node.classList.remove('anim-' + el.anim);
  node.style.animationDelay = (el.animOrder || 0) * 0.35 + 's';
  void node.offsetWidth;
  node.classList.add('anim-' + el.anim);
  node.addEventListener('animationend', () => node.classList.remove('anim-' + el.anim), { once: true });
}

function chipGrid(definitions) {
  const grid = document.createElement('div');
  grid.className = 'chip-grid';
  definitions.forEach(({ label, colors, onClick, onDelete }) => {
    const chip = document.createElement('button');
    chip.className = 'chip';
    chip.title = label + (onDelete ? ' (cliquez sur × pour supprimer)' : '');
    if (colors) {
      const swatch = document.createElement('span');
      swatch.className = 'chip-swatch';
      swatch.style.background = 'linear-gradient(135deg, ' + colors.join(' 45%, ') + ' 55%)';
      chip.appendChild(swatch);
      const name = document.createElement('span');
      name.textContent = label;
      chip.appendChild(name);
    } else {
      chip.textContent = label;
    }
    if (onDelete) {
      const del = document.createElement('span');
      del.className = 'chip-del';
      del.innerHTML = svgIcon('x');
      del.title = 'Supprimer ce thème';
      del.setAttribute('role', 'button');
      del.setAttribute('aria-label', 'Supprimer le thème ' + label);
      del.addEventListener('click', (event) => {
        event.stopPropagation();
        onDelete();
      });
      chip.appendChild(del);
    }
    chip.addEventListener('click', onClick);
    grid.appendChild(chip);
  });
  return grid;
}

function themeChipGrid() {
  return chipGrid(allThemes().map((theme) => ({
    label: theme.name,
    colors: [theme.bg, theme.accent, theme.accent2],
    onClick: () => applyTheme(theme),
    onDelete: theme.custom ? () => deleteCustomTheme(theme.name) : null,
  })));
}

function applyTemplate(template) {
  const built = template.build(activeTheme);
  const slide = currentSlide();
  slide.background = built.background;
  slide.elements = built.elements;
  selectedId = null;
  selectionIds = [];
  commit();
  renderSlide();
  renderThumbs();
  renderProps();
  toast('Modèle « ' + template.name + ' » appliqué (Ctrl+Z pour annuler).');
}

const THEME_TITLE_FONT_MIN = 32;

function applyThemeToSlide(slide, theme) {
  slide.background = theme.bg;
  let shapeIndex = 0;
  slide.elements.forEach((el) => {
    if (el.type === 'text') {
      el.color = theme.text;
      const font = el.fontSize >= THEME_TITLE_FONT_MIN ? theme.fontTitle : theme.fontBody;
      if (font) el.fontFamily = font;
    } else if (STROKE_SHAPES.has(el.type)) {
      el.stroke = shapeIndex % 2 === 0 ? theme.accent : theme.accent2;
      if (!el.strokeWidth) el.strokeWidth = 4;
      shapeIndex += 1;
    } else if (SHAPE_TYPES.has(el.type)) {
      el.fill = shapeIndex % 2 === 0 ? theme.accent : theme.accent2;
      el.stroke = '';
      el.strokeWidth = 0;
      shapeIndex += 1;
    } else if (el.type === 'chart') {
      el.color = theme.accent;
    } else if (el.type === 'table') {
      el.color = theme.text;
      el.headerFill = theme.accent;
      if (theme.fontBody) el.fontFamily = theme.fontBody;
    }
  });
}

function applyTheme(theme) {
  activeTheme = theme;
  doc.slides.forEach((slide) => applyThemeToSlide(slide, theme));
  commit();
  renderSlide();
  renderThumbs();
  renderProps();
  toast('Thème « ' + theme.name + ' » appliqué aux ' + doc.slides.length + ' diapositive(s) (Ctrl+Z pour annuler).');
}

const CHECK_TOLERANCE = 8;

function checkLayoutIssues() {
  const issues = [];
  doc.slides.forEach((slide, si) => {
    slide.elements.forEach((el) => {
      if (el.x < -CHECK_TOLERANCE || el.y < -CHECK_TOLERANCE || el.x + el.w > SLIDE_W + CHECK_TOLERANCE || el.y + el.h > SLIDE_H + CHECK_TOLERANCE) {
        issues.push({ si, kind: 'hors-cadre' });
      }
    });
    const texts = slide.elements.filter((el) => el.type === 'text' && (el.text || '').trim());
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const a = texts[i];
        const b = texts[j];
        const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
        const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
        if (ox > 20 && oy > 12 && ox * oy > Math.min(a.w * a.h, b.w * b.h) * 0.25) {
          issues.push({ si, kind: 'superposition' });
        }
      }
    }
  });
  return issues;
}

function runLayoutCheck() {
  const issues = checkLayoutIssues();
  if (!issues.length) {
    toast('Aucun problème de mise en page détecté');
    return;
  }
  const slidesTouched = Array.from(new Set(issues.map((issue) => issue.si)));
  goToSlide(slidesTouched[0]);
  toast(issues.length + ' problème(s) de mise en page sur ' + slidesTouched.length + ' diapositive(s). Diapositive ' + (slidesTouched[0] + 1) + ' affichée : vérifiez les éléments hors cadre ou les textes superposés.');
}

function refreshThemeUI() {
  if (activeRailTab) {
    const panel = $('#side-panel');
    if (panel && !panel.hidden) {
      panel.innerHTML = '';
      buildRailPanel(activeRailTab, panel);
    }
  }
  renderProps();
}

function textareaRow(label, value, onInput, onChange) {
  const input = document.createElement('textarea');
  input.value = value;
  input.spellcheck = false;
  input.addEventListener('input', () => onInput(input.value));
  input.addEventListener('change', () => onChange());
  return propRow(label, input);
}

function checkRow(definitions) {
  const row = document.createElement('div');
  row.className = 'prop-row check-row';
  row.style.flexWrap = 'wrap';
  definitions.forEach(([label, checked, onChange]) => {
    const wrap = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = Boolean(checked);
    input.addEventListener('change', () => onChange(input.checked));
    wrap.appendChild(input);
    wrap.appendChild(document.createTextNode(label));
    row.appendChild(wrap);
  });
  return row;
}

function htmlRow(html) {
  const row = document.createElement('div');
  row.className = 'prop-row';
  row.innerHTML = html;
  return row;
}

function actionRow(definitions) {
  const row = document.createElement('div');
  row.className = 'prop-actions';
  definitions.forEach(([label, onClick, className]) => {
    const button = document.createElement('button');
    button.textContent = label;
    if (className) button.className = className;
    button.addEventListener('click', onClick);
    row.appendChild(button);
  });
  return row;
}

function showContextMenu(x, y, id) {
  contextTargetId = id;
  const menu = $('#context-menu');
  menu.setAttribute('role', 'menu');
  menu.querySelectorAll('[data-ctx]').forEach((item) => item.setAttribute('role', 'menuitem'));
  menu.hidden = false;
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(x, window.innerWidth - width - 8)) + 'px';
  menu.style.top = Math.max(8, Math.min(y, window.innerHeight - height - 8)) + 'px';
}

function hideContextMenu() {
  contextTargetId = null;
  $('#context-menu').hidden = true;
}

function openHelp() {
  $('#help-overlay').hidden = false;
}

function closeHelp() {
  $('#help-overlay').hidden = true;
}

function present() {
  presentIndex = current;
  $('#present-overlay').hidden = false;
  renderPresent();
}

function renderPresent() {
  const stage = $('#present-stage');
  stage.innerHTML = '';
  clearTypewriters();
  const count = $('#present-count');
  if (count) count.textContent = (presentIndex + 1) + ' / ' + doc.slides.length;
  const slide = doc.slides[presentIndex];
  const scale = Math.min((window.innerWidth * 0.92) / SLIDE_W, (window.innerHeight * 0.92) / SLIDE_H);
  const scaler = document.createElement('div');
  scaler.style.width = SLIDE_W * scale + 'px';
  scaler.style.height = SLIDE_H * scale + 'px';
  const slideDiv = document.createElement('div');
  slideDiv.className = 'present-slide' + (slide.transition && slide.transition !== 'none' ? ' tr-' + slide.transition : '');
  renderSlideInto(slideDiv, slide, false, true);
  slideDiv.style.transform = 'scale(' + scale + ')';
  scaler.appendChild(slideDiv);
  stage.style.width = SLIDE_W * scale + 'px';
  stage.style.height = SLIDE_H * scale + 'px';
  stage.appendChild(scaler);
}

function closePresent() {
  clearTypewriters();
  $('#present-overlay').hidden = true;
  $('#present-stage').innerHTML = '';
  const count = $('#present-count');
  if (count) count.textContent = '';
  goToSlide(presentIndex);
}

function presentNext(offset) {
  presentIndex = clamp(presentIndex + offset, 0, doc.slides.length - 1);
  renderPresent();
}

const AI_KEY_STORAGE = 'diapos-ai-key';
const AI_URL = 'https://api.mistral.ai/v1/chat/completions';

function getAiKey() {
  try { return localStorage.getItem(AI_KEY_STORAGE) || ''; } catch { return ''; }
}

function saveAiKey(key) {
  try {
    if (key) localStorage.setItem(AI_KEY_STORAGE, key);
    else localStorage.removeItem(AI_KEY_STORAGE);
  } catch {}
  updateAiKeyState();
}

function updateAiKeyState() {
  const el = $('#ai-key-state');
  if (el) el.textContent = getAiKey() ? '· clé enregistrée' : '· aucune clé';
}

function aiStatus(message, isError, loading) {
  const box = $('#ai-status');
  box.hidden = false;
  box.classList.toggle('error', Boolean(isError));
  box.innerHTML = '';
  if (loading) {
    const spin = document.createElement('div');
    spin.className = 'spinner';
    box.appendChild(spin);
  }
  box.appendChild(document.createTextNode(message));
}

function aiHideStatus() {
  $('#ai-status').hidden = true;
}

async function aiChat(messages, maxTokens) {
  const key = getAiKey();
  if (!key) throw new Error('NO_KEY');
  const res = await fetch(AI_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
    body: JSON.stringify({
      model: 'mistral-small-latest',
      messages,
      temperature: 0.7,
      max_tokens: maxTokens || 1200,
    }),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  return data.choices[0].message.content;
}

function parseAiJson(raw) {
  const cleaned = raw.replace(/```json|```/g, '').trim();
  const start = cleaned.search(/[[{]/);
  if (start < 0) throw new Error('BAD_JSON');
  return JSON.parse(cleaned.slice(start));
}

function aiSlideToSlide(spec) {
  const bullets = (spec.bullets || []).map((b) => '— ' + b).join('\n');
  const elements = [];
  if (spec.title) {
    elements.push(text(spec.title, 96, 80, 768, 80, activeTheme.text, 'Georgia', 42, true));
    elements.push(shape('rect', 96, 168, 76, 6, activeTheme.accent));
  }
  if (bullets) elements.push(text(bullets, 96, 210, 720, 260, activeTheme.text, 'Arial', 22, false, 0.9));
  return { background: activeTheme.bg, elements };
}

async function aiGenerate(mode) {
  const prompt = $('#ai-prompt').value.trim();
  if (!prompt) {
    aiStatus('Décrivez d’abord votre sujet dans le champ ci-dessus.', true);
    return;
  }
  aiStatus('L’IA réfléchit…', false, true);
  try {
    if (mode === 'improve') {
      const el = findElement(selectedId);
      if (!el || el.type !== 'text') {
        aiStatus('Sélectionnez d’abord un texte sur la diapositive.', true);
        return;
      }
      const improved = await aiChat([
        { role: 'system', content: 'Tu es un assistant de rédaction. Réécris le texte fourni pour qu’il soit plus percutant et concis. Réponds uniquement par le texte réécrit, sans commentaire, en français, sans guillemets englobants.' },
        { role: 'user', content: el.text },
      ], 400);
      const clean = improved.trim().replace(/^"|"$/g, '');
      patchElement(el.id, { text: clean }, { skipProps: true, commit: true });
      aiHideStatus();
      closeAi();
      toast('Texte amélioré par l’IA (Ctrl+Z pour annuler).');
      return;
    }
    const count = mode === 'deck' ? 5 : 1;
    const schema = mode === 'deck'
      ? '[{"title":"…","bullets":["…","…"]}] (exactement ' + count + ' objets, du premier au dernier plan)' 
      : '{"title":"…","bullets":["…","…","…"]}';
    const raw = await aiChat([
      { role: 'system', content: 'Tu es un assistant de création de présentations. Réponds UNIQUEMENT avec du JSON valide (aucun texte autour), en français, style concis et professionnel : ' + schema },
      { role: 'user', content: prompt },
    ], mode === 'deck' ? 1600 : 600);
    const parsed = parseAiJson(raw);
    const specs = Array.isArray(parsed) ? parsed : [parsed];
    if (mode === 'deck') {
      doc.slides = doc.slides.filter((slide, i) => i === 0 && slide.elements.length > 0);
      current = 0;
    }
    specs.forEach((spec) => {
      doc.slides.push(aiSlideToSlide(spec));
    });
    goToSlide(doc.slides.length - specs.length);
    commit();
    renderAll();
    aiHideStatus();
    closeAi();
    toast(mode === 'deck'
      ? specs.length + ' diapositives générées par l’IA (Ctrl+Z pour annuler).'
      : 'Diapositive générée par l’IA (Ctrl+Z pour annuler).');
  } catch (error) {
    if (error.message === 'NO_KEY') {
      aiStatus('Une clé API Mistral est nécessaire. Collez-la ci-dessous — elle reste dans votre navigateur.', true);
      $('#ai-key-row').hidden = false;
      $('#ai-key').focus();
    } else if (error.message.startsWith('HTTP 401') || error.message.startsWith('HTTP 403')) {
      aiStatus('Clé refusée par l’API Mistral. Vérifiez-la ci-dessous.', true);
      $('#ai-key-row').hidden = false;
    } else if (error.message === 'BAD_JSON') {
      aiStatus('L’IA a renvoyé une réponse inattendue. Réessayez.', true);
    } else {
      aiStatus('Connexion à l’IA impossible : ' + error.message, true);
    }
  }
}

let wizardPlan = null;

function fillWizardStyles() {
  const select = $('#wiz-style');
  if (!select || select.options.length) return;
  const none = document.createElement('option');
  none.value = '';
  none.textContent = 'Thème actuel (' + activeTheme.name + ')';
  select.appendChild(none);
  PACKS.forEach((pack) => {
    const option = document.createElement('option');
    option.value = pack.id;
    option.textContent = pack.name + ' — ' + pack.category;
    select.appendChild(option);
  });
}

function wizardPrompt() {
  const subject = $('#wiz-subject').value.trim();
  const audience = $('#wiz-audience').value.trim();
  const goal = $('#wiz-goal').value;
  const count = Math.min(12, Math.max(3, parseInt($('#wiz-count').value, 10) || 5));
  if (!subject) {
    aiStatus('Indiquez d’abord le sujet de la présentation.', true);
    return null;
  }
  $('#wiz-count').value = count;
  return {
    subject,
    audience,
    goal: { informer: 'informer', persuader: 'persuader', former: 'former / expliquer', projet: 'présenter un projet' }[goal] || 'informer',
    count,
  };
}

async function proposeWizardPlan() {
  const input = wizardPrompt();
  if (!input) return;
  if (!getAiKey()) {
    aiStatus('Une clé API Mistral est nécessaire pour proposer un plan. Collez-la ci-dessous — elle reste dans votre navigateur.', true);
    $('#ai-key-row').hidden = false;
    $('#ai-key').focus();
    return;
  }
  aiStatus('L’IA prépare un plan de ' + input.count + ' diapositives…', false, true);
  try {
    const raw = await aiChat([
      { role: 'system', content: 'Tu es un assistant de création de présentations. Propose un plan structuré. Réponds UNIQUEMENT avec du JSON valide (aucun texte autour), en français, style concis et professionnel : [{"title":"titre de la diapositive","bullets":["point 1","point 2"]}] — exactement ' + input.count + ' objets, du titre d’introduction à la conclusion.' },
      { role: 'user', content: 'Sujet : ' + input.subject + (input.audience ? '. Public : ' + input.audience : '') + '. Objectif : ' + input.goal + '. Nombre de diapositives : ' + input.count + '.' },
    ], 1600);
    const parsed = parseAiJson(raw);
    const specs = (Array.isArray(parsed) ? parsed : [parsed]).filter((s) => s && s.title).slice(0, input.count);
    if (!specs.length) throw new Error('BAD_JSON');
    wizardPlan = specs.map((spec) => ({ title: String(spec.title), bullets: (spec.bullets || []).map(String) }));
    renderWizardPlan();
    aiHideStatus();
  } catch (error) {
    if (error.message === 'BAD_JSON') aiStatus('L’IA a renvoyé un plan inattendu. Réessayez.', true);
    else if (error.message.startsWith('HTTP 401') || error.message.startsWith('HTTP 403')) {
      aiStatus('Clé refusée par l’API Mistral. Vérifiez-la ci-dessous.', true);
      $('#ai-key-row').hidden = false;
    } else aiStatus('Connexion à l’IA impossible : ' + error.message, true);
  }
}

function renderWizardPlan() {
  const holder = $('#wiz-plan');
  holder.innerHTML = '';
  holder.hidden = false;
  $('#wiz-create-row').hidden = false;
  const label = document.createElement('p');
  label.className = 'ai-note';
  label.textContent = 'Modifiez librement le plan : chaque ligne des zones de texte devient une puce.';
  holder.appendChild(label);
  wizardPlan.forEach((step, index) => {
    const card = document.createElement('div');
    card.className = 'wiz-step';
    const head = document.createElement('div');
    head.className = 'wiz-step-head';
    const num = document.createElement('span');
    num.textContent = (index + 1) + '.';
    const title = document.createElement('input');
    title.type = 'text';
    title.value = step.title;
    title.maxLength = 120;
    title.spellcheck = false;
    title.addEventListener('input', () => { step.title = title.value; });
    const remove = document.createElement('button');
    remove.innerHTML = svgIcon('x');
    remove.title = 'Retirer cette diapositive du plan';
    remove.setAttribute('aria-label', 'Retirer la diapositive ' + (index + 1));
    remove.addEventListener('click', () => {
      if (wizardPlan.length <= 2) { aiStatus('Gardez au moins 2 diapositives dans le plan.', true); return; }
      wizardPlan.splice(index, 1);
      renderWizardPlan();
    });
    head.appendChild(num);
    head.appendChild(title);
    head.appendChild(remove);
    const bullets = document.createElement('textarea');
    bullets.rows = 3;
    bullets.value = step.bullets.join('\n');
    bullets.spellcheck = false;
    bullets.addEventListener('input', () => { step.bullets = bullets.value.split('\n').filter((line) => line.trim()); });
    card.appendChild(head);
    card.appendChild(bullets);
    holder.appendChild(card);
  });
}

function wizardSlide(spec, index, total) {
  if (index === 0) {
    const subtitle = $('#wiz-audience').value.trim();
    const elements = [
      shape('rect', 96, 240, 110, 10, activeTheme.accent2),
      text(spec.title, 96, 270, 740, 100, activeTheme.text, activeTheme.fontTitle || 'Georgia', 54, true),
    ];
    if (subtitle) elements.push(text(subtitle, 96, 386, 640, 50, activeTheme.text, activeTheme.fontBody || 'Arial', 24, false, .75));
    return { background: activeTheme.bg, elements };
  }
  if (index === total - 1 && total > 2) {
    return { background: activeTheme.bg, elements: [
      shape('rect', 96, 140, 96, 10, activeTheme.accent2),
      text(spec.title, 96, 180, 740, 90, activeTheme.text, activeTheme.fontTitle || 'Georgia', 48, true),
      text((spec.bullets || []).map((b) => '— ' + b).join('\n'), 96, 300, 700, 160, activeTheme.text, activeTheme.fontBody || 'Arial', 24, false, .9),
    ] };
  }
  return aiSlideToSlide(spec);
}

async function createWizardDoc() {
  if (!wizardPlan || !wizardPlan.length) {
    aiStatus('Proposez d’abord un plan avec « Proposer un plan ».', true);
    return;
  }
  const steps = wizardPlan.filter((step) => step.title.trim());
  if (steps.length < 2) {
    aiStatus('Le plan doit contenir au moins 2 diapositives avec un titre.', true);
    return;
  }
  const hasContent = doc && doc.slides.some((slide) => slide.elements.length > 0);
  if (hasContent && !window.confirm('Créer une nouvelle présentation à partir de ce plan ?\n\nLe document actuel reste enregistré dans « Mes présentations ».')) return;
  const styleId = $('#wiz-style').value;
  const pack = styleId ? PACKS.find((p) => p.id === styleId) : null;
  if (pack) activeTheme = pack.theme;
  const subject = $('#wiz-subject').value.trim();
  const built = steps.map((step, index) => wizardSlide(step, index, steps.length));
  doc = { title: subject || 'Présentation', slides: built };
  current = 0;
  selectedId = null;
  selectionIds = [];
  history = [snapshot()];
  historyIndex = 0;
  commit();
  persistProject(true);
  $('#doc-title').value = doc.title;
  openEditorView();
  closeAi();
  toast('Présentation créée : ' + doc.slides.length + ' diapositives. Modifiez tout ce que vous voulez.');
}

function openAi() {
  $('#ai-overlay').hidden = false;
  updateAiKeyState();
  if (!getAiKey()) $('#ai-key-row').hidden = false;
  else $('#ai-key-row').hidden = true;
  fillWizardStyles();
  $('#ai-prompt').focus();
}

function closeAi() {
  $('#ai-overlay').hidden = true;
}

function demoDeck() {
  const theme = THEMES.find((t) => t.name === 'Océan');
  activeTheme = theme;
  doc = {
    title: 'Lancement — Application mobile',
    slides: [
      { background: theme.bg, transition: 'fade', elements: [
        anim(shape('rect', 96, 250, 120, 10, theme.accent), 'zoom', 0),
        anim(text('Bienvenue à bord', 96, 280, 700, 90, theme.text, 'Georgia', 58, true), 'rise', 1),
        anim(text('Une démonstration de ce que vous pouvez créer en 2 minutes', 96, 390, 640, 50, theme.text, 'Arial', 22, false, 0.75), 'rise', 2),
        anim(shape('ellipse', 640, 120, 220, 220, theme.accent), 'float', 0),
        anim(shape('ellipse', 760, 60, 90, 90, theme.accent2), 'float', 1),
      ] },
      { background: theme.bg, transition: 'slide-left', elements: [
        anim(text('Notre feuille de route', 96, 80, 640, 70, theme.text, 'Georgia', 40, true), 'rise', 0),
        anim(shape('rect', 96, 158, 72, 6, theme.accent), 'fade', 1),
        anim(text('— Prototype validé en juin\n— Bêta privée en juillet\n— Lancement public en septembre', 96, 210, 620, 200, theme.text, 'Arial', 24, false, 0.9), 'rise', 2),
      ] },
      { background: theme.bg, transition: 'zoom', elements: [
        anim(shape('rect', 96, 96, 120, 10, theme.accent2), 'fade', 0),
        anim(text('98 %', 96, 140, 500, 150, theme.accent, 'Impact', 110), 'zoom', 1),
        anim(text('des bêta-testeurs recommandent l’application', 96, 310, 460, 60, theme.text, 'Arial', 24, false, 0.85), 'rise', 2),
        anim(shape('ellipse', 640, 170, 240, 240, theme.accent), 'float', 0),
      ] },
      { background: theme.bg, transition: 'slide-up', elements: [
        anim(shape('ellipse', 100, 200, 64, 64, theme.accent), 'bounce', 0),
        anim(text('« Une idée vaut mieux quand elle est bien présentée. »', 130, 210, 700, 160, theme.text, 'Georgia', 38, false, 1, true), 'reveal', 1),
        anim(text('— À vous de jouer : double-cliquez n’importe où pour écrire', 130, 400, 640, 40, theme.text, 'Arial', 20, false, 0.7), 'rise', 2),
      ] },
    ],
  };
  doc.title = 'Exemple — Lancement application';
  $('#doc-title').value = doc.title;
  current = 0;
  selectedId = null;
  selectionIds = [];
  history = [snapshot()];
  historyIndex = 0;
  commit();
  renderAll();
}

function loadPack(pack) {
  const hasContent = doc && doc.slides.some((slide) => slide.elements.length > 0);
  if (hasContent && !window.confirm('Charger le modèle « ' + pack.name + ' » ?\n\nLe document actuel reste enregistré dans « Mes présentations ».'))
    return;
  const built = pack.build(pack.theme);
  activeTheme = pack.theme;
  doc = {
    title: built.title || pack.name,
    slides: built.slides.map((slide) => ({
      background: slide.background,
      transition: slide.transition || 'none',
      elements: slide.elements,
    })),
  };
  $('#doc-title').value = doc.title;
  current = 0;
  selectedId = null;
  selectionIds = [];
  history = [snapshot()];
  historyIndex = 0;
  commit();
  openEditorView();
  toast('Modèle « ' + pack.name + ' » chargé — personnalisez tout !');
}

let homeCategory = 'Tous';

function renderHomeCats(holderId, category) {
  const holder = $('#' + holderId);
  if (!holder) return;
  holder.innerHTML = '';
  ['Tous', ...new Set(PACKS.map((pack) => pack.category))].forEach((cat) => {
    const chip = document.createElement('button');
    chip.className = 'wcat' + (cat === category ? ' active' : '');
    chip.type = 'button';
    chip.textContent = cat;
    chip.addEventListener('click', () => {
      homeCategory = cat;
      renderHomeCats(holderId, cat);
      if (holderId === 'home-cats') renderHomeGallery();
      else renderHomeTplGallery();
    });
    holder.appendChild(chip);
  });
}

function packCard(pack) {
  const card = document.createElement('button');
  card.className = 'pack-card';
  card.type = 'button';
  const preview = document.createElement('div');
  preview.className = 'pack-preview';
  const inner = document.createElement('div');
  inner.className = 'thumb-inner';
  renderSlideInto(inner, pack.build(pack.theme).slides[0], false);
  preview.appendChild(inner);
  const meta = document.createElement('div');
  meta.className = 'pack-meta';
  const name = document.createElement('b');
  name.textContent = pack.name;
  const badge = document.createElement('span');
  badge.className = 'pack-badge';
  badge.textContent = pack.category;
  meta.appendChild(name);
  const count = document.createElement('span');
  count.className = 'pack-count';
  count.textContent = pack.build(pack.theme).slides.length + ' diapos';
  meta.appendChild(badge);
  meta.appendChild(count);
  const desc = document.createElement('span');
  desc.className = 'pack-desc';
  desc.textContent = pack.description;
  card.appendChild(preview);
  card.appendChild(meta);
  card.appendChild(desc);
  card.addEventListener('click', () => openPackPreview(pack));
  return card;
}

let packPreviewEl = null;

function closePackPreview() {
  if (packPreviewEl) { packPreviewEl.remove(); packPreviewEl = null; }
}

function openPackPreview(pack) {
  closePackPreview();
  const built = pack.build(pack.theme);
  const overlay = document.createElement('div');
  overlay.id = 'pack-preview';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Aperçu du modèle ' + pack.name);
  const card = document.createElement('div');
  card.className = 'pack-preview-card';
  const head = document.createElement('div');
  head.className = 'pack-preview-head';
  const titleBox = document.createElement('div');
  const title = document.createElement('h3');
  title.textContent = pack.name;
  const badge = document.createElement('span');
  badge.className = 'pack-badge';
  badge.textContent = pack.category + ' · ' + built.slides.length + ' diapositives';
  titleBox.appendChild(title);
  titleBox.appendChild(badge);
  head.appendChild(titleBox);
  const closeBtn = document.createElement('button');
  closeBtn.className = 'ghost';
  closeBtn.textContent = '✕ Fermer';
  closeBtn.setAttribute('aria-label', 'Fermer l\u2019aperçu');
  closeBtn.addEventListener('click', closePackPreview);
  head.appendChild(closeBtn);
  const desc = document.createElement('p');
  desc.className = 'pack-preview-desc';
  desc.textContent = pack.description;
  const grid = document.createElement('div');
  grid.className = 'pack-preview-grid';
  built.slides.forEach((slide) => {
    const preview = document.createElement('div');
    preview.className = 'pack-preview-slide';
    const inner = document.createElement('div');
    inner.className = 'thumb-inner';
    renderSlideInto(inner, slide, false);
    preview.appendChild(inner);
    grid.appendChild(preview);
  });
  const foot = document.createElement('div');
  foot.className = 'pack-preview-foot';
  const note = document.createElement('span');
  note.textContent = 'Tout reste modifiable après le chargement.';
  foot.appendChild(note);
  const use = document.createElement('button');
  use.className = 'primary';
  use.textContent = 'Utiliser ce modèle';
  use.addEventListener('click', () => { closePackPreview(); loadPack(pack); });
  foot.appendChild(use);
  card.appendChild(head);
  card.appendChild(desc);
  card.appendChild(grid);
  card.appendChild(foot);
  overlay.appendChild(card);
  overlay.addEventListener('click', (event) => { if (event.target === overlay) closePackPreview(); });
  overlay.addEventListener('keydown', (event) => { if (event.key === 'Escape') closePackPreview(); });
  document.body.appendChild(overlay);
  packPreviewEl = overlay;
  requestAnimationFrame(() => scalePreviews(grid));
  use.focus();
}

function renderHomeGallery() {
  const gallery = $('#home-gallery');
  if (!gallery) return;
  const query = ($('#home-search').value || '').trim().toLowerCase();
  gallery.innerHTML = '';
  PACKS.forEach((pack) => {
    if (homeCategory !== 'Tous' && pack.category !== homeCategory) return;
    if (query && !(pack.name + ' ' + pack.description + ' ' + pack.category).toLowerCase().includes(query)) return;
    gallery.appendChild(packCard(pack));
  });
  if (!gallery.children.length) {
    const empty = document.createElement('p');
    empty.className = 'w-empty';
    empty.textContent = 'Aucun modèle ne correspond à cette recherche.';
    gallery.appendChild(empty);
  }
  scalePreviews(gallery);
}

function renderHomeTplGallery() {
  const gallery = $('#home-tpl-gallery');
  if (!gallery) return;
  gallery.innerHTML = '';
  PACKS.forEach((pack) => {
    if (homeCategory !== 'Tous' && pack.category !== homeCategory) return;
    gallery.appendChild(packCard(pack));
  });
  scalePreviews(gallery);
}

function scalePreviews(scope) {
  scope.querySelectorAll('.pack-preview').forEach((previewEl) => {
    const inner = previewEl.querySelector('.thumb-inner');
    const scale = (previewEl.clientWidth || 380) / SLIDE_W;
    inner.style.transform = 'scale(' + scale + ')';
    inner.style.left = Math.max(0, (previewEl.clientWidth - SLIDE_W * scale) / 2) + 'px';
    inner.style.top = Math.max(0, (previewEl.clientHeight - SLIDE_H * scale) / 2) + 'px';
  });
  scope.querySelectorAll('.pack-preview-slide').forEach((previewEl) => {
    const inner = previewEl.querySelector('.thumb-inner');
    if (!inner) return;
    const scale = (previewEl.clientWidth || 300) / SLIDE_W;
    inner.style.transform = 'scale(' + scale + ')';
    inner.style.left = Math.max(0, (previewEl.clientWidth - SLIDE_W * scale) / 2) + 'px';
    inner.style.top = Math.max(0, (previewEl.clientHeight - SLIDE_H * scale) / 2) + 'px';
  });
  scope.querySelectorAll('.project-thumb').forEach((thumbEl) => {
    const inner = thumbEl.querySelector('.thumb-inner');
    if (!inner) return;
    const scale = (thumbEl.clientWidth || 240) / SLIDE_W;
    inner.style.transform = 'scale(' + scale + ')';
    inner.style.left = Math.max(0, (thumbEl.clientWidth - SLIDE_W * scale) / 2) + 'px';
    inner.style.top = Math.max(0, (thumbEl.clientHeight - SLIDE_H * scale) / 2) + 'px';
  });
}

function goHome(section) {
  closeMenu();
  hideContextMenu();
  document.body.dataset.view = 'home';
  $('#editor-view').hidden = true;
  $('#home-view').hidden = false;
  document.querySelectorAll('#home-nav .nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.home === section);
  });
  document.querySelectorAll('[data-home-section]').forEach((sec) => {
    sec.hidden = sec.dataset.homeSection !== section;
  });
  renderHomeSection(section);
}

function openEditorView() {
  document.body.dataset.view = 'editor';
  $('#home-view').hidden = true;
  $('#editor-view').hidden = false;
  closeMenu();
  renderAll();
}

function startBlankDoc() {
  doc = defaultDoc();
  doc.projectId = uid();
  $('#doc-title').value = doc.title;
  current = 0;
  selectedId = null;
  selectionIds = [];
  editingTextId = null;
  history = [snapshot()];
  historyIndex = 0;
  commit();
  openEditorView();
}

function refreshHome() {
  if (document.body.dataset.view !== 'home') return;
  const section = document.querySelector('[data-home-section]:not([hidden])');
  renderHomeSection(section ? section.dataset.homeSection : 'acc');
}

function renderHomeSection(section) {
  if (section === 'acc') {
    renderHomeRecents();
    renderHomeCats('home-cats', homeCategory);
    renderHomeGallery();
  } else if (section === 'proj') {
    renderHomeProjects();
  } else if (section === 'set') {
    renderHomeTools();
  } else if (section === 'tpl') {
    renderHomeCats('home-tpl-cats', homeCategory);
    renderHomeTplGallery();
  } else if (section === 'fav') {
    renderHomeFavs();
  } else if (section === 'trash') {
    renderHomeTrash();
  }
}

function renderHomeTools() {
  const row = $('#home-tools');
  if (!row) return;
  row.innerHTML = '';
  const tools = [
    { icon: 'sparkles', label: 'Assistant IA', desc: 'Clé API Mistral, génération de contenu', action: openAi },
    { icon: 'help', label: 'Raccourcis clavier', desc: 'Tous les raccourcis de l’éditeur', action: openHelp },
    { icon: 'undo', label: 'Restaurer une version…', desc: 'Versions enregistrées de tes présentations', action: () => openProjects('versions') },
    { icon: 'trash', label: 'Effacer les données locales', desc: 'Présentations et réglages de ce navigateur', action: wipeAllData, danger: true },
  ];
  tools.forEach((tool) => {
    row.appendChild(toolCard(tool));
  });
  /* Le pont SaaS complète cette page (compte, formule, cloud) quand
     l'utilisateur est connecté — événement écouté dans saas-bridge.js. */
  document.dispatchEvent(new CustomEvent('diapos:home-tools'));
}

function toolCard(tool) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'home-tool tool-card' + (tool.danger ? ' danger' : '');
  btn.innerHTML =
    '<span class="tool-ico">' + svgIcon(tool.icon) + '</span>' +
    '<span class="tool-text"><b>' + escapeHtml(tool.label) + '</b><span>' + escapeHtml(tool.desc || '') + '</span></span>';
  btn.addEventListener('click', tool.action);
  return btn;
}

function escapeHtml(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderHomeRecents() {
  const grid = $('#home-recents');
  if (!grid) return;
  grid.innerHTML = '';
  const recents = projectsCache.filter((p) => p.doc && !p.deleted)
    .sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 6);
  recents.forEach((project) => grid.appendChild(projectCard(project)));
  if (!recents.length) {
    $('#recent-title').textContent = 'Commencer';
    const blank = document.createElement('button');
    blank.className = 'pack-card';
    blank.style.minHeight = '150px';
    blank.innerHTML = '<b style="display:block;padding:26px 14px;text-align:center">＋ Partir d’une page blanche</b>';
    blank.addEventListener('click', () => startBlankDoc());
    grid.appendChild(blank);
  } else {
    $('#recent-title').textContent = 'Reprendre';
  }
  requestAnimationFrame(() => scalePreviews(grid));
}

function renderHomeProjects() {
  const grid = $('#home-projects');
  const folderSelect = $('#home-proj-folder');
  if (!grid) return;
  let projects = projectsCache.filter((p) => p.doc && !p.deleted);
  const folders = Array.from(new Set(projects.map((p) => p.folder).filter(Boolean)));
  folderSelect.innerHTML = '';
  [['all', 'Tous les dossiers'], ['none', 'Sans dossier']].concat(folders.map((f) => [f, '📁 ' + f])).forEach(([value, label]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    if (value === projectsFolder) option.selected = true;
    folderSelect.appendChild(option);
  });
  if (projectsSearch) {
    const q = projectsSearch.toLowerCase();
    projects = projects.filter((p) => (p.title || '').toLowerCase().includes(q));
  }
  if (projectsFolder === 'none') projects = projects.filter((p) => !p.folder);
  else if (projectsFolder !== 'all') projects = projects.filter((p) => p.folder === projectsFolder);
  if (projectsSort === 'name') projects.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'fr'));
  else if (projectsSort === 'created') projects.sort((a, b) => (b.created || 0) - (a.created || 0));
  else projects.sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || (b.updated || 0) - (a.updated || 0));
  grid.innerHTML = '';
  const newCard = document.createElement('button');
  newCard.className = 'project-card new';
  newCard.innerHTML = '<b>+ Nouvelle présentation</b><span>Partir d’une page blanche</span>';
  newCard.addEventListener('click', () => startBlankDoc());
  grid.appendChild(newCard);
  projects.forEach((project) => grid.appendChild(projectCard(project)));
  if (!projects.length) {
    const empty = document.createElement('p');
    empty.className = 'projects-subtitle';
    empty.textContent = projectsSearch ? 'Aucune présentation ne correspond.' : 'Créez votre première présentation !';
    grid.appendChild(empty);
  }
  requestAnimationFrame(() => scalePreviews(grid));
}

function renderHomeFavs() {
  const grid = $('#home-favs');
  if (!grid) return;
  grid.innerHTML = '';
  const favs = projectsCache.filter((p) => p.doc && !p.deleted && p.favorite)
    .sort((a, b) => (b.updated || 0) - (a.updated || 0));
  favs.forEach((project) => grid.appendChild(projectCard(project)));
  if (!favs.length) {
    const empty = document.createElement('p');
    empty.className = 'home-empty';
    empty.textContent = 'Aucun favori pour le moment. Cliquez sur l’étoile d’une présentation pour l’épingler ici.';
    grid.appendChild(empty);
  }
  requestAnimationFrame(() => scalePreviews(grid));
}

function renderHomeTrash() {
  const grid = $('#home-trash');
  if (!grid) return;
  grid.innerHTML = '';
  const trashed = projectsCache.filter((p) => p.deleted)
    .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  trashed.forEach((project) => {
    const card = document.createElement('div');
    card.className = 'project-card';
    const thumb = document.createElement('div');
    thumb.className = 'project-thumb';
    const inner = document.createElement('div');
    inner.className = 'thumb-inner';
    try { renderSlideInto(inner, project.doc.slides[0], false); } catch {}
    thumb.appendChild(inner);
    const meta = document.createElement('div');
    meta.className = 'project-meta';
    const title = document.createElement('b');
    title.textContent = project.title || 'Sans titre';
    const info = document.createElement('span');
    info.textContent = 'Supprimée ' + fmtDate(project.deletedAt || Date.now());
    meta.appendChild(title);
    meta.appendChild(info);
    const actions = document.createElement('div');
    actions.className = 'project-actions';
    const restore = document.createElement('button');
    restore.textContent = 'Restaurer';
    restore.addEventListener('click', () => restoreProjectById(project.id));
    actions.appendChild(restore);
    const purge = document.createElement('button');
    purge.className = 'danger';
    purge.textContent = 'Supprimer définitivement';
    purge.addEventListener('click', () => purgeProjectById(project.id));
    actions.appendChild(purge);
    meta.appendChild(actions);
    card.appendChild(thumb);
    card.appendChild(meta);
    grid.appendChild(card);
  });
  if (!trashed.length) {
    const empty = document.createElement('p');
    empty.className = 'home-empty';
    empty.textContent = 'La corbeille est vide.';
    grid.appendChild(empty);
  }
  requestAnimationFrame(() => scalePreviews(grid));
}

function restoreProjectById(id) {
  const list = projectsCache;
  const project = list.find((x) => x.id === id);
  if (!project) return;
  project.deleted = false;
  project.deletedAt = 0;
  saveProjects(list);
  refreshHome();
  toast('Présentation restaurée.');
}

function purgeProjectById(id) {
  const project = projectsCache.find((x) => x.id === id);
  if (!project) return;
  if (!window.confirm('Supprimer définitivement « ' + (project.title || 'Sans titre') + ' » ? Cette action est irréversible.')) return;
  saveProjects(projectsCache.filter((x) => x.id !== id));
  refreshHome();
  toast('Présentation définitivement supprimée.');
}

function emptyTrash() {
  const count = projectsCache.filter((p) => p.deleted).length;
  if (!count) { toast('La corbeille est déjà vide.'); return; }
  if (!window.confirm('Supprimer définitivement ' + count + ' présentation(s) de la corbeille ? Cette action est irréversible.')) return;
  saveProjects(projectsCache.filter((p) => !p.deleted));
  refreshHome();
  toast('Corbeille vidée.');
}

function exportJson() {
  const payload = JSON.stringify({ app: 'diapos', version: 1, doc }, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = (doc.title || 'presentation').replace(/[^\w\-àâäéèêëîïôöùûüç ]+/gi, '') + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

async function loadSlideImages(slide) {
  const images = new Map();
  await Promise.all(slide.elements.filter((el) => el.type === 'image' && el.src).map((el) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { images.set(el.id, img); resolve(); };
    img.onerror = resolve;
    img.src = el.src;
  })));
  return images;
}

function drawShapePath(ctx, el) {
  ctx.beginPath();
  if (el.type === 'rect') {
    const radius = clamp(el.borderRadius || 0, 0, Math.min(el.w, el.h) / 2);
    if (ctx.roundRect) ctx.roundRect(0, 0, el.w, el.h, radius);
    else ctx.rect(0, 0, el.w, el.h);
  } else if (el.type === 'ellipse') {
    ctx.ellipse(el.w / 2, el.h / 2, el.w / 2, el.h / 2, 0, 0, Math.PI * 2);
  } else if (el.type === 'triangle') {
    ctx.moveTo(el.w / 2, 0);
    ctx.lineTo(el.w, el.h);
    ctx.lineTo(0, el.h);
    ctx.closePath();
  } else if (el.type === 'diamond') {
    ctx.moveTo(el.w / 2, 0);
    ctx.lineTo(el.w, el.h / 2);
    ctx.lineTo(el.w / 2, el.h);
    ctx.lineTo(0, el.h / 2);
    ctx.closePath();
  } else if (el.type === 'arrow') {
    const shaftTop = el.h * 0.36;
    const shaftBottom = el.h * 0.64;
    const headTop = el.h * 0.14;
    const headBottom = el.h * 0.86;
    const neck = el.w * 0.68;
    ctx.moveTo(0, shaftTop);
    ctx.lineTo(neck, shaftTop);
    ctx.lineTo(neck, headTop);
    ctx.lineTo(el.w, el.h / 2);
    ctx.lineTo(neck, headBottom);
    ctx.lineTo(neck, shaftBottom);
    ctx.lineTo(0, shaftBottom);
    ctx.closePath();
  } else {
    const points = starPoints(el.w, el.h).split(' ').map((pair) => pair.split(',').map(Number));
    points.forEach(([px, py], index) => {
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
  }
}

function fillCanvasBackground(ctx, background) {
  const bg = String(background || '#ffffff');
  if (bg.indexOf('linear-gradient') === 0) {
    const colors = bg.match(/#[0-9a-fA-F]{3,8}/g) || ['#ffffff'];
    const grad = ctx.createLinearGradient(0, 0, SLIDE_W, SLIDE_H);
    colors.forEach((color, index) => {
      grad.addColorStop(colors.length === 1 ? 0 : index / (colors.length - 1), color);
    });
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = bg;
  }
  ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
}

function drawTableElement(ctx, el) {
  const data = Array.isArray(el.data) ? el.data : [];
  const cw = el.w / el.cols;
  const ch = el.h / el.rows;
  for (let r = 0; r < el.rows; r += 1) {
    for (let c = 0; c < el.cols; c += 1) {
      const x = c * cw;
      const y = r * ch;
      if (r === 0 && el.headerFill) {
        ctx.fillStyle = el.headerFill;
        ctx.fillRect(x, y, cw, ch);
      }
      ctx.strokeStyle = el.borderColor || '#c9c2d8';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + .5, y + .5, cw - 1, ch - 1);
      ctx.fillStyle = el.color || '#1d1130';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = (r === 0 ? '700 ' : '') + (el.fontSize || 18) + 'px ' + (el.fontFamily || 'Arial');
      ctx.fillText(String(data[r * el.cols + c] || ''), x + cw / 2, y + ch / 2);
    }
  }
}

function drawChartElement(ctx, el) {
  const data = (Array.isArray(el.data) ? el.data : []).filter((d) => Array.isArray(d));
  if (!data.length) return;
  const max = Math.max.apply(null, data.map((d) => Math.abs(Number(d[1]) || 0)).concat([1]));
  const pad = el.fontSize + 16;
  const plotH = Math.max(el.h - pad - 26, 10);
  const baseY = plotH + 4;
  const step = (el.w - 60) / data.length;
  const barW = Math.min(step * 0.55, 90);
  ctx.strokeStyle = 'rgba(128, 120, 148, .55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(30, baseY);
  ctx.lineTo(el.w - 20, baseY);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  data.forEach((d, i) => {
    const value = Number(d[1]) || 0;
    const barH = Math.max(2, (Math.abs(value) / max) * plotH);
    const x = 40 + i * step + (step - barW) / 2;
    ctx.fillStyle = el.color;
    ctx.fillRect(x, baseY - barH, barW, barH);
    ctx.fillStyle = el.color;
    ctx.globalAlpha = 0.75;
    ctx.font = (el.fontSize || 16) + 'px ' + (el.fontFamily || 'Arial');
    ctx.fillText(String(d[0] || ''), 40 + i * step + step / 2, baseY + 8);
    ctx.globalAlpha = 1;
  });
}

function wrapTextLines(ctx, el) {
  const lines = [];
  el.text.split('\n').forEach((paragraph) => {
    if (!paragraph) { lines.push(''); return; }
    let line = '';
    paragraph.split(' ').forEach((word) => {
      const candidate = line ? line + ' ' + word : word;
      if (ctx.measureText(candidate).width > el.w && line) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    });
    lines.push(line);
  });
  return lines;
}

function drawTextElement(ctx, el) {
  ctx.save();
  ctx.font = (el.italic ? 'italic ' : '') + (el.bold ? '700 ' : '400 ') + el.fontSize + 'px ' + el.fontFamily;
  ctx.fillStyle = el.color;
  ctx.textBaseline = 'top';
  ctx.textAlign = el.align === 'center' ? 'center' : el.align === 'right' ? 'right' : 'left';
  const x = el.align === 'center' ? el.w / 2 : el.align === 'right' ? el.w : 0;
  const lineHeight = Math.round(el.fontSize * 1.25);
  wrapTextLines(ctx, el).forEach((line, index) => {
    const y = index * lineHeight;
    ctx.fillText(line, x, y);
    if (el.underline && line) {
      const width = ctx.measureText(line).width;
      const startX = el.align === 'center' ? x - width / 2 : el.align === 'right' ? x - width : x;
      ctx.fillRect(startX, y + el.fontSize * 1.05, width, Math.max(el.fontSize / 16, 1));
    }
  });
  ctx.restore();
}

async function renderSlideToCanvas(slide, scale) {
  const images = await loadSlideImages(slide);
  const canvas = document.createElement('canvas');
  canvas.width = SLIDE_W * scale;
  canvas.height = SLIDE_H * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  fillCanvasBackground(ctx, slide.background || '#ffffff');
  for (const el of slide.elements) {
    ctx.save();
    ctx.globalAlpha = clamp(el.opacity, 0, 1);
    ctx.translate(el.x + el.w / 2, el.y + el.h / 2);
    if (el.rotation) ctx.rotate((el.rotation * Math.PI) / 180);
    ctx.translate(-el.w / 2, -el.h / 2);
    if (el.type === 'text') {
      drawTextElement(ctx, el);
    } else if (el.type === 'line') {
      ctx.strokeStyle = el.stroke || el.fill || '#1d1130';
      ctx.lineWidth = Math.max(el.strokeWidth || 4, 1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, el.h / 2);
      ctx.lineTo(el.w, el.h / 2);
      ctx.stroke();
    } else if (SHAPE_TYPES.has(el.type) || STROKE_SHAPES.has(el.type)) {
      drawShapePath(ctx, el);
      if (el.fill) { ctx.fillStyle = el.fill; ctx.fill(); }
      if (el.strokeWidth > 0 && el.stroke) {
        ctx.lineWidth = el.strokeWidth;
        ctx.strokeStyle = el.stroke;
        ctx.stroke();
      }
    } else if (el.type === 'table') {
      drawTableElement(ctx, el);
    } else if (el.type === 'chart') {
      drawChartElement(ctx, el);
    } else if (el.type === 'image' && images.get(el.id)) {
      const img = images.get(el.id);
      const fit = el.fit || 'cover';
      const ratioBox = el.w / el.h || 1;
      if (fit === 'contain') {
        const ratio = Math.min(el.w / img.width, el.h / img.height);
        ctx.drawImage(img, (el.w - img.width * ratio) / 2, (el.h - img.height * ratio) / 2, img.width * ratio, img.height * ratio);
      } else {
        const ratioImg = img.width / img.height || 1;
        let sx = 0; let sy = 0; let sw = img.width; let sh = img.height;
        if (fit === 'cover' && ratioImg > ratioBox) {
          sw = img.height * ratioBox;
          sx = (img.width - sw) / 2;
        } else if (fit === 'cover') {
          sh = img.width / ratioBox;
          sy = (img.height - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, el.w, el.h);
      }
    }
    ctx.restore();
  }
  return canvas;
}

async function exportPng() {
  const canvas = await renderSlideToCanvas(currentSlide(), 2);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) {
    toast('Export impossible : la diapositive contient peut-\u00eatre une image externe.');
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = (doc.title || 'diapositive').replace(/[^\w\-\u00c0-\u017f ]+/gi, '') + '-diapo' + (current + 1) + '.png';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  toast('Diapositive export\u00e9e en PNG.');
}

function importJson(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const next = parsed && parsed.doc ? parsed.doc : parsed;
      if (!next || !Array.isArray(next.slides) || next.slides.length === 0) {
        throw new Error('format');
      }
      doc = next;
      doc.title = doc.title || 'Présentation importée';
      $('#doc-title').value = doc.title;
      current = 0;
      selectedId = null;
      selectionIds = [];
      history = [snapshot()];
      historyIndex = 0;
      commit();
      renderAll();
      toast('Présentation importée.');
    } catch (err) {
      toast("Fichier invalide : ce n'est pas une présentation Diapos.");
    }
  };
  reader.readAsText(file);
}

function printDoc() {
  const area = $('#print-area');
  area.innerHTML = '';
  doc.slides.forEach((slide) => {
    const page = document.createElement('div');
    page.className = 'print-slide';
    renderSlideInto(page, slide, false);
    area.appendChild(page);
  });
  window.print();
}

function newDoc() {
  if (!window.confirm('Démarrer une nouvelle présentation ? Le document actuel sera remplacé.')) return;
  doc = defaultDoc();
  $('#doc-title').value = doc.title;
  current = 0;
  selectedId = null;
  selectionIds = [];
  history = [snapshot()];
  historyIndex = 0;
  commit();
  renderAll();
}

function showToast(message, duration) {
  const toastEl = $('#toast');
  toastEl.textContent = message;
  toastEl.hidden = false;
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, duration || 2600);
}

function toast(message, duration) {
  showToast(message, duration);
}

function onImageFile(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > 4 * 1024 * 1024) {
    toast('Image trop volumineuse (4 Mo maximum).');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    if (pendingImageReplace) {
      patchElement(pendingImageReplace, { src: reader.result }, { commit: true });
      pendingImageReplace = null;
    } else {
      const img = new Image();
      img.onload = () => {
        const ratio = img.width / img.height || 4 / 3;
        const width = 360;
        addElement('image', { src: reader.result, w: width, h: Math.round(width / ratio) });
      };
      img.src = reader.result;
    }
  };
  reader.readAsDataURL(file);
}

function onKeydown(event) {
  const target = event.target;
  const typing = target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);

  if (openMenuIndex !== null) {
    if (event.key === 'Escape') closeMenu();
    return;
  }

  if (!$('#projects-overlay').hidden) {
    if (event.key === 'Escape') closeProjects();
    return;
  }

  if (!$('#present-overlay').hidden) {
    if (event.key === 'Escape') closePresent();
    else if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'PageDown') presentNext(1);
    else if (event.key === 'ArrowLeft' || event.key === 'PageUp') presentNext(-1);
    return;
  }

  if (!$('#help-overlay').hidden) {
    if (event.key === 'Escape' || event.key === '?') closeHelp();
    return;
  }

  if (!$('#ai-overlay').hidden) {
    if (event.key === 'Escape') closeAi();
    return;
  }

  if (document.body.dataset.view !== 'editor') return;

  if (event.key === 'F1' || (event.key === '?' && !typing)) {
    event.preventDefault();
    openHelp();
    return;
  }

  if (contextTargetId) hideContextMenu();

  if (typing) return;

  const meta = event.ctrlKey || event.metaKey;
  if (meta && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
  } else if (meta && event.key.toLowerCase() === 'y') {
    event.preventDefault();
    redo();
  } else if (meta && event.key.toLowerCase() === 'd') {
    event.preventDefault();
    duplicateSelected();
  } else if (meta && event.shiftKey && event.key.toLowerCase() === 'c') {
    event.preventDefault();
    copyStyle();
  } else if (meta && event.shiftKey && event.key.toLowerCase() === 'v') {
    event.preventDefault();
    pasteStyle();
  } else if (meta && event.key.toLowerCase() === 'a') {
    event.preventDefault();
    selectAllElements();
  } else if (meta && event.key.toLowerCase() === 'g') {
    event.preventDefault();
    if (event.shiftKey) ungroupSelected();
    else groupSelected();
  } else if (meta && event.key.toLowerCase() === 's') {
    event.preventDefault();
    saveDoc();
    persistProject(true);
    toast('Présentation enregistrée.');
  } else if (meta && event.key.toLowerCase() === 'o') {
    event.preventDefault();
    goHome('proj');
  } else if (meta && event.key.toLowerCase() === 'c') {
    copySelected();
  } else if (meta && event.key.toLowerCase() === 'x') {
    event.preventDefault();
    cutSelected();
  } else if (meta && event.key.toLowerCase() === 'v') {
    pasteClipboard();
  } else if (event.key === ']') {
    reorderElement(selectedId, 1);
  } else if (event.key === '[') {
    reorderElement(selectedId, -1);
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    if (selectedId) {
      event.preventDefault();
      deleteSelected();
    }
  } else if (event.key === 'Escape') {
    select(null);
  } else if (event.key.startsWith('Arrow') && selectionIds.length) {
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    selectionElements().forEach((el) => {
      patchElement(el.id, { x: el.x + dx, y: el.y + dy }, { skipProps: true });
    });
    commit();
  }
}

function renderAll() {
  $('#doc-title').value = doc.title;
  renderThumbs();
  renderSlide();
  renderProps();
  updateUndoButtons();
  fitCanvas();
}

/* ===== V7 — menus, projets, sélection avancée ===== */

function noSelection() {
  return !findElement(selectedId);
}

function textSelection() {
  const el = findElement(selectedId);
  return el && el.type === 'text' ? el : null;
}

function alignElement(el, edge) {
  if (!el) return;
  const patch = {};
  if (edge === 'left') patch.x = 0;
  if (edge === 'right') patch.x = SLIDE_W - el.w;
  if (edge === 'top') patch.y = 0;
  if (edge === 'bottom') patch.y = SLIDE_H - el.h;
  if (edge === 'hcenter') patch.x = Math.round((SLIDE_W - el.w) / 2);
  if (edge === 'vcenter') patch.y = Math.round((SLIDE_H - el.h) / 2);
  patchElement(el.id, patch, { commit: true });
}

function bumpText(prop, delta, min, max) {
  const el = textSelection();
  if (!el) { toast('Sélectionnez un texte.'); return; }
  const base = el[prop] === undefined ? (prop === 'lineHeight' ? 1.25 : 0) : el[prop];
  const value = clamp(Math.round((base + delta) * 100) / 100, min, max);
  patchElement(el.id, { [prop]: value }, { commit: true });
}

function scaleTextFont(factor) {
  const el = textSelection();
  if (!el) { toast('Sélectionnez un texte.'); return; }
  patchElement(el.id, { fontSize: clamp(Math.round(el.fontSize * factor), 6, 300) }, { commit: true });
}

function insertPageNumber() {
  addElement('text', { text: String(current + 1), x: 872, y: 492, w: 64, h: 40, fontSize: 18, opacity: .7, align: 'right' });
}

function applyGradient(css) {
  currentSlide().background = css;
  saveDoc();
  renderSlide();
  renderThumbs();
  commit();
}

function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen();
  } else {
    document.documentElement.requestFullscreen().catch(() => toast('Plein écran indisponible.'));
  }
}

function presentFromStart() {
  goToSlide(0);
  present();
}

function wipeAllData() {
  if (!window.confirm('Effacer toutes les données de Diapos dans ce navigateur (présentations, versions, réglages) ?\n\nSeules les données de cette application sont supprimées. Cette action est définitive : pensez à exporter une sauvegarde avant de continuer.')) return;
  storageWiped = true;
  APP_LS_KEYS.forEach((key) => { try { localStorage.removeItem(key); } catch (err) {} });
  idbWipe();
  projectsCache = [];
  location.reload();
}

/* ===== V8 — stockage fiable : IndexedDB + miroir localStorage ===== */

const APP_LS_KEYS = ['diapos-doc-v1', 'diapos-projects-v1', 'diapos-ai-key', 'diapos-welcomed', 'diapos-recovery', 'diapos-clean-exit', CUSTOM_THEMES_KEY];
let projectsCache = [];
let storageDirty = false;
let storageWiped = false;
let flushTimer = null;
let flushInFlight = false;
let writeSeq = 0;
let lastLocalWrite = 0;
let recoveryTimer = null;
let storageWarnAt = 0;
let pressureCheckedAt = 0;

function idbOpen() {
  if (!window.indexedDB) { idbOpen.failed = true; return Promise.reject(new Error('idb-indisponible')); }
  if (!idbOpen.promise) {
    idbOpen.promise = new Promise((resolve, reject) => {
      const request = indexedDB.open('diapos-db-v1', 1);
      request.onupgradeneeded = () => { request.result.createObjectStore('kv'); };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { idbOpen.failed = true; reject(request.error || new Error('idb-erreur')); };
    });
    idbOpen.promise.catch(() => { idbOpen.failed = true; });
  }
  return idbOpen.promise;
}

function idbGet(key) {
  return idbOpen().then((db) => new Promise((resolve, reject) => {
    const request = db.transaction('kv', 'readonly').objectStore('kv').get(key);
    request.onsuccess = () => resolve(request.result === undefined ? null : request.result);
    request.onerror = () => reject(request.error);
  })).catch(() => null);
}

function idbSet(key, value) {
  const attempt = () => idbOpen().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(value, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('idb-set-erreur'));
    tx.onabort = () => reject(tx.error || new Error('idb-set-avorte'));
  }));
  return attempt().catch(() => {
    idbOpen.promise = null;
    return attempt().catch(() => {
      idbOpen.failed = true;
      return false;
    });
  });
}

function idbDel(key) {
  return idbOpen().then((db) => new Promise((resolve) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  })).catch(() => null);
}

function idbWipe() {
  return idbOpen().then((db) => new Promise((resolve) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  })).catch(() => null);
}

function lsSet(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    warnStorage();
    return false;
  }
}

function warnStorage() {
  const now = Date.now();
  if (now - storageWarnAt < 60000) return;
  storageWarnAt = now;
  toast('Espace de stockage insuffisant : les dernières modifications risquent de ne pas être conservées. Exportez une sauvegarde (menu Fichier).', 6000);
}

function checkStoragePressure() {
  const now = Date.now();
  if (now - pressureCheckedAt < 120000 || !navigator.storage || !navigator.storage.estimate) return;
  pressureCheckedAt = now;
  navigator.storage.estimate().then((est) => {
    if (est && est.quota && est.usage / est.quota > 0.9 && Date.now() - storageWarnAt > 60000) {
      storageWarnAt = Date.now();
      toast('Attention : le stockage du navigateur est presque plein. Exportez une sauvegarde et supprimez les anciennes présentations.', 6000);
    }
  }).catch(() => {});
}

function lightProject(project) {
  return { id: project.id, title: project.title, created: project.created, updated: project.updated, slides: project.slides, favorite: !!project.favorite, folder: project.folder || '', deleted: !!project.deleted, deletedAt: project.deletedAt || 0, overflow: true };
}

function scheduleFlush(delay) {
  if (storageWiped) return;
  storageDirty = true;
  writeSeq += 1;
  setSaveState('saving');
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => { flushTimer = null; flushNow(); }, delay || 500);
}

function warnSaveFailed() {
  const now = Date.now();
  if (now - storageWarnAt < 60000) return;
  storageWarnAt = now;
  toast('Sauvegarde impossible : vos derni\u00e8res modifications ne sont pas encore enregistr\u00e9es. Exportez une sauvegarde (menu Fichier).', 6000);
}

async function flushNow() {
  if (storageWiped || !storageDirty || !doc) return false;
  if (flushInFlight) {
    if (!flushTimer) flushTimer = setTimeout(() => { flushTimer = null; flushNow(); }, 400);
    return false;
  }
  flushInFlight = true;
  const seq = ++writeSeq;
  try {
    const stamp = Date.now();
    const docCopy = JSON.parse(JSON.stringify(doc));
    const listCopy = JSON.parse(JSON.stringify(projectsCache));
    const okDoc = lsSet('diapos-doc-v1', JSON.stringify({ at: stamp, doc: docCopy }));
    const okIndex = lsSet('diapos-projects-v1', JSON.stringify({ at: stamp, index: projectsCache.map(lightProject) }));
    lsSet('diapos-recovery', JSON.stringify({ at: stamp, doc: docCopy }));
    const okIdbDoc = await idbSet('doc', { at: stamp, doc: docCopy });
    const okIdbProjects = await idbSet('projects', { at: stamp, list: listCopy });
    const okIdbRecovery = await idbSet('recovery', { at: stamp, doc: docCopy });
    checkStoragePressure();
    const ok = okDoc && okIndex && okIdbDoc && okIdbProjects;
    if (ok) {
      if (seq === writeSeq) {
        storageDirty = false;
        setSaveState('saved');
      }
      lastLocalWrite = stamp;
      notifyTabs('flushed', stamp, listCopy);
    } else {
      storageDirty = true;
      setSaveState('error');
      warnSaveFailed();
      if (!flushTimer) scheduleFlush(2000);
    }
    return ok;
  } finally {
    flushInFlight = false;
  }
}

function scheduleRecovery() {
  if (storageWiped || !doc) return;
  clearTimeout(recoveryTimer);
  recoveryTimer = setTimeout(() => {
    if (storageWiped || !doc) return;
    idbSet('recovery', { at: Date.now(), doc: JSON.parse(JSON.stringify(doc)) });
  }, 200);
}

function exportBackup() {
  const payload = JSON.stringify({ app: 'diapos-backup', version: 1, exported: new Date().toISOString(), projects: projectsCache, currentDoc: doc }, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'diapos-sauvegarde-' + new Date().toISOString().slice(0, 10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  toast('Sauvegarde complète exportée.');
}

function parseDocPayload(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.doc && parsed.at) return parsed;
    if (parsed && Array.isArray(parsed.slides) && parsed.slides.length) return { at: 0, doc: parsed };
  } catch (err) {}
  return null;
}

function parseProjectsPayload(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return { at: 0, list: parsed };
    if (parsed && Array.isArray(parsed.index)) return { at: parsed.at || 0, list: parsed.index };
  } catch (err) {}
  return null;
}

function normalizeProject(project) {
  if (!project || !project.id) return null;
  return {
    id: project.id,
    title: project.title || 'Sans titre',
    created: project.created || 0,
    updated: project.updated || 0,
    slides: project.slides || (project.doc ? project.doc.slides.length : 0),
    favorite: !!project.favorite,
    folder: project.folder || '',
    deleted: !!project.deleted,
    deletedAt: project.deletedAt || 0,
    doc: project.doc || null,
    versions: Array.isArray(project.versions) ? project.versions : [],
  };
}

async function loadStorage() {
  projectsCache = [];
  doc = null;
  const idbDoc = await idbGet('doc');
  const idbProjects = await idbGet('projects');
  if (!idbProjects && !idbDoc) {
    const lsDocFallback = parseDocPayload((() => { try { return localStorage.getItem('diapos-doc-v1'); } catch (err) { return null; } })());
    const lsProjectsFallback = parseProjectsPayload((() => { try { return localStorage.getItem('diapos-projects-v1'); } catch (err) { return null; } })());
    if (lsDocFallback && lsDocFallback.doc && Array.isArray(lsDocFallback.doc.slides) && lsDocFallback.doc.slides.length) doc = lsDocFallback.doc;
    if (lsProjectsFallback && Array.isArray(lsProjectsFallback.list)) projectsCache = lsProjectsFallback.list.map(normalizeProject).filter(Boolean);
    return;
  }
  const lsDoc = parseDocPayload((() => { try { return localStorage.getItem('diapos-doc-v1'); } catch (err) { return null; } })());
  const lsProjects = parseProjectsPayload((() => { try { return localStorage.getItem('diapos-projects-v1'); } catch (err) { return null; } })());
  const bestDoc = (!lsDoc || (idbDoc && idbDoc.doc && idbDoc.at > lsDoc.at)) ? idbDoc : lsDoc;
  const bestProjects = (!lsProjects || (idbProjects && idbProjects.list && idbProjects.at > lsProjects.at)) ? idbProjects : lsProjects;
  if (bestDoc && bestDoc.doc && Array.isArray(bestDoc.doc.slides) && bestDoc.doc.slides.length) doc = bestDoc.doc;
  if (bestProjects && Array.isArray(bestProjects.list)) projectsCache = bestProjects.list.map(normalizeProject).filter(Boolean);
  let recovery = null;
  try { const raw = localStorage.getItem('diapos-recovery'); if (raw) recovery = JSON.parse(raw); } catch (err) {}
  const idbRecovery = await idbGet('recovery');
  if (!recovery || (idbRecovery && (idbRecovery.at || 0) > (recovery.at || 0))) recovery = idbRecovery;
  try { localStorage.removeItem('diapos-recovery'); } catch (err) {}
  idbDel('recovery');
  if (recovery && recovery.doc && doc && recovery.at > bestDoc.at + 500) {
    try {
      if (JSON.stringify(recovery.doc) !== JSON.stringify(doc) && window.confirm('Une session précédente n’a pas été enregistrée complètement. Restaurer la dernière session retrouvée ?')) {
        doc = recovery.doc;
        toast('Session précédente restaurée.');
      }
    } catch (err) {}
  }
}

let projectsSearch = '';
let projectsSort = 'updated';
let projectsFolder = 'all';
let projectsMode = 'list';

function loadProjects() {
  return projectsCache;
}

function saveProjects(list) {
  projectsCache = list;
  scheduleFlush(500);
}

function persistProject(force, touch) {
  if (!doc) return;
  if (!doc.projectId) doc.projectId = uid();
  const list = loadProjects();
  const now = Date.now();
  let project = list.find((x) => x.id === doc.projectId);
  if (!project) {
    project = { id: doc.projectId, created: now, updated: now, favorite: false, folder: '', versions: [] };
    list.push(project);
  }
  project.title = doc.title || 'Sans titre';
  if (touch !== false) project.updated = now;
  project.slides = doc.slides.length;
  project.doc = doc;
  project.versions = project.versions || [];
  if (force || !project.versions.length || now - project.versions[project.versions.length - 1].at > 60000) {
    try {
      project.versions.push({ at: now, doc: JSON.parse(JSON.stringify(doc)) });
    } catch {}
    if (project.versions.length > 8) project.versions = project.versions.slice(-8);
  }
  saveProjects(list);
  if (force) scheduleFlush(0);
}

function openProjectById(id) {
  const project = loadProjects().find((x) => x.id === id);
  if (!project || !project.doc) return;
  persistProject();
  doc = JSON.parse(JSON.stringify(project.doc));
  doc.projectId = project.id;
  $('#doc-title').value = doc.title;
  current = 0;
  selectedId = null;
  selectionIds = [];
  editingTextId = null;
  history = [snapshot()];
  historyIndex = 0;
  commit();
  closeProjects();
  openEditorView();
  toast('Présentation « ' + project.title + ' » ouverte.');
}

function renameProjectPrompt() {
  const name = window.prompt('Nouveau nom de la présentation :', doc.title || '');
  if (name === null) return;
  doc.title = name.trim() || doc.title;
  $('#doc-title').value = doc.title;
  commit();
  renderAll();
  toast('Présentation renommée.');
}

function saveProjectAs() {
  doc = JSON.parse(JSON.stringify(doc));
  doc.projectId = uid();
  doc.title = (doc.title || 'Sans titre') + ' — copie';
  $('#doc-title').value = doc.title;
  history = [snapshot()];
  historyIndex = 0;
  commit();
  renderAll();
  toast('Nouvelle copie enregistrée : « ' + doc.title + ' ».');
}

function duplicateProjectById(id) {
  const project = loadProjects().find((x) => x.id === id);
  if (!project || !project.doc) return;
  const copy = JSON.parse(JSON.stringify(project));
  copy.id = uid();
  copy.title = project.title + ' — copie';
  copy.doc.projectId = copy.id;
  copy.created = Date.now();
  copy.updated = Date.now();
  copy.favorite = false;
  copy.deleted = false;
  copy.deletedAt = 0;
  copy.versions = [];
  const list = loadProjects();
  list.push(copy);
  saveProjects(list);
  renderProjects();
  toast('Copie créée.');
}

function deleteProjectById(id) {
  const project = loadProjects().find((x) => x.id === id);
  if (!project) return;
  if (!window.confirm('Mettre « ' + (project.title || 'Sans titre') + ' » à la corbeille ? Vous pourrez la restaurer depuis l’accueil.')) return;
  project.deleted = true;
  project.deletedAt = Date.now();
  saveProjects(projectsCache);
  renderProjects();
  refreshHome();
  toast('Présentation déplacée dans la corbeille.');
}

function toggleFavoriteProject(id) {
  const list = loadProjects();
  const project = list.find((x) => x.id === id);
  if (!project) return;
  project.favorite = !project.favorite;
  saveProjects(list);
  renderProjects();
}

function setProjectFolder(id) {
  const project = loadProjects().find((x) => x.id === id);
  if (!project) return;
  const name = window.prompt('Nom du dossier (vide = aucun) :', project.folder || '');
  if (name === null) return;
  project.folder = name.trim();
  saveProjects(loadProjects());
  renderProjects();
}

function restoreVersion(index) {
  const project = loadProjects().find((x) => x.id === (doc && doc.projectId));
  if (!project || !project.versions || !project.versions[index]) return;
  if (!window.confirm('Restaurer cette version ? Le contenu actuel sera remplacé.')) return;
  doc = JSON.parse(JSON.stringify(project.versions[index].doc));
  doc.projectId = project.id;
  $('#doc-title').value = doc.title;
  current = 0;
  selectedId = null;
  selectionIds = [];
  history = [snapshot()];
  historyIndex = 0;
  commit();
  renderAll();
  closeProjects();
  toast('Version restaurée.');
}

function fmtDate(timestamp) {
  return new Date(timestamp).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function openProjects(mode) {
  saveDoc();
  persistProject();
  projectsMode = mode || 'list';
  $('#projects-overlay').hidden = false;
  renderProjects();
}

function closeProjects() {
  $('#projects-overlay').hidden = true;
  projectsMode = 'list';
}

function renderProjects() {
  const grid = $('#projects-grid');
  const sub = $('#projects-sub');
  const folderSelect = $('#projects-folder');
  if (!grid) return;
  if (!folderSelect && projectsMode !== 'versions') return;
  let projects = loadProjects().filter((p) => p.doc && !p.deleted);
  if (projectsMode === 'versions') {
    if (folderSelect) folderSelect.hidden = true;
    const project = projects.find((p) => p.id === (doc && doc.projectId));
    sub.hidden = false;
    sub.innerHTML = '';
    const back = document.createElement('button');
    back.className = 'link-btn';
    back.textContent = 'Retour aux présentations';
    back.addEventListener('click', () => { projectsMode = 'list'; renderProjects(); });
    sub.appendChild(back);
    const title = document.createElement('p');
    title.className = 'projects-subtitle';
    title.textContent = 'Versions de « ' + ((project && project.title) || 'Sans titre') + ' » (8 max, une par minute de travail)';
    sub.appendChild(title);
    const versions = (project && project.versions) || [];
    if (!versions.length) {
      const empty = document.createElement('p');
      empty.className = 'projects-subtitle';
      empty.textContent = 'Aucune version archivée pour le moment.';
      sub.appendChild(empty);
    }
    versions.slice().reverse().forEach((version) => {
      const reversedIndex = versions.length - 1 - versions.indexOf(version);
      const row = document.createElement('div');
      row.className = 'version-row';
      const label = document.createElement('span');
      label.textContent = fmtDate(version.at) + ' — ' + (version.doc.slides ? version.doc.slides.length : '?') + ' diapositive(s)';
      row.appendChild(label);
      const restore = document.createElement('button');
      restore.textContent = 'Restaurer';
      restore.addEventListener('click', () => restoreVersion(reversedIndex));
      row.appendChild(restore);
      sub.appendChild(row);
    });
    grid.innerHTML = '';
    return;
  }
  if (folderSelect) folderSelect.hidden = false;
  sub.hidden = true;
  const folders = Array.from(new Set(projects.map((p) => p.folder).filter(Boolean)));
  folderSelect.innerHTML = '';
  [['all', 'Tous les dossiers'], ['none', 'Sans dossier']].concat(folders.map((f) => [f, '📁 ' + f])).forEach(([value, label]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    if (value === projectsFolder) option.selected = true;
    folderSelect.appendChild(option);
  });
  if (projectsSearch) {
    const q = projectsSearch.toLowerCase();
    projects = projects.filter((p) => (p.title || '').toLowerCase().includes(q));
  }
  if (projectsFolder === 'none') projects = projects.filter((p) => !p.folder);
  else if (projectsFolder !== 'all') projects = projects.filter((p) => p.folder === projectsFolder);
  if (projectsSort === 'name') projects.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'fr'));
  else if (projectsSort === 'created') projects.sort((a, b) => (b.created || 0) - (a.created || 0));
  else projects.sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || (b.updated || 0) - (a.updated || 0));

  grid.innerHTML = '';
  const newCard = document.createElement('button');
  newCard.className = 'project-card new';
  newCard.innerHTML = '<b>+ Nouvelle présentation</b><span>Partir d\u2019une page blanche</span>';
  newCard.addEventListener('click', () => {
    closeProjects();
    doc = defaultDoc();
    doc.projectId = uid();
    $('#doc-title').value = doc.title;
    current = 0;
    selectedId = null;
    selectionIds = [];
    history = [snapshot()];
    historyIndex = 0;
    commit();
    renderAll();
  });
  grid.appendChild(newCard);

  projects.forEach((project) => {
    grid.appendChild(projectCard(project));
  });
  if (!projects.length) {
    const empty = document.createElement('p');
    empty.className = 'projects-subtitle';
    empty.textContent = projectsSearch ? 'Aucune présentation ne correspond.' : 'Créez votre première présentation !';
    grid.appendChild(empty);
  }
  grid.querySelectorAll('.project-thumb').forEach((thumb) => {
    const inner = thumb.querySelector('.thumb-inner');
    if (!inner) return;
    const scale = (thumb.clientWidth || 240) / SLIDE_W;
    inner.style.transform = 'scale(' + scale + ')';
    inner.style.left = Math.max(0, (thumb.clientWidth - SLIDE_W * scale) / 2) + 'px';
    inner.style.top = Math.max(0, (thumb.clientHeight - SLIDE_H * scale) / 2) + 'px';
  });
  refreshHome();
}

function projectCard(project) {
  const card = document.createElement('div');
  card.className = 'project-card';
  const thumb = document.createElement('div');
  thumb.className = 'project-thumb';
  const inner = document.createElement('div');
  inner.className = 'thumb-inner';
  try {
    renderSlideInto(inner, project.doc.slides[0], false);
  } catch {}
  thumb.appendChild(inner);
  const meta = document.createElement('div');
  meta.className = 'project-meta';
  const title = document.createElement('b');
  title.textContent = project.title || 'Sans titre';
  const info = document.createElement('span');
  info.textContent = fmtDate(project.updated || Date.now()) + ' · ' + (project.doc.slides ? project.doc.slides.length : 0) + ' diapo(s)' + (project.folder ? ' · 📁 ' + project.folder : '');
  meta.appendChild(title);
  meta.appendChild(info);
  const actions = document.createElement('div');
  actions.className = 'project-actions';
  const star = document.createElement('button');
  star.className = 'icon-btn' + (project.favorite ? ' active' : '');
  star.title = 'Favori';
  star.innerHTML = svgIcon(project.favorite ? 'star-filled' : 'star');
  star.addEventListener('click', (e) => { e.stopPropagation(); toggleFavoriteProject(project.id); });
  actions.appendChild(star);
  [['Renommer', () => { if (project.id === (doc && doc.projectId)) renameProjectPrompt(); else { const name = window.prompt('Nouveau nom :', project.title || ''); if (name !== null && name.trim()) { const list = loadProjects(); const p = list.find((x) => x.id === project.id); if (p) { p.title = name.trim(); saveProjects(list); renderProjects(); } } } }],
   ['Dupliquer', () => duplicateProjectById(project.id)],
   ['Dossier…', () => setProjectFolder(project.id)],
   ['Versions', () => { openProjectById(project.id); openProjects('versions'); }],
   ['Corbeille', () => deleteProjectById(project.id), 'danger'],
  ].forEach(([label, fn, cls]) => {
    const btn = document.createElement('button');
    if (cls) btn.className = cls;
    btn.textContent = label;
    btn.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    actions.appendChild(btn);
  });
  meta.appendChild(actions);
  card.appendChild(thumb);
  card.appendChild(meta);
  card.addEventListener('click', () => openProjectById(project.id));
  return card;
}

const MENUS = [
  { label: 'Fichier', items: [
    { label: 'Nouvelle présentation', action: newDoc },
    { label: 'Mes présentations…', action: () => goHome('proj') },
    { sep: true },
    { label: 'Enregistrer', shortcut: 'Ctrl+S', action: () => { saveDoc(); persistProject(true); toast('Présentation enregistrée.'); } },
    { label: 'Enregistrer sous…', action: saveProjectAs },
    { label: 'Renommer…', action: renameProjectPrompt },
    { label: 'Dupliquer', action: saveProjectAs },
    { sep: true },
    { label: 'Restaurer une version…', action: () => openProjects('versions') },
    { sep: true },
    { label: 'Importer un .json…', action: () => $('#file-import').click() },
    { label: 'Exporter un .json…', action: exportJson },
    { label: 'Sauvegarde complète (tous les projets)…', action: exportBackup },
  ] },
  { label: 'Éditer', items: [
    { label: 'Annuler', shortcut: 'Ctrl+Z', action: undo, disabled: () => historyIndex <= 0 },
    { label: 'Rétablir', shortcut: 'Ctrl+Y', action: redo, disabled: () => historyIndex >= history.length - 1 },
    { sep: true },
    { label: 'Couper', shortcut: 'Ctrl+X', action: cutSelected, disabled: noSelection },
    { label: 'Copier', shortcut: 'Ctrl+C', action: copySelected, disabled: noSelection },
    { label: 'Coller', shortcut: 'Ctrl+V', action: pasteClipboard, disabled: () => !clipboard },
    { label: 'Dupliquer', shortcut: 'Ctrl+D', action: duplicateSelected, disabled: noSelection },
    { label: 'Supprimer', shortcut: 'Suppr', action: deleteSelected, disabled: noSelection },
    { sep: true },
    { label: 'Tout sélectionner', shortcut: 'Ctrl+A', action: selectAllElements },
    { label: 'Grouper', shortcut: 'Ctrl+G', action: groupSelected, disabled: () => selectionElements().length < 2 },
    { label: 'Dégrouper', shortcut: 'Ctrl+Maj+G', action: ungroupSelected, disabled: () => !selectionElements().some((el) => el.groupId) },
    { sep: true },
    { label: 'Verrouiller', action: lockSelected, disabled: noSelection },
    { label: 'Déverrouiller tout', action: unlockAllElements, disabled: () => !currentSlide().elements.some((el) => el.locked) },
    { sep: true },
    { label: 'Aligner', disabled: () => selectionElements().length < 2, sub: [
      { label: 'À gauche', action: () => alignSelection('left') },
      { label: 'Centrer horizontalement', action: () => alignSelection('hcenter') },
      { label: 'À droite', action: () => alignSelection('right') },
      { label: 'En haut', action: () => alignSelection('top') },
      { label: 'Centrer verticalement', action: () => alignSelection('vcenter') },
      { label: 'En bas', action: () => alignSelection('bottom') },
    ] },
    { label: 'Distribuer', disabled: () => selectionElements().length < 3, sub: [
      { label: 'Horizontalement', action: () => distributeSelection('h') },
      { label: 'Verticalement', action: () => distributeSelection('v') },
    ] },
    { sep: true },
    { label: 'Copier le style', shortcut: 'Ctrl+Maj+C', action: copyStyle, disabled: noSelection },
    { label: 'Coller le style', shortcut: 'Ctrl+Maj+V', action: pasteStyle, disabled: () => !styleClipboard || noSelection() },
  ] },
  { label: 'Insérer', items: [
    { label: 'Zone de texte', action: () => addElement('text') },
    { label: 'Titre', action: () => addElement('text', { text: 'Titre de section', fontSize: 44, bold: true, w: 600, h: 70 }) },
    { label: 'Sous-titre', action: () => addElement('text', { text: 'Sous-titre', fontSize: 24, w: 500, h: 40, opacity: .85 }) },
    { sep: true },
    { label: 'Rectangle', action: () => addElement('rect') },
    { label: 'Ellipse', action: () => addElement('ellipse') },
    { label: 'Triangle', action: () => addElement('triangle') },
    { label: 'Étoile', action: () => addElement('star') },
    { label: 'Ligne', action: () => addElement('line') },
    { label: 'Flèche', action: () => addElement('arrow') },
    { label: 'Losange', action: () => addElement('diamond') },
    { sep: true },
    { label: 'Tableau 3 × 3', action: () => addElement('table') },
    { label: 'Diagramme en barres', action: () => addElement('chart') },
    { label: 'Image depuis l’ordinateur…', action: () => { pendingImageReplace = null; $('#file-image').click(); } },
    { sep: true },
    { label: 'Numéro de page', action: insertPageNumber },
    { label: 'Arrière-plan dégradé…', sub: GRADIENTS.map(([name, css]) => ({ label: name, action: () => applyGradient(css) })) },
  ] },
  { label: 'Diapositive', items: [
    { label: 'Nouvelle diapositive', action: addSlide },
    { label: 'Dupliquer la diapositive', action: () => duplicateSlide(current) },
    { label: 'Supprimer la diapositive', action: () => deleteSlide(current) },
    { sep: true },
    { label: 'Restaurer une version…', action: () => openProjects('versions') },
    { sep: true },
    { label: 'Lancer depuis le début', shortcut: 'F5', action: presentFromStart },
    { label: 'Lancer de la diapositive courante', action: present },
    { sep: true },
    { label: 'Transition…', sub: TRANSITIONS.map(([value, label]) => ({ label: label, action: () => { currentSlide().transition = value; commit(); } })) },
  ] },
  { label: 'Affichage', items: [
    { label: 'Zoom avant', shortcut: 'Ctrl + molette', action: () => setZoom(0.1) },
    { label: 'Zoom arrière', action: () => setZoom(-0.1) },
    { label: 'Zoom 100 %', action: () => { userZoom = 1; fitCanvas(); } },
    { label: 'Ajuster à l’écran', action: resetZoom },
    { sep: true },
    { label: 'Plein écran', action: toggleFullscreen },
    { label: 'Vérifier la mise en page', action: runLayoutCheck },
    { sep: true },
    { label: 'Panneau des diapositives', check: () => !$('#slides-panel').hidden, action: () => { $('#slides-panel').hidden = !$('#slides-panel').hidden; setTimeout(fitCanvas, 0); } },
    { label: 'Panneau des propriétés', check: () => !$('#props-panel').hidden, action: () => { $('#props-panel').hidden = !$('#props-panel').hidden; setTimeout(fitCanvas, 0); } },
  ] },
  { label: 'Paramètres', items: [
    { label: 'Clé API Mistral…', action: openAi },
    { sep: true },
    { label: 'Raccourcis clavier', shortcut: 'F1', action: openHelp },
    { label: 'Mes présentations…', action: () => goHome('proj') },
    { sep: true },
    { label: 'Effacer toutes les données locales', danger: true, action: wipeAllData },
  ] },
];;

let openMenuIndex = null;
let menuHoverArmed = false;
document.addEventListener('pointermove', () => { menuHoverArmed = true; }, true);
let menuDropdown = null;

function buildMenubar() {
  const bar = $('#menubar');
  if (!bar) return;
  bar.setAttribute('role', 'menubar');
  MENUS.forEach((menu, index) => {
    const btn = document.createElement('button');
    btn.className = 'menubar-btn';
    btn.textContent = menu.label;
    btn.dataset.index = String(index);
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleMenu(index);
    });
    btn.addEventListener('pointerenter', () => {
      if (menuHoverArmed && openMenuIndex !== null && openMenuIndex !== index) toggleMenu(index);
    });
    btn.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
        event.preventDefault();
        menuOpenedFromKeyboard = true;
        toggleMenu(index);
        focusMenuRow(0);
      } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const buttons = Array.from(document.querySelectorAll('#menubar .menubar-btn'));
        const at = buttons.indexOf(btn);
        const next = buttons[(at + (event.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
        if (openMenuIndex === index) {
          menuOpenedFromKeyboard = true;
          toggleMenu(buttons.indexOf(next));
          focusMenuRow(0);
        } else next.focus();
      }
    });
    bar.appendChild(btn);
  });
}

function menuRows() {
  if (!menuDropdown) return [];
  return Array.from(menuDropdown.querySelectorAll('.menu-item')).filter((row) => !row.disabled);
}

function focusMenuRow(index) {
  const rows = menuRows();
  if (!rows.length) return;
  (rows[clamp(index, 0, rows.length - 1)] || rows[0]).focus();
}

let menuOpenedFromKeyboard = false;

function toggleMenu(index) {
  menuHoverArmed = false;
  if (openMenuIndex === index) { closeMenu(); return; }
  closeMenu();
  openMenuIndex = index;
  const btn = document.querySelectorAll('#menubar .menubar-btn')[index];
  if (!btn) return;
  btn.classList.add('open');
  btn.setAttribute('aria-expanded', 'true');
  menuDropdown = buildDropdown(MENUS[index].items, false, MENUS[index].label);
  const rect = btn.getBoundingClientRect();
  menuDropdown.style.left = rect.left + 'px';
  menuDropdown.style.top = rect.bottom + 'px';
  document.body.appendChild(menuDropdown);
  clampDropdown(menuDropdown);
  const box = menuDropdown.getBoundingClientRect();
  if (box.bottom > window.innerHeight - 10) {
    menuDropdown.style.maxHeight = (window.innerHeight - rect.bottom - 12) + 'px';
    menuDropdown.style.overflowY = 'auto';
  }
}

const MENU_MARGIN = 10;

function svgIcon(name) {
  return '<svg class="ico" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
}

const MENU_HEAD_ICONS = {
  'Fichier': 'folder',
  'Éditer': 'pencil',
  'Insérer': 'plus',
  'Diapositive': 'layout-template',
  'Affichage': 'eye',
  'Paramètres': 'help',
  'Exporter': 'download',
  'Partager': 'share',
};

const MENU_ICONS = {
  'Nouvelle présentation': 'plus',
  'Mes présentations…': 'folder',
  'Enregistrer': 'check',
  'Enregistrer sous…': 'download',
  'Renommer…': 'pencil',
  'Dupliquer': 'copy',
  'Restaurer une version…': 'undo',
  'Importer un .json…': 'folder',
  'Exporter un .json…': 'download',
  'Sauvegarde complète (tous les projets)…': 'download',
  'Annuler': 'undo',
  'Rétablir': 'redo',
  'Couper': 'scissors',
  'Copier': 'copy',
  'Coller': 'clipboard',
  'Supprimer': 'trash',
  'Tout sélectionner': 'grid',
  'Grouper': 'layers',
  'Dégrouper': 'layers',
  'Verrouiller': 'lock',
  'Déverrouiller tout': 'unlock',
  'Aligner': 'grid',
  'Distribuer': 'grid',
  'Copier le style': 'copy',
  'Coller le style': 'clipboard',
  'Zone de texte': 'type',
  'Titre': 'type',
  'Sous-titre': 'type',
  'Rectangle': 'shapes',
  'Ellipse': 'shapes',
  'Triangle': 'shapes',
  'Étoile': 'shapes',
  'Ligne': 'shapes',
  'Flèche': 'shapes',
  'Losange': 'shapes',
  'Tableau 3 × 3': 'grid',
  'Diagramme en barres': 'monitor',
  'Image depuis l’ordinateur…': 'image',
  'Numéro de page': 'grid',
  'Arrière-plan dégradé…': 'palette',
  'Nouvelle diapositive': 'plus',
  'Dupliquer la diapositive': 'copy',
  'Supprimer la diapositive': 'trash',
  'Lancer depuis le début': 'play',
  'Lancer de la diapositive courante': 'play',
  'Transition…': 'sparkles',
  'Zoom avant': 'zoom-in',
  'Zoom arrière': 'zoom-out',
  'Zoom 100 %': 'maximize',
  'Ajuster à l’écran': 'maximize',
  'Plein écran': 'monitor',
  'Vérifier la mise en page': 'check',
  'Panneau des diapositives': 'eye',
  'Panneau des propriétés': 'eye',
  'Clé API Mistral…': 'sparkles',
  'Raccourcis clavier': 'help',
  'Effacer toutes les données locales': 'trash',
};

function clampDropdown(menu) {
  const apply = () => {
    menu.style.width = 'max-content';
    menu.style.maxWidth = (window.innerWidth - MENU_MARGIN * 2) + 'px';
    const box = menu.getBoundingClientRect();
    if (!box.width) return;
    const sl = parseFloat(menu.style.left);
    const stop = parseFloat(menu.style.top);
    const offX = Number.isNaN(sl) ? 0 : box.left - sl;
    const offY = Number.isNaN(stop) ? 0 : box.top - stop;
    if (!Number.isNaN(sl)) {
      let next = sl + offX;
      if (box.right > window.innerWidth - MENU_MARGIN) {
        next = window.innerWidth - MENU_MARGIN - box.width;
      }
      if (next < MENU_MARGIN) next = MENU_MARGIN;
      if (Math.abs(next - (sl + offX)) > 0.5) menu.style.left = (next - offX) + 'px';
    } else if (box.left < MENU_MARGIN) {
      menu.style.left = MENU_MARGIN + 'px';
      menu.style.right = 'auto';
    }
    if (box.top < MENU_MARGIN) menu.style.top = (MENU_MARGIN - offY) + 'px';
  };
  apply();
  requestAnimationFrame(apply);
}

function buildDropdown(items, nested, title) {
  const box = document.createElement('div');
  box.className = 'menu-dropdown' + (nested ? ' nested' : '');
  box.setAttribute('role', 'menu');
  if (title) {
    const head = document.createElement('div');
    head.className = 'menu-head';
    const headIco = MENU_HEAD_ICONS[title];
    if (headIco) head.innerHTML = '<span class="head-ico">' + svgIcon(headIco) + '</span>';
    const headLabel = document.createElement('span');
    headLabel.textContent = title;
    head.appendChild(headLabel);
    box.appendChild(head);
  }
  items.forEach((item) => {
    if (item.sep) {
      const s = document.createElement('div');
      s.className = 'menu-sep';
      s.setAttribute('role', 'separator');
      box.appendChild(s);
      return;
    }
    const row = document.createElement('button');
    row.className = 'menu-item' + (item.danger ? ' danger' : '');
    const disabled = item.disabled && item.disabled();
    if (disabled) row.classList.add('disabled');
    row.disabled = !!disabled;
    row.setAttribute('role', 'menuitem');
    if (disabled) row.setAttribute('aria-disabled', 'true');
    if (item.sub) row.setAttribute('aria-haspopup', 'true');
    const label = document.createElement('span');
    label.className = 'menu-label';
    label.textContent = item.label;
    row.appendChild(label);
    const icoName = MENU_ICONS[item.label];
    if (icoName && !nested) {
      const ic = document.createElement('span');
      ic.className = 'm-ico';
      ic.innerHTML = svgIcon(icoName);
      row.insertBefore(ic, label);
    }
    if (item.check) {
      const c = document.createElement('span');
      c.className = 'menu-check';
      c.innerHTML = item.check() ? svgIcon('check') : '';
      row.appendChild(c);
    }
    if (item.sub) {
      const arrow = document.createElement('span');
      arrow.className = 'menu-arrow';
      arrow.innerHTML = svgIcon('chevron-right');
      row.appendChild(arrow);
      const openSub = () => {
        box.querySelectorAll('.menu-dropdown.nested').forEach((n) => n.remove());
        const sub = buildDropdown(item.sub, true);
        const r = row.getBoundingClientRect();
        sub.style.left = Math.max(r.right - 6, 60) + 'px';
        sub.style.top = r.top + 'px';
        box.appendChild(sub);
        const sBox = sub.getBoundingClientRect();
        if (sBox.width) {
          const offX = sBox.left - (parseFloat(sub.style.left) || 0);
          const offY = sBox.top - (parseFloat(sub.style.top) || 0);
          let vx = sBox.left;
          let vy = sBox.top;
          if (sBox.right > window.innerWidth - MENU_MARGIN) {
            vx = Math.max(MENU_MARGIN, r.left - sBox.width - 6);
          }
          if (sBox.bottom > window.innerHeight - MENU_MARGIN) {
            vy = Math.max(MENU_MARGIN, window.innerHeight - MENU_MARGIN - sBox.height);
          }
          sub.style.left = (vx - offX) + 'px';
          sub.style.top = (vy - offY) + 'px';
          if (vy + sBox.height > window.innerHeight - MENU_MARGIN) {
            sub.style.maxHeight = Math.max(160, window.innerHeight - MENU_MARGIN * 2) + 'px';
            sub.style.overflowY = 'auto';
          }
        }
        clampDropdown(sub);
        return sub;
      };
      row.addEventListener('pointerenter', openSub);
      row.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowRight' || event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          const sub = openSub();
          const first = sub.querySelector('.menu-item:not(:disabled)');
          if (first) first.focus();
        }
      });
    } else if (item.shortcut) {
      const k = document.createElement('span');
      k.className = 'menu-shortcut';
      k.textContent = item.shortcut;
      row.appendChild(k);
    }
    if (!disabled && !item.sub) {
      row.addEventListener('click', () => {
        closeMenu();
        item.action();
      });
    }
    box.appendChild(row);
  });
  return box;
}

function closeMenu() {
  openMenuIndex = null;
  if (menuDropdown) { menuDropdown.remove(); menuDropdown = null; }
  document.querySelectorAll('#menubar .menubar-btn.open').forEach((btn) => {
    btn.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
  });
}

document.addEventListener('keydown', (event) => {
  if (!menuDropdown) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const rows = menuRows();
    if (!rows.length) return;
    const at = rows.indexOf(document.activeElement);
    const next = event.key === 'ArrowDown' ? (at + 1) % rows.length : (at <= 0 ? rows.length - 1 : at - 1);
    rows[next].focus();
  } else if (event.key === 'Home') {
    event.preventDefault();
    focusMenuRow(0);
  } else if (event.key === 'End') {
    event.preventDefault();
    focusMenuRow(menuRows().length - 1);
  } else if (event.key === 'Tab') {
    closeMenu();
  } else if (event.key === 'Escape') {
    event.preventDefault();
    const wasKeyboard = menuOpenedFromKeyboard;
    const anchorId = menuDropdown.dataset.anchor;
    const menuIndex = openMenuIndex;
    closeMenu();
    menuOpenedFromKeyboard = false;
    if (!wasKeyboard) return;
    const anchor = anchorId ? document.getElementById(anchorId) : null;
    if (anchor) anchor.focus();
    else {
      const buttons = document.querySelectorAll('#menubar .menubar-btn');
      const btn = menuIndex !== null ? buttons[menuIndex] : null;
      if (btn) btn.focus();
    }
  }
});

/* ===== V9 — rail latéral, menus ancrés, état de sauvegarde ===== */

function openAnchorMenu(anchor, items) {
  closeMenu();
  menuDropdown = buildDropdown(items, false, (anchor.textContent || '').trim().replace(/\s+/g, ' '));
  const rect = anchor.getBoundingClientRect();
  menuDropdown.style.top = rect.bottom + 6 + 'px';
  menuDropdown.style.right = Math.max(window.innerWidth - rect.right, MENU_MARGIN) + 'px';
  document.body.appendChild(menuDropdown);
  clampDropdown(menuDropdown);
  const box = menuDropdown.getBoundingClientRect();
  if (box.bottom > window.innerHeight - MENU_MARGIN) {
    menuDropdown.style.maxHeight = (window.innerHeight - rect.bottom - 14) + 'px';
    menuDropdown.style.overflowY = 'auto';
  }
  menuDropdown.dataset.anchor = anchor.id || '';
}

let activeRailTab = null;

function toggleRailTab(tab) {
  const panel = $('#side-panel');
  if (!panel) return;
  if (activeRailTab === tab) {
    activeRailTab = null;
    panel.hidden = true;
    document.querySelectorAll('.rail-btn').forEach((b) => b.classList.remove('active'));
    setTimeout(fitCanvas, 0);
    return;
  }
  activeRailTab = tab;
  document.querySelectorAll('.rail-btn').forEach((b) => b.classList.toggle('active', b.dataset.rail === tab));
  panel.hidden = false;
  panel.innerHTML = '';
  buildRailPanel(tab, panel);
  setTimeout(fitCanvas, 0);
}

const TEXT_PRESETS = [
  ['Titre', { text: 'Titre de section', fontSize: 44, bold: true, w: 600, h: 70 }],
  ['Sous-titre', { text: 'Sous-titre', fontSize: 24, w: 500, h: 40, opacity: .85 }],
  ['Corps de texte', { text: 'Votre texte ici.\nDouble-cliquez pour le modifier.', fontSize: 18, w: 420, h: 90 }],
  ['Liste à puces', { text: '— Premier point\n— Deuxième point\n— Troisième point', fontSize: 20, w: 420, h: 140 }],
  ['Citation', { text: '« Une belle idée, bien racontée. »', fontSize: 30, italic: true, w: 480, h: 100 }],
  ['Chiffre clé', { text: '98 %', fontSize: 96, bold: true, w: 400, h: 140 }],
];

const RAIL_SHAPES = [
  ['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['triangle', 'Triangle'],
  ['star', 'Étoile'], ['diamond', 'Losange'], ['line', 'Ligne'],
  ['arrow', 'Flèche'], ['table', 'Tableau'], ['chart', 'Graphique'],
];

const BG_COLORS = ['#ffffff', '#f6f5f2', '#efe9dd', '#1d1130', '#0c2431', '#12291b', '#2d0f1e', '#17181c', '#312e81', '#6c5ce7'];

function buildRailPanel(tab, panel) {
  if (tab === 'templates') {
    if (currentSlide() && currentSlide().elements.length === 0) {
      panel.appendChild(propGroup('Diapositive vide', [htmlRow('<p class="hint">Cette diapositive est vide : choisissez une mise en page ci-dessous pour partir d\'une base bien organisée.</p>')]));
    }
    panel.appendChild(propGroup('Mise en page', [chipGrid(TEMPLATES.map((template) => ({
      label: template.name,
      onClick: () => applyTemplate(template),
    })))]));
    const group = propGroup('Présentations complètes', []);
    const grid = document.createElement('div');
    grid.style.display = 'flex';
    grid.style.flexDirection = 'column';
    grid.style.gap = '10px';
    PACKS.forEach((pack) => {
      const card = packCard(pack);
      card.style.width = '100%';
      grid.appendChild(card);
    });
    group.appendChild(grid);
    panel.appendChild(group);
    requestAnimationFrame(() => scalePreviews(panel));
  } else if (tab === 'text') {
    panel.appendChild(propGroup('Ajouter du texte', [actionRow(TEXT_PRESETS.map(([label, extra]) => [label, () => addElement('text', extra)]))]));
    panel.appendChild(propGroup('Astuce', [htmlRow('<p class="hint">Double-cliquez sur le fond de la diapositive pour créer un texte à l’endroit du clic.</p>')]));
  } else if (tab === 'elements') {
    panel.appendChild(propGroup('Formes et contenus', [actionRow(RAIL_SHAPES.map(([type, label]) => [label, () => addElement(type)]))]));
  } else if (tab === 'images') {
    const group = propGroup('Vos images', [htmlRow('<p class="hint">Importez une image depuis votre ordinateur. Elle est intégrée à la présentation (4 Mo maximum).</p>')]);
    const row = document.createElement('div');
    row.className = 'prop-actions';
    const btn = document.createElement('button');
    btn.className = 'primary';
    btn.textContent = 'Choisir une image…';
    btn.addEventListener('click', () => { pendingImageReplace = null; $('#file-image').click(); });
    row.appendChild(btn);
    group.appendChild(row);
    panel.appendChild(group);
  } else if (tab === 'backgrounds') {
    panel.appendChild(propGroup('Thèmes', [themeChipGrid()]));
    panel.appendChild(buildCustomThemeCreator());
    panel.appendChild(propGroup('Couleurs unies', [swatchRow(BG_COLORS)]));
    panel.appendChild(propGroup('Dégradés', [gradientGrid()]));
  }
}

function buildCustomThemeCreator() {
  const base = activeTheme || THEMES[0];
  const draft = {
    name: 'Mon thème',
    bg: typeof base.bg === 'string' && base.bg.startsWith('#') ? base.bg : '#1d1130',
    text: base.text,
    accent: base.accent,
    accent2: base.accent2,
    fontTitle: base.fontTitle || 'Georgia',
    fontBody: base.fontBody || 'Arial',
    custom: true,
  };
  let nameInput = null;

  const preview = () => {
    applyThemeToSlide(currentSlide(), draft);
    renderSlide();
    renderThumbs();
  };

  const applyDraft = () => {
    draft.name = (nameInput && nameInput.value.trim()) || 'Mon thème';
    applyTheme(draft);
  };

  const saveDraft = () => {
    const name = (nameInput && nameInput.value.trim()) || 'Mon thème';
    if (customThemes.some((t) => t.name === name) && !window.confirm('Un thème personnalisé nommé « ' + name + ' » existe déjà. Le remplacer ?')) return;
    customThemes = customThemes.filter((t) => t.name !== name);
    customThemes.push({ name, bg: draft.bg, text: draft.text, accent: draft.accent, accent2: draft.accent2, fontTitle: draft.fontTitle, fontBody: draft.fontBody, custom: true });
    persistCustomThemes();
    refreshThemeUI();
    toast('Thème « ' + name + ' » enregistré. Il apparaît maintenant dans la liste des thèmes.');
  };

  const nameRow = propRow('Nom du thème', document.createElement('input'));
  nameInput = nameRow.querySelector('input');
  nameInput.type = 'text';
  nameInput.value = draft.name;
  nameInput.maxLength = 40;
  nameInput.spellcheck = false;

  const group = propGroup('Créer mon thème', [
    htmlRow('<p class="hint">Composez vos couleurs et vos polices, prévisualisez sur la diapositive courante, puis appliquez-les à toute la présentation ou enregistrez-les comme thème réutilisable.</p>'),
    colorRow('Fond', draft.bg, (value) => { draft.bg = value; preview(); }, () => commit()),
    colorRow('Texte', draft.text, (value) => { draft.text = value; preview(); }, () => commit()),
    colorRow('Accent', draft.accent, (value) => { draft.accent = value; preview(); }, () => commit()),
    colorRow('Accent 2', draft.accent2, (value) => { draft.accent2 = value; preview(); }, () => commit()),
    selectRow('Police des titres', draft.fontTitle, FONT_OPTIONS, (value) => { draft.fontTitle = value; preview(); commit(); }),
    selectRow('Police du texte', draft.fontBody, FONT_OPTIONS, (value) => { draft.fontBody = value; preview(); commit(); }),
    nameRow,
  ]);

  group.appendChild(actionRow([
    ['Appliquer à la présentation', applyDraft],
    ['Enregistrer ce thème', saveDraft, 'primary'],
  ]));
  return group;
}

function swatchRow(colors) {
  const row = document.createElement('div');
  row.className = 'swatch-row';
  colors.forEach((color) => {
    const swatch = document.createElement('button');
    swatch.className = 'swatch';
    swatch.style.background = color;
    swatch.title = color;
    swatch.addEventListener('click', () => {
      currentSlide().background = color;
      saveDoc();
      renderSlide();
      renderThumbs();
      commit();
    });
    row.appendChild(swatch);
  });
  return row;
}

function copyDocText() {
  const lines = [doc.title || 'Présentation'];
  doc.slides.forEach((slide, index) => {
    lines.push('', '— Diapositive ' + (index + 1) + ' —');
    slide.elements.filter((el) => el.type === 'text' && el.text).forEach((el) => lines.push(el.text));
  });
  const payload = lines.join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(payload).then(() => toast('Texte de la présentation copié.'), () => toast('Copie impossible dans ce navigateur.'));
  } else toast('Copie impossible dans ce navigateur.');
}

async function shareDoc() {
  if (navigator.share && navigator.canShare) {
    try {
      const payload = JSON.stringify({ app: 'diapos', version: 1, doc }, null, 2);
      const file = new File([payload], (doc.title || 'presentation').replace(/[^\w\-\u00c0-\u017f ]+/gi, '') + '.json', { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: doc.title || 'Présentation Diapos' });
        return;
      }
      if (navigator.canShare({ title: doc.title || 'Présentation Diapos', text: doc.title || 'Présentation Diapos' })) {
        await navigator.share({ title: doc.title || 'Présentation Diapos', text: 'Ma présentation « ' + (doc.title || 'Sans titre') + ' » créée avec Diapos.' });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  openAnchorMenu($('#btn-share'), [
    { label: 'Copier le texte de la présentation', action: copyDocText },
    { label: 'Fichier .json (à transmettre)…', action: exportJson },
    { label: 'PDF / Impression…', action: printDoc },
  ]);
}

function setSaveState(state) {
  const chip = $('#save-state');
  if (!chip) return;
  chip.dataset.state = state;
  chip.textContent = state === 'saving' ? 'Enregistrement…' : (state === 'error' ? 'Erreur de sauvegarde' : 'Enregistré');
}

function checkStorageHealth() {
  if (idbOpen.failed) {
    toast('Stockage local limité : IndexedDB est indisponible, la sauvegarde se limite au navigateur actuel.', 6000);
  }
}

function notifyTabs(type, at, projects) {
  try {
    if (!notifyTabs.channel) notifyTabs.channel = new BroadcastChannel('diapos-sync');
    notifyTabs.channel.postMessage({ type, at, projects });
  } catch (err) {}
}

function mergeRemoteProjects(remoteList) {
  if (!Array.isArray(remoteList)) return false;
  const map = new Map(loadProjects().map((p) => [p.id, p]));
  let changed = false;
  for (const raw of remoteList) {
    const norm = normalizeProject(raw);
    if (!norm || !norm.id) continue;
    const local = map.get(norm.id);
    if (!local) { map.set(norm.id, norm); changed = true; }
    else if ((norm.updated || 0) > (local.updated || 0) && JSON.stringify(norm) !== JSON.stringify(local)) {
      map.set(norm.id, norm);
      changed = true;
    }
  }
  if (changed) {
    projectsCache = Array.from(map.values());
    scheduleFlush(300);
    if (document.body.dataset.view === 'home') refreshHome();
  }
  return changed;
}

function handleRemoteDocChange(event) {
  if (!event.newValue) return false;
  const remote = parseDocPayload(event.newValue);
  if (!remote || !remote.doc || !Array.isArray(remote.doc.slides) || !remote.doc.slides.length) return false;
  if (!doc || !doc.projectId || remote.doc.projectId !== doc.projectId) return false;
  if ((remote.at || 0) <= lastLocalWrite + 50) return false;
  if (JSON.stringify(remote.doc) === JSON.stringify(doc)) return false;
  const banner = $('#conflict-banner');
  if (banner) banner.hidden = false;
  return true;
}

window.addEventListener('storage', (event) => {
  if (!event.key) return;
  if (event.key === 'diapos-doc-v1') { handleRemoteDocChange(event); return; }
});

try {
  const syncChannel = new BroadcastChannel('diapos-sync');
  syncChannel.onmessage = (event) => {
    if (!event.data || event.data.type !== 'flushed') return;
    if ((event.data.at || 0) <= lastLocalWrite) return;
    if (Array.isArray(event.data.projects)) mergeRemoteProjects(event.data.projects);
    const rawDoc = (() => { try { return localStorage.getItem('diapos-doc-v1'); } catch (err) { return null; } })();
    if (rawDoc) handleRemoteDocChange({ newValue: rawDoc });
  };
} catch (err) {}

let lastErrorToast = 0;
function reportError(message) {
  const now = Date.now();
  if (now - lastErrorToast > 8000) {
    lastErrorToast = now;
    toast('Une erreur est survenue, mais vos données sont en sécurité.');
  }
}
window.addEventListener('error', (event) => reportError(event.message));
window.addEventListener('unhandledrejection', (event) => reportError(String(event.reason)));

function bindEvents() {
  const slide = $('#slide');
  slide.addEventListener('pointerdown', onSlidePointerDown);
  slide.addEventListener('contextmenu', (event) => {
    const elDiv = event.target.closest('.el');
    if (!elDiv) return;
    event.preventDefault();
    const id = elDiv.dataset.id;
    if (editingTextId !== id) select(id);
    showContextMenu(event.clientX, event.clientY, id);
  });

  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('#context-menu')) hideContextMenu();
    if (!event.target.closest('.menu-dropdown') && !event.target.closest('#menubar')) closeMenu();
  }, true);

  buildMenubar();
  $('#projects-close').addEventListener('click', closeProjects);
  $('#projects-overlay').addEventListener('click', (event) => {
    if (event.target.id === 'projects-overlay') closeProjects();
  });

  $('#btn-back-home').addEventListener('click', () => { persistProject(true); goHome('acc'); });
  document.querySelectorAll('#home-nav .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => goHome(btn.dataset.home));
  });
  $('#home-new').addEventListener('click', startBlankDoc);
  $('#home-ai').addEventListener('click', () => { startBlankDoc(); openAi(); });
  $('#home-search').addEventListener('input', renderHomeGallery);
  $('#home-proj-search').addEventListener('input', () => { projectsSearch = $('#home-proj-search').value; renderHomeProjects(); });
  $('#home-proj-sort').addEventListener('change', () => { projectsSort = $('#home-proj-sort').value; renderHomeProjects(); });
  $('#home-proj-folder').addEventListener('change', () => { projectsFolder = $('#home-proj-folder').value; renderHomeProjects(); });
  $('#home-trash-empty').addEventListener('click', emptyTrash);
  $('#props-close').addEventListener('click', () => { $('#props-panel').hidden = true; setTimeout(fitCanvas, 0); });
  $('#conflict-reload').addEventListener('click', () => location.reload());
  $('#conflict-keep').addEventListener('click', () => {
    $('#conflict-banner').hidden = true;
    lastLocalWrite = Date.now();
    scheduleFlush(0);
    toast('Votre version a été conservée et enregistrée.');
  });
  $('#conflict-ignore').addEventListener('click', () => { $('#conflict-banner').hidden = true; });

  $('#context-menu').addEventListener('click', (event) => {
    const action = event.target.closest('[data-ctx]');
    if (!action || !contextTargetId) return;
    const id = contextTargetId;
    hideContextMenu();
    if (action.dataset.ctx === 'duplicate') {
      select(id);
      duplicateSelected();
    } else if (action.dataset.ctx === 'copy') {
      select(id);
      copySelected();
    } else if (action.dataset.ctx === 'delete') {
      select(id);
      deleteSelected();
    } else if (action.dataset.ctx === 'front') {
      reorderElement(id, 9999);
    } else if (action.dataset.ctx === 'back') {
      reorderElement(id, -9999);
    } else if (action.dataset.ctx === 'center-h') {
      centerElement(findElement(id), 'h');
    } else if (action.dataset.ctx === 'center-v') {
      centerElement(findElement(id), 'v');
    }
  });

  $('#editor').addEventListener('wheel', (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    setZoom(event.deltaY < 0 ? 0.1 : -0.1);
  }, { passive: false });

  $('#zoom-in').addEventListener('click', () => setZoom(0.1));
  $('#zoom-out').addEventListener('click', () => setZoom(-0.1));
  $('#zoom-reset').addEventListener('click', resetZoom);
  $('#btn-help').addEventListener('click', openHelp);
  $('#btn-ai').addEventListener('click', openAi);
  $('#ai-close').addEventListener('click', closeAi);
  $('#ai-overlay').addEventListener('click', (event) => {
    if (event.target.id === 'ai-overlay') closeAi();
  });
  $('#ai-key-save').addEventListener('click', () => {
    const value = $('#ai-key').value.trim();
    saveAiKey(value);
    $('#ai-key').value = '';
    toast(value ? 'Clé enregistrée dans ce navigateur.' : 'Clé supprimée.');
  });
  $('#ai-gen-slide').addEventListener('click', () => aiGenerate('slide'));
  $('#ai-gen-deck').addEventListener('click', () => aiGenerate('deck'));
  $('#ai-improve').addEventListener('click', () => aiGenerate('improve'));
  $('#wiz-plan-btn').addEventListener('click', proposeWizardPlan);
  $('#wiz-create-btn').addEventListener('click', createWizardDoc);
  $('#help-overlay').addEventListener('click', (event) => {
    if (event.target.id === 'help-overlay') closeHelp();
  });
  $('#help-close').addEventListener('click', closeHelp);
  slide.addEventListener('dblclick', (event) => {
    const elDiv = event.target.closest('.el');
    if (!elDiv) {
      const rect = slide.getBoundingClientRect();
      const x = clamp(Math.round((event.clientX - rect.left) / viewScale), 0, SLIDE_W);
      const y = clamp(Math.round((event.clientY - rect.top) / viewScale), 0, SLIDE_H);
      addElement('text', {
        x: clamp(x - 180, 0, SLIDE_W - 360),
        y: clamp(y - 40, 0, SLIDE_H - 80),
        w: 360,
        h: 80,
      });
      const created = findElement(selectedId);
      const node = created ? $('#slide').querySelector('[data-id="' + created.id + '"] .el-text') : null;
      if (node) startTextEdit(node, created.id);
      return;
    }
    const el = findElement(elDiv.dataset.id);
    if (!el || el.type !== 'text') return;
    startTextEdit(elDiv.querySelector('.el-text'), el.id);
  });

  window.addEventListener('pointermove', (event) => {
    if (drag) {
      event.preventDefault();
      applyDrag(event);
    }
  });
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('resize', fitCanvas);
  document.addEventListener('keydown', onKeydown);

  document.querySelectorAll('.rail-btn').forEach((button) => {
    button.addEventListener('click', () => toggleRailTab(button.dataset.rail));
  });

  $('#btn-export').addEventListener('click', (event) => {
    event.stopPropagation();
    openAnchorMenu(event.currentTarget, [
      { label: 'Image PNG (diapositive)', action: exportPng },
      { label: 'PDF / Impression…', action: printDoc },
      { label: 'Document JSON (.json)…', action: exportJson },
      { label: 'Sauvegarde complète…', action: exportBackup },
      { sep: true },
      { label: 'Importer un .json…', action: () => $('#file-import').click() },
    ]);
  });
  $('#btn-share').addEventListener('click', (event) => {
    event.stopPropagation();
    shareDoc();
  });

  $('#file-image').addEventListener('change', onImageFile);
  $('#btn-add-slide').addEventListener('click', addSlide);
  $('#btn-undo').addEventListener('click', undo);
  $('#btn-redo').addEventListener('click', redo);
  $('#file-import').addEventListener('change', (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) importJson(file);
  });
  $('#btn-present').addEventListener('click', present);
  $('#present-overlay').addEventListener('click', (event) => {
    if (event.target.id === 'present-overlay' || event.target.id === 'present-stage') presentNext(1);
  });

  $('#doc-title').addEventListener('input', () => {
    doc.title = $('#doc-title').value;
    saveDoc();
    persistProject();
  });
}

async function init() {
  await loadStorage();
  if (!doc) doc = defaultDoc();
  /* Lien profond depuis la page d'accueil : /app/?nouveau=1 force un document
     vierge même si une présentation était restée ouverte sur cet appareil. */
  if (new URLSearchParams(location.search).get('nouveau') === '1') doc = defaultDoc();
  if (!doc.projectId) doc.projectId = uid();
  history = [snapshot()];
  historyIndex = 0;
  bindEvents();
  renderAll();
  persistProject(false, false);
  goHome('acc');
  checkStorageHealth();
  /* Marqueur de fin d'initialisation : le pont SaaS attend ce signal pour
     ouvrir un projet distant (?projet=…) sans course avec loadStorage(). */
  window.__diaposAppReady = true;
}

window.addEventListener('beforeunload', () => {
  try { lsSet('diapos-clean-exit', '1'); } catch (err) {}
  flushNow();
});
window.addEventListener('pagehide', () => {
  flushNow();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushNow();
});

init();
