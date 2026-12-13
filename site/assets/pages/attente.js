(function () {
  const msg = document.getElementById('msg');
  const btn = document.getElementById('btn-check');
  const sessionId = new URLSearchParams(location.search).get('session_id');

  function show(kind, text) {
    msg.className = 'form-msg ' + (kind === 'err' ? 'err' : 'ok');
    msg.textContent = text;
    msg.style.display = 'block';
  }

  async function check() {
    const r = await DiaAPI.request('/api/billing/checkout-status' + (sessionId ? '?session_id=' + encodeURIComponent(sessionId) : ''));
    if (!r.ok) {
      if (r.status === 401) { location.href = '/connexion.html?suite=' + encodeURIComponent(location.pathname + location.search); return true; }
      show('err', r.message || 'Impossible de vérifier le paiement pour le moment.');
      return false;
    }
    /* Contrat : `activated` n'est vrai qu'après traitement du webhook Stripe côté serveur. */
    if (r.data.activated) {
      show('ok', 'Paiement confirmé : votre abonnement Premium est actif. Redirection vers « Mon compte »…');
      setTimeout(() => location.href = '/compte.html', 1800);
      return true;
    }
    if (r.data.pending) {
      show('err', 'Paiement pas encore confirmé. La confirmation est automatique (quelques secondes à quelques minutes) ; cette page se met à jour d\u2019elle-même.');
      return false;
    }
    /* Non en attente et non activé : session annulée ou paiement échoué. */
    show('err', 'Le paiement n\u2019a pas été finalisé (annulé ou échoué). Vous pouvez réessayer depuis la page Tarifs.');
    clearInterval(timer);
    return true;
  }

  btn.addEventListener('click', () => { btn.disabled = true; check().then(() => { btn.disabled = false; }); });

  let tries = 0;
  const timer = setInterval(async () => {
    tries++;
    const done = await check();
    if (done || tries >= 12) clearInterval(timer);
  }, 8000);
})();
