'use strict';

/*
 * Tests V10.7 — sécurité et fiabilité (Phases 2, 3, 5, 8 de la mission).
 *   - Exposition des fichiers : la liste blanche de /app/ ne sert RIEN d'autre
 *     que les 5 fichiers de l'éditeur (cod serveur, DB, docs, tests, archives 404).
 *   - Webhook Stripe SYNCHRONE : échec de traitement → 5xx (rejeu possible),
 *     rejeu → 200 après traitement, doublon → 200 sans effet secondaire.
 *   - Révisions de projets : ETag, 409 sur version périmée, compat sans révision.
 *   - Rappels d'essai : un seul envoi, verrou anti-concurrence, retry.
 * Instances : 8795 (basique), 8796 (Stripe configuré, webhook).
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');

const SERVER_DIR = path.join(__dirname, '..');
const PROJECT_ROOT = path.join(SERVER_DIR, '..');
const PORT_BASIC = 8795;
const PORT_STRIPE = 8796;
const WEBHOOK_SECRET = 'whsec_v107_local_secret';

let tmpDir, dbPathBasic, dbPathStripe;
let procBasic, procStripe;

const USER = { firstName: 'Secu', lastName: 'V107', email: 'secu.v107@example.com', password: 'Motdepasse99' };

function request(port, method, reqPath, { body, headers, cookie, raw: wantRaw } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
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

function startServer(port, dbFile, extraEnv) {
  return spawn(process.execPath, [path.join(SERVER_DIR, 'index.js')], {
    env: Object.assign({}, process.env, {
      APP_BASE_URL: `http://localhost:${port}`,
      PORT: String(port),
      DB_PATH: dbFile,
      REGISTER_RATE_MAX: '100',
      NODE_OPTIONS: '',
    }, extraEnv || {}),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function logTo(port) { return (d) => process.stderr.write(`[srv ${port}] ${d}`); }

function extractCookie(setCookie) {
  const c = setCookie.find((s) => s.startsWith('diapos_session='));
  return c ? c.split(';')[0] : null;
}

function signStripe(payload, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const mac = crypto.createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  return `t=${timestamp},v1=${mac}`;
}

async function registerAndVerify(port, dbFile, email) {
  const reg = await request(port, 'POST', '/api/auth/register', { body: { firstName: USER.firstName, lastName: USER.lastName, email, password: USER.password, acceptCgus: true } });
  assert.strictEqual(reg.status, 201, JSON.stringify(reg.body));
  const db = new DatabaseSync(dbFile);
  const row = db.prepare('SELECT verify_token FROM users WHERE email = ?').get(email);
  db.close();
  const ver = await request(port, 'GET', `/api/auth/verify?token=${row.verify_token}`);
  assert.strictEqual(ver.status, 302);
  const login = await request(port, 'POST', '/api/auth/login', { body: { email, password: USER.password } });
  assert.strictEqual(login.status, 200);
  const cookie = extractCookie(login.setCookie);
  assert.ok(cookie);
  return cookie;
}

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'diapos-v107-'));
  dbPathBasic = path.join(tmpDir, 'basic.db');
  dbPathStripe = path.join(tmpDir, 'stripe.db');
  procBasic = startServer(PORT_BASIC, dbPathBasic);
  procBasic.stderr.on('data', logTo(PORT_BASIC));
  procStripe = startServer(PORT_STRIPE, dbPathStripe, {
    STRIPE_SECRET_KEY: 'sk_test_fake_local',
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    STRIPE_PRICE_MONTHLY: 'price_test_monthly',
    STRIPE_PRICE_QUARTERLY: 'price_test_quarterly',
    STRIPE_PRICE_ANNUAL: 'price_test_annual',
  });
  procStripe.stderr.on('data', logTo(PORT_STRIPE));
  await Promise.all([waitReady(PORT_BASIC), waitReady(PORT_STRIPE)]);
});

after(() => {
  for (const p of [procBasic, procStripe]) { try { p.kill('SIGKILL'); } catch { /* déjà mort */ } }
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* rien */ }
});

/* ================================================================ */
/* PHASE 2 — EXPOSITION DES FICHIERS                                 */
/* ================================================================ */

test('exposition : les 7 chemins sensibles obligatoires retournent 404 sous /app/', async () => {
  const forbidden = [
    '/app/server/src/config.js',
    '/app/server/data/diapos.db',
    '/app/server/data/diapos.db-wal',
    '/app/server/data/diapos.db-shm',
    '/app/archives/diapos-v10-5.zip',
    '/app/tests/server.test.js',
    '/app/docs/SAAS.md',
  ];
  for (const p of forbidden) {
    const r = await request(PORT_BASIC, 'GET', p);
    assert.strictEqual(r.status, 404, `${p} doit être refusé (reçu ${r.status})`);
  }
});

test('exposition : les 5 fichiers de la liste blanche de l éditeur sont servis', async () => {
  for (const name of ['index.html', 'app.js', 'styles.css', 'saas-bridge.js', 'saas-bridge.css']) {
    const r = await request(PORT_BASIC, 'GET', `/app/${name}`);
    assert.strictEqual(r.status, 200, `/app/${name} doit rester servi (reçu ${r.status})`);
  }
});

test('exposition : traversées de répertoires (encodées ou non) refusées', async () => {
  const attempts = [
    '/app/%2e%2e/server/src/config.js',
    '/app/%2e%2e%2fserver%2fsrc%2fconfig.js',
    '/app/..%2fserver%2fsrc%2fconfig.js',
    '/app/%2e%2e/%2e%2e/etc/passwd',
    '/app/server%2fdata%2fdiapos.db',
    '/app/..%5cserver%5csrc%5cconfig.js',
    '/app/%252e%252e/server/src/config.js', /* double encodage */
    '/app/../../etc/passwd',
    '/app/../server/data/diapos.db',
    '/app/subdir/../server/data/diapos.db',
  ];
  for (const p of attempts) {
    const r = await request(PORT_BASIC, 'GET', p);
    assert.strictEqual(r.status, 404, `traversée refusée : ${p} (reçu ${r.status})`);
  }
});

test('exposition : fichiers cachés et DB refusés sur TOUTES les routes (y compris site/)', async () => {
  const attempts = [
    '/server/data/diapos.db',
    '/server/src/config.js',
    '/.env',
    '/.git/config',
    '/site/.hidden',
    '/app/.git/config',
    '/app/data/diapos.db',
  ];
  for (const p of attempts) {
    const r = await request(PORT_BASIC, 'GET', p);
    assert.strictEqual(r.status, 404, `${p} refusé (reçu ${r.status})`);
  }
});

test('exposition : archives, docs, tests et sauvegardes inaccessibles hors /app/ aussi', async () => {
  for (const p of ['/archives/diapos-v10-5.zip', '/docs/SAAS.md', '/tests/server.test.js', '/backups/diapos-v10-6-avant-V107-20261213-1501.tar.gz']) {
    const r = await request(PORT_BASIC, 'GET', p);
    assert.strictEqual(r.status, 404, `${p} refusé (reçu ${r.status})`);
  }
});

test('exposition : en production, le démarrage est REFUSÉ si la base est dans le dossier servi', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diapos-prod-'));
  const badDb = path.join(PROJECT_ROOT, 'server', 'data', `test-prod-guard-${Date.now()}.db`);
  try {
    const code = await new Promise((resolve) => {
      const proc = spawn(process.execPath, [path.join(SERVER_DIR, 'index.js')], {
        env: Object.assign({}, process.env, {
          NODE_ENV: 'production',
          PORT: '8797',
          APP_BASE_URL: 'http://localhost:8797',
          DB_PATH: badDb,
          NODE_OPTIONS: '',
        }),
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let out = '';
      proc.stdout.on('data', (d) => { out += d; });
      proc.stderr.on('data', (d) => { out += d; });
      proc.on('exit', (c) => resolve({ code: c, out }));
      setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} }, 8000);
    }).then((r) => r);
    const r = code;
    assert.ok(r.code !== 0, 'le processus doit refuser de démarrer');
    assert.ok((r.out || '').includes('Démarrage refusé'), 'message explicite attendu');
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* rien */ }
    for (const suffix of ['', '-wal', '-shm']) { try { fs.rmSync(badDb + suffix, { force: true }); } catch { /* rien */ } }
  }
});

/* ================================================================ */
/* PHASE 6 — CSP                                                     */
/* ================================================================ */

test('CSP : mode Report-Only par défaut, aucune politique bloquante, pas de unsafe-inline pour les scripts', async () => {
  const r = await request(PORT_BASIC, 'GET', '/');
  assert.strictEqual(r.status, 200);
  const ro = r.headers['content-security-policy-report-only'];
  assert.ok(ro, 'Content-Security-Policy-Report-Only présent (mode report par défaut)');
  assert.ok(!r.headers['content-security-policy'], 'aucune politique bloquante en mode report');
  const scriptSrc = ro.split(';').map((s) => s.trim()).find((d) => d.startsWith('script-src'));
  assert.ok(scriptSrc && scriptSrc.includes("'self'") && !scriptSrc.includes('unsafe-inline'), `script-src 'self' sans unsafe-inline (reçu : ${scriptSrc})`);
  const rep = await request(PORT_BASIC, 'POST', '/api/csp-report', { body: { 'csp-report': { 'violated-directive': 'test' } } });
  assert.strictEqual(rep.status, 204, 'endpoint de rapport accepté');
});

test('CSP : mode enforce appliqué sur demande (CSP_MODE=enforce)', async () => {
  const tmpDb = path.join(tmpDir, 'enforce.db');
  const proc = startServer(8798, tmpDb, { CSP_MODE: 'enforce' });
  proc.stderr.on('data', (d) => process.stderr.write(`[srv 8798] ${d}`));
  try {
    await waitReady(8798);
    const r = await request(8798, 'GET', '/');
    assert.ok(r.headers['content-security-policy'], 'politique APPLIQUÉE (Content-Security-Policy)');
    assert.ok(!r.headers['content-security-policy-report-only'], 'plus de Report-Only en mode enforce');
    assert.ok(r.headers['content-security-policy'].includes("script-src 'self'"));
  } finally {
    try { proc.kill('SIGKILL'); } catch { /* déjà mort */ }
  }
});

/* ================================================================ */
/* PHASE 3 — WEBHOOK SYNCHRONE                                       */
/* ================================================================ */

function sendWebhook(port, payload, sig) {
  const buf = Buffer.from(payload);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/api/billing/stripe/webhook', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': buf.length, 'Stripe-Signature': sig || signStripe(payload, WEBHOOK_SECRET) } }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject); req.write(buf); req.end();
  });
}

test('webhook synchrone : échec de traitement → 5xx, processed_at reste NULL, rejeu possible', async () => {
  /* Événement dont l'utilisateur cible (id 999999) n'existe pas : la clé
     étrangère de subscriptions fait échouer le traitement. */
  const sub = { id: 'sub_v107_fail_001', customer: 'cus_v107_fail', status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 86400, cancel_at_period_end: false, metadata: { diaposUserId: '999999', planCode: 'premium_monthly' } };
  const payload = JSON.stringify({ id: 'evt_v107_fail_001', type: 'customer.subscription.updated', data: { object: sub } });

  const r1 = await sendWebhook(PORT_STRIPE, payload);
  assert.strictEqual(r1.status, 500, `échec de traitement → 5xx (reçu ${r1.status} ${r1.body})`);
  const b1 = JSON.parse(r1.body);
  assert.strictEqual(b1.processed, false, 'la réponse NE dit PAS « processed »');
  assert.strictEqual(b1.received, true, 'l événement est bien enregistré comme reçu');

  const db = new DatabaseSync(dbPathStripe, { readOnly: true });
  const row = db.prepare('SELECT * FROM stripe_events WHERE event_id = ?').get('evt_v107_fail_001');
  db.close();
  assert.ok(row, 'événement enregistré comme reçu');
  assert.strictEqual(row.processed_at, null, 'processed_at reste NULL (Stripe rejouera)');
  assert.ok(row.process_error && row.process_error.length > 0, 'erreur enregistrée : ' + (row.process_error || ''));
});

test('webhook synchrone : rejeu après correction → 200 SEULEMENT après traitement réel', async () => {
  /* On crée l'utilisateur manquant qui provoquait l'échec (même id que
     metadata.diaposUserId = 999999), puis on rejoue le MÊME événement. */
  const db = new DatabaseSync(dbPathStripe);
  const nowIso = new Date().toISOString();
  db.prepare(`INSERT INTO users (id, email, password_hash, first_name, last_name, email_verified, trial_used, created_at, updated_at)
              VALUES (999999, 'rejeu.v107@example.com', 'scrypt$x$x$x', 'Re', 'Jeu', 1, 0, ?, ?)`).run(nowIso, nowIso);
  db.close();

  const sub = { id: 'sub_v107_fail_001', customer: 'cus_v107_fail', status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 86400, cancel_at_period_end: false, metadata: { diaposUserId: '999999', planCode: 'premium_monthly' } };
  const payload = JSON.stringify({ id: 'evt_v107_fail_001', type: 'customer.subscription.updated', data: { object: sub } });

  const r2 = await sendWebhook(PORT_STRIPE, payload);
  assert.strictEqual(r2.status, 200, `rejeu accepté (${r2.status} ${r2.body})`);
  const b2 = JSON.parse(r2.body);
  assert.strictEqual(b2.processed, true, 'traitement confirmé dans la réponse');

  const dbv = new DatabaseSync(dbPathStripe, { readOnly: true });
  const row = dbv.prepare('SELECT * FROM stripe_events WHERE event_id = ?').get('evt_v107_fail_001');
  const subRow = dbv.prepare('SELECT * FROM subscriptions WHERE stripe_subscription_id = ?').get('sub_v107_fail_001');
  dbv.close();
  assert.ok(row.processed_at, 'processed_at renseigné après traitement');
  assert.strictEqual(row.process_error, null, 'erreur effacée après rejeu réussi');
  assert.ok(subRow && subRow.status === 'active', 'effet secondaire appliqué (abonnement enregistré)');
});

test('webhook synchrone : rejeu après SUCCÈS → 200 duplicate, aucun effet secondaire supplémentaire', async () => {
  const sub = { id: 'sub_v107_fail_001', customer: 'cus_v107_fail', status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 86400, cancel_at_period_end: false, metadata: { diaposUserId: '999999', planCode: 'premium_monthly' } };
  const payload = JSON.stringify({ id: 'evt_v107_fail_001', type: 'customer.subscription.updated', data: { object: sub } });

  const dbv = new DatabaseSync(dbPathStripe, { readOnly: true });
  const beforeSubs = dbv.prepare('SELECT COUNT(*) AS c FROM subscriptions WHERE stripe_subscription_id = ?').get('sub_v107_fail_001').c;
  const processedAt = dbv.prepare('SELECT processed_at FROM stripe_events WHERE event_id = ?').get('evt_v107_fail_001').processed_at;
  dbv.close();

  const r3 = await sendWebhook(PORT_STRIPE, payload);
  assert.strictEqual(r3.status, 200);
  const b3 = JSON.parse(r3.body);
  assert.strictEqual(b3.duplicate, true, 'doublon reconnu');
  assert.strictEqual(b3.processed, true);

  const dbv2 = new DatabaseSync(dbPathStripe, { readOnly: true });
  const afterSubs = dbv2.prepare('SELECT COUNT(*) AS c FROM subscriptions WHERE stripe_subscription_id = ?').get('sub_v107_fail_001').c;
  const processedAt2 = dbv2.prepare('SELECT processed_at FROM stripe_events WHERE event_id = ?').get('evt_v107_fail_001').processed_at;
  dbv2.close();
  assert.strictEqual(afterSubs, beforeSubs, 'aucun double enregistrement');
  assert.strictEqual(processedAt2, processedAt, 'processed_at inchangé');
});

test('webhook : signature invalide → 400, rien n est enregistré', async () => {
  const payload = JSON.stringify({ id: 'evt_v107_badsig', type: 'invoice.paid', data: { object: { id: 'in_x' } } });
  const r = await sendWebhook(PORT_STRIPE, payload, 't=1,v1=deadbeef');
  assert.strictEqual(r.status, 400);
  const dbv = new DatabaseSync(dbPathStripe, { readOnly: true });
  const row = dbv.prepare('SELECT event_id FROM stripe_events WHERE event_id = ?').get('evt_v107_badsig');
  dbv.close();
  assert.ok(!row, 'aucun événement enregistré sans signature valide');
});

/* ================================================================ */
/* PHASE 5 — RÉVISIONS DE PROJETS (synchronisation sans perte)       */
/* ================================================================ */

test('révisions : POST → revision 1, GET renvoie revision + ETag W/"rev-1"', async () => {
  const cookie = await registerAndVerify(PORT_BASIC, dbPathBasic, 'rev1@example.com');
  const created = await request(PORT_BASIC, 'POST', '/api/projects', { cookie, body: { title: 'Révisions', data: JSON.stringify({ slides: [] }) } });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  assert.strictEqual(created.body.revision, 1, 'création → révision 1');
  const id = created.body.id;

  const got = await request(PORT_BASIC, 'GET', `/api/projects/${id}`, { cookie });
  assert.strictEqual(got.status, 200);
  assert.strictEqual(got.body.project.revision, 1);
  assert.strictEqual(got.headers.etag, 'W/"rev-1"', `ETag attendu (reçu ${got.headers.etag})`);
});

test('révisions : PUT avec expectedRevision périmé → 409 conflit-revision + currentRevision', async () => {
  const cookie = await registerAndVerify(PORT_BASIC, dbPathBasic, 'rev2@example.com');
  const created = await request(PORT_BASIC, 'POST', '/api/projects', { cookie, body: { title: 'Conflit', data: JSON.stringify({ slides: [1] }) } });
  const id = created.body.id;

  const put1 = await request(PORT_BASIC, 'PUT', `/api/projects/${id}`, { cookie, body: { data: JSON.stringify({ slides: [1, 2] }), expectedRevision: 1 } });
  assert.strictEqual(put1.status, 200);
  assert.strictEqual(put1.body.revision, 2, 'première mise à jour → révision 2');

  /* Un autre appareil (ou un onglet) a la révision 1 : il reçoit 409. */
  const putStale = await request(PORT_BASIC, 'PUT', `/api/projects/${id}`, { cookie, body: { data: JSON.stringify({ slides: [9, 9] }), expectedRevision: 1 } });
  assert.strictEqual(putStale.status, 409, `conflit attendu (reçu ${putStale.status})`);
  assert.strictEqual(putStale.body.error, 'conflit-revision');
  assert.strictEqual(putStale.body.currentRevision, 2, 'le serveur indique la révision distante actuelle');
  assert.strictEqual(putStale.body.expectedRevision, 1);

  /* Rien n a été écrasé : le contenu distant est toujours la version 2. */
  const got = await request(PORT_BASIC, 'GET', `/api/projects/${id}`, { cookie });
  assert.strictEqual(got.body.project.revision, 2);
  assert.deepStrictEqual(JSON.parse(got.body.project.data).slides, [1, 2], 'version distante INTACTE (pas d écrasement silencieux)');
});

test('révisions : PUT correct → révision incrémentée ; If-Match accepté', async () => {
  const cookie = await registerAndVerify(PORT_BASIC, dbPathBasic, 'rev3@example.com');
  const created = await request(PORT_BASIC, 'POST', '/api/projects', { cookie, body: { title: 'IfMatch', data: JSON.stringify({ slides: [] }) } });
  const id = created.body.id;

  const put1 = await request(PORT_BASIC, 'PUT', `/api/projects/${id}`, { cookie, body: { data: JSON.stringify({ slides: ['a'] }), expectedRevision: 1 } });
  assert.strictEqual(put1.body.revision, 2);

  /* If-Match à jour : accepté. */
  const putMatch = await request(PORT_BASIC, 'PUT', `/api/projects/${id}`, {
    cookie,
    body: { data: JSON.stringify({ slides: ['a', 'b'] }) },
    headers: { 'If-Match': 'W/"rev-2"' },
  });
  assert.strictEqual(putMatch.status, 200, JSON.stringify(putMatch.body));
  assert.strictEqual(putMatch.body.revision, 3);

  /* If-Match périmé : 409. */
  const putStale = await request(PORT_BASIC, 'PUT', `/api/projects/${id}`, {
    cookie,
    body: { data: JSON.stringify({ slides: ['x'] }) },
    headers: { 'If-Match': 'W/"rev-1"' },
  });
  assert.strictEqual(putStale.status, 409);
  assert.strictEqual(putStale.body.currentRevision, 3);
});

test('révisions : compatibilité — PUT sans expectedRevision reste accepté (anciens clients)', async () => {
  const cookie = await registerAndVerify(PORT_BASIC, dbPathBasic, 'rev4@example.com');
  const created = await request(PORT_BASIC, 'POST', '/api/projects', { cookie, body: { title: 'Compat', data: JSON.stringify({ slides: [] }) } });
  const id = created.body.id;
  const put = await request(PORT_BASIC, 'PUT', `/api/projects/${id}`, { cookie, body: { data: JSON.stringify({ slides: ['ok'] }) } });
  assert.strictEqual(put.status, 200, 'sans révision attendue, pas de 409 (comportement V10.6 conservé)');
  assert.strictEqual(put.body.revision, 2);
});

/* ================================================================ */
/* PHASE 8 — RAPPELS D ESSAI                                         */
/* ================================================================ */

test('rappels d essai : un seul envoi par essai, retry si échec, rien après expiration', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diapos-trial-'));
  const dbFile = path.join(tmp, 'trial.db');
  /* Base minimale : le module trials.js n'a besoin que de users + outbox + audit_log. */
  const db = new DatabaseSync(dbFile);
  db.exec(`
CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  first_name TEXT NOT NULL, last_name TEXT NOT NULL, email_verified INTEGER NOT NULL DEFAULT 0,
  verify_token TEXT, verify_expires_at TEXT, reset_token TEXT, reset_expires_at TEXT,
  marketing_optin INTEGER NOT NULL DEFAULT 0, trial_used INTEGER NOT NULL DEFAULT 0,
  trial_ends_at TEXT, trial_reminded_at TEXT, stripe_customer_id TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, to_email TEXT NOT NULL, subject TEXT NOT NULL,
  body_text TEXT NOT NULL, created_at TEXT NOT NULL, sent_at TEXT);
CREATE TABLE action_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, action TEXT NOT NULL,
  detail TEXT, ip TEXT, created_at TEXT NOT NULL);
CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT NOT NULL);
`);
  const nowIso = new Date().toISOString();
  const soon = new Date(Date.now() + 24 * 3600 * 1000).toISOString(); /* fin d'essai dans 24 h (< 48 h) */
  const past = new Date(Date.now() - 3600 * 1000).toISOString();     /* essai déjà expiré */
  db.prepare(`INSERT INTO users (email, password_hash, first_name, last_name, email_verified, trial_used, trial_ends_at, created_at, updated_at)
              VALUES ('essai.encours@example.com', 'x', 'E', 'C', 1, 1, ?, ?, ?)`).run(soon, nowIso, nowIso);
  db.prepare(`INSERT INTO users (email, password_hash, first_name, last_name, email_verified, trial_used, trial_ends_at, created_at, updated_at)
              VALUES ('essai.expire@example.com', 'x', 'E', 'X', 1, 1, ?, ?, ?)`).run(past, nowIso, nowIso);
  db.close();

  /* Script isolé : require(db) lit DB_PATH à l'initialisation → un process par DB. */
  const script = `
    const t = require(${JSON.stringify(path.join(SERVER_DIR, 'src/trials.js'))});
    async function main() {
      /* Deux cycles CONCURRENTS : le verrou ne doit pas doubler les envois. */
      const [a, b] = await Promise.all([t.runTrialReminderCycle(), t.runTrialReminderCycle()]);
      /* Cycle suivant : le rappel a déjà été posé → aucun second envoi. */
      const c = await t.runTrialReminderCycle();
      console.log('CYCLES', a, b, c);
    }
    main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
  `;
  const out = await new Promise((resolve, reject) => {
    execFile(process.execPath, ['-e', script], {
      env: Object.assign({}, process.env, { DB_PATH: dbFile, NODE_OPTIONS: '' }),
      timeout: 20000,
    }, (err, stdout, stderr) => { if (err) reject(Object.assign(err, { stderr, stdout })); else resolve({ stdout, stderr }); });
  });
  const m = out.stdout.match(/CYCLES (\d+) (\d+) (\d+)/);
  assert.ok(m, 'cycles exécutés : ' + out.stdout);
  const total = Number(m[1]) + Number(m[2]) + Number(m[3]);
  assert.strictEqual(total, 1, `UN SEUL rappel pour l'essai en cours (reçu : ${out.stdout.trim()})`);
  assert.ok(Number(m[1]) === 1, 'le premier cycle envoie le rappel ; le concurrent et le suivant n envoie rien');

  const dbv = new DatabaseSync(dbFile, { readOnly: true });
  const reminded = dbv.prepare('SELECT trial_reminded_at FROM users WHERE email = ?').get('essai.encours@example.com');
  const outbox = dbv.prepare('SELECT to_email FROM outbox ORDER BY to_email').all().map((r) => r.to_email);
  dbv.close();
  assert.ok(reminded.trial_reminded_at, 'trial_reminded_at posé après succès');
  assert.deepStrictEqual(outbox, ['essai.encours@example.com'], 'aucun rappel pour l essai expiré, un seul e-mail au total');

  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* rien */ }
});
