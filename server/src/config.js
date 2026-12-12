'use strict';

/*
 * CONFIGURATION CENTRALE DIAPOS SAAS
 * Source unique : prix, formules, limites, exploitant, URLs.
 * Toutes les valeurs sensibles viennent de variables d'environnement.
 * Aucune information légale n'est inventée : « À RENSEIGNER » tant que
 * l'exploitant n'a pas fourni les informations.
 */

const env = process.env;

function required(name) {
  return env[name] && env[name].trim() ? env[name].trim() : '';
}

const BASE_URL = (required('APP_BASE_URL') || 'http://localhost:8787').replace(/\/$/, '');

const PLANS = {
  free: {
    code: 'free',
    name: 'Diapos Free',
    tagline: 'Pour découvrir et créer.',
    priceEur: 0,
    billingPeriodLabel: 'Gratuit pour toujours',
    totalChargeEur: 0,
    monthlyEquivalentEur: 0,
    monthlyEquivalentLabel: '—',
    renewal: 'Aucun renouvellement, aucun prélèvement.',
    termination: 'Suppression du compte possible à tout moment depuis « Mon compte ».',
    maxProjects: 3,
    features: [
      'Éditeur essentiel',
      '3 projets actifs',
      'Modèles gratuits',
      'Outils de création essentiels',
      'Export de base (PNG, JSON, impression)',
    ],
    premium: false,
  },
  premium_monthly: {
    code: 'premium_monthly',
    name: 'Premium Mensuel',
    tagline: 'Flexibilité maximale.',
    priceEur: 4.99,
    billingPeriodLabel: 'Par mois',
    totalChargeEur: 4.99,
    monthlyEquivalentEur: 4.99,
    monthlyEquivalentLabel: '4,99 € / mois',
    renewal: 'Renouvelé automatiquement chaque mois jusqu’à résiliation.',
    termination: 'Résiliable à tout moment depuis le portail client ; accès Premium jusqu’à la fin de la période payée.',
    stripePriceEnv: 'STRIPE_PRICE_MONTHLY',
    premium: true,
  },
  premium_quarterly: {
    code: 'premium_quarterly',
    name: 'Premium Trimestriel',
    tagline: 'Un peu plus, un peu moins.',
    priceEur: 12.99,
    billingPeriodLabel: 'Tous les 3 mois',
    totalChargeEur: 12.99,
    monthlyEquivalentEur: 4.33,
    monthlyEquivalentLabel: '≈ 4,33 € / mois',
    renewal: 'Renouvelé automatiquement tous les 3 mois jusqu’à résiliation.',
    termination: 'Résiliable à tout moment depuis le portail client ; accès Premium jusqu’à la fin de la période payée.',
    stripePriceEnv: 'STRIPE_PRICE_QUARTERLY',
    premium: true,
  },
  premium_annual: {
    code: 'premium_annual',
    name: 'Premium Annuel',
    tagline: 'Le meilleur rapport durée / prix.',
    priceEur: 39.99,
    billingPeriodLabel: 'Par an',
    totalChargeEur: 39.99,
    monthlyEquivalentEur: 3.33,
    monthlyEquivalentLabel: '≈ 3,33 € / mois',
    renewal: 'Renouvelé automatiquement chaque année jusqu’à résiliation.',
    termination: 'Résiliable à tout moment depuis le portail client ; accès Premium jusqu’à la fin de la période payée.',
    stripePriceEnv: 'STRIPE_PRICE_ANNUAL',
    premium: true,
  },
};

const PREMIUM_FEATURES = [
  'Projets illimités',
  'Bibliothèque complète de modèles',
  'Assistant IA intégré',
  'Outils graphiques avancés',
  'Thèmes exclusifs',
  'Export avancé',
  'Nouveautés Premium en avant-première',
];

const TRIAL = { days: 7 };

/* Informations de l'exploitant — À RENSEIGNER par l'exploitant, jamais inventées. */
const OPERATOR = {
  name: 'À RENSEIGNER',
  legalForm: 'À RENSEIGNER',
  address: 'À RENSEIGNER',
  email: 'À RENSEIGNER',
  phone: 'À RENSEIGNER',
  bce: 'À RENSEIGNER',
  tva: 'À RENSEIGNER',
  host: 'À RENSEIGNER',
  hostAddress: 'À RENSEIGNER',
  dpo: 'À RENSEIGNER',
};

const SMTP = {
  host: required('SMTP_HOST'),
  port: Number(required('SMTP_PORT') || 587),
  secure: env.SMTP_SECURE === '1' || env.SMTP_SECURE === 'true',
  user: required('SMTP_USER'),
  pass: required('SMTP_PASS'),
  from: required('MAIL_FROM') || 'Diapos <À RENSEIGNER>',
};

const STRIPE = {
  secretKey: required('STRIPE_SECRET_KEY'),
  webhookSecret: required('STRIPE_WEBHOOK_SECRET'),
  publishableKey: required('STRIPE_PUBLISHABLE_KEY'),
  priceIds: {
    premium_monthly: required('STRIPE_PRICE_MONTHLY'),
    premium_quarterly: required('STRIPE_PRICE_QUARTERLY'),
    premium_annual: required('STRIPE_PRICE_ANNUAL'),
  },
};

const AI = { mistralKey: required('MISTRAL_API_KEY'), url: 'https://api.mistral.ai/v1/chat/completions' };

const stripeConfigured = Boolean(STRIPE.secretKey && STRIPE.webhookSecret &&
  Object.values(STRIPE.priceIds).every(Boolean));
const smtpConfigured = Boolean(SMTP.host && SMTP.user && SMTP.pass);
const aiConfigured = Boolean(AI.mistralKey);

const missingEnv = {
  stripe: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRICE_MONTHLY', 'STRIPE_PRICE_QUARTERLY', 'STRIPE_PRICE_ANNUAL']
    .filter((k) => !required(k)),
  smtp: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'].filter((k) => !required(k)),
  ai: ['MISTRAL_API_KEY'].filter((k) => !required(k)),
};

/* Partie publique exposée au front (aucun secret). */
function publicConfig() {
  return {
    baseUrl: BASE_URL,
    trialDays: TRIAL.days,
    plans: Object.fromEntries(Object.entries(PLANS).map(([code, p]) => [code, {
      code: p.code, name: p.name, tagline: p.tagline, priceEur: p.priceEur,
      billingPeriodLabel: p.billingPeriodLabel, totalChargeEur: p.totalChargeEur,
      monthlyEquivalentEur: p.monthlyEquivalentEur, monthlyEquivalentLabel: p.monthlyEquivalentLabel,
      renewal: p.renewal, termination: p.termination, maxProjects: p.maxProjects,
      features: p.features, premium: p.premium,
    }])),
    premiumFeatures: PREMIUM_FEATURES,
    pricesAreTtc: true,
    ttcNote: 'Prix TTC applicables aux consommateurs. La TVA applicable est celle indiquée sur la facture.',
    operator: { name: OPERATOR.name, email: OPERATOR.email },
    flags: { stripeConfigured, smtpConfigured, aiConfigured },
  };
}

module.exports = { env, BASE_URL, PLANS, PREMIUM_FEATURES, TRIAL, OPERATOR, SMTP, STRIPE, AI, stripeConfigured, smtpConfigured, aiConfigured, missingEnv, publicConfig };
