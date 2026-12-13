(function () {
  const msg = document.getElementById('msg');

  function show(kind, text) {
    msg.className = 'form-msg ' + (kind === 'err' ? 'err' : 'ok');
    msg.textContent = text;
    msg.style.display = 'block';
    msg.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  document.querySelectorAll('[data-checkout]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      msg.style.display = 'none';
      const me = window.DIAPOS_ME;
      if (!me || !me.user) {
        location.href = '/inscription.html?plan=' + encodeURIComponent(btn.dataset.checkout || 'free');
        return;
      }
      const plan = btn.dataset.checkout;
      if (!plan) { location.href = '/app/'; return; }
      btn.disabled = true;
      /* Contrat API : { ok, url, sessionId } — redirection vers Stripe Checkout. */
      const r = await DiaAPI.request('/api/billing/checkout', { method: 'POST', body: { plan } });
      btn.disabled = false;
      if (r.ok && r.data.url) { location.href = r.data.url; return; }
      if (r.status === 401) { location.href = '/connexion.html?suite=' + encodeURIComponent('/tarifs.html'); return; }
      show('err', r.message || 'Le paiement n\u2019est pas encore configur\u00e9. Voir docs/SAAS.md.');
    });
  });

  const cfg = window.DIAPOS_CFG;
  if (cfg && cfg.ttcNote) {
    const el = document.getElementById('ttc-note');
    el.textContent = cfg.ttcNote;
    el.style.display = 'block';
  }
  if (cfg && cfg.flags && cfg.flags.stripeConfigured === false) {
    document.querySelectorAll('[data-checkout]').forEach((b) => { if (b.dataset.checkout) b.title = 'Stripe n\u2019est pas encore configur\u00e9 sur ce serveur.'; });
  }
})();
