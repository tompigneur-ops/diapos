'use strict';

/*
 * ENVOI D'E-MAILS.
 * - SMTP configuré (SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM) : envoi réel via nodemailer.
 * - Sinon : MODE DÉVELOPPEMENT — les e-mails sont enregistrés dans la table `outbox`
 *   et journalisés dans la console. AUCUN e-mail n'est réellement envoyé.
 *   Les liens de vérification/réinitialisation apparaissent alors uniquement dans
 *   les journaux du serveur (jamais dans les réponses API).
 */

const nodemailer = require('nodemailer');
const { smtpConfigured, SMTP, BASE_URL } = require('./config');
const { queries, now } = require('./db');

let transporter = null;
if (smtpConfigured) {
  transporter = nodemailer.createTransport({
    host: SMTP.host,
    port: SMTP.port,
    secure: SMTP.secure,
    auth: { user: SMTP.user, pass: SMTP.pass },
  });
}

function layout(title, bodyLines) {
  return [
    'Diapos — ' + title,
    '',
    ...bodyLines,
    '',
    '— L’équipe Diapos',
    'Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.',
  ].join('\n');
}

async function sendMail(to, subject, text) {
  const info = queries.outboxAdd.run(to, subject, text, now());
  const id = info.lastInsertRowid;
  if (!smtpConfigured) {
    console.log(`[MAIL:développement] Destinataire: ${to} — Objet: ${subject}\n${text}\n`);
    return { delivered: false, mode: 'dev-outbox', id };
  }
  try {
    await transporter.sendMail({ from: SMTP.from, to, subject, text });
    queries.outboxMarkSent.run(now(), id);
    return { delivered: true, mode: 'smtp', id };
  } catch (err) {
    queries.outboxMarkError.run(String(err.message || err).slice(0, 500), id);
    throw err;
  }
}

const verifyEmail = (to, link) => sendMail(to, 'Confirmez votre adresse e-mail Diapos', layout('Confirmation d’adresse', [
  'Bienvenue sur Diapos !',
  'Confirmez votre adresse e-mail en ouvrant le lien ci-dessous :',
  link,
  'Ce lien expire dans 24 heures.',
]));
const resetEmail = (to, link) => sendMail(to, 'Réinitialisation de votre mot de passe Diapos', layout('Nouveau mot de passe', [
  'Ouvrez le lien ci-dessous pour choisir un nouveau mot de passe :',
  link,
  'Ce lien expire dans 1 heure et ne peut être utilisé qu’une seule fois.',
]));
const paymentFailedEmail = (to, portalUrl) => sendMail(to, 'Action requise : paiement de votre abonnement Diapos', layout('Paiement échoué', [
  'Le dernier paiement de votre abonnement Premium a échoué.',
  'Mettez à jour votre moyen de paiement depuis le portail client :',
  portalUrl || (BASE_URL + '/compte.html'),
]));
const trialEndingEmail = (to, endsAt) => sendMail(to, 'Votre essai Premium Diapos se termine bientôt', layout('Fin d’essai prochaine', [
  `Votre essai gratuit Premium prend fin le ${endsAt}.`,
  'Aucune carte bancaire n’a été enregistrée : aucun prélèvement n’aura lieu.',
  'Votre compte repassera automatiquement sur la formule Free.',
  'Vous pouvez souscrire un abonnement quand vous le souhaitez depuis la page Tarifs.',
]));

module.exports = { sendMail, verifyEmail, resetEmail, paymentFailedEmail, trialEndingEmail, smtpConfigured };
