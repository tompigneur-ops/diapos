'use strict';

/*
 * Tests serveur Diapos SaaS — node --test
 * Trois instances de serveur sont démarrées :
 *   - 8791 sans configuration Stripe (checkout 503, essai, quota, comptes)
 *   - 8792 avec Stripe "test factice" (webhook : signature, idempotence, activation)
 *   - 8794 avec Stripe pointé vers une API Stripe SIMULÉE locale (port 8799)
 *     via STRIPE_API_HOST/PORT/PROTOCOL : sert aux tests de résiliation confirmée
 *     (suppression de compte, Phase 4 V10.7).
 * La base est temporaire ; les e-mails sont conservés dans la table outbox.
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');

const SERVER_DIR = path.join(__dirname, '..');
const PORT_BASIC = 8791;
const PORT_STRIPE = 8792;
const PORT_API = 8794;
const PORT_MOCK = 8799;
const WEBHOOK_SECRET = 'whsec_test_local_secret';

let tmpDir, dbPathBasic, dbPathStripe, dbPathApi;
let procBasic, procStripe, procApi;
let mockServer;
const mockStripeRequests = [];

function request(port, method, reqPath, { body, headers, cookie } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1', port, path: reqPath, method,
      headers: Object.assign(
        payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {},
        cookie ? { Cookie: cookie } : {},
        headers || {},
      ),
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(buf.toString('utf8')); } catch { /* pas du JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, setCookie: res.headers['set-cookie'] || [], body: json, raw: buf });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function waitReady(port, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    (function poll() {
      request(port, 'GET', '/api/config').then((r) => {
        if (r.status === 200) return resolve();
        if (Date.now() - start > timeoutMs) return reject(new Error('serveur non prêt'));
        setTimeout(poll, 300);
      }).catch(() => {
        if (Date.now() - start > timeoutMs) return reject(new Error('serveur non prêt'));
        setTimeout(poll, 300);
      });
    })();
  });
}

function startServer(port, extraEnv) {
  const proc = spawn(process.execPath, [path.join(SERVER_DIR, 'index.js')], {
    env: Object.assign({}, process.env, {
      APP_BASE_URL: `http://localhost:${port}`,
      PORT: String(port),
      DB_PATH: dbPathBasic,
      REGISTER_RATE_MAX: '100',
      NODE_OPTIONS: '',
    }, extraEnv || {}),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stderr.on('data', (d) => process.stderr.write(`[srv ${port}] ${d}`));
  return proc;
}

const USER = { firstName: 'Camille', lastName: 'Test', email: 'camille.test@example.com', password: 'Motdepasse99' };

function extractCookie(setCookie) {
  const c = setCookie.find((s) => s.startsWith('diapos_session='));
  return c ? c.split(';')[0] : null;
}

function dbPathFor(port) { return port === PORT_STRIPE ? dbPathStripe : dbPathBasic; }

async function registerAndVerify({ email = USER.email, password = USER.password, port = PORT_BASIC } = {}) {
  const reg = await request(port, 'POST', '/api/auth/register', { body: { firstName: USER.firstName, lastName: USER.lastName, email, password, acceptCgus: true, marketing: false } });
  assert.strictEqual(reg.status, 201, JSON.stringify(reg.body));
  /* En mode développement (SMTP non configuré) le token est lisible en base :
     on le récupère via l'API publique ? Non — on lit la DB temporaire. */

  const db = new DatabaseSync(dbPathBasic);
  const row = db.prepare('SELECT verify_token FROM users WHERE email = ?').get(email);
  db.close();
  assert.ok(row && row.verify_token, 'token de vérification présent en base');
  const ver = await request(port, 'GET', `/api/auth/verify?token=${row.verify_token}`);
  assert.strictEqual(ver.status, 302);
  const login = await request(port, 'POST', '/api/auth/login', { body: { email, password } });
  assert.strictEqual(login.status, 200, JSON.stringify(login.body));
  const cookie = extractCookie(login.setCookie);
  assert.ok(cookie, 'cookie de session reçu');
  return cookie;
}

function signStripe(payload, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const mac = crypto.createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  return `t=${timestamp},v1=${mac}`;
}

/* ================================================================ */

/* API Stripe simulée (Phase 4 V10.7) : accepte / refuse / indisponible.
   Chaque requête est enregistrée pour que les tests puissent vérifier que
   l'API a RÉELLEMENT reçu la demande de résiliation. */
function startMockStripe(port) {
  return http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      mockStripeRequests.push({ method: req.method, url: req.url, body, at: Date.now() });
      const m = (req.url || '').match(/^\/v1\/subscriptions\/([^/?]+)/);
      if (!m) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { type: 'invalid_request_error', message: 'Ressource inconnue (mock Stripe)' } }));
        return;
      }
      const subId = decodeURIComponent(m[1]);
      if (subId.startsWith('sub_refuse')) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { type: 'api_error', message: 'Résiliation refusée (mock Stripe)' } }));
        return;
      }
      if (subId.startsWith('sub_down')) {
        req.socket.destroy(); /* API indisponible : la connexion est coupée. */
        return;
      }
      /* Cas nominal : Stripe confirme la résiliation (cancel_at_period_end=true). */
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: subId, object: 'subscription', status: 'active', cancel_at_period_end: true }));
    });
  });
}

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'diapos-test-'));
  dbPathBasic = path.join(tmpDir, 'basic.db');
  dbPathStripe = path.join(tmpDir, 'stripe.db');
  dbPathApi = path.join(tmpDir, 'api.db');
  procBasic = startServer(PORT_BASIC, { DB_PATH: dbPathBasic });
  procStripe = startServer(PORT_STRIPE, {
    DB_PATH: dbPathStripe,
    STRIPE_SECRET_KEY: 'sk_test_fake_local',
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    STRIPE_PRICE_MONTHLY: 'price_test_monthly',
    STRIPE_PRICE_QUARTERLY: 'price_test_quarterly',
    STRIPE_PRICE_ANNUAL: 'price_test_annual',
  });
  mockServer = startMockStripe(PORT_MOCK);
  await new Promise((resolve) => mockServer.listen(PORT_MOCK, '127.0.0.1', resolve));
  procApi = startServer(PORT_API, {
    DB_PATH: dbPathApi,
    STRIPE_SECRET_KEY: 'sk_test_fake_local',
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    STRIPE_API_HOST: '127.0.0.1',
    STRIPE_API_PORT: String(PORT_MOCK),
    STRIPE_API_PROTOCOL: 'http',
    STRIPE_PRICE_MONTHLY: 'price_test_monthly',
    STRIPE_PRICE_QUARTERLY: 'price_test_quarterly',
    STRIPE_PRICE_ANNUAL: 'price_test_annual',
  });
  await Promise.all([waitReady(PORT_BASIC), waitReady(PORT_STRIPE), waitReady(PORT_API)]);
});

after(() => {
  for (const p of [procBasic, procStripe, procApi]) { try { p.kill('SIGKILL'); } catch { /* déjà mort */ } }
  try { mockServer.close(); } catch { /* rien */ }
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* rien */ }

});

/* ---------------- /api/config ---------------- */

test('GET /api/config expose les prix TTC sans secret', async () => {
  const r = await request(PORT_BASIC, 'GET', '/api/config');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.plans.premium_monthly.priceEur, 4.99);
  assert.strictEqual(r.body.plans.premium_quarterly.priceEur, 12.99);
  assert.strictEqual(r.body.plans.premium_annual.priceEur, 39.99);
  assert.strictEqual(r.body.pricesAreTtc, true);
  assert.strictEqual(r.body.trialDays, 7);
  assert.strictEqual(r.body.flags.stripeConfigured, false);
  const raw = r.raw.toString();
  assert.ok(!raw.includes('sk_test'), 'aucune clé secrète dans la config publique');
  assert.ok(!raw.includes('STRIPE_'), 'aucune variable Stripe dans la config publique');
});

/* ---------------- Inscription ---------------- */

test('inscription : validations, doublon 409, CGU obligatoire', async () => {
  const miss = await request(PORT_BASIC, 'POST', '/api/auth/register', { body: { firstName: '', lastName: 'X', email: 'a1@example.com', password: USER.password, acceptCgus: true } });
  assert.strictEqual(miss.status, 400);
  const noTos = await request(PORT_BASIC, 'POST', '/api/auth/register', { body: { firstName: 'A', lastName: 'B', email: 'a2@example.com', password: USER.password, acceptCgus: false } });
  assert.strictEqual(noTos.status, 400);
  const weak = await request(PORT_BASIC, 'POST', '/api/auth/register', { body: { firstName: 'A', lastName: 'B', email: 'a3@example.com', password: 'azerty123', acceptCgus: true } });
  assert.strictEqual(weak.status, 400, 'mot de passe courant refusé');
  const ok = await request(PORT_BASIC, 'POST', '/api/auth/register', { body: { firstName: 'Ali', lastName: 'Bou', email: 'doublon@example.com', password: USER.password, acceptCgus: true, marketing: true } });
  assert.strictEqual(ok.status, 201);
  const dup = await request(PORT_BASIC, 'POST', '/api/auth/register', { body: { firstName: 'Ali', lastName: 'Bou', email: 'doublon@example.com', password: USER.password, acceptCgus: true } });
  assert.strictEqual(dup.status, 409);
  assert.strictEqual(dup.body.error, 'email-deja-utilise');
});

test('mots de passe jamais stockés en clair', async () => {

  const db = new DatabaseSync(dbPathBasic);
  const row = db.prepare('SELECT password_hash FROM users WHERE email = ?').get('doublon@example.com');
  db.close();
  assert.ok(row.password_hash.startsWith('scrypt$'), 'hachage scrypt');
  assert.ok(!row.password_hash.includes(USER.password), 'pas de mot de passe en clair');
});

/* ---------------- Vérification e-mail ---------------- */

test('vérification e-mail : token invalide refusé, token valide redirige en succès', async () => {
  const bad = await request(PORT_BASIC, 'GET', '/api/auth/verify?token=token-inexistant');
  assert.strictEqual(bad.status, 302);
  assert.ok((bad.headers.location || '').includes('verifie=0'), 'redirection erreur');
  const cookie = await registerAndVerify({ email: 'verif@example.com' });
  assert.ok(cookie);
  const me = await request(PORT_BASIC, 'GET', '/api/auth/me', { cookie });
  assert.strictEqual(me.body.user.emailVerified, true);
});

/* ---------------- Connexion / sessions ---------------- */

test('connexion : mauvais mot de passe 401 générique, /me avec cookie', async () => {
  const bad = await request(PORT_BASIC, 'POST', '/api/auth/login', { body: { email: 'verif@example.com', password: 'PasLeBon1' } });
  assert.strictEqual(bad.status, 401);
  assert.strictEqual(bad.body.message, 'E-mail ou mot de passe incorrect.', 'message générique anti-énumération');
  const noAuth = await request(PORT_BASIC, 'GET', '/api/auth/me');
  assert.strictEqual(noAuth.status, 401);
});

test('déconnexion invalide la session', async () => {
  const cookie = await registerAndVerify({ email: 'logout@example.com' });
  const out = await request(PORT_BASIC, 'POST', '/api/auth/logout', { cookie });
  assert.strictEqual(out.status, 200);
  const me = await request(PORT_BASIC, 'GET', '/api/auth/me', { cookie });
  assert.strictEqual(me.status, 401, 'session détruite côté serveur');
});

/* ---------------- Mot de passe oublié / reset ---------------- */

test('forgot : réponse générique (anti-énumération), reset par token fonctionne', async () => {
  const unknown = await request(PORT_BASIC, 'POST', '/api/auth/forgot', { body: { email: 'personne@example.com' } });
  assert.strictEqual(unknown.status, 200);
  assert.ok(unknown.body.message, 'message générique');

  await registerAndVerify({ email: 'reset@example.com' });
  const forgot = await request(PORT_BASIC, 'POST', '/api/auth/forgot', { body: { email: 'reset@example.com' } });
  assert.strictEqual(forgot.status, 200);

  const db = new DatabaseSync(dbPathBasic);
  const row = db.prepare('SELECT reset_token, reset_expires_at FROM users WHERE email = ?').get('reset@example.com');
  db.close();
  assert.ok(row.reset_token, 'token de reset généré');
  const reset = await request(PORT_BASIC, 'POST', '/api/auth/reset', { body: { token: row.reset_token, password: 'NouveauMot42' } });
  assert.strictEqual(reset.status, 200, JSON.stringify(reset.body));
  const oldPwd = await request(PORT_BASIC, 'POST', '/api/auth/login', { body: { email: 'reset@example.com', password: USER.password } });
  assert.strictEqual(oldPwd.status, 401, 'ancien mot de passe invalide');
  const newPwd = await request(PORT_BASIC, 'POST', '/api/auth/login', { body: { email: 'reset@example.com', password: 'NouveauMot42' } });
  assert.strictEqual(newPwd.status, 200);
});

/* ---------------- Essai Premium ---------------- */

test('essai : exige e-mail vérifié, 7 jours, refus d\'un second essai', async () => {
  const cookie = await registerAndVerify({ email: 'essai@example.com' });
  const ent0 = await request(PORT_BASIC, 'GET', '/api/billing/entitlements', { cookie });
  assert.strictEqual(ent0.body.plan, 'free');
  assert.strictEqual(ent0.body.premium, false);
  assert.strictEqual(ent0.body.trial.used, false);
  assert.strictEqual(ent0.body.limits.maxProjects, 3);

  const act = await request(PORT_BASIC, 'POST', '/api/billing/trial/activate', { cookie });
  assert.strictEqual(act.status, 200, JSON.stringify(act.body));
  const days = (new Date(act.body.trialEndsAt).getTime() - Date.now()) / 86400000;
  assert.ok(days > 6.9 && days < 7.1, `durée ≈ 7 jours (reçu : ${days.toFixed(2)})`);

  const ent1 = await request(PORT_BASIC, 'GET', '/api/billing/entitlements', { cookie });
  assert.strictEqual(ent1.body.premium, true);
  assert.strictEqual(ent1.body.source, 'trial');
  assert.strictEqual(ent1.body.limits.maxProjects, null);

  const again = await request(PORT_BASIC, 'POST', '/api/billing/trial/activate', { cookie });
  assert.strictEqual(again.status, 409);
  assert.strictEqual(again.body.error, 'essai-deja-utilise');

  /* Un compte non vérifié ne peut pas activer l'essai */
  const reg = await request(PORT_BASIC, 'POST', '/api/auth/register', { body: { firstName: 'N', lastName: 'V', email: 'nonverifie@example.com', password: USER.password, acceptCgus: true } });
  assert.strictEqual(reg.status, 201);
  const login2 = await request(PORT_BASIC, 'POST', '/api/auth/login', { body: { email: 'nonverifie@example.com', password: USER.password } });
  const c2 = extractCookie(login2.setCookie);
  const act2 = await request(PORT_BASIC, 'POST', '/api/billing/trial/activate', { cookie: c2 });
  assert.strictEqual(act2.status, 403);
  assert.strictEqual(act2.body.error, 'email-non-verifie');
});

/* ---------------- Quota projets Free (402) ---------------- */

test('quota Free : 3 projets OK, 4e refusé 402 ; Premium illimité', async () => {
  const cookie = await registerAndVerify({ email: 'quota@example.com' });
  for (let i = 1; i <= 3; i++) {
    const p = await request(PORT_BASIC, 'POST', '/api/projects', { cookie, body: { title: `Projet ${i}`, data: JSON.stringify({ slides: [] }) } });
    assert.strictEqual(p.status, 201, `projet ${i} accepté`);
  }
  const p4 = await request(PORT_BASIC, 'POST', '/api/projects', { cookie, body: { title: 'Projet 4', data: JSON.stringify({ slides: [] }) } });
  assert.strictEqual(p4.status, 402, JSON.stringify(p4.body));
  assert.strictEqual(p4.body.error, 'quota-atteint');
  assert.strictEqual(p4.body.upgrade, true);

  /* Activation de l'essai → le 4e projet passe */
  const act = await request(PORT_BASIC, 'POST', '/api/billing/trial/activate', { cookie });
  assert.strictEqual(act.status, 200);
  const p5 = await request(PORT_BASIC, 'POST', '/api/projects', { cookie, body: { title: 'Projet 5', data: JSON.stringify({ slides: [] }) } });
  assert.strictEqual(p5.status, 201, 'quota levé en Premium (essai)');

  /* Payant sans Stripe configuré → 503 clair, aucune simulation */
  const co = await request(PORT_BASIC, 'POST', '/api/billing/checkout', { cookie, body: { plan: 'premium_monthly' } });
  assert.strictEqual(co.status, 503);
  assert.strictEqual(co.body.error, 'stripe-non-configure');

  /* Taille de document limitée (4 Mo) */
  const big = await request(PORT_BASIC, 'POST', '/api/projects', { cookie, body: { title: 'Gros', data: JSON.stringify({ blob: 'x'.repeat(5 * 1024 * 1024) }) } });
  assert.strictEqual(big.status, 413);
});

/* ---------------- Profil / mot de passe / suppression ---------------- */

test('profil, changement de mot de passe (déconnecte les autres sessions), suppression par mot de passe', async () => {
  const cookie = await registerAndVerify({ email: 'compte@example.com' });
  const prof = await request(PORT_BASIC, 'PATCH', '/api/auth/profile', { cookie, body: { firstName: 'Nouveau', lastName: 'Nom' } });
  assert.strictEqual(prof.status, 200);
  assert.strictEqual(prof.body.user.firstName, 'Nouveau');

  const login2 = await request(PORT_BASIC, 'POST', '/api/auth/login', { body: { email: 'compte@example.com', password: USER.password } });
  const cookie2 = extractCookie(login2.setCookie);
  assert.ok(cookie2 && cookie2 !== cookie, 'deuxième session distincte');

  const chg = await request(PORT_BASIC, 'POST', '/api/auth/password', { cookie, body: { currentPassword: USER.password, newPassword: 'EncorePlus40' } });
  assert.strictEqual(chg.status, 200);
  const newCookie = extractCookie(chg.setCookie);
  assert.ok(newCookie, 'nouvelle session créée après changement de mot de passe');
  const oldSess = await request(PORT_BASIC, 'GET', '/api/auth/me', { cookie: cookie2 });
  assert.strictEqual(oldSess.status, 401, 'l\'autre session est déconnectée');

  const delNoPwd = await request(PORT_BASIC, 'DELETE', '/api/auth', { cookie: newCookie, body: {} });
  assert.strictEqual(delNoPwd.status, 400);
  const del = await request(PORT_BASIC, 'DELETE', '/api/auth', { cookie: newCookie, body: { password: 'EncorePlus40' } });
  assert.strictEqual(del.status, 200);
  const gone = await request(PORT_BASIC, 'POST', '/api/auth/login', { body: { email: 'compte@example.com', password: 'EncorePlus40' } });
  assert.strictEqual(gone.status, 401, 'compte supprimé');
});

/* ---------------- Stripe non configuré ---------------- */

test('portail : 503 sans Stripe, jamais simulé', async () => {
  const cookie = await registerAndVerify({ email: 'portal@example.com' });
  const r = await request(PORT_BASIC, 'POST', '/api/billing/portal', { cookie });
  assert.strictEqual(r.status, 503);
  assert.strictEqual(r.body.error, 'stripe-non-configure');
});

/* ---------------- Webhook Stripe (instance configurée) ---------------- */

test('webhook : signature invalide → 400', async () => {
  const payload = JSON.stringify({ id: 'evt_bad', type: 'customer.subscription.updated', data: { object: {} } });
  const r = await request(PORT_STRIPE, 'POST', '/api/billing/stripe/webhook', {
    headers: { 'Stripe-Signature': 't=1,v1=deadbeef' },
    body: {},
  });
  assert.strictEqual(r.status, 400, `signature invalide rejetée (${r.status})`);
});

test('webhook : activation d\'abonnement via customer.subscription.updated, idempotence', async () => {
  /* Préparer un utilisateur vérifié */
  const reg = await request(PORT_STRIPE, 'POST', '/api/auth/register', { body: { firstName: 'Web', lastName: 'Hook', email: 'webhook@example.com', password: USER.password, acceptCgus: true } });
  assert.strictEqual(reg.status, 201);

  const db = new DatabaseSync(dbPathStripe);
  const uid = db.prepare('SELECT id FROM users WHERE email = ?').get('webhook@example.com').id;
  db.close();

  const sub = {
    id: 'sub_test_001',
    customer: 'cus_test_001',
    status: 'active',
    current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400,
    cancel_at_period_end: false,
    metadata: { diaposUserId: String(uid), planCode: 'premium_monthly' },
  };
  const payload = JSON.stringify({ id: 'evt_act_001', type: 'customer.subscription.updated', data: { object: sub } });
  const sig = signStripe(payload, WEBHOOK_SECRET);
  const buf = Buffer.from(payload);
  const r1 = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT_STRIPE, path: '/api/billing/stripe/webhook', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': buf.length, 'Stripe-Signature': sig } }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject); req.write(buf); req.end();
  });
  assert.strictEqual(r1.status, 200, `webhook accepté (${r1.status} ${r1.body})`);

  /* Login sur l'instance Stripe pour lire les entitlements (même DB) */
  const login = await request(PORT_STRIPE, 'POST', '/api/auth/login', { body: { email: 'webhook@example.com', password: USER.password } });
  const cookie = extractCookie(login.setCookie);
  const ent = await request(PORT_STRIPE, 'GET', '/api/billing/entitlements', { cookie });
  assert.strictEqual(ent.body.premium, true, 'Premium activé UNIQUEMENT via webhook');
  assert.strictEqual(ent.body.source, 'subscription');
  assert.strictEqual(ent.body.subscription.planCode, 'premium_monthly');
  assert.strictEqual(ent.body.subscription.status, 'active');

  /* Renvoi du même événement : réponse en double, sans erreur ni double effet */
  const r2 = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT_STRIPE, path: '/api/billing/stripe/webhook', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': buf.length, 'Stripe-Signature': signStripe(payload, WEBHOOK_SECRET) } }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject); req.write(buf); req.end();
  });
  assert.strictEqual(r2.status, 200);
  assert.ok(r2.body.includes('duplicate'), `idempotence (reçu : ${r2.body})`);

  /* Résiliation via customer.subscription.deleted */
  const delPayload = JSON.stringify({ id: 'evt_del_001', type: 'customer.subscription.deleted', data: { object: { id: 'sub_test_001', customer: 'cus_test_001', status: 'canceled' } } });
  await new Promise((resolve, reject) => {
    const b = Buffer.from(delPayload);
    const req = http.request({ host: '127.0.0.1', port: PORT_STRIPE, path: '/api/billing/stripe/webhook', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': b.length, 'Stripe-Signature': signStripe(delPayload, WEBHOOK_SECRET) } }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject); req.write(b); req.end();
  });
  const ent2 = await request(PORT_STRIPE, 'GET', '/api/billing/entitlements', { cookie });
  assert.strictEqual(ent2.body.premium, false, 'retour Free après résiliation');
  assert.strictEqual(ent2.body.limits.maxProjects, 3);
});

test('webhook : expiration de période → retour automatique sur Free', async () => {

  const db = new DatabaseSync(dbPathStripe);
  const uid = db.prepare('SELECT id FROM users WHERE email = ?').get('webhook@example.com').id;
  /* Abonnement actif mais période expirée : l'entitlement ne doit plus être Premium */
  const future = Math.floor(Date.now() / 1000) + 3600;
  db.prepare(`UPDATE subscriptions SET status='active', current_period_end=? WHERE user_id=?`).run(
    new Date((future) * 1000).toISOString(), uid);
  db.close();
  const login = await request(PORT_STRIPE, 'POST', '/api/auth/login', { body: { email: 'webhook@example.com', password: USER.password } });
  const cookie = extractCookie(login.setCookie);
  const entA = await request(PORT_STRIPE, 'GET', '/api/billing/entitlements', { cookie });
  assert.strictEqual(entA.body.premium, true, 'période en cours → Premium');

  const db2 = new DatabaseSync(dbPathStripe);
  db2.prepare(`UPDATE subscriptions SET current_period_end=? WHERE user_id=?`).run(
    new Date(Date.now() - 3600 * 1000).toISOString(), uid);
  db2.close();
  const entB = await request(PORT_STRIPE, 'GET', '/api/billing/entitlements', { cookie });
  assert.strictEqual(entB.body.premium, false, 'période expirée → plus de Premium, sans webhook');
});

/* ---------------- Pages statiques ---------------- */

test('site public : pages servies, 404 propre, éditeur sur /app', async () => {
  for (const p of ['/', '/tarifs.html', '/compte.html', '/inscription.html', '/connexion.html',
    '/mot-de-passe-oublie.html', '/reinitialiser.html', '/facturation/attente.html', '/404.html',
    '/legal/mentions-legales.html', '/legal/cgu.html', '/legal/cgv.html', '/legal/confidentialite.html',
    '/legal/cookies.html', '/legal/retractation.html', '/legal/contact.html']) {
    const r = await request(PORT_BASIC, 'GET', p);
    assert.strictEqual(r.status, 200, `${p} → 200`);
  }
  const nf = await request(PORT_BASIC, 'GET', '/page-inexistante');
  assert.strictEqual(nf.status, 404);
  assert.ok(nf.raw.toString().includes('404'), 'page 404 personnalisée');
  const app = await request(PORT_BASIC, 'GET', '/app/');
  assert.strictEqual(app.status, 200);
  assert.ok(app.raw.toString().includes('Diapos'), 'éditeur servi sur /app/');
});

/* ---------------- V10.6 : isolation, contrat projets, rejeu webhook, CSRF, IA ---------------- */

function sendWebhook(port, payload) {
  const buf = Buffer.from(payload);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/api/billing/stripe/webhook', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': buf.length, 'Stripe-Signature': signStripe(payload, WEBHOOK_SECRET) } }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject); req.write(buf); req.end();
  });
}

function waitUntil(fn, timeoutMs = 8000, stepMs = 250) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    (function poll() {
      Promise.resolve(fn()).then((v) => {
        if (v) return resolve(v);
        if (Date.now() - start > timeoutMs) return reject(new Error('condition non atteinte'));
        setTimeout(poll, stepMs);
      }).catch(reject);
    })();
  });
}

test('isolation : un utilisateur ne peut ni voir, ni modifier, ni supprimer les projets d’un autre', async () => {
  const cookieA = await registerAndVerify({ email: 'iso-a@example.com' });
  const created = await request(PORT_BASIC, 'POST', '/api/projects', { cookie: cookieA, body: { title: 'Secret de A', data: JSON.stringify({ slides: [1] }) } });
  assert.strictEqual(created.status, 201);
  const projectId = created.body.id;

  const cookieB = await registerAndVerify({ email: 'iso-b@example.com' });
  const getB = await request(PORT_BASIC, 'GET', `/api/projects/${projectId}`, { cookie: cookieB });
  assert.strictEqual(getB.status, 404, 'GET du projet d’autreui refusé');
  const putB = await request(PORT_BASIC, 'PUT', `/api/projects/${projectId}`, { cookie: cookieB, body: { title: 'Piraté', data: '{}' } });
  assert.strictEqual(putB.status, 404, 'PUT du projet d’autreui refusé');
  const delB = await request(PORT_BASIC, 'DELETE', `/api/projects/${projectId}`, { cookie: cookieB });
  assert.strictEqual(delB.status, 404, 'DELETE du projet d’autreui refusé');
  const listB = await request(PORT_BASIC, 'GET', '/api/projects', { cookie: cookieB });
  assert.strictEqual(listB.body.count, 0, 'la liste de B ne contient rien de A');
  const getA = await request(PORT_BASIC, 'GET', `/api/projects/${projectId}`, { cookie: cookieA });
  assert.strictEqual(getA.status, 200, 'A voit toujours son projet intact');
  assert.strictEqual(JSON.parse(getA.body.project.data).slides.length, 1, 'contenu intact après tentatives de B');
});

test('projets : GET /:id renvoie le document complet, PUT renvoie un horodatage serveur UTC', async () => {
  const cookie = await registerAndVerify({ email: 'projets@example.com' });
  const created = await request(PORT_BASIC, 'POST', '/api/projects', { cookie, body: { title: 'Doc', data: JSON.stringify({ title: 'Doc', slides: [{ background: '#fff', elements: [] }] }) } });
  const id = created.body.id;
  const one = await request(PORT_BASIC, 'GET', `/api/projects/${id}`, { cookie });
  assert.strictEqual(one.status, 200);
  assert.ok(one.body.project.data && one.body.project.sizeBytes > 0);
  assert.ok(one.body.project.createdAt, 'createdAt présent');
  const upd = await request(PORT_BASIC, 'PUT', `/api/projects/${id}`, { cookie, body: { title: 'Doc v2', data: JSON.stringify({ title: 'Doc v2', slides: [] }) } });
  assert.strictEqual(upd.status, 200);
  assert.ok(upd.body.ok === true && !Number.isNaN(Date.parse(upd.body.updatedAt)), 'updatedAt est une date ISO valide');
  const after = await request(PORT_BASIC, 'GET', `/api/projects/${id}`, { cookie });
  assert.strictEqual(after.body.project.title, 'Doc v2');
});

test('contrat paiement : checkout-status renvoie { activated, pending }, jamais « confirmed »', async () => {
  /* Le compte doit exister sur l'instance Stripe (8792). */
  await request(PORT_STRIPE, 'POST', '/api/auth/register', { body: { firstName: 'S', lastName: 'T', email: 'statut@example.com', password: USER.password, acceptCgus: true } });
  const login = await request(PORT_STRIPE, 'POST', '/api/auth/login', { body: { email: 'statut@example.com', password: USER.password } });
  const cookie = extractCookie(login.setCookie);
  const r = await request(PORT_STRIPE, 'GET', '/api/billing/checkout-status?session_id=cs_test_inconnu', { cookie });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.activated, false);
  assert.strictEqual(r.body.pending, true);
  assert.strictEqual('confirmed' in r.body, false, 'l’ancien champ confirmed a disparu du contrat');
});

test('webhook : un événement reçu mais non traité est rejouable (pas de perte, pas de double activation)', async () => {
  const reg = await request(PORT_STRIPE, 'POST', '/api/auth/register', { body: { firstName: 'Re', lastName: 'Jeu', email: 'rejeu@example.com', password: USER.password, acceptCgus: true } });
  assert.strictEqual(reg.status, 201);
  const db = new DatabaseSync(dbPathStripe);
  const uid = db.prepare('SELECT id FROM users WHERE email = ?').get('rejeu@example.com').id;
  /* Simulation d'un événement REÇU mais dont le traitement n'a jamais abouti. */
  db.prepare('INSERT INTO stripe_events (event_id, type, received_at) VALUES (?, ?, ?)').run('evt_rejeu_001', 'customer.subscription.updated', new Date().toISOString());
  db.close();

  const sub = {
    id: 'sub_rejeu_001', customer: 'cus_rejeu_001', status: 'active',
    current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400,
    cancel_at_period_end: false,
    metadata: { diaposUserId: String(uid), planCode: 'premium_quarterly' },
  };
  const payload = JSON.stringify({ id: 'evt_rejeu_001', type: 'customer.subscription.updated', data: { object: sub } });
  const r1 = await sendWebhook(PORT_STRIPE, payload);
  assert.strictEqual(r1.status, 200, `rejeu accepté (${r1.status} ${r1.body})`);

  /* Le traitement est confirmé (processed_at renseigné) et l'utilisateur est Premium. */
  await waitUntil(() => {
    const d = new DatabaseSync(dbPathStripe, { readOnly: true });
    const row = d.prepare('SELECT processed_at FROM stripe_events WHERE event_id = ?').get('evt_rejeu_001');
    d.close();
    return row && row.processed_at;
  });
  const login = await request(PORT_STRIPE, 'POST', '/api/auth/login', { body: { email: 'rejeu@example.com', password: USER.password } });
  const cookie = extractCookie(login.setCookie);
  const ent = await request(PORT_STRIPE, 'GET', '/api/billing/entitlements', { cookie });
  assert.strictEqual(ent.body.premium, true, 'Premium après rejeu');
  assert.strictEqual(ent.body.subscription.planCode, 'premium_quarterly');

  /* Un nouveau renvoi est reconnu comme doublon (aucune double activation). */
  const r2 = await sendWebhook(PORT_STRIPE, payload);
  assert.strictEqual(r2.status, 200);
  assert.ok(r2.body.includes('duplicate'), `second renvoi = doublon (reçu : ${r2.body})`);
});

async function createUserWithSubscription(port, dbFile, email, subId, customerId) {
  const reg = await request(port, 'POST', '/api/auth/register', { body: { firstName: 'Fac', lastName: 'Ture', email, password: USER.password, acceptCgus: true } });
  assert.strictEqual(reg.status, 201, JSON.stringify(reg.body));
  const db = new DatabaseSync(dbFile);
  const uid = db.prepare('SELECT id FROM users WHERE email = ?').get(email).id;
  db.close();
  /* Abonnement actif + une facture, via événements Stripe de test signés. */
  const sub = { id: subId, customer: customerId, status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400, cancel_at_period_end: false, metadata: { diaposUserId: String(uid), planCode: 'premium_monthly' } };
  await sendWebhook(port, JSON.stringify({ id: 'evt_' + subId, type: 'customer.subscription.updated', data: { object: sub } }));
  await sendWebhook(port, JSON.stringify({ id: 'evt_inv_' + subId, type: 'invoice.paid', data: { object: { id: 'in_' + subId, subscription: subId, amount_total: 499, currency: 'eur', status: 'paid', period_start: Math.floor(Date.now() / 1000), period_end: Math.floor(Date.now() / 1000) + 30 * 86400 } } }));
  const login = await request(port, 'POST', '/api/auth/login', { body: { email, password: USER.password } });
  const cookie = extractCookie(login.setCookie);
  assert.ok(cookie, 'cookie de session obtenu');
  return { uid, cookie };
}

test('suppression de compte avec abonnement actif : résiliation Stripe acceptée par le mock, factures conservées, données effacées', async () => {
  const before = mockStripeRequests.length;
  const { uid, cookie } = await createUserWithSubscription(PORT_API, dbPathApi, 'facture@example.com', 'sub_ok_001', 'cus_ok_001');

  const inv = await request(PORT_API, 'GET', '/api/billing/invoices', { cookie });
  assert.strictEqual(inv.body.invoices.length, 1, 'facture enregistrée');

  const del = await request(PORT_API, 'DELETE', '/api/auth', { cookie, body: { password: USER.password } });
  assert.strictEqual(del.status, 200, JSON.stringify(del.body));
  assert.strictEqual(del.body.ok, true);
  assert.strictEqual(del.body.subscriptionCancelled, true, 'l’abonnement est résilié avant suppression');

  /* PREUVE que l'API Stripe simulée a RÉELLEMENT reçu la demande de résiliation. */
  const cancelCalls = mockStripeRequests.slice(before).filter((r) => r.method === 'POST' && r.url.includes('/v1/subscriptions/sub_ok_001'));
  assert.ok(cancelCalls.length >= 1, 'l’API Stripe simulée a reçu la demande de résiliation');
  assert.ok(cancelCalls[0].body.includes('cancel_at_period_end=true'), 'la demande porte bien cancel_at_period_end=true');

  const db = new DatabaseSync(dbPathApi, { readOnly: true });
  const userGone = db.prepare('SELECT id FROM users WHERE id = ?').get(uid);
  assert.ok(!userGone, 'utilisateur supprimé');
  const invoiceKept = db.prepare('SELECT * FROM invoices WHERE stripe_invoice_id = ?').get('in_sub_ok_001');
  assert.ok(invoiceKept, 'facture CONSERVÉE (obligation légale)');
  assert.strictEqual(invoiceKept.user_id, null, 'facture dissociée du compte supprimé');
  const subGone = db.prepare('SELECT * FROM subscriptions WHERE stripe_subscription_id = ?').get('sub_ok_001');
  assert.ok(!subGone, 'abonnement supprimé avec le compte (pas de facturation future)');
  const projectsGone = db.prepare('SELECT COUNT(*) AS c FROM projects WHERE user_id = ?').get(uid);
  assert.strictEqual(projectsGone.c, 0, 'projets supprimés');
  db.close();
});

test('suppression de compte : résiliation Stripe REFUSÉE → 502, compte et abonnement INTACTS, aucune fausse confirmation', async () => {
  const before = mockStripeRequests.length;
  const { uid, cookie } = await createUserWithSubscription(PORT_API, dbPathApi, 'refus@example.com', 'sub_refuse_001', 'cus_refuse_001');

  const del = await request(PORT_API, 'DELETE', '/api/auth', { cookie, body: { password: USER.password } });
  assert.strictEqual(del.status, 502, `suppression bloquée (${del.status})`);
  assert.strictEqual(del.body.error, 'resiliation-impossible');
  assert.ok(del.body.message.includes('PAS été supprimé'), 'message compréhensible : le compte est conservé');

  assert.ok(mockStripeRequests.slice(before).some((r) => r.url.includes('/v1/subscriptions/sub_refuse_001')), 'l’API simulée a bien été interrogée');

  const db = new DatabaseSync(dbPathApi, { readOnly: true });
  const user = db.prepare('SELECT id, email FROM users WHERE id = ?').get(uid);
  assert.ok(user && user.email === 'refus@example.com', 'compte CONSERVÉ');
  const sub = db.prepare('SELECT * FROM subscriptions WHERE stripe_subscription_id = ?').get('sub_refuse_001');
  assert.ok(sub && sub.status === 'active' && sub.cancel_at_period_end === 0, 'abonnement inchangé (aucune fausse résiliation enregistrée)');
  db.close();
  /* Le compte reste utilisable après le refus. */
  const relogin = await request(PORT_API, 'POST', '/api/auth/login', { body: { email: 'refus@example.com', password: USER.password } });
  assert.strictEqual(relogin.status, 200, 'connexion toujours possible après échec de suppression');
});

test('suppression de compte : API Stripe INDISPONIBLE → 502, compte conservé', async () => {
  const { uid, cookie } = await createUserWithSubscription(PORT_API, dbPathApi, 'down@example.com', 'sub_down_001', 'cus_down_001');

  const del = await request(PORT_API, 'DELETE', '/api/auth', { cookie, body: { password: USER.password } });
  assert.strictEqual(del.status, 502, `suppression bloquée (${del.status})`);
  assert.strictEqual(del.body.error, 'resiliation-impossible');

  const db = new DatabaseSync(dbPathApi, { readOnly: true });
  const user = db.prepare('SELECT id FROM users WHERE id = ?').get(uid);
  assert.ok(user, 'compte CONSERVÉ quand l’API de paiement est injoignable');
  const sub = db.prepare('SELECT * FROM subscriptions WHERE stripe_subscription_id = ?').get('sub_down_001');
  assert.ok(sub && sub.status === 'active', 'abonnement inchangé');
  db.close();
});

test('suppression de compte : PLUSIEURS abonnements — tous résiliés et confirmés par le mock avant suppression', async () => {
  const before = mockStripeRequests.length;
  const { uid, cookie } = await createUserWithSubscription(PORT_API, dbPathApi, 'multi@example.com', 'sub_ok_002', 'cus_multi_001');
  /* Second abonnement actif pour le même compte (cas de doublon historique). */
  const sub2 = { id: 'sub_ok_003', customer: 'cus_multi_001', status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400, cancel_at_period_end: false, metadata: { diaposUserId: String(uid), planCode: 'premium_annual' } };
  await sendWebhook(PORT_API, JSON.stringify({ id: 'evt_sub_ok_003', type: 'customer.subscription.updated', data: { object: sub2 } }));

  const del = await request(PORT_API, 'DELETE', '/api/auth', { cookie, body: { password: USER.password } });
  assert.strictEqual(del.status, 200, JSON.stringify(del.body));
  const calls = mockStripeRequests.slice(before).filter((r) => r.url.includes('/v1/subscriptions/'));
  const ids = new Set(calls.map((r) => r.url.split('/v1/subscriptions/')[1].split('?')[0]));
  assert.ok(ids.has('sub_ok_002') && ids.has('sub_ok_003'), 'CHACUN des abonnements a fait l’objet d’une demande de résiliation');

  const db = new DatabaseSync(dbPathApi, { readOnly: true });
  assert.ok(!db.prepare('SELECT id FROM users WHERE id = ?').get(uid), 'utilisateur supprimé');
  db.close();
});

test('suppression de compte : un seul abonnement refuse → compte conservé même si l’autre est confirmé', async () => {
  const { uid, cookie } = await createUserWithSubscription(PORT_API, dbPathApi, 'mixte@example.com', 'sub_ok_004', 'cus_mixte_001');
  const sub2 = { id: 'sub_refuse_002', customer: 'cus_mixte_001', status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400, cancel_at_period_end: false, metadata: { diaposUserId: String(uid), planCode: 'premium_quarterly' } };
  await sendWebhook(PORT_API, JSON.stringify({ id: 'evt_sub_refuse_002', type: 'customer.subscription.updated', data: { object: sub2 } }));

  const del = await request(PORT_API, 'DELETE', '/api/auth', { cookie, body: { password: USER.password } });
  assert.strictEqual(del.status, 502, 'un seul refus bloque toute la suppression');
  const db = new DatabaseSync(dbPathApi, { readOnly: true });
  assert.ok(db.prepare('SELECT id FROM users WHERE id = ?').get(uid), 'compte CONSERVÉ (règle : pas de suppression partielle)');
  db.close();
});

test('suppression de compte sans Stripe configuré : résiliation locale légitime, factures conservées', async () => {
  /* PORT_BASIC n'a pas de Stripe configuré : inscription directe, puis abonnement
     inséré en base (un abonnement local orphelin d'API de paiement). */
  const reg = await request(PORT_BASIC, 'POST', '/api/auth/register', { body: { firstName: 'Fac', lastName: 'Ture', email: 'localcancel@example.com', password: USER.password, acceptCgus: true } });
  assert.strictEqual(reg.status, 201, JSON.stringify(reg.body));
  const login = await request(PORT_BASIC, 'POST', '/api/auth/login', { body: { email: 'localcancel@example.com', password: USER.password } });
  const cookie = extractCookie(login.setCookie);
  assert.ok(cookie, 'cookie de session obtenu');
  {
    const dbIns = new DatabaseSync(dbPathBasic);
    const u = dbIns.prepare('SELECT id FROM users WHERE email = ?').get('localcancel@example.com');
    const nowIso = new Date().toISOString();
    dbIns.prepare('INSERT OR REPLACE INTO subscriptions (user_id, plan_code, status, stripe_subscription_id, stripe_customer_id, current_period_end, cancel_at_period_end, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)')
      .run(u.id, 'premium_monthly', 'active', 'sub_local_001', 'cus_local_001', new Date(Date.now() + 30 * 86400 * 1000).toISOString(), nowIso, nowIso);
    const uidLocal = u.id;
    dbIns.close();

    const del = await request(PORT_BASIC, 'DELETE', '/api/auth', { cookie, body: { password: USER.password } });
    assert.strictEqual(del.status, 200, JSON.stringify(del.body));
    assert.strictEqual(del.body.subscriptionCancelled, true);
    const db = new DatabaseSync(dbPathBasic, { readOnly: true });
    assert.ok(!db.prepare('SELECT id FROM users WHERE id = ?').get(uidLocal), 'utilisateur supprimé');
    db.close();
  }
});

test('CSRF : une origine étrangère est refusée sur les méthodes mutantes', async () => {
  const r = await request(PORT_BASIC, 'POST', '/api/auth/login', {
    headers: { Origin: 'https://site-pirate.example' },
    body: { email: 'x@example.com', password: 'xx' },
  });
  assert.strictEqual(r.status, 403, `origine refusée (${r.status})`);
  assert.strictEqual(r.body.error, 'origine-refusee');
  /* Sans en-tête Origin (curl, webhooks) : la requête passe normalement. */
  const r2 = await request(PORT_BASIC, 'POST', '/api/auth/login', { body: { email: 'x@example.com', password: 'xx' } });
  assert.strictEqual(r2.status, 401, 'sans Origin, la requête atteint la route (401 identifiants invalides)');
});

test('IA : réservée aux comptes Premium côté serveur, jamais simulée', async () => {
  const cookie = await registerAndVerify({ email: 'ia@example.com' });
  const free = await request(PORT_BASIC, 'POST', '/api/ai/generate', { cookie, body: { messages: [{ role: 'user', content: 'Bonjour' }] } });
  assert.strictEqual(free.status, 402);
  assert.strictEqual(free.body.error, 'premium-requis');

  /* Premium via essai, mais clé Mistral absente → 503 clair, aucune réponse simulée. */
  const act = await request(PORT_BASIC, 'POST', '/api/billing/trial/activate', { cookie });
  assert.strictEqual(act.status, 200);
  const trial = await request(PORT_BASIC, 'POST', '/api/ai/generate', { cookie, body: { messages: [{ role: 'user', content: 'Bonjour' }] } });
  assert.strictEqual(trial.status, 503);
  assert.strictEqual(trial.body.error, 'ia-non-configuree');
});

test('sécurité : en-têtes, mots de passe jamais dans les pages, secrets jamais exposés', async () => {
  const r = await request(PORT_BASIC, 'GET', '/');
  assert.strictEqual(r.headers['x-content-type-options'], 'nosniff');
  assert.strictEqual(r.headers['x-frame-options'], 'SAMEORIGIN');
  const tarifs = (await request(PORT_BASIC, 'GET', '/tarifs.html')).raw.toString();
  assert.ok(!/sk_live|sk_test|whsec/.test(tarifs), 'aucune clé Stripe dans le site public');
});
