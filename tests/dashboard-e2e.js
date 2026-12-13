'use strict';
/*
 * DIAPOS — Page d'accueil connecté « Mes projets » (hub post-connexion) — Playwright.
 * V10.8 : accueil.html (grille mixte, cloud uniquement), redirection après login,
 * logo éditeur → accueil, liens profonds /app/?nouveau=1 et /app/?projet=<id>,
 * renommage/suppression, déconnexion → accueil public.
 *
 * Prérequis (identique à e2e-journey) : serveur SaaS sur 8787 avec
 * DB_PATH=/tmp/saas-e2e.db (base vierge), SMTP non configuré.
 */
const { chromium } = require('playwright');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');

const BASE = 'http://localhost:8787';
const DB = '/tmp/saas-e2e.db';
const SHOTS = '/workspace/audit-shots/saas-v108';
const EMAIL = 'accueil-' + Date.now() + '@test.diapos';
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
  /* Le serveur de test doit tourner avec une base vierge (les autres suites
     le supposent aussi) : on ne le démarre pas ici pour éviter deux instances. */
  const ping = await req('GET', '/api/config');
  check('serveur de test présent sur 8787', ping.status === 200);

  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);

  /* 1. Inscription via l'API (le focus du test est le hub, pas le form). */
  const reg = await req('POST', '/api/auth/register', {
    firstName: 'Accueil', lastName: 'Test', email: EMAIL, password: PASSWORD, acceptCgus: true, marketing: false,
  });
  check('inscription OK', reg.status === 201, JSON.stringify(reg.body).slice(0, 120));

  /* 2. Page connexion → login → redirection vers l'accueil privé de l'éditeur (/app/). */
  await page.goto(BASE + '/connexion.html');
  await page.fill('#email', EMAIL);
  await page.fill('#password', PASSWORD);
  await page.click('#submit');
  await page.waitForURL('**/app/', { timeout: 15000 });
  check('connexion → redirection accueil privé (/app/)', page.url().indexOf('/app/') !== -1, page.url());
  await page.goto(BASE + '/accueil.html');
  await page.waitForSelector('#grid .dash-card.new');

  /* 3. État vide + badges + greeting. */
  await page.waitForFunction(() => document.querySelectorAll('#grid .dash-card.project').length === 0);
  check('état vide : aucune carte projet', true);
  check('greeting personnalisé', (await page.textContent('#greeting')).indexOf('Bonjour') !== -1);
  const badgePlan = await page.textContent('#badge-plan');
  check('badge formule affiché', badgePlan && badgePlan.trim().length > 0, badgePlan);
  check('bouton déconnexion visible', await page.isVisible('#btn-logout'));
  await shot(page, 'accueil-vide');

  /* 4. Carte « Nouvelle présentation » → /app/?nouveau=1 → document vierge. */
  await page.click('#grid .dash-card.new');
  await page.waitForURL('**/app/?nouveau=1');
  await page.waitForFunction(() => window.__diaposAppReady === true);
  await page.evaluate(() => openEditorView());
  await page.waitForTimeout(400);
  const titleVal = await page.inputValue('#doc-title');
  check('?nouveau=1 → document vierge', titleVal === 'Présentation sans titre' || titleVal === '', 'titre=' + titleVal);

  /* 5. Sauvegarde cloud (le pont pousse automatiquement) → le projet apparaît dans le hub. */
  await page.fill('#doc-title', 'Exposé Océans');
  await page.waitForTimeout(3500); /* debounce pont 2,5 s + push */
  await page.goto(BASE + '/accueil.html');
  await page.waitForSelector('#grid .dash-card.project');
  const cards = await page.$$('#grid .dash-card.project');
  check('projet sauvegardé visible sur le hub', cards.length === 1, 'cartes=' + cards.length);
  const cardTitle = await page.textContent('.dash-card.project .dash-card-title');
  check('titre du projet affiché', cardTitle.trim() === 'Exposé Océans', cardTitle);
  await shot(page, 'accueil-1-projet');

  /* 6. Logo de l'éditeur → retour au hub (connecté). */
  await page.click('.dash-card.project .dash-card-open');
  await page.waitForURL('**/app/?projet=**');
  await page.waitForFunction(() => window.__diaposAppReady === true);
  await page.evaluate(() => openEditorView());
  await page.waitForTimeout(400);
  await page.waitForFunction(() => {
    const el = document.querySelector('#doc-title');
    return el && el.value === 'Exposé Océans';
  }, { timeout: 10000 }).catch(() => {});
  check('lien profond ?projet= ouvre le projet', (await page.inputValue('#doc-title')) === 'Exposé Océans');
  await shot(page, 'editeur-projet-ouvert');
  const brandClickable = await page.$eval('#home-view .brand', (el) => el.dataset.saasHome === '1' && el.style.cursor === 'pointer');
  check('logo éditeur cliquable → accueil privé', brandClickable);

  /* 6bis. Page Paramètres de l'accueil privé : outils + entrées SaaS. */
  await page.evaluate(() => goHome('set'));
  await page.waitForSelector('#home-tools .saas-tool', { timeout: 8000 });
  const tools = await page.$$eval('#home-tools .home-tool', (els) => els.map((e) => e.textContent.trim()));
  check('page Paramètres : outils réglages présents', tools.some((t) => t.indexOf('Raccourcis') !== -1), JSON.stringify(tools));
  check('page Paramètres : entrées SaaS (compte + formule + cloud)',
    tools.some((t) => t.indexOf('Mon compte') !== -1) &&
    tools.some((t) => t.indexOf('Formule') !== -1) &&
    tools.some((t) => t.indexOf('cloud') !== -1), JSON.stringify(tools));
  await page.evaluate(() => { const b = document.querySelector('#home-view .brand'); b.click(); });
  await page.waitForTimeout(200);
  const accAfterLogo = await page.evaluate(() => document.body.dataset.view === 'home' && !document.querySelector('[data-home-section="acc"]').hidden);
  check('logo → accueil privé (vue « Bonjour »)', accAfterLogo);
  await page.evaluate(() => goHome('set'));
  await page.waitForTimeout(300);
  await shot(page, 'page-parametres');

  /* 7. Renommage depuis le hub (dialog prompt). */
  await page.goto(BASE + '/accueil.html');
  await page.waitForSelector('#grid .dash-card.project');
  page.once('dialog', (d) => d.accept('Exposé Océans — v2'));
  await page.click('.dash-card.project [data-act="rename"]');
  await page.waitForFunction(() => {
    const el = document.querySelector('.dash-card.project .dash-card-title');
    return el && el.textContent.trim() === 'Exposé Océans — v2';
  }, { timeout: 8000 }).catch(() => {});
  const renamed = await page.textContent('.dash-card.project .dash-card-title');
  check('renommage depuis le hub', renamed.trim() === 'Exposé Océans — v2', renamed);
  await shot(page, 'accueil-renomme');

  /* 8. Suppression depuis le hub (dialog confirm). */
  page.once('dialog', (d) => d.accept());
  await page.click('.dash-card.project [data-act="delete"]');
  await page.waitForFunction(() => document.querySelectorAll('#grid .dash-card.project').length === 0, { timeout: 8000 }).catch(() => {});
  const after = await page.$$('#grid .dash-card.project');
  check('suppression depuis le hub', after.length === 0);
  check('état vide réaffiché', await page.isVisible('#empty'));

  /* 9. Accès refusé si déconnecté : /accueil.html sans session → connexion. */
  const anonCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const anonPage = await anonCtx.newPage();
  await anonPage.goto(BASE + '/accueil.html');
  await anonPage.waitForURL('**/connexion.html', { timeout: 10000 }).catch(() => {});
  check('visiteur non connecté → redirection connexion', anonPage.url().indexOf('/connexion.html') !== -1, anonPage.url());
  await anonCtx.close();

  /* 10. Déconnexion → accueil public. */
  await page.goto(BASE + '/accueil.html');
  await page.waitForSelector('#btn-logout');
  await page.click('#btn-logout');
  await page.waitForURL(BASE + '/', { timeout: 10000 }).catch(() => {});
  check('déconnexion → accueil public', page.url() === BASE + '/', page.url());

  await browser.close();

  console.log('');
  console.log(failures === 0 ? 'TOUT PASSE ✔' : failures + ' ÉCHEC(S) ✘');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('ERREUR TEST :', e); process.exit(1); });
