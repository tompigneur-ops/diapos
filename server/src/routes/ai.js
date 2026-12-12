'use strict';

/*
 * PROXY ASSISTANT IA — réservé aux comptes Premium (abonnement ou essai en cours).
 * La clé Mistral reste côté serveur ; le navigateur ne la voit jamais.
 * Si MISTRAL_API_KEY n'est pas configurée : erreur claire, aucune simulation.
 */

const express = require('express');
const { requireAuth } = require('./auth');
const { entitlementsFor } = require('../entitlements');
const { AI, aiConfigured } = require('../config');

const router = express.Router();
const RATE = new Map();

router.post('/generate', requireAuth, (req, res) => {
  const ent = entitlementsFor(req.user);
  if (!ent.premium) {
    return res.status(402).json({ error: 'premium-requis', upgrade: true, message: 'L’assistant IA est inclus dans Diapos Premium (essai gratuit disponible).' });
  }
  if (!aiConfigured) {
    return res.status(503).json({ error: 'ia-non-configuree', message: 'Le serveur n’a pas de clé MISTRAL_API_KEY configurée.' });
  }
  const key = 'ai:' + req.user.id;
  const nowMs = Date.now();
  const entry = RATE.get(key) || { count: 0, reset: nowMs + 3600000 };
  if (nowMs > entry.reset) { entry.count = 0; entry.reset = nowMs + 3600000; }
  entry.count += 1;
  RATE.set(key, entry);
  if (entry.count > 60) return res.status(429).json({ error: 'limite-atteinte', message: 'Limite de 60 générations par heure atteinte.' });

  const { messages, maxTokens } = req.body || {};
  if (!Array.isArray(messages) || !messages.length || messages.length > 20) {
    return res.status(400).json({ error: 'requete-invalide', message: 'Messages manquants ou trop nombreux.' });
  }
  void (async () => {
    try {
      const response = await fetch(AI.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${AI.mistralKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'mistral-small-latest', messages, max_tokens: Math.min(+maxTokens || 1200, 4000) }),
      });
      if (!response.ok) {
        return res.status(502).json({ error: 'ia-indisponible', message: `Le service IA a répondu ${response.status}.` });
      }
      const payload = await response.json();
      res.json({ content: payload.choices?.[0]?.message?.content || '' });
    } catch (err) {
      console.error('[ia] erreur :', err.message);
      res.status(502).json({ error: 'ia-indisponible', message: 'Le service IA est momentanément indisponible.' });
    }
  })();
});

module.exports = { router };
