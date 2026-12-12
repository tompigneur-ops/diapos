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
  if (sub.status === 'active' && sub.current_period_end &&
      new Date(sub.current_period_end).getTime() < Date.now()) {
    return null;
  }
  return sub;
}

function trialState(user) {
  if (!user.trial_ends_at) return { used: Boolean(user.trial_used), active: false, endsAt: null };
  const active = new Date(user.trial_ends_at).getTime() > Date.now();
  return { used: Boolean(user.trial_used), active, endsAt: user.trial_ends_at };
}

function entitlementsFor(user) {
  const sub = activeSubscription(user.id);
  const trial = trialState(user);
  const premium = Boolean(sub && sub.status === 'active') || trial.active;
  const plan = premium ? 'premium' : 'free';
  const maxProjects = premium ? null : PLANS.free.maxProjects;
  return {
    plan,
    premium,
    source: sub && sub.status === 'active' ? 'subscription' : (trial.active ? 'trial' : 'none'),
    subscription: sub ? {
      planCode: sub.plan_code,
      status: sub.status,
      currentPeriodEnd: sub.current_period_end,
      cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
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
