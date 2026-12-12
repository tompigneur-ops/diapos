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
  upsertSubscription: db.prepare(`INSERT INTO subscriptions (user_id, plan_code, status, stripe_subscription_id, stripe_customer_id, current_period_end, cancel_at_period_end, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(stripe_subscription_id) DO UPDATE SET
      plan_code = excluded.plan_code, status = excluded.status, current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end, updated_at = excluded.updated_at`),
  activeSubForUser: db.prepare(`SELECT * FROM subscriptions WHERE user_id = ? AND status IN ('active', 'past_due')
    ORDER BY created_at DESC LIMIT 1`),
  subByStripeId: db.prepare('SELECT * FROM subscriptions WHERE stripe_subscription_id = ?'),
  deactivateSubsForUser: db.prepare(`UPDATE subscriptions SET status = 'canceled', updated_at = ? WHERE user_id = ? AND status != 'canceled'`),
  recordEvent: db.prepare('INSERT OR IGNORE INTO stripe_events (event_id, type, received_at) VALUES (?, ?, ?)'),
  eventSeen: db.prepare('SELECT event_id FROM stripe_events WHERE event_id = ?'),
  insertInvoice: db.prepare(`INSERT OR IGNORE INTO invoices (user_id, stripe_invoice_id, amount_total, currency, status, hosted_invoice_url, period_start, period_end, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  invoicesForUser: db.prepare('SELECT * FROM invoices WHERE user_id = ? ORDER BY created_at DESC LIMIT 50'),
  outboxAdd: db.prepare('INSERT INTO outbox (to_email, subject, body_text, created_at) VALUES (?, ?, ?, ?)'),
  outboxMarkSent: db.prepare('UPDATE outbox SET sent_at = ? WHERE id = ?'),
  outboxMarkError: db.prepare('UPDATE outbox SET error = ?, sent_at = NULL WHERE id = ?'),
  projectInsert: db.prepare(`INSERT INTO projects (id, user_id, title, data, size_bytes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`),
  projectUpdate: db.prepare('UPDATE projects SET title = ?, data = ?, size_bytes = ?, updated_at = ? WHERE id = ? AND user_id = ?'),
  projectDelete: db.prepare('DELETE FROM projects WHERE id = ? AND user_id = ?'),
  projectGet: db.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?'),
  projectsCount: db.prepare('SELECT COUNT(*) AS c FROM projects WHERE user_id = ?'),
  projectsList: db.prepare('SELECT id, title, size_bytes, created_at, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC'),
};

module.exports = { db, queries, now, DB_PATH };
