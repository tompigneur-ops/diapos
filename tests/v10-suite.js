/* Suite de tests V10 — bibliothèque de modèles et design intelligent.
 * Prérequis : l'application est servie sur http://localhost:8123 (python3 -m http.server 8123).
 * Lancement : node tests/v10-suite.js
 * Dépendances : playwright (installé à côté, ex. /tmp/uitest/node_modules via NODE_PATH).
 */
const path = require('path');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (err) {
  console.error('playwright introuvable : installez-le ou définissez NODE_PATH vers node_modules.');
  process.exit(2);
}

const BASE = process.env.DIAPOS_URL || 'http://localhost:8123/index.html';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', (d) => d.accept());

  const results = [];
  const ok = (name, cond, extra = '') => results.push((cond ? 'OK  ' : 'FAIL') + ' ' + name + (extra ? ' — ' + extra : ''));
  const failCount = () => results.filter((r) => r.startsWith('FAIL')).length;

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.clear(); indexedDB.deleteDatabase('diapos-db-v1'); } catch (e) {} });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);

  /* ── 1. Bibliothèque de modèles ── */
  const categories = await page.evaluate(() => Array.from(document.querySelectorAll('#home-cats .cat-chip, #home-gallery ~ * .cat-chip')).map((c) => c.textContent.trim()));
  const catOk = await page.evaluate(() => {
    const wanted = ['Éducation', 'Entreprise', 'Technologie', 'Histoire', 'Sciences', 'Marketing', 'Portfolio', 'Créativité', 'Présentation personnelle', 'Projet scolaire'];
    const text = document.body.textContent;
    return wanted.every((c) => text.includes(c));
  });
  ok('Les 10 catégories sont présentes', catOk, categories.join(', '));
  const cardInfo = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('#home-gallery .pack-card'));
    return { count: cards.length, withCount: cards.filter((c) => c.querySelector('.pack-count')).length, slides: PACKS.every((p) => p.build(p.theme).slides.length >= 4) };
  });
  ok('13 modèles avec nombre de diapositives', cardInfo.count === 13 && cardInfo.withCount === 13, cardInfo.count + ' cartes, ' + cardInfo.withCount + ' badges');
  ok('Chaque modèle a au moins 4 diapositives réelles', cardInfo.slides);

  /* ── 2. Aperçu et application ── */
  await page.evaluate(() => { document.querySelectorAll('#home-gallery .pack-card')[0].click(); });
  await page.waitForTimeout(300);
  const preview = await page.evaluate(() => ({
    open: !!document.querySelector('#pack-preview:not([hidden])'),
    slides: document.querySelectorAll('#pack-preview .pack-preview-slide').length,
    use: !!document.querySelector('#pack-preview .primary'),
  }));
  ok('Aperçu complet du modèle', preview.open && preview.slides >= 4 && preview.use, JSON.stringify(preview));
  await page.evaluate(() => { document.querySelector('#pack-preview .primary').click(); });
  await page.waitForTimeout(600);
  ok('Modèle appliqué dans l’éditeur', await page.evaluate(() => document.body.dataset.view === 'editor' && doc.slides.length >= 4));

  /* ── 3. Thèmes sur toutes les diapositives ── */
  const ocean = await page.evaluate(() => THEMES[1]);
  await page.evaluate((theme) => { applyTheme(theme); }, ocean);
  await page.waitForTimeout(300);
  const themed = await page.evaluate((theme) => ({
    bg: doc.slides.every((s) => s.background === theme.bg),
    color: doc.slides.every((s) => s.elements.filter((e) => e.type === 'text').every((e) => e.color === theme.text)),
    fonts: doc.slides.every((s) => s.elements.filter((e) => e.type === 'text' && e.fontSize >= 32).every((e) => e.fontFamily === theme.fontTitle)),
  }), ocean);
  ok('Thème appliqué à toutes les diapos (fond + texte + polices)', themed.bg && themed.color && themed.fonts, JSON.stringify(themed));
  await page.evaluate(() => undo());
  await page.waitForTimeout(200);
  ok('Undo annule le thème sur toutes les diapos', await page.evaluate((theme) => doc.slides.some((s) => s.background !== theme.bg), ocean));

  /* ── 4. Thème personnalisé ── */
  await page.click('.rail-btn[data-rail="backgrounds"]');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const inputs = document.querySelectorAll('#side-panel input[type="color"]');
    const set = (input, v) => { input.value = v; input.dispatchEvent(new Event('input')); input.dispatchEvent(new Event('change')); };
    set(inputs[0], '#223344');
    set(inputs[1], '#ffdd55');
    set(inputs[2], '#11cc77');
    set(inputs[3], '#ee3366');
    const selects = document.querySelectorAll('#side-panel select');
    selects[0].value = 'Impact'; selects[0].dispatchEvent(new Event('change'));
    selects[1].value = 'Verdana'; selects[1].dispatchEvent(new Event('change'));
  });
  await page.fill('#side-panel input[type="text"]', 'Thème test V10');
  await page.evaluate(() => {
    Array.from(document.querySelectorAll('#side-panel button')).find((b) => b.textContent === 'Enregistrer ce thème').click();
  });
  await page.waitForTimeout(300);
  const customSaved = await page.evaluate(() => ({
    chips: document.querySelectorAll('#side-panel .chip').length,
    ls: JSON.parse(localStorage.getItem('diapos-custom-themes') || '[]'),
  }));
  ok('Thème personnalisé enregistré et listé', customSaved.chips === 7 && customSaved.ls.length === 1, JSON.stringify(customSaved.ls.map((t) => t.name)));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  await page.evaluate(() => { openEditorView(); });
  await page.click('.rail-btn[data-rail="backgrounds"]');
  await page.waitForTimeout(300);
  ok('Thème personnalisé conservé après rechargement', await page.evaluate(() => {
    const chips = Array.from(document.querySelectorAll('#side-panel .chip'));
    return chips.length === 7 && chips.some((c) => c.textContent.includes('Thème test V10'));
  }));

  /* ── 5. Dispositions intelligentes ── */
  const layouts = await page.evaluate(() => ({
    count: TEMPLATES.length,
    newOnes: ['Liste', 'Comparaison', 'Frise chronologique', 'Image légendée', 'Sommaire', 'Conclusion'].every((n) => TEMPLATES.some((t) => t.name === n)),
  }));
  ok('13 dispositions dont les 6 nouvelles', layouts.count === 13 && layouts.newOnes, layouts.count + ' dispositions');
  const layoutBuilt = await page.evaluate(() => {
    applyTemplate(TEMPLATES.find((t) => t.name === 'Frise chronologique'));
    const s = currentSlide();
    return { total: s.elements.length, texts: s.elements.filter((e) => e.type === 'text').length, inBounds: s.elements.every((e) => e.x >= 0 && e.y >= 0 && e.x + e.w <= 960 && e.y + e.h <= 540) };
  });
  ok('« Frise chronologique » génère des éléments éditables dans le cadre', layoutBuilt.total >= 8 && layoutBuilt.texts >= 5 && layoutBuilt.inBounds, JSON.stringify(layoutBuilt));

  /* ── 6. Alignement / distribution ── */
  const aligned = await page.evaluate(() => {
    applyTemplate(TEMPLATES.find((t) => t.name === 'Vierge'));
    addElement('rect', { x: 100, y: 100, w: 120, h: 80 });
    addElement('rect', { x: 400, y: 300, w: 120, h: 80 });
    addElement('rect', { x: 700, y: 200, w: 120, h: 80 });
    selectAllElements();
    alignSelection('left');
    const xs = currentSlide().elements.filter((e) => e.type === 'rect').map((e) => e.x);
    undo(); selectAllElements();
    distributeSelection('h');
    const sorted = currentSlide().elements.filter((e) => e.type === 'rect').sort((a, b) => a.x - b.x);
    const gaps = sorted.slice(1).map((el, i) => Math.round((el.x - (sorted[i].x + sorted[i].w)) * 10) / 10);
    return { xs, gaps };
  });
  ok('Aligner à gauche', aligned.xs.every((x) => x === aligned.xs[0]), aligned.xs.join(', '));
  ok('Distribution horizontale équidistante', aligned.gaps.length === 2 && Math.abs(aligned.gaps[0] - aligned.gaps[1]) < 1, JSON.stringify(aligned.gaps));

  /* ── 7. Assistant de création (IA mockée) ── */
  await page.evaluate(() => { localStorage.setItem('diapos-ai-key', 'cle-de-test'); doc = defaultDoc(); openEditorView(); openAi(); });
  await page.waitForTimeout(300);
  const wizard = await page.evaluate(() => ({
    fields: ['wiz-subject', 'wiz-audience', 'wiz-goal', 'wiz-count', 'wiz-style', 'wiz-plan-btn', 'wiz-create-btn'].every((id) => document.getElementById(id)),
    styles: document.querySelectorAll('#wiz-style option').length,
  }));
  ok('Assistant guidé : champs + 14 styles', wizard.fields && wizard.styles === 14, wizard.styles + ' options');
  await page.evaluate(() => {
    aiChat = async () => JSON.stringify([
      { title: 'Sujet de test', bullets: ['Intro'] },
      { title: 'Partie 1', bullets: ['Point A', 'Point B'] },
      { title: 'Conclusion', bullets: ['Résumé'] },
    ]);
    document.getElementById('wiz-subject').value = 'Sujet de test';
    document.getElementById('wiz-plan-btn').click();
  });
  await page.waitForTimeout(500);
  ok('Plan proposé et éditable', await page.evaluate(() => document.querySelectorAll('#wiz-plan .wiz-step').length === 3));
  await page.evaluate(() => { document.getElementById('wiz-create-btn').click(); });
  await page.waitForTimeout(600);
  const generated = await page.evaluate(() => ({ view: document.body.dataset.view, slides: doc.slides.length, title: doc.title }));
  ok('Présentation générée depuis le plan', generated.view === 'editor' && generated.slides === 3 && generated.title === 'Sujet de test', JSON.stringify(generated));

  /* ── 8. Contrôle de mise en page ── */
  const checker = await page.evaluate(() => {
    const clean = checkLayoutIssues().length;
    currentSlide().elements.push(text('Déborde', 900, 500, 300, 100, '#000', 'Arial', 24));
    commit();
    const found = checkLayoutIssues();
    return { clean, found: found.length, kind: found[0] && found[0].kind };
  });
  ok('Contrôle de mise en page : hors cadre détecté', checker.clean === 0 && checker.found >= 1 && checker.kind === 'hors-cadre', JSON.stringify(checker));

  /* ── 9. Responsive ── */
  for (const [w, h] of [[1440, 900], [1024, 768], [768, 1024], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok('Éditeur ' + w + '×' + h + ' : pas de débordement horizontal', overflow <= 0, overflow + 'px');
  }

  /* ── 10. Erreurs JS ── */
  ok('Aucune erreur JavaScript pendant toute la suite', errors.length === 0, errors.join(' | ').slice(0, 300));

  console.log(results.join('\n'));
  const fails = failCount();
  console.log('v10-suite : ' + (results.length - fails) + ' OK, ' + fails + ' échec(s)');
  await browser.close();
  process.exit(fails === 0 ? 0 : 1);
})().catch((e) => { console.error('ABORT:', e.stack || e.message); process.exit(1); });
