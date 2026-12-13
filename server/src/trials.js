'use strict';

/*
 * RAPPEL DE FIN D'ESSAI — planificateur horaire côté serveur.
 * Envoie un e-mail aux utilisateurs dont l'essai gratuit se termine dans moins de 48 h,
 * une seule fois par essai (colonne trial_reminded_at). Sans SMTP configuré, l'e-mail
 * part dans la table outbox (mode développement) — aucun envoi n'est simulé.
 */

const { queries, now } = require('./db');
const { trialEndingEmail } = require('./mailer');

const CHECK_INTERVAL_MS = 60 * 60 * 1000; /* toutes les heures */

async function runTrialReminderCycle() {
  const nowMs = Date.now();
  const users = queries.usersTrialEndingSoon.all(
    new Date(nowMs).toISOString(),
    new Date(nowMs + 48 * 3600 * 1000).toISOString(),
  );
  for (const user of users) {
    try {
      const endsAt = new Date(user.trial_ends_at).toLocaleString('fr-FR');
      await trialEndingEmail(user.email, endsAt);
      queries.setTrialReminded.run(now(), user.id);
      queries.logAction.run(user.id, 'essai-rappel-envoye', user.trial_ends_at, null, now());
      console.log('[essai] rappel enregistré pour', user.email);
    } catch (err) {
      console.error('[essai] rappel impossible pour', user.email, ':', err.message);
    }
  }
  return users.length;
}

function startTrialReminderScheduler() {
  let timer = null;
  const tick = () => {
    runTrialReminderCycle().catch((e) => console.error('[essai] cycle échoué :', e.message));
  };
  timer = setInterval(tick, CHECK_INTERVAL_MS);
  timer.unref && timer.unref();
  setTimeout(tick, 30 * 1000).unref && setTimeout(tick, 30 * 1000).unref();
  return timer;
}

module.exports = { runTrialReminderCycle, startTrialReminderScheduler };
