'use strict';
/* Validation manuelle du pont connecté (P5/P6/P7) — scénario complet. */
const { chromium } = require('playwright');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');

const BASE = 'http://localhost:8787';
let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('OK  ', name);
  else { failures++; console.log('FAIL', name, extra || ''); }
}

function req(method, path, body, cookie) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request(BASE + path, {
      method,
      headers: {
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
    }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: parseJson(raw) }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

(async () => {
  const email = 'bridge-' + Date.now() + '@test.diapos';
  const password = 'MotDePasse123';

  // 1. Inscription + vérification + connexion (API)
  const reg = await req('POST', '/api/auth/register', { firstName: 'Léa', lastName: 'Martin', email, password, acceptCgus: true, marketing: false });
  check('inscription 201', reg.status === 201, reg.status);
  const db = new DatabaseSync('/tmp/saas-e2e.db', { readOnly: true });
  const user = db.prepare('SELECT id, verify_token FROM users WHERE email = ?').get(email);
  check('token de vérification présent', Boolean(user && user.verify_token));
  const ver = await req('GET', '/api/auth/verify?token=' + encodeURIComponent(user.verify_token));
  check('vérification e-mail redirige', ver.status === 302, ver.status);
  const login = await req('POST', '/api/auth/login', { email, password });
  check('connexion 200', login.status === 200, login.status);
  const setCookie = login.headers['set-cookie'][0].split(';')[0];
  check('cookie de session posé', setCookie.startsWith('diapos_session='));

  // 2. Navigateur connecté sur /app
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const { name: _, value: sessionValue } = parseCookie(setCookie);
  await ctx.addCookies([{ name: 'diapos_session', value: sessionValue, url: BASE }]);

  // Projet local préexistant (comme un utilisateur qui a déjà utilisé l'éditeur)
  const localProject = {
    id: 'loc-abc123',
    title: 'Présentation locale',
    created: Date.now() - 86400000,
    updated: Date.now() - 3600000,
    slides: 2,
    favorite: false,
    folder: '',
    deleted: false,
    deletedAt: 0,
    versions: [],
    doc: { projectId: 'loc-abc123', title: 'Présentation locale', slides: [
      { background: '#ffffff', elements: [{ type: 'text', text: 'Bonjour', x: 100, y: 100, w: 400, h: 60 }] },
      { background: '#f6f6fa', elements: [] },
    ] },
  };
  await ctx.addInitScript((proj) => {
    localStorage.setItem('diapos-projects-v1', JSON.stringify({ at: Date.now(), index: [proj] }));
    localStorage.setItem('diapos-doc-v1', JSON.stringify({ at: Date.now(), doc: proj.doc }));
  }, localProject);

  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  await page.goto(BASE + '/app/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(1500);

  check('chip compte présent (topbar masqué sur l’accueil)', await page.locator('#saas-account').count() === 1);
  check('modal d’import proposée à la première connexion', await page.locator('#saas-import-modal').isVisible({ timeout: 8000 }).catch(() => false));

  // Ouverture de l’éditeur pour vérifier le topbar
  await page.evaluate(() => { const m = document.getElementById('saas-import-modal'); if (m) m.remove(); });
  await page.evaluate(() => openEditorView());
  check('chip compte visible dans l’éditeur', await page.locator('#saas-account').isVisible());
  check('prénom affiché', (await page.locator('#saas-account').textContent()).includes('Léa'));

  // 3. Import : on rouvre la modal (le test l’a fermée pour voir l’éditeur)
  await page.evaluate(() => DiaSaaS.openImport());
  await page.locator('#saas-import-go').click();
  await page.waitForTimeout(2500);
  const list = await req('GET', '/api/projects', null, setCookie);
  check('projet importé côté serveur', list.status === 200 && list.body.count === 1, JSON.stringify(list.body).slice(0, 120));
  const serverProj = list.body.projects && list.body.projects[0];
  check('titre conservé', serverProj && serverProj.title === 'Présentation locale');
  const localStill = await page.evaluate(() => JSON.parse(localStorage.getItem('diapos-projects-v1')).index.some((p) => p.id === 'loc-abc123' && !p.deleted));
  check('original local INTACT (jamais supprimé)', localStill === true);
  const mapping = await page.evaluate(() => JSON.parse(localStorage.getItem('diapos-cloud-map-v1') || '{}'));
  /* V10.7 : le mapping porte { id, rev } (révision cloud pour le contrôle de concurrence). */
  const mapEntry = mapping['loc-abc123'];
  const mapId = mapEntry && typeof mapEntry === 'object' ? mapEntry.id : mapEntry;
  check('mapping localId→serverId créé', mapId === (serverProj && serverProj.id));
  const serverRev = serverProj && serverProj.revision;
  check('mapping porte la révision serveur (≥ 1, cohérente)', mapEntry && typeof mapEntry === 'object' && Number.isInteger(mapEntry.rev) && mapEntry.rev >= 1 && (serverRev === undefined || mapEntry.rev === serverRev), JSON.stringify({ map: mapEntry, serverRev }));

  // Vérification contenu complet
  const getOne = await req('GET', '/api/projects/' + serverProj.id, null, setCookie);
  const remoteDoc = JSON.parse(getOne.body.project.data);
  check('copie complète (2 diapos)', remoteDoc.slides.length === 2 && remoteDoc.title === 'Présentation locale');

  // 4. Sauvegarde cloud automatique : on renomme → push après debounce
  await page.fill('#doc-title', 'Présentation renommée');
  await page.waitForTimeout(4000);
  const getTwo = await req('GET', '/api/projects/' + serverProj.id, null, setCookie);
  check('sauvegarde cloud auto (titre mis à jour)', getTwo.body.project.title === 'Présentation renommée', getTwo.body.project.title);

  // 5. Upsell IA pour un compte Free (via aiChat réassigné)
  const upsellShown = await page.evaluate(async () => {
    try { await aiChat([{ role: 'user', content: 'test' }], 10); return false; }
    catch (e) { return { msg: String(e.message), modal: !!document.getElementById('saas-upsell-modal') }; }
  });
  check('IA Free → exception + upsell', upsellShown && upsellShown.msg === 'PREMIUM_REQUIS' && upsellShown.modal === true, JSON.stringify(upsellShown));
  await page.screenshot({ path: '/workspace/audit-shots/saas-v106/bridge-upsell-free.png', fullPage: false });
  await page.evaluate(() => { const m = document.getElementById('saas-upsell-modal'); if (m) m.remove(); });

  // 6. Panneau cloud
  await page.locator('#saas-account').click();
  await page.locator('[data-act="cloud"]').click();
  await page.waitForTimeout(800);
  check('panneau cloud visible', await page.locator('#saas-cloud-modal').isVisible());
  check('projet listé dans le panneau', (await page.locator('#saas-cloud-list').textContent()).includes('Présentation renommée'));
  await page.screenshot({ path: '/workspace/audit-shots/saas-v106/bridge-panneau-cloud.png', fullPage: false });

  // 7. Aucune erreur JS pendant tout le scénario
  const realErrors = consoleErrors.filter((t) => !t.includes('Failed to load resource'));
  check('aucune erreur JS', realErrors.length === 0, realErrors.join(' | '));

  await browser.close();
  db.close();
  console.log(failures === 0 ? '\nPONT : tout OK' : '\nPONT : ' + failures + ' échec(s)');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('ERREUR SCÉNARIO :', e); process.exit(1); });

function parseCookie(s) {
  const idx = s.indexOf('=');
  return { name: s.slice(0, idx), value: s.slice(idx + 1) };
}

function parseJson(raw) {
  try { return JSON.parse(raw); } catch (e) { return { _raw: raw }; }
}
