/* Suite de tests V9.2 — interactions (onglets) et positionnement des menus.
 * Prérequis : l'application est servie sur http://localhost:8123 (python3 -m http.server 8123).
 * Lancement : node tests/v92-suite.js
 * Dépendances : playwright (installé à côté, ex. /tmp/uitest/node_modules via NODE_PATH).
 */
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (err) {
  console.error('playwright introuvable : installez-le ou définissez NODE_PATH vers node_modules.');
  process.exit(2);
}

const BASE = process.env.DIAPOS_URL || 'http://localhost:8123/index.html';
const RAILS = ['templates', 'text', 'elements', 'images', 'backgrounds'];
const SECTIONS = ['acc', 'proj', 'tpl', 'fav', 'trash'];
const RESOLUTIONS = [
  [1440, 900],
  [1024, 768],
  [768, 1024],
  [390, 844],
];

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

  /* ── 1. Sections de l'accueil — clics réels ── */
  for (const sec of SECTIONS) {
    await page.locator(`.nav-item[data-home="${sec}"]`).click();
    await page.waitForTimeout(150);
    const state = await page.evaluate((s) => {
      const active = document.querySelector(`.nav-item[data-home="${s}"]`).classList.contains('active');
      const section = document.querySelector(`.home-section[data-home-section="${s}"]`);
      const visible = section && !section.hidden && section.offsetParent !== null;
      const others = Array.from(document.querySelectorAll('.home-section')).filter((x) => x !== section && !x.hidden).length;
      return { active, visible, others };
    }, sec);
    ok(`Accueil — section « ${sec} » active et visible au clic`, state.active && state.visible && state.others === 0, JSON.stringify(state));
  }
  const accCards = await page.evaluate(() => ({
    gallery: document.querySelectorAll('#home-gallery .pack-card').length,
    cats: document.querySelectorAll('#home-cats .wcat').length,
  }));
  ok('Accueil — galerie et catégories rendues', accCards.gallery === 13 && accCards.cats >= 10, JSON.stringify(accCards));

  /* ── 2. Onglets latéraux de l'éditeur — clics réels, fonctionnalité utilisée, aller-retour ── */
  await page.evaluate(() => { document.querySelector('#home-new').click(); });
  await page.waitForTimeout(500);
  const inEditor = await page.evaluate(() => document.body.dataset.view === 'editor' || !document.querySelector('#editor-view').hidden);
  ok('Ouverture de l’éditeur depuis l’accueil', !!inEditor);

  for (const tab of RAILS) {
    const btn = page.locator(`.rail-btn[data-rail="${tab}"]`);
    await btn.click();
    await page.waitForTimeout(200);
    let panel = await page.evaluate((t) => {
      const panelEl = document.querySelector('#side-panel');
      const active = document.querySelector(`.rail-btn[data-rail="${t}"]`).classList.contains('active');
      return { visible: panelEl && !panelEl.hidden, active, text: panelEl.textContent.slice(0, 120) };
    }, tab);
    ok(`Onglet « ${tab} » — panneau ouvert et onglet actif`, panel.visible && panel.active, panel.text.replace(/\s+/g, ' ').slice(0, 60));

    if (tab === 'templates') {
      const before = await page.evaluate(() => JSON.stringify(currentSlide()));
      await page.evaluate(() => {
        const chips = Array.from(document.querySelectorAll('#side-panel .chip'));
        const target = chips.find((c) => c.textContent.includes('Citation')) || chips[chips.length - 1];
        target.click();
      });
      await page.waitForTimeout(250);
      const after = await page.evaluate(() => JSON.stringify(currentSlide()));
      ok('Onglet Modèles — disposition appliquée réellement', before !== after);
    } else if (tab === 'text') {
      const before = await page.evaluate(() => currentSlide().elements.length);
      await page.evaluate(() => { document.querySelector('#side-panel .prop-actions button, #side-panel button').click(); });
      await page.waitForTimeout(250);
      const after = await page.evaluate(() => currentSlide().elements.length);
      ok('Onglet Texte — un texte ajouté réellement', after > before, `${before} → ${after} éléments`);
    } else if (tab === 'elements') {
      const before = await page.evaluate(() => currentSlide().elements.length);
      await page.evaluate(() => { document.querySelector('#side-panel .prop-actions button, #side-panel button').click(); });
      await page.waitForTimeout(250);
      const after = await page.evaluate(() => currentSlide().elements.length);
      ok('Onglet Éléments — une forme ajoutée réellement', after > before, `${before} → ${after} éléments`);
    } else if (tab === 'images') {
      const chooserPromise = page.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null);
      await page.locator('#side-panel button.primary').first().click();
      const chooser = await chooserPromise;
      ok('Onglet Images — bouton d’import ouvre le sélecteur de fichiers', !!chooser);
      if (chooser) await chooser.setFiles([]).catch(() => {});
    } else if (tab === 'backgrounds') {
      const before = await page.evaluate(() => JSON.stringify(currentSlide().background));
      await page.evaluate(() => { document.querySelector('#side-panel .grad-chip').click(); });
      await page.waitForTimeout(250);
      const after = await page.evaluate(() => JSON.stringify(currentSlide().background));
      ok('Onglet Fonds — arrière-plan modifié réellement', before !== after);
    }

    await page.locator('.rail-btn[data-rail="templates"]').click();
    await page.waitForTimeout(150);
    await btn.click();
    await page.waitForTimeout(200);
    panel = await page.evaluate((t) => {
      const panelEl = document.querySelector('#side-panel');
      return { visible: panelEl && !panelEl.hidden, active: document.querySelector(`.rail-btn[data-rail="${t}"]`).classList.contains('active') };
    }, tab);
    ok(`Onglet « ${tab} » — fonctionne encore après un aller-retour`, panel.visible && panel.active);
  }

  /* ── 3. Positionnement des menus sur 4 résolutions ── */
  for (const [w, h] of RESOLUTIONS) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(250);
    const count = await page.evaluate(() => document.querySelectorAll('#menubar .menubar-btn').length);
    let allInside = true;
    const details = [];
    for (let i = 0; i < count; i++) {
      await page.locator('#menubar .menubar-btn').nth(i).click();
      await page.waitForTimeout(120);
      const box = await page.evaluate(() => {
        const menus = document.querySelectorAll('body > .menu-dropdown');
        const m = menus[menus.length - 1];
        if (!m) return null;
        const r = m.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: window.innerWidth, h: window.innerHeight };
      });
      if (!box || box.left < 8 || box.top < 8 || box.right > box.w - 8 || box.bottom > box.h - 8) {
        allInside = false;
        details.push(`menu#${i}:${JSON.stringify(box)}`);
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(80);
    }
    ok(`Menus principaux dans l’écran en ${w}×${h} (${count} menus)`, allInside, details.join(' '));

    for (const btnSel of ['#btn-export', '#btn-share']) {
      await page.evaluate((sel) => { document.querySelector(sel).click(); }, btnSel);
      await page.waitForTimeout(120);
      const box = await page.evaluate(() => {
        const menus = document.querySelectorAll('body > .menu-dropdown');
        const m = menus[menus.length - 1];
        if (!m) return null;
        const r = m.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: window.innerWidth, h: window.innerHeight };
      });
      const inside = box && box.left >= 8 && box.top >= 8 && box.right <= box.w - 8 && box.bottom <= box.h - 8;
      ok(`Menu ${btnSel} dans l’écran en ${w}×${h}`, inside, JSON.stringify(box));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(80);
    }

    const ctxBox = await page.evaluate(() => {
      window.showContextMenu(window.innerWidth - 40, window.innerHeight - 40, null);
      const m = document.querySelector('#context-menu');
      const r = m.getBoundingClientRect();
      const res = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: window.innerWidth, h: window.innerHeight };
      m.hidden = true;
      return res;
    });
    const ctxInside = ctxBox.right <= ctxBox.w - 8 && ctxBox.bottom <= ctxBox.h - 8;
    ok(`Menu contextuel repositionné en ${w}×${h}`, ctxInside, JSON.stringify(ctxBox));
  }

  /* ── 4. Sous-menus (Éditer → Aligner) dans l'écran ── */
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(200);
  await page.locator('#menubar .menubar-btn').nth(1).click();
  await page.waitForTimeout(150);
  const subOk = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('body > .menu-dropdown .menu-item'));
    const aligner = rows.find((r) => r.textContent.includes('Aligner'));
    if (!aligner) return { found: false };
    aligner.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    const sub = document.querySelector('.menu-dropdown.nested');
    if (!sub) return { found: true, opened: false };
    const r = sub.getBoundingClientRect();
    return { found: true, opened: true, left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: window.innerWidth, h: window.innerHeight };
  });
  const subInside = subOk.found && subOk.opened && subOk.left >= 8 && subOk.top >= 8 && subOk.right <= subOk.w - 8 && subOk.bottom <= subOk.h - 8;
  ok('Sous-menu « Aligner » ouvert et dans l’écran', subInside, JSON.stringify(subOk));
  await page.keyboard.press('Escape');

  /* ── 5. Icônes SVG en place ── */
  const icons = await page.evaluate(() => {
    const symbols = document.querySelectorAll('body > svg symbol').length;
    const railIcons = Array.from(document.querySelectorAll('.rail-btn')).filter((b) => b.querySelector('svg use')).length;
    const navIcons = Array.from(document.querySelectorAll('.nav-item')).filter((b) => b.querySelector('svg use')).length;
    return { symbols, railIcons, navIcons };
  });
  /* V10.9 : 6ᵉ item de navigation « Paramètres » ajouté dans l'accueil privé. */
  ok('Système d’icônes SVG déployé (sprite + rail + navigation)', icons.symbols >= 25 && icons.railIcons === 5 && icons.navIcons === 6, JSON.stringify(icons));

  ok('Aucune erreur JavaScript pendant toute la suite', errors.length === 0, errors.join(' | ').slice(0, 300));

  await browser.close();
  console.log(results.join('\n'));
  const fails = failCount();
  console.log(`\nv92-suite : ${results.length - fails} OK, ${fails} échec(s)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('ERREUR SUITE :', e); process.exit(1); });
