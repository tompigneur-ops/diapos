/* Diapos v9.1 — suite de tests automatisés (Playwright)
 *
 * Prérequis : Playwright + Chromium installés.
 * Lancement (depuis la racine du projet, serveur statique sur :8123) :
 *   python3 -m http.server 8123 &
 *   NODE_PATH=<chemin vers node_modules avec playwright> node tests/v91-suite.js
 */

const { chromium } = require('playwright');

const BASE = process.env.DIAPOS_URL || 'http://localhost:8123/index.html';
let failures = 0;
let passed = 0;

function ok(name, cond, extra) {
  if (cond) { passed++; console.log('  OK ', name); }
  else { failures++; console.log('  FAIL', name, extra === undefined ? '' : '-> ' + JSON.stringify(extra)); }
}

async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => page.__errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  page.__errors = [];
  if (opts.noLocalStorage) {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('localStorage indisponible'); } });
    });
  }
  if (opts.noIndexedDB) {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', { get() { return undefined; } });
    });
  }
  return { ctx, page };
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });

  /* ===== 1. Création d'un projet ===== */
  console.log('1. Création d un projet');
  {
    const { page } = await newPage(browser);
    await page.goto(BASE + '?v=' + Date.now());
    await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.view === 'home');
    await page.evaluate(() => { startBlankDoc(); doc.title = 'Test v91'; commit(); persistProject(true); goHome('proj'); });
    await page.waitForTimeout(900);
    const projects = await page.evaluate(() => loadProjects().map((p) => p.title));
    ok('projet créé et listé', projects.includes('Test v91'), projects);
    ok('aucune erreur JS', page.__errors.length === 0, page.__errors);
    await page.context().close();
  }

  /* ===== 2. Création et suppression d'une diapositive ===== */
  console.log('2. Création et suppression d une diapositive');
  {
    const { page } = await newPage(browser);
    await page.goto(BASE + '?v=' + Date.now());
    await page.waitForFunction(() => document.body.dataset.view === 'home');
    await page.evaluate(() => openEditorView());
    const before = await page.evaluate(() => doc.slides.length);
    await page.evaluate(() => addSlide());
    const afterAdd = await page.evaluate(() => doc.slides.length);
    await page.evaluate(() => deleteSlide(doc.slides.length - 1));
    const afterDel = await page.evaluate(() => doc.slides.length);
    ok('ajout de diapositive', afterAdd === before + 1, { before, afterAdd });
    ok('suppression de diapositive', afterDel === before, { afterAdd, afterDel });
    ok('aucune erreur JS', page.__errors.length === 0, page.__errors);
    await page.context().close();
  }

  /* ===== 3. Ajout et modification d'un texte ===== */
  console.log('3. Ajout et modification d un texte');
  {
    const { page } = await newPage(browser);
    await page.goto(BASE + '?v=' + Date.now());
    await page.waitForFunction(() => document.body.dataset.view === 'home');
    await page.evaluate(() => openEditorView());
    await page.evaluate(() => addElement('text'));
    const count = await page.evaluate(() => doc.slides[0].elements.filter((e) => e.type === 'text').length);
    ok('texte ajouté', count >= 1, count);
    await page.evaluate(() => {
      const t = doc.slides[0].elements.find((e) => e.type === 'text');
      patchElement(t.id, { text: 'Texte v91' }, { commit: true });
    });
    const text = await page.evaluate(() => doc.slides[0].elements.find((e) => e.type === 'text').text);
    ok('texte modifié', text === 'Texte v91', text);
    ok('aucune erreur JS', page.__errors.length === 0, page.__errors);
    await page.context().close();
  }

  /* ===== 4. Ajout et déplacement d'une forme ===== */
  console.log('4. Ajout et déplacement d une forme');
  {
    const { page } = await newPage(browser);
    await page.goto(BASE + '?v=' + Date.now());
    await page.waitForFunction(() => document.body.dataset.view === 'home');
    await page.evaluate(() => openEditorView());
    await page.evaluate(() => addElement('rect'));
    const shape = await page.evaluate(() => {
      const el = doc.slides[0].elements.find((e) => e.type === 'rect');
      patchElement(el.id, { x: 180, y: 120 }, { commit: true });
      return { type: el.type, x: doc.slides[0].elements.find((e) => e.id === el.id).x, y: doc.slides[0].elements.find((e) => e.id === el.id).y };
    });
    ok('forme ajoutée', shape.type === 'rect', shape);
    ok('forme déplacée', shape.x === 180 && shape.y === 120, shape);
    ok('aucune erreur JS', page.__errors.length === 0, page.__errors);
    await page.context().close();
  }

  /* ===== 5. Annulation et rétablissement ===== */
  console.log('5. Annulation et rétablissement');
  {
    const { page } = await newPage(browser);
    await page.goto(BASE + '?v=' + Date.now());
    await page.waitForFunction(() => document.body.dataset.view === 'home');
    await page.evaluate(() => openEditorView());
    await page.evaluate(() => addElement('text'));
    await page.evaluate(() => {
      const t = doc.slides[0].elements.find((e) => e.type === 'text');
      patchElement(t.id, { text: 'AVANT-UNDO' }, { commit: true });
    });
    await page.evaluate(() => undo());
    const undone = await page.evaluate(() => JSON.stringify(doc.slides).includes('AVANT-UNDO'));
    await page.evaluate(() => redo());
    const redone = await page.evaluate(() => JSON.stringify(doc.slides).includes('AVANT-UNDO'));
    ok('annulation', !undone, undone);
    ok('rétablissement', redone, redone);
    ok('aucune erreur JS', page.__errors.length === 0, page.__errors);
    await page.context().close();
  }

  /* ===== 6. Changement de transition et historique ===== */
  console.log('6. Changement de transition et historique');
  {
    const { page } = await newPage(browser);
    await page.goto(BASE + '?v=' + Date.now());
    await page.waitForFunction(() => document.body.dataset.view === 'home');
    await page.evaluate(() => openEditorView());
    const before = await page.evaluate(() => ({ transition: doc.slides[0].transition, historyIndex }));
    await page.evaluate(() => { currentSlide().transition = 'zoom'; commit(); });
    const after = await page.evaluate(() => ({ transition: doc.slides[0].transition, historyIndex, historyLength: history.length }));
    ok('transition modifiée', after.transition === 'zoom', after);
    ok('changement dans l historique', after.historyIndex === before.historyIndex + 1 && after.historyLength >= 2, { before, after });
    await page.evaluate(() => undo());
    const reverted = await page.evaluate(() => doc.slides[0].transition);
    ok('transition annulée', reverted !== 'zoom', reverted);
    await page.evaluate(() => redo());
    const reApplied = await page.evaluate(() => doc.slides[0].transition);
    ok('transition rétablie', reApplied === 'zoom', reApplied);
    ok('aucune erreur JS', page.__errors.length === 0, page.__errors);
    await page.context().close();
  }

  /* ===== 7. Sauvegarde et rechargement ===== */
  console.log('7. Sauvegarde et rechargement');
  {
    const { page } = await newPage(browser);
    await page.goto(BASE + '?v=' + Date.now());
    await page.waitForFunction(() => document.body.dataset.view === 'home');
    await page.evaluate(() => openEditorView());
    await page.evaluate(() => addElement('text'));
    await page.evaluate(() => {
      const t = doc.slides[0].elements.find((e) => e.type === 'text');
      patchElement(t.id, { text: 'PERSISTE-91' }, { commit: true });
    });
    await page.waitForTimeout(1000);
    const state = await page.evaluate(() => document.querySelector('#save-state').dataset.state);
    ok('état « Enregistré » après confirmation', state === 'saved', state);
    await page.reload();
    await page.waitForTimeout(900);
    const persisted = await page.evaluate(() => JSON.stringify(doc.slides).includes('PERSISTE-91'));
    ok('données persistées après rechargement', persisted, persisted);
    ok('aucune erreur JS', page.__errors.length === 0, page.__errors);
    await page.context().close();
  }

  /* ===== 8. Récupération des projets depuis IndexedDB ===== */
  console.log('8. Récupération des projets depuis IndexedDB');
  {
    const { page } = await newPage(browser);
    await page.goto(BASE + '?v=' + Date.now());
    await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.view === 'home');
    await page.evaluate(() => { openEditorView(); addElement('text'); commit(); persistProject(true); goHome('proj'); });
    await page.waitForTimeout(1000);
    const inIdb = await page.evaluate(async () => { const p = await idbGet('projects'); return p ? p.list.length : -1; });
    await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
    await page.reload();
    await page.waitForTimeout(900);
    const reloaded = await page.evaluate(() => loadProjects().length);
    const stillInIdb = await page.evaluate(async () => { const p = await idbGet('projects'); return p ? p.list.length : -1; });
    ok('projets écrits dans IndexedDB', inIdb >= 1, inIdb);
    ok('projets récupérés depuis IndexedDB (LS vide)', reloaded >= 1, reloaded);
    ok('données IndexedDB non détruites au chargement', stillInIdb >= 1, stillInIdb);
    ok('aucune erreur JS', page.__errors.length === 0, page.__errors);
    await page.context().close();
  }

  /* ===== 9. Indisponibilité de LocalStorage ===== */
  console.log('9. Indisponibilité de LocalStorage');
  {
    const { page } = await newPage(browser, { noLocalStorage: true });
    await page.goto(BASE + '?v=' + Date.now());
    await page.waitForTimeout(1200);
    const hasDoc = await page.evaluate(() => Array.isArray(doc.slides) && doc.slides.length >= 1);
    const viewOk = await page.evaluate(() => ['home', 'editor'].includes(document.body.dataset.view));
    ok('application chargée sans LocalStorage', hasDoc && viewOk, { hasDoc, viewOk });
    ok('aucune erreur bloquante', page.__errors.length === 0, page.__errors);
    await page.context().close();
  }

  /* ===== 10. Indisponibilité d'IndexedDB ===== */
  console.log('10. Indisponibilité d IndexedDB');
  {
    const { page } = await newPage(browser, { noIndexedDB: true });
    await page.goto(BASE + '?v=' + Date.now());
    await page.waitForTimeout(1200);
    const hasDoc = await page.evaluate(() => Array.isArray(doc.slides) && doc.slides.length >= 1);
    const viewOk = await page.evaluate(() => ['home', 'editor'].includes(document.body.dataset.view));
    ok('application chargée sans IndexedDB', hasDoc && viewOk, { hasDoc, viewOk });
    ok('aucune erreur bloquante', page.__errors.length === 0, page.__errors);
    await page.context().close();
  }

  /* ===== 11. Modification concurrente entre deux onglets ===== */
  console.log('11. Modification concurrente entre deux onglets');
  {
    const shared = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageA = await shared.newPage();
    pageA.on('dialog', (d) => d.accept());
    pageA.__errors = [];
    pageA.on('pageerror', (e) => pageA.__errors.push(e.message));
    await pageA.goto(BASE + '?v=' + Date.now());
    await pageA.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
    await pageA.reload();
    await pageA.waitForFunction(() => document.body.dataset.view === 'home');
    await pageA.evaluate(() => { openEditorView(); doc.title = 'Conflit-91'; commit(); persistProject(true); });
    await pageA.waitForTimeout(900);

    const pageB = await shared.newPage();
    pageB.on('dialog', (d) => d.accept());
    pageB.__errors = [];
    pageB.on('pageerror', (e) => pageB.__errors.push(e.message));
    await pageB.goto(BASE + '?v=' + Date.now());
    await pageB.waitForFunction(() => document.body.dataset.view === 'home');
    await pageB.evaluate(() => openEditorView());
    const sameProject = await pageB.evaluate(() => doc.title);
    ok('onglet B ouvre le même projet', sameProject === 'Conflit-91', sameProject);

    await pageB.evaluate(() => { doc.title = 'Modifié-B'; commit(); });
    await pageB.waitForTimeout(900);
    const bannerHidden = await pageA.evaluate(() => document.querySelector('#conflict-banner').hidden);
    const sawChange = await pageA.evaluate(() => doc.title);
    ok('onglet A détecte la modification concurrente', !bannerHidden || sawChange !== 'Conflit-91', { bannerHidden, sawChange });

    const keyChanged = await pageA.evaluate(() => {
      document.querySelector('#conflict-banner').hidden = true;
      localStorage.setItem('diapos-ai-key', 'cle-autre-onglet');
      return document.querySelector('#conflict-banner').hidden;
    });
    await pageA.waitForTimeout(300);
    const stillHidden = await pageA.evaluate(() => document.querySelector('#conflict-banner').hidden);
    ok('clé API modifiée dans un autre onglet : aucune alerte', keyChanged && stillHidden, { keyChanged, stillHidden });

    await pageA.evaluate(() => { document.querySelector('#conflict-keep').click(); });
    await pageA.waitForTimeout(900);
    const kept = await pageA.evaluate(async () => {
      const raw = localStorage.getItem('diapos-doc-v1');
      return raw && raw.includes('Conflit-91');
    });
    ok('« Conserver ma version » réenregistre la version locale', kept, kept);
    ok('aucune erreur JS (onglets A et B)', pageA.__errors.length === 0 && pageB.__errors.length === 0, { a: pageA.__errors, b: pageB.__errors });
    await shared.close();
  }

  /* ===== 12. Affichage sur quatre résolutions ===== */
  console.log('12. Affichage sur les quatre résolutions');
  {
    const sizes = [
      ['1440x900', { width: 1440, height: 900 }],
      ['1024x768', { width: 1024, height: 768 }],
      ['768x1024', { width: 768, height: 1024 }],
      ['390x844', { width: 390, height: 844 }],
    ];
    for (const [label, viewport] of sizes) {
      const { page } = await newPage(browser, { viewport });
      await page.goto(BASE + '?v=' + Date.now());
      await page.waitForFunction(() => document.body.dataset.view === 'home');
      const homeOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const homeNavVisible = await page.evaluate(() => {
        const nav = document.querySelector('#home-nav');
        return nav && nav.getBoundingClientRect().width > 0;
      });
      await page.evaluate(() => { openEditorView(); addElement('text'); });
      await page.waitForTimeout(300);
      const editorOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const saveVisible = await page.evaluate(() => {
        const chip = document.querySelector('#save-state');
        if (!chip) return false;
        const style = getComputedStyle(chip);
        const dot = getComputedStyle(chip, '::before');
        return style.display !== 'none' && (parseFloat(style.fontSize) > 0 || dot.width !== '0px');
      });
      const exportVisible = await page.evaluate(() => {
        const btn = document.querySelector('#btn-export');
        return btn && btn.getBoundingClientRect().width > 0;
      });
      ok(`accueil ${label} : pas de débordement (${homeOverflow}px)`, homeOverflow <= 0, homeOverflow);
      ok(`accueil ${label} : navigation visible`, homeNavVisible, homeNavVisible);
      ok(`éditeur ${label} : pas de débordement (${editorOverflow}px)`, editorOverflow <= 0, editorOverflow);
      ok(`éditeur ${label} : indicateur de sauvegarde visible`, saveVisible, saveVisible);
      ok(`éditeur ${label} : bouton Exporter accessible`, exportVisible, exportVisible);
      ok(`${label} : aucune erreur JS`, page.__errors.length === 0, page.__errors);
      await page.context().close();
    }
  }

  console.log('');
  console.log(`v91-suite : ${passed} OK, ${failures} échec(s)`);
  await browser.close();
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
