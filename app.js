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
  { name: 'Aurore', bg: '#1d1130', text: '#f4eefe', accent: '#8b5cf6', accent2: '#f59e0b' },
  { name: 'Océan', bg: '#0c2431', text: '#e6f4fa', accent: '#22b8cf', accent2: '#f6c344' },
  { name: 'Forêt', bg: '#12291b', text: '#eaf6ee', accent: '#34c98e', accent2: '#e8b04b' },
  { name: 'Coucher', bg: '#2d0f1e', text: '#fdeef4', accent: '#f43f5e', accent2: '#fb923c' },
  { name: 'Graphite', bg: '#17181c', text: '#eef0f4', accent: '#8e95a5', accent2: '#d0d6e2' },
  { name: 'Lumineux', bg: '#f7f4ec', text: '#26221c', accent: '#7c5cd6', accent2: '#e05c7a' },
];

let activeTheme = THEMES[0];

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
  { name: 'Vierge', build: (t) => ({ background: t.bg, elements: [] }) },
];

function text(content, x, y, w, h, color, fontFamily, fontSize, bold, opacity, italic) {
  return { id: uid(), type: 'text', x, y, w, h, rotation: 0, opacity: opacity === undefined ? 1 : opacity, text: content, fontFamily, fontSize, color, bold: Boolean(bold), italic: Boolean(italic), underline: false, align: 'left' };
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
  image: () => ({ x: 300, y: 135, w: 360, h: 270, rotation: 0, opacity: 1, src: '', fit: 'cover' }),
};

const SHAPE_TYPES = new Set(['rect', 'ellipse', 'triangle', 'star']);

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
    category: 'Minimaliste',
    description: 'Blanc cassé, serif et respirations. Pour raconter avec sobriété.',
    theme: { name: 'Minimal', bg: '#faf8f4', text: '#211d17', accent: '#1c1917', accent2: '#c2410c' },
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
    category: 'Startup',
    description: 'Dégradés violets, gros chiffres et énergie. Pour convaincre vite.',
    theme: { name: 'Startup', bg: 'linear-gradient(135deg, #12082b 0%, #2a1065 60%, #4c1d95 100%)', text: '#f5f3ff', accent: '#a78bfa', accent2: '#22d3ee' },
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
    category: 'Sombre',
    description: 'Nuit profonde et touches dorées. Pour un rendu haut de gamme.',
    theme: { name: 'Nuit dorée', bg: '#0e0f13', text: '#eef0f4', accent: '#d4af37', accent2: '#8e95a5' },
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
    category: 'Créatif',
    description: 'Formes joueuses et couleurs franches. Pour un projet qui déborde d’idées.',
    theme: { name: 'Créatif', bg: '#fff7ed', text: '#1f2937', accent: '#f43f5e', accent2: '#06b6d4' },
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
];

let doc = null;
let current = 0;
let selectedId = null;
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
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
  } catch (err) {
    toast("Impossible d'enregistrer localement (espace insuffisant).");
  }
}

function loadDoc() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.slides) && parsed.slides.length > 0) {
      return parsed;
    }
  } catch (err) {
    return null;
  }
  return null;
}

function snapshot() {
  return JSON.stringify(doc.slides);
}

function commit() {
  history = history.slice(0, historyIndex + 1);
  history.push(snapshot());
  historyIndex = history.length - 1;
  if (history.length > 60) {
    history.shift();
    historyIndex -= 1;
  }
  saveDoc();
  updateUndoButtons();
}

function restore(index) {
  doc.slides = JSON.parse(history[index]);
  historyIndex = index;
  current = clamp(current, 0, doc.slides.length - 1);
  selectedId = null;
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

  if (options.selected) {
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
      selected: interactive && el.id === selectedId,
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
    dup.textContent = '⧉';
    dup.title = 'Dupliquer';
    dup.addEventListener('pointerdown', (event) => event.stopPropagation());
    dup.addEventListener('click', (event) => {
      event.stopPropagation();
      duplicateSlide(index);
    });
    const del = document.createElement('button');
    del.textContent = '×';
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
  commit();
  renderSlide();
  renderProps();
}

function duplicateSelected() {
  const el = findElement(selectedId);
  if (!el) return;
  selectedId = cloneElement(el, 24, 24).id;
  commit();
  renderSlide();
  renderProps();
}

function deleteSelected() {
  const el = findElement(selectedId);
  if (!el) return;
  const elements = currentSlide().elements;
  elements.splice(elements.indexOf(el), 1);
  selectedId = null;
  commit();
  renderSlide();
  renderProps();
}

function patchElement(id, patch, options) {
  const el = findElement(id);
  if (!el) return;
  Object.assign(el, patch);
  saveDoc();
  renderSlide();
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
  const el = findElement(selectedId);
  if (!el) return;
  clipboard = deepClone(el);
  pasteCount = 0;
}

function cutSelected() {
  if (!findElement(selectedId)) return;
  copySelected();
  deleteSelected();
}

function pasteClipboard() {
  if (!clipboard) return;
  pasteCount += 1;
  const copy = deepClone(clipboard);
  copy.id = uid();
  copy.x = clamp(copy.x + 24 * pasteCount, -copy.w + MIN_SIZE, SLIDE_W - MIN_SIZE);
  copy.y = clamp(copy.y + 24 * pasteCount, -copy.h + MIN_SIZE, SLIDE_H - MIN_SIZE);
  currentSlide().elements.push(copy);
  selectedId = copy.id;
  commit();
  renderSlide();
  renderProps();
}

function select(id) {
  if (selectedId === id) return;
  selectedId = id;
  renderSlide();
  renderProps();
}

function startDrag(el, event, mode, dir) {
  drag = {
    mode,
    dir,
    id: el.id,
    startX: event.clientX,
    startY: event.clientY,
    orig: { x: el.x, y: el.y, w: el.w, h: el.h },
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
    el.x = clamp(Math.round(o.x + dx), -el.w + MIN_SIZE, SLIDE_W - MIN_SIZE);
    el.y = clamp(Math.round(o.y + dy), -el.h + MIN_SIZE, SLIDE_H - MIN_SIZE);
    snapMove(el);
  } else {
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
      renderSlide();
      renderProps();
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
        saveDoc();
      }),
    ]));
    holder.appendChild(propGroup('Fonds dégradés', [gradientGrid()]));
    holder.appendChild(propGroup('Modèles', [chipGrid(TEMPLATES.map((template) => ({
      label: template.name,
      onClick: () => applyTemplate(template),
    })))]));
    holder.appendChild(propGroup('Thème', [chipGrid(THEMES.map((theme) => ({
      label: theme.name,
      colors: [theme.bg, theme.accent, theme.accent2],
      onClick: () => applyTheme(theme),
    })))]));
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
  definitions.forEach(({ label, colors, onClick }) => {
    const chip = document.createElement('button');
    chip.className = 'chip';
    chip.title = label;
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
    chip.addEventListener('click', onClick);
    grid.appendChild(chip);
  });
  return grid;
}

function applyTemplate(template) {
  const built = template.build(activeTheme);
  const slide = currentSlide();
  slide.background = built.background;
  slide.elements = built.elements;
  selectedId = null;
  commit();
  renderSlide();
  renderThumbs();
  renderProps();
  toast('Modèle « ' + template.name + ' » appliqué (Ctrl+Z pour annuler).');
}

function applyTheme(theme) {
  activeTheme = theme;
  const slide = currentSlide();
  slide.background = theme.bg;
  let shapeIndex = 0;
  slide.elements.forEach((el) => {
    if (el.type === 'text') {
      el.color = theme.text;
    } else if (SHAPE_TYPES.has(el.type)) {
      el.fill = shapeIndex % 2 === 0 ? theme.accent : theme.accent2;
      el.stroke = '';
      el.strokeWidth = 0;
      shapeIndex += 1;
    }
  });
  commit();
  renderSlide();
  renderThumbs();
  renderProps();
  toast('Thème « ' + theme.name + ' » appliqué.');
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
  menu.hidden = false;
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  menu.style.left = Math.min(x, window.innerWidth - width - 8) + 'px';
  menu.style.top = Math.min(y, window.innerHeight - height - 8) + 'px';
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
  if (el) el.textContent = getAiKey() ? '· clé enregistrée ✓' : '· aucune clé';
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

function openAi() {
  $('#ai-overlay').hidden = false;
  updateAiKeyState();
  if (!getAiKey()) $('#ai-key-row').hidden = false;
  else $('#ai-key-row').hidden = true;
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
  history = [snapshot()];
  historyIndex = 0;
  commit();
  renderAll();
}

function loadPack(pack) {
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
  history = [snapshot()];
  historyIndex = 0;
  commit();
  renderAll();
  dismissWelcome();
  toast('Modèle « ' + pack.name + ' » chargé — personnalisez tout !');
}

let welcomeCategory = 'Tous';

function renderWelcomeCats() {
  const holder = $('#w-cats');
  if (!holder) return;
  holder.innerHTML = '';
  ['Tous', ...new Set(PACKS.map((pack) => pack.category))].forEach((category) => {
    const chip = document.createElement('button');
    chip.className = 'wcat' + (category === welcomeCategory ? ' active' : '');
    chip.type = 'button';
    chip.textContent = category;
    chip.addEventListener('click', () => {
      welcomeCategory = category;
      renderWelcomeCats();
      renderWelcomeGallery();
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
  meta.appendChild(badge);
  const desc = document.createElement('span');
  desc.className = 'pack-desc';
  desc.textContent = pack.description;
  card.appendChild(preview);
  card.appendChild(meta);
  card.appendChild(desc);
  card.addEventListener('click', () => loadPack(pack));
  return card;
}

function renderWelcomeGallery() {
  const gallery = $('#w-gallery');
  if (!gallery) return;
  const query = ($('#w-search').value || '').trim().toLowerCase();
  gallery.innerHTML = '';
  PACKS.forEach((pack) => {
    if (welcomeCategory !== 'Tous' && pack.category !== welcomeCategory) return;
    if (query && !(pack.name + ' ' + pack.description + ' ' + pack.category).toLowerCase().includes(query)) return;
    gallery.appendChild(packCard(pack));
  });
  if (!gallery.children.length) {
    const empty = document.createElement('p');
    empty.className = 'w-empty';
    empty.textContent = 'Aucun modèle ne correspond à cette recherche.';
    gallery.appendChild(empty);
  }
  gallery.querySelectorAll('.pack-preview').forEach((previewEl) => {
    const inner = previewEl.querySelector('.thumb-inner');
    const scale = (previewEl.clientWidth || 380) / SLIDE_W;
    inner.style.transform = 'scale(' + scale + ')';
    inner.style.left = Math.max(0, (previewEl.clientWidth - SLIDE_W * scale) / 2) + 'px';
    inner.style.top = Math.max(0, (previewEl.clientHeight - SLIDE_H * scale) / 2) + 'px';
  });
}

function showWelcome(force) {
  let seen = false;
  try { seen = localStorage.getItem('diapos-welcomed') === '1'; } catch {}
  if (force || !seen) {
    $('#welcome-overlay').hidden = false;
    renderWelcomeCats();
    renderWelcomeGallery();
  }
}

function dismissWelcome() {
  try { localStorage.setItem('diapos-welcomed', '1'); } catch {}
  $('#welcome-overlay').hidden = true;
}

function exportJson() {
  const payload = JSON.stringify({ app: 'diapos', version: 1, doc }, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = (doc.title || 'presentation').replace(/[^\w\-àâäéèêëîïôöùûüç ]+/gi, '') + '.json';
  link.click();
  URL.revokeObjectURL(link.href);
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
  } else {
    const points = starPoints(el.w, el.h).split(' ').map((pair) => pair.split(',').map(Number));
    points.forEach(([px, py], index) => {
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
  }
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
  ctx.fillStyle = slide.background || '#ffffff';
  ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
  for (const el of slide.elements) {
    ctx.save();
    ctx.globalAlpha = clamp(el.opacity, 0, 1);
    ctx.translate(el.x + el.w / 2, el.y + el.h / 2);
    if (el.rotation) ctx.rotate((el.rotation * Math.PI) / 180);
    ctx.translate(-el.w / 2, -el.h / 2);
    if (el.type === 'text') {
      drawTextElement(ctx, el);
    } else if (SHAPE_TYPES.has(el.type)) {
      drawShapePath(ctx, el);
      if (el.fill) { ctx.fillStyle = el.fill; ctx.fill(); }
      if (el.strokeWidth > 0 && el.stroke) {
        ctx.lineWidth = el.strokeWidth;
        ctx.strokeStyle = el.stroke;
        ctx.stroke();
      }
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
  URL.revokeObjectURL(link.href);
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

  if (!$('#welcome-overlay').hidden) {
    if (event.key === 'Escape') dismissWelcome();
    return;
  }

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
  } else if (event.key.startsWith('Arrow') && selectedId) {
    event.preventDefault();
    const el = findElement(selectedId);
    if (!el) return;
    const step = event.shiftKey ? 10 : 1;
    const patch = {};
    if (event.key === 'ArrowLeft') patch.x = el.x - step;
    if (event.key === 'ArrowRight') patch.x = el.x + step;
    if (event.key === 'ArrowUp') patch.y = el.y - step;
    if (event.key === 'ArrowDown') patch.y = el.y + step;
    patchElement(el.id, patch, { skipProps: true, commit: true });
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
  }, true);

  $('#context-menu').addEventListener('click', (event) => {
    const action = event.target.closest('[data-ctx]');
    if (!action || !contextTargetId) return;
    const id = contextTargetId;
    hideContextMenu();
    if (action.dataset.ctx === 'duplicate') {
      selectedId = id;
      duplicateSelected();
    } else if (action.dataset.ctx === 'copy') {
      selectedId = id;
      copySelected();
    } else if (action.dataset.ctx === 'delete') {
      selectedId = id;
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
  $('#btn-ai').addEventListener('click', () => { dismissWelcome(); openAi(); });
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
  $('#w-create').addEventListener('click', dismissWelcome);
  $('#w-search').addEventListener('input', renderWelcomeGallery);
  $('#w-blank').addEventListener('click', dismissWelcome);
  $('#w-demo').addEventListener('click', () => { dismissWelcome(); demoDeck(); toast('Exemple chargé — explorez et modifiez tout !'); });
  $('#w-ai').addEventListener('click', () => { dismissWelcome(); openAi(); });
  $('#w-skip').addEventListener('click', dismissWelcome);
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

  document.querySelectorAll('#toolbar [data-add]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.add === 'image') {
        pendingImageReplace = null;
        $('#file-image').click();
      } else {
        addElement(button.dataset.add);
      }
    });
  });

  $('#file-image').addEventListener('change', onImageFile);
  $('#btn-add-slide').addEventListener('click', addSlide);
  $('#btn-undo').addEventListener('click', undo);
  $('#btn-redo').addEventListener('click', redo);
  $('#btn-new').addEventListener('click', newDoc);
  $('#btn-export').addEventListener('click', exportJson);
  $('#btn-import').addEventListener('click', () => $('#file-import').click());
  $('#file-import').addEventListener('change', (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) importJson(file);
  });
  $('#btn-print').addEventListener('click', printDoc);
  $('#btn-png').addEventListener('click', exportPng);
  $('#btn-present').addEventListener('click', present);
  $('#present-overlay').addEventListener('click', (event) => {
    if (event.target.id === 'present-overlay' || event.target.id === 'present-stage') presentNext(1);
  });

  $('#doc-title').addEventListener('input', () => {
    doc.title = $('#doc-title').value;
    saveDoc();
  });
}

function init() {
  doc = loadDoc() || defaultDoc();
  history = [snapshot()];
  historyIndex = 0;
  bindEvents();
  renderAll();
  showWelcome(false);
}

init();
