'use strict';
/*
 * PARCOURS BOUT-EN-BOUT Diapos V10.6 (critère final de la mission) — Playwright.
 * Site → inscription → vérification e-mail → connexion → essai Premium →
 * éditeur → sauvegarde cloud → tarifs (Stripe non configuré : message clair,
 * aucune simulation) → mot de passe oublié → déconnexion.
 * Prérequis : serveur SaaS sur 8787 avec DB_PATH=/tmp/saas-e2e.db (base vierge),
 * SMTP non configuré (e-mails dans outbox + token lisible en base).
 */
const { chromium } = require('playwright');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');

const BASE = 'http://localhost:8787';
const DB = '/tmp/saas-e2e.db';
const SHOTS = '/workspace/audit-shots/saas-v106';
const EMAIL = 'parcours-' + Date.now() + '@test.diapos';
const PASSWORD = 'MotDePasse123';

let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('OK  ', name);
  else { failures++; console.log('FAIL', name, extra || ''); }
}
function shot(page, name) {
  try { fs.mkdirSync(SHOTS, { recursive: true }); return page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }); } catch (e) { console.log('capture impossible :', e.message); }
}
function req(method, path, body, cookie) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request(BASE + path, { method, headers: {
      ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    } }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(raw); } catch { j = { _raw: raw }; } resolve({ status: res.statusCode, headers: res.headers, body: j }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));

  /* 1. Le visiteur découvre le site */
  await page.goto(BASE + '/', { waitUntil: 'load' });
  check('landing : titre exact présent', (await page.textContent('body')).includes('Vos idées méritent de belles présentations.'));
  await shot(page, '01-landing');

  /* 2. Inscription */
  await page.goto(BASE + '/inscription.html', { waitUntil: 'load' });
  await page.fill('#firstName', 'Léa');
  await page.fill('#lastName', 'Martin');
  await page.fill('#email', EMAIL);
  await page.fill('#password', PASSWORD);
  await page.fill('#password2', PASSWORD);
  await page.check('#acceptCgus');
  await page.click('#submit');
  await page.waitForTimeout(1200);
  const regMsg = await page.textContent('#msg').catch(() => '');
  check('inscription : message de succès affiché', /compte/i.test(regMsg || ''), regMsg);
  await shot(page, '02-inscription-ok');

  /* 3. Vérification e-mail (token réel lu en base — mode dev-outbox) */
  const db = new DatabaseSync(DB, { readOnly: true });
  const row = db.prepare('SELECT verify_token FROM users WHERE email = ?').get(EMAIL);
  db.close();
  check('token de vérification émis', Boolean(row && row.verify_token));
  await page.goto(`${BASE}/api/auth/verify?token=${row.verify_token}`, { waitUntil: 'load' });
  check('vérification : redirection vers connexion avec notice', page.url().includes('/connexion.html?verifie=1'), page.url());
  await shot(page, '03-email-verifie');

  /* 4. Connexion */
  await page.fill('#email', EMAIL);
  await page.fill('#password', PASSWORD);
  await page.click('#submit');
  /* V10.9 : la connexion redirige vers l'accueil privé de l'éditeur (/app/). */
  await page.waitForURL('**/app/', { timeout: 8000 });
  await page.waitForTimeout(1000);
  check('connexion → accueil privé éditeur (/app/)', page.url().indexOf('/app/') !== -1, page.url());
  await shot(page, '04-accueil-prive-editeur');

  /* 5. Activation de l'essai Premium (sans carte) — depuis Mon compte. */
  await page.goto(BASE + '/compte.html');
  await page.waitForTimeout(1000);
  await page.waitForSelector('#btn-trial', { state: 'visible', timeout: 8000 }).catch(() => {});
  const trialBoxVisible = await page.locator('#trial-box').isVisible().catch(() => false);
  check('bloc essai proposé', trialBoxVisible);
  if (trialBoxVisible) {
    await page.click('#btn-trial');
    await page.waitForTimeout(1200);
    const compte = await page.textContent('#account-content').catch(() => '');
    check('essai actif : compte passe en Premium (essai)', /premium/i.test(compte || ''), (compte || '').slice(0, 120));
    await shot(page, '05-compte-essai-premium');
  }

  /* 6. Éditeur connecté : sauvegarde cloud automatique */
  await page.goto(BASE + '/app/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(1800);
  check('éditeur : chip compte présent', await page.locator('#saas-account').count() === 1);
  await page.evaluate(() => openEditorView());
  await page.waitForTimeout(400);
  check('éditeur : chip compte visible', await page.locator('#saas-account').isVisible());
  await page.fill('#doc-title', 'Ma première présentation cloud');
  await page.waitForTimeout(4200); /* debounce push 2,5 s + marge */
  const cookies = await ctx.cookies(BASE);
  const cookie = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  const list = await req('GET', '/api/projects', null, cookie);
  check('sauvegarde cloud : projet sur le serveur', list.status === 200 && list.body.count === 1, JSON.stringify(list.body).slice(0, 100));
  check('sauvegarde cloud : titre synchronisé', list.body.projects && list.body.projects[0] && list.body.projects[0].title === 'Ma première présentation cloud');
  check('indicateur cloud « synchronisé »', (await page.locator('#saas-cloud-state').textContent()) === 'Cloud ✓');
  await shot(page, '06-editeur-cloud-sync');

  /* 7. Rechargement : le projet cloud est bien dans le panneau */
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.evaluate(() => DiaSaaS.openCloudPanel());
  await page.waitForTimeout(900);
  check('panneau cloud : projet listé après rechargement', (await page.textContent('#saas-cloud-list')).includes('Ma première présentation cloud'));
  await shot(page, '07-panneau-cloud');
  await page.evaluate(() => document.getElementById('saas-cloud-modal').remove());

  /* 8. Tarifs : checkout → Stripe non configuré → message clair, aucune simulation */
  await page.goto(BASE + '/tarifs.html', { waitUntil: 'load' });
  check('tarifs : 3 prix affichés', (await page.textContent('#plans')).includes('4,99'));
  await page.click('[data-checkout="premium_monthly"]');
  await page.waitForTimeout(1000);
  const tarifMsg = await page.textContent('#msg').catch(() => '');
  check('checkout sans Stripe : message explicite, pas de fausse redirection', /stripe|configur/i.test(tarifMsg || ''), tarifMsg);
  await shot(page, '08-tarifs-message-stripe');

  /* 9. Mot de passe oublié : réponse générique anti-énumération */
  await page.goto(BASE + '/mot-de-passe-oublie.html', { waitUntil: 'load' });
  await page.fill('#email', EMAIL);
  await page.click('#submit');
  await page.waitForTimeout(800);
  check('mot de passe oublié : message générique', /si cette adresse/i.test(await page.textContent('#msg')));

  /* 10. Déconnexion */
  await page.goto(BASE + '/compte.html', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.click('#btn-logout');
  await page.waitForTimeout(1200);
  const me = await req('GET', '/api/auth/me', null, cookie);
  check('déconnexion : session invalide côté serveur', me.status === 401, me.status);

  /* Aucune erreur JS sur tout le parcours */
  const realErrors = consoleErrors.filter((t) => !t.includes('Failed to load resource'));
  check('aucune erreur JS sur tout le parcours', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(failures === 0 ? '\nPARCOURS BOUT-EN-BOUT : tout OK' : `\nPARCOURS : ${failures} échec(s)`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('ERREUR PARCOURS :', e); process.exit(1); });
