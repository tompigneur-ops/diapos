'use strict';
/*
 * Test des migrations SQLite (Phase 10) — NON DESTRUCTIVES.
 * On construit une base « V10.5 » (migration 1 uniquement) avec des données
 * réelles, puis on exige du serveur qu'il migre sans perdre ces données.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');

const SERVER_DIR = path.join(__dirname, '..');
const PORT = 8793;

function request(method, p, body, cookie) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: {
      ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    } }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(raw); } catch {} resolve({ status: res.statusCode, headers: res.headers, body: j }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

test('migrations : une base V10.5 existante est migrée sans perte de données', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diapos-mig-'));
  const dbPath = path.join(tmp, 'v105.db');

  /* Schéma V10.5 = migration 1 uniquement, avec des données utilisateur. */
  const db = new DatabaseSync(dbPath);
  db.exec(`
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  first_name TEXT NOT NULL, last_name TEXT NOT NULL, email_verified INTEGER NOT NULL DEFAULT 0,
  verify_token TEXT, verify_expires_at TEXT, reset_token TEXT, reset_expires_at TEXT,
  marketing_optin INTEGER NOT NULL DEFAULT 0, trial_used INTEGER NOT NULL DEFAULT 0,
  trial_ends_at TEXT, stripe_customer_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL, ip TEXT, user_agent TEXT);
CREATE TABLE subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL, status TEXT NOT NULL, stripe_subscription_id TEXT UNIQUE, stripe_customer_id TEXT,
  current_period_end TEXT, cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE stripe_events (event_id TEXT PRIMARY KEY, type TEXT NOT NULL, received_at TEXT NOT NULL);
CREATE TABLE invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stripe_invoice_id TEXT UNIQUE, amount_total INTEGER, currency TEXT, status TEXT,
  hosted_invoice_url TEXT, period_start TEXT, period_end TEXT, created_at TEXT NOT NULL);
CREATE TABLE outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT, to_email TEXT NOT NULL, subject TEXT NOT NULL,
  body TEXT NOT NULL, created_at TEXT NOT NULL, sent_at TEXT);
CREATE TABLE projects (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, data TEXT NOT NULL, size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX idx_projects_user ON projects(user_id);
`);
  db.prepare(`INSERT INTO users (email, password_hash, first_name, last_name, email_verified, trial_used, created_at, updated_at)
              VALUES ('ancienne@example.com', 'scrypt$x$x$x', 'Aline', 'Ancienne', 1, 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`).run();
  const uid = db.prepare('SELECT id FROM users WHERE email = ?').get('ancienne@example.com').id;
  db.prepare(`INSERT INTO projects (id, user_id, title, data, size_bytes, created_at, updated_at)
              VALUES ('proj-ancien-1', ?, 'Projet V10.5', '{"slides":[1,2,3]}', 16, '2026-01-02T00:00:00Z', '2026-01-02T00:00:00Z')`).run(uid);
  db.prepare(`INSERT INTO invoices (user_id, stripe_invoice_id, amount_total, currency, status, created_at)
              VALUES (?, 'in_ancienne_001', 499, 'eur', 'paid', '2026-01-03T00:00:00Z')`).run(uid);
  db.prepare(`INSERT INTO stripe_events (event_id, type, received_at) VALUES ('evt_ancien', 'invoice.paid', '2026-01-03T00:00:00Z')`).run();
  /* NB : une base V10.5 réelle n'a pas de table schema_migrations — V10.6 la crée
     puis rejoue les migrations 1 à 5 (les CREATE TABLE IF NOT EXISTS sont sans effet
     sur les tables existantes). */
  db.close();

  /* Le serveur démarre : runMigrations() complète 2 → 5. */
  const proc = spawn(process.execPath, [path.join(SERVER_DIR, 'index.js')], {
    env: Object.assign({}, process.env, { APP_BASE_URL: `http://localhost:${PORT}`, PORT: String(PORT), DB_PATH: dbPath, REGISTER_RATE_MAX: '100', NODE_OPTIONS: '' }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stderr.on('data', (d) => process.stderr.write(`[mig ${PORT}] ${d}`));
  try {
    let ready = false;
    for (let i = 0; i < 40 && !ready; i++) {
      await new Promise((r) => setTimeout(r, 300));
      await request('GET', '/api/config').then((r) => { ready = r.status === 200; }).catch(() => {});
    }
    assert.ok(ready, 'serveur démarré sur la base migrée');

    const d = new DatabaseSync(dbPath, { readOnly: true });
    const applied = d.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r) => r.version);
    assert.deepStrictEqual(applied, [1, 2, 3, 4, 5, 6, 7], 'migrations 1 à 7 appliquées sur la base existante (7 = projects-revision, V10.7)');
    const user = d.prepare('SELECT * FROM users WHERE email = ?').get('ancienne@example.com');
    assert.ok(user, 'utilisateur V10.5 conservé');
    assert.strictEqual(user.first_name, 'Aline');
    const proj = d.prepare('SELECT * FROM projects WHERE id = ?').get('proj-ancien-1');
    assert.ok(proj && JSON.parse(proj.data).slides.length === 3, 'projet V10.5 intact (contenu identique)');
    assert.strictEqual(proj.revision, 1, 'migration 7 : le projet existant démarre à la révision 1 (pas de perte, pas de conflit artificiel)');
    const inv = d.prepare('SELECT * FROM invoices WHERE stripe_invoice_id = ?').get('in_ancienne_001');
    assert.ok(inv && inv.user_id === uid, 'facture conservée et toujours liée');
    const evt = d.prepare('SELECT processed_at FROM stripe_events WHERE event_id = ?').get('evt_ancien');
    assert.ok(evt && evt.processed_at === null, 'ancien événement non traité : rejouable (colonne processed_at ajoutée)');
    const cols = d.prepare('PRAGMA table_info(invoices)').all().map((c) => c.name);
    assert.ok(cols.includes('user_id'), 'table invoices reconstruite sans CASCADE');
    const fk = d.prepare('PRAGMA foreign_key_list(invoices)').all();
    assert.ok(!fk.some((f) => f.on_delete === 'CASCADE'), 'suppression de compte ne détruit plus les factures');
    d.close();

    /* L'ancienne utilisatrice peut toujours se connecter ? Son hash de l'époque est
       fictif ici, on vérifie simplement que le login répond 401 (compte intact, mot de passe faux). */
    const login = await request('POST', '/api/auth/login', { body: { email: 'ancienne@example.com', password: 'FauxMaisPeuImporte99' } });
    assert.strictEqual(login.status, 401, 'compte migré reconnu (401 = identifiants invalides, pas 500)');

    /* La table outbox V10.5 (colonne `body`) a été renommée sans perte. */
    const d2 = new DatabaseSync(dbPath, { readOnly: true });
    const outboxCols = d2.prepare('PRAGMA table_info(outbox)').all().map((c) => c.name);
    assert.ok(outboxCols.includes('body_text') && !outboxCols.includes('body'), 'colonne outbox.body renommée en body_text');
    d2.close();
  } finally {
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
});
