'use strict';

/*
 * PERMISSIONS CENTRALISÉES — calculées côté serveur uniquement.
 * Un utilisateur est Premium si :
 *   - il possède un abonnement Stripe avec statut 'active' (ou 'past_due' pendant
 *     la période de grâce), OU
 *   - son essai gratuit de 7 jours est en cours (trial_ends_at dans le futur).
 * Les limites et fonctionnalités ne sont JAMAIS décidées par le navigateur.
 */

const { queries, now } = require('./db');
const { PLANS, TRIAL } = require('./config');

function activeSubscription(userId) {
  const sub = queries.activeSubForUser.get(userId);
  if (!sub) return null;
  /* Période payée expirée (quel que soit le statut local) → plus d'accès. */
  if (sub.current_period_end && new Date(sub.current_period_end).getTime() < Date.now()) {
    return null;
  }
  /* Actif, ou impayé temporaire pendant la période déjà réglée (past_due) : accès maintenu. */
  if (sub.status === 'active' || sub.status === 'past_due') return sub;
  return null;
}

function trialState(user) {
  if (!user.trial_ends_at) return { used: Boolean(user.trial_used), active: false, endsAt: null };
  const active = new Date(user.trial_ends_at).getTime() > Date.now();
  return { used: Boolean(user.trial_used), active, endsAt: user.trial_ends_at };
}

function entitlementsFor(user) {
  const sub = activeSubscription(user.id);
  const trial = trialState(user);
  const premium = Boolean(sub) || trial.active;
  const plan = premium ? 'premium' : 'free';
  const maxProjects = premium ? null : PLANS.free.maxProjects;
  return {
    plan,
    premium,
    source: sub ? 'subscription' : (trial.active ? 'trial' : 'none'),
    subscription: sub ? {
      planCode: sub.plan_code,
      status: sub.status,
      /* Dates calculées et stockées côté serveur, en UTC (ISO 8601). */
      startedAt: sub.current_period_start || sub.created_at,
      currentPeriodEnd: sub.current_period_end,
      cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
      pendingPayment: sub.status === 'past_due',
      canManage: true,
    } : null,
    trial,
    limits: { maxProjects },
    features: {
      unlimitedProjects: premium,
      fullTemplates: premium,
      aiAssistant: premium,
      advancedGraphics: premium,
      exclusiveThemes: premium,
      advancedExport: premium,
    },
  };
}

function startTrial(user) {
  const ends = new Date(Date.now() + TRIAL.days * 24 * 3600 * 1000).toISOString();
  queries.setTrial.run(ends, now(), user.id);
  return ends;
}

module.exports = { entitlementsFor, startTrial, activeSubscription, trialState };
