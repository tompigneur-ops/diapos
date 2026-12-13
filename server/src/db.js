'use strict';

/*
 * COUCHE DONNÉES — SQLite via node:sqlite (intégré à Node 22+, zéro dépendance native).
 * Fichier de base configurable via DB_PATH (par défaut server/data/diapos.db).
 */

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'diapos.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

/*
 * MIGRATIONS VERSIONNÉES — exécutées au démarrage, jamais destructives.
 * Chaque migration est jouée une seule fois (table schema_migrations).
 * Ne jamais modifier une migration déjà appliquée : en écrire une nouvelle.
 */
db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);');

const MIGRATIONS = [
  {
    version: 1,
    name: 'schema-initial-v105',
    up: () => {
      db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0,
  verify_token TEXT,
  verify_expires_at TEXT,
  reset_token TEXT,
  reset_expires_at TEXT,
  marketing_optin INTEGER NOT NULL DEFAULT 0,
  trial_used INTEGER NOT NULL DEFAULT 0,
  trial_ends_at TEXT,
  stripe_customer_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL,
  status TEXT NOT NULL,
  stripe_subscription_id TEXT UNIQUE,
  stripe_customer_id TEXT,
  current_period_end TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stripe_events (
  event_id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  received_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stripe_invoice_id TEXT UNIQUE,
  amount_total INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'eur',
  status TEXT,
  hosted_invoice_url TEXT,
  period_start TEXT,
  period_end TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  error TEXT
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Sans titre',
  data TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_subs_user ON subscriptions(user_id);
      `);
    },
  },
  {
    version: 2,
    name: 'stripe-events-processed-and-retryable',
    up: () => {
      /* Webhooks : distinguer « reçu » de « traité » pour permettre le rejeu de Stripe. */
      const cols = db.prepare("PRAGMA table_info(stripe_events)").all().map((c) => c.name);
      if (!cols.includes('processed_at')) db.exec('ALTER TABLE stripe_events ADD COLUMN processed_at TEXT');
      if (!cols.includes('process_error')) db.exec('ALTER TABLE stripe_events ADD COLUMN process_error TEXT');
    },
  },
  {
    version: 3,
    name: 'subscriptions-period-start-and-trial-reminder',
    up: () => {
      const subCols = db.prepare('PRAGMA table_info(subscriptions)').all().map((c) => c.name);
      if (!subCols.includes('current_period_start')) db.exec('ALTER TABLE subscriptions ADD COLUMN current_period_start TEXT');
      const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
      if (!userCols.includes('trial_reminded_at')) db.exec('ALTER TABLE users ADD COLUMN trial_reminded_at TEXT');
    },
  },
  {
    version: 4,
    name: 'invoices-keep-after-account-deletion',
    up: () => {
      /* Conservation légale des factures : la table est reconstruite sans CASCADE
         et user_id devient annulable (anonymisé à la suppression du compte). */
      db.exec(`
CREATE TABLE IF NOT EXISTS invoices_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  stripe_invoice_id TEXT UNIQUE,
  amount_total INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'eur',
  status TEXT,
  hosted_invoice_url TEXT,
  period_start TEXT,
  period_end TEXT,
  created_at TEXT NOT NULL
);
INSERT OR IGNORE INTO invoices_v2 (id, user_id, stripe_invoice_id, amount_total, currency, status, hosted_invoice_url, period_start, period_end, created_at)
  SELECT id, user_id, stripe_invoice_id, amount_total, currency, status, hosted_invoice_url, period_start, period_end, created_at FROM invoices;
DROP TABLE invoices;
ALTER TABLE invoices_v2 RENAME TO invoices;
      `);
    },
  },
  {
    version: 5,
    name: 'action-log',
    up: () => {
      /* Historique des actions importantes (sécurité, facturation, compte). */
      db.exec(`
CREATE TABLE IF NOT EXISTS action_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  action TEXT NOT NULL,
  detail TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_action_log_user ON action_log(user_id);
      `);
    },
  },
  {
    version: 6,
    name: 'outbox-body-rename',
    up: () => {
      /* Une base V10.5 réelle nommait la colonne `body` ; le code V10.6 attend
         `body_text`, et ajoute une colonne `error` pour les échecs d'envoi.
         Modifications non destructives (contenu conservé). */
      let cols = db.prepare('PRAGMA table_info(outbox)').all().map((c) => c.name);
      if (cols.includes('body') && !cols.includes('body_text')) {
        db.exec('ALTER TABLE outbox RENAME COLUMN body TO body_text');
        cols = db.prepare('PRAGMA table_info(outbox)').all().map((c) => c.name);
      }
      if (!cols.includes('error')) {
        db.exec('ALTER TABLE outbox ADD COLUMN error TEXT');
      }
    },
  },
  {
    version: 7,
    name: 'projects-revision',
    up: () => {
      /* Contrôle de version optimiste (V10.7) : chaque projet porte un numéro de
         révision incrémenté à chaque PUT. Le client renvoie la révision attendue ;
         une révision distante différente → HTTP 409 (aucun écrasement silencieux). */
      const cols = db.prepare('PRAGMA table_info(projects)').all().map((c) => c.name);
      if (!cols.includes('revision')) db.exec('ALTER TABLE projects ADD COLUMN revision INTEGER NOT NULL DEFAULT 1');
    },
  },
];

function runMigrations() {
  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));
  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;
    db.exec('BEGIN');
    try {
      m.up();
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(m.version, m.name, new Date().toISOString());
      db.exec('COMMIT');
      console.log('[db] migration appliquée :', m.version, m.name);
    } catch (err) {
      db.exec('ROLLBACK');
      throw new Error(`migration ${m.version} (${m.name}) échouée : ${err.message}`);
    }
  }
}
runMigrations();

const now = () => new Date().toISOString();

const queries = {
  createUser: db.prepare(`INSERT INTO users (email, password_hash, first_name, last_name, marketing_optin, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`),
  userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
  userById: db.prepare('SELECT * FROM users WHERE id = ?'),
  userByVerifyToken: db.prepare('SELECT * FROM users WHERE verify_token = ?'),
  userByResetToken: db.prepare('SELECT * FROM users WHERE reset_token = ?'),
  setVerifyToken: db.prepare('UPDATE users SET verify_token = ?, verify_expires_at = ?, updated_at = ? WHERE id = ?'),
  markVerified: db.prepare('UPDATE users SET email_verified = 1, verify_token = NULL, verify_expires_at = NULL, updated_at = ? WHERE id = ?'),
  setResetToken: db.prepare('UPDATE users SET reset_token = ?, reset_expires_at = ?, updated_at = ? WHERE id = ?'),
  clearResetToken: db.prepare('UPDATE users SET reset_token = NULL, reset_expires_at = NULL, updated_at = ? WHERE id = ?'),
  setPassword: db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?'),
  setMarketing: db.prepare('UPDATE users SET marketing_optin = ?, updated_at = ? WHERE id = ?'),
  setProfile: db.prepare('UPDATE users SET first_name = ?, last_name = ?, updated_at = ? WHERE id = ?'),
  setTrial: db.prepare('UPDATE users SET trial_used = 1, trial_ends_at = ?, updated_at = ? WHERE id = ?'),
  setStripeCustomer: db.prepare('UPDATE users SET stripe_customer_id = ?, updated_at = ? WHERE id = ?'),
  deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
  createSession: db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)'),
  sessionById: db.prepare('SELECT * FROM sessions WHERE id = ?'),
  deleteSession: db.prepare('DELETE FROM sessions WHERE id = ?'),
  deleteSessionsForUser: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
  upsertSubscription: db.prepare(`INSERT INTO subscriptions (user_id, plan_code, status, stripe_subscription_id, stripe_customer_id, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(stripe_subscription_id) DO UPDATE SET
      plan_code = excluded.plan_code, status = excluded.status, current_period_start = excluded.current_period_start,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end, updated_at = excluded.updated_at`),
  activeSubForUser: db.prepare(`SELECT * FROM subscriptions WHERE user_id = ? AND status IN ('active', 'past_due')
    ORDER BY created_at DESC LIMIT 1`),
  subByStripeId: db.prepare('SELECT * FROM subscriptions WHERE stripe_subscription_id = ?'),
  deactivateSubsForUser: db.prepare(`UPDATE subscriptions SET status = 'canceled', updated_at = ? WHERE user_id = ? AND status != 'canceled'`),
  recordEvent: db.prepare('INSERT INTO stripe_events (event_id, type, received_at) VALUES (?, ?, ?) ON CONFLICT(event_id) DO NOTHING'),
  eventSeen: db.prepare('SELECT event_id, processed_at FROM stripe_events WHERE event_id = ?'),
  eventMarkProcessed: db.prepare('UPDATE stripe_events SET processed_at = ?, process_error = NULL WHERE event_id = ?'),
  eventMarkError: db.prepare('UPDATE stripe_events SET process_error = ? WHERE event_id = ?'),
  logAction: db.prepare('INSERT INTO action_log (user_id, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?)'),
  setTrialReminded: db.prepare('UPDATE users SET trial_reminded_at = ? WHERE id = ?'),
  usersTrialEndingSoon: db.prepare(`SELECT * FROM users WHERE trial_used = 1 AND email_verified = 1
    AND trial_reminded_at IS NULL
    AND trial_ends_at IS NOT NULL
    AND trial_ends_at > ?
    AND trial_ends_at <= ?`),
  usersWithActiveSubs: db.prepare("SELECT * FROM subscriptions WHERE status IN ('active', 'past_due')"),
  insertInvoice: db.prepare(`INSERT OR IGNORE INTO invoices (user_id, stripe_invoice_id, amount_total, currency, status, hosted_invoice_url, period_start, period_end, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  invoicesForUser: db.prepare('SELECT * FROM invoices WHERE user_id = ? ORDER BY created_at DESC LIMIT 50'),
  outboxAdd: db.prepare('INSERT INTO outbox (to_email, subject, body_text, created_at) VALUES (?, ?, ?, ?)'),
  outboxMarkSent: db.prepare('UPDATE outbox SET sent_at = ? WHERE id = ?'),
  outboxMarkError: db.prepare('UPDATE outbox SET error = ?, sent_at = NULL WHERE id = ?'),
  projectInsert: db.prepare(`INSERT INTO projects (id, user_id, title, data, size_bytes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`),
  projectUpdate: db.prepare('UPDATE projects SET title = ?, data = ?, size_bytes = ?, updated_at = ?, revision = revision + 1 WHERE id = ? AND user_id = ?'),
  projectDelete: db.prepare('DELETE FROM projects WHERE id = ? AND user_id = ?'),
  projectGet: db.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?'),
  projectsCount: db.prepare('SELECT COUNT(*) AS c FROM projects WHERE user_id = ?'),
  projectsList: db.prepare('SELECT id, title, size_bytes, created_at, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC'),
};

module.exports = { db, queries, now, DB_PATH };
