'use strict';

/*
 * PROJETS CLOUD — les quotas sont vérifiés ICI, côté serveur.
 * Free : 3 projets actifs. Premium / essai : illimités (dans les limites techniques).
 */

const express = require('express');
const crypto = require('node:crypto');
const { queries, now } = require('../db');
const { requireAuth, COOKIE } = require('./auth');
const { entitlementsFor } = require('../entitlements');

const router = express.Router();
const MAX_PROJECT_BYTES = 4 * 1024 * 1024;

router.use(requireAuth);

function quota(user) {
  const ent = entitlementsFor(user);
  const count = queries.projectsCount.get(user.id).c;
  return { ent, count, max: ent.limits.maxProjects };
}

router.get('/', (req, res) => {
  const q = quota(req.user);
  res.json({ projects: queries.projectsList.all(req.user.id), count: q.count, maxProjects: q.max, plan: q.ent.plan });
});

/* Un utilisateur ne peut lire que SES projets (contrôle du propriétaire dans la requête). */
router.get('/:id', (req, res) => {
  const row = queries.projectGet.get(String(req.params.id || ''), req.user.id);
  if (!row) return res.status(404).json({ error: 'introuvable', message: 'Projet introuvable dans votre compte.' });
  /* Révision + ETag : le client les renvoie lors d'un PUT pour éviter d'écraser
     silencieusement une version plus récente (409 si conflit). */
  res.setHeader('ETag', `W/"rev-${row.revision}"`);
  res.json({ project: { id: row.id, title: row.title, data: row.data, sizeBytes: row.size_bytes, revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at } });
});

router.post('/', (req, res) => {
  const q = quota(req.user);
  if (q.max !== null && q.count >= q.max) {
    return res.status(402).json({
      error: 'quota-atteint',
      upgrade: true,
      message: `Votre formule ${q.ent.plan === 'free' ? 'Free' : 'Premium'} autorise ${q.max} projets actifs. Passez à Premium pour les projets illimités.`,
    });
  }
  const { title, data } = req.body || {};
  if (typeof data !== 'string' || !data) return res.status(400).json({ error: 'donnees-manquantes', message: 'Contenu du projet manquant.' });
  if (data.length > MAX_PROJECT_BYTES) return res.status(413).json({ error: 'trop-volumineux', message: 'Le projet dépasse la taille maximale (4 Mo).' });
  const id = crypto.randomUUID();
  const safeTitle = String(title || 'Sans titre').slice(0, 120);
  queries.projectInsert.run(id, req.user.id, safeTitle, data, Buffer.byteLength(data), now(), now());
  res.status(201).json({ ok: true, id, revision: 1, count: q.count + 1, maxProjects: q.max });
});

router.put('/:id', (req, res) => {
  const { title, data } = req.body || {};
  const existing = queries.projectGet.get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ error: 'introuvable' });
  if (typeof data !== 'string' || data.length > MAX_PROJECT_BYTES) return res.status(413).json({ error: 'trop-volumineux' });

  /* Contrôle de version optimiste (V10.7) : si le client transmet la révision qu'il
     croit à jour (champ expectedRevision ou en-tête If-Match) et que la révision
     distante est différente, on refuse avec 409 — JAMAIS d'écrasement silencieux. */
  let expected = (req.body || {}).expectedRevision;
  if (expected === undefined) {
    const ifMatch = req.headers['if-match'];
    const m = typeof ifMatch === 'string' ? ifMatch.match(/rev-(\d+)/) : null;
    if (m) expected = Number(m[1]);
  }
  expected = Number(expected);
  if (Number.isFinite(expected) && expected > 0 && expected !== existing.revision) {
    return res.status(409).json({
      error: 'conflit-revision',
      message: 'Ce projet a été modifié ailleurs depuis votre dernière synchronisation.',
      currentRevision: existing.revision,
      expectedRevision: expected,
    });
  }

  const updatedAt = now();
  queries.projectUpdate.run(String(title || 'Sans titre').slice(0, 120), data, Buffer.byteLength(data), updatedAt, req.params.id, req.user.id);
  /* Renvoie l'horodatage UTC + la nouvelle révision (dernier-écrit-gagne UNIQUEMENT
     après vérification de la révision attendue). */
  res.json({ ok: true, updatedAt, revision: existing.revision + 1 });
});

router.delete('/:id', (req, res) => {
  /* 404 si le projet n'existe pas ou n'appartient pas à l'utilisateur. */
  const info = queries.projectDelete.run(req.params.id, req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'introuvable', message: 'Projet introuvable dans votre compte.' });
  res.json({ ok: true });
});

module.exports = { router };
