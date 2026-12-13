'use strict';

/*
 * RAPPEL DE FIN D'ESSAI — planificateur c\u00f4t\u00e9 serveur (V10.7).
 * Comportement garanti :
 *   - UNE SEULE ex\u00e9cution initiale (apr\u00e8s un d\u00e9lai court), puis un cycle horaire ;
 *   - jamais deux cycles simultan\u00e9s (verrou `running`, m\u00eame si un cycle d\u00e9passe l'heure) ;
 *   - un seul rappel par essai (colonne trial_reminded_at, pos\u00e9e apr\u00e8s succ\u00e8s d'envoi) ;
 *   - aucun rappel apr\u00e8s expiration (la requ\u00eate SQL exige trial_ends_at > maintenant)
 *     ni apr\u00e8s suppression du compte (jointure sur users, ligne disparue en CASCADE) ;
 *   - aucun rappel pr\u00e9matur\u00e9 (l'essai doit finir dans moins de 48 h) ;
 *   - nouvelle tentative automatique au cycle suivant si l'envoi \u00e9choue
 *     (trial_reminded_at n'est pos\u00e9 qu'en cas de succ\u00e8s).
 */

const { queries, now } = require('./db');
const { trialEndingEmail } = require('./mailer');

const CHECK_INTERVAL_MS = 60 * 60 * 1000; /* toutes les heures */
const INITIAL_DELAY_MS = 30 * 1000;       /* premi\u00e8re ex\u00e9cution unique apr\u00e8s le d\u00e9marrage */

let running = false;

async function runTrialReminderCycle() {
  if (running) return 0; /* cycle pr\u00e9c\u00e9dent encore en cours : on ne doublera pas */
  running = true;
  try {
    const nowMs = Date.now();
    const users = queries.usersTrialEndingSoon.all(
      new Date(nowMs).toISOString(),
      new Date(nowMs + 48 * 3600 * 1000).toISOString(),
    );
    let sent = 0;
    for (const user of users) {
      try {
        const endsAt = new Date(user.trial_ends_at).toLocaleString('fr-FR');
        await trialEndingEmail(user.email, endsAt);
        queries.setTrialReminded.run(now(), user.id);
        queries.logAction.run(user.id, 'essai-rappel-envoye', user.trial_ends_at, null, now());
        sent++;
        console.log('[essai] rappel enregistr\u00e9 pour', user.email);
      } catch (err) {
        /* Pas de trial_reminded_at : l'envoi sera retent\u00e9 au prochain cycle. */
        console.error('[essai] rappel impossible pour', user.email, '(nouvelle tentative au prochain cycle) :', err.message);
      }
    }
    return sent;
  } finally {
    running = false;
  }
}

function startTrialReminderScheduler() {
  /* Ex\u00e9cution initiale UNIQUE, puis cycle horaire. */
  setTimeout(() => { runTrialReminderCycle().catch((e) => console.error('[essai] cycle initial \u00e9chou\u00e9 :', e.message)); }, INITIAL_DELAY_MS).unref();
  const timer = setInterval(() => { runTrialReminderCycle().catch((e) => console.error('[essai] cycle \u00e9chou\u00e9 :', e.message)); }, CHECK_INTERVAL_MS);
  timer.unref && timer.unref();
  return timer;
}

module.exports = { runTrialReminderCycle, startTrialReminderScheduler, CHECK_INTERVAL_MS, INITIAL_DELAY_MS };
