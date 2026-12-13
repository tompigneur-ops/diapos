(function () {
  const $ = (id) => document.getElementById(id);
  const msg = $('msg');
  function show(kind, text) {
    msg.className = 'form-msg ' + (kind === 'err' ? 'err' : 'ok');
    msg.textContent = text;
    msg.style.display = 'block';
    msg.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function clearErrs(form) { form.querySelectorAll('.field').forEach((f) => { f.classList.remove('invalid'); const e = f.querySelector('.err'); if (e) e.textContent = ''; }); }
  function fieldErr(form, id, text) {
    const f = $(id) ? $(id).closest('.field') : null;
    if (f) { f.classList.add('invalid'); const e = f.querySelector('.err'); if (e) e.textContent = text; }
  }
  const fmtDate = (iso) => { try { return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return iso; } };
  const fmtDateTime = (iso) => { try { return new Date(iso).toLocaleString('fr-FR'); } catch { return iso; } };

  /* Session expirée (événement de la couche API centralisée) : retour connexion. */
  document.addEventListener('diapos:session-expiree', () => {
    show('err', 'Votre session a expiré. Reconnectez-vous.');
    setTimeout(() => location.href = '/connexion.html?suite=' + encodeURIComponent('/compte.html'), 1200);
  });

  let CURRENT = null;

  async function loadPortal() {
    const r = await DiaAPI.request('/api/auth/me');
    if (!r.ok) { location.href = '/connexion.html?suite=' + encodeURIComponent('/compte.html'); return; }
    const u = r.data.user, ent = r.data.entitlements || {};
    CURRENT = { user: u, entitlements: ent };
    $('account-content').style.display = '';
    $('hello-line').textContent = `Bonjour ${u.firstName || ''} ${u.lastName || ''} — ${u.email}`;

    const sub = ent.subscription;
    $('kv-formule').textContent = ent.premium ? 'Diapos Premium' : 'Diapos Free';
    const premBadge = $('kv-premium');
    if (ent.premium) {
      premBadge.innerHTML = '<span class="badge ok">Premium actif</span>' +
        (ent.source === 'trial' ? ' <span class="badge">via essai</span>' : '') +
        (sub && sub.pendingPayment ? ' <span class="badge warn">paiement en attente</span>' : '') +
        (sub && sub.cancelAtPeriodEnd ? ' <span class="badge warn">résiliation programmée</span>' : '');
    } else {
      premBadge.innerHTML = '<span class="badge">Free</span>';
    }

    $('kv-debut').textContent = sub && sub.startedAt ? fmtDate(sub.startedAt) : '—';
    $('kv-trial').textContent = ent.trial && ent.trial.active ? 'Le ' + fmtDateTime(ent.trial.endsAt) : (ent.trial && ent.trial.used ? 'Essai déjà utilisé' : 'Pas d\u2019essai en cours');
    $('kv-echeance').textContent = sub && sub.currentPeriodEnd ? fmtDate(sub.currentPeriodEnd) + (sub.cancelAtPeriodEnd ? ' (fin de l\u2019abonnement)' : '') : '— (formule gratuite)';
    const maxP = ent.limits && ent.limits.maxProjects;
    $('kv-projets').textContent = maxP == null ? 'Illimités (Premium)' : `${maxP} projets actifs maximum (Free)`;
    $('kv-resiliation').textContent = sub ? 'Depuis « Gérer mon abonnement » — accès Premium jusqu\u2019à la fin de la période payée.' : 'Sans objet (aucun abonnement en cours).';

    const emailState = $('email-state');
    if (u.emailVerified) { emailState.textContent = 'Adresse e-mail vérifiée ✔'; emailState.style.color = 'var(--ok, #1a8a5c)'; }
    else {
      emailState.textContent = 'Adresse non vérifiée. Consultez le message reçu à l\u2019inscription (en mode développement, les e-mails sont conservés dans la table « outbox » du serveur).';
      emailState.style.color = '#b06a00';
    }

    $('p-first').value = u.firstName || '';
    $('p-last').value = u.lastName || '';
    $('p-email').value = u.email;

    const trialBox = $('trial-box'), trialBtn = $('btn-trial'), remindBtn = $('btn-remind');
    if (ent.premium && ent.source === 'subscription') { trialBox.style.display = 'none'; }
    else if (ent.trial && ent.trial.active) {
      trialBox.style.display = '';
      $('trial-text').textContent = `Essai Premium en cours jusqu'au ${fmtDateTime(ent.trial.endsAt)}. Aucun prélèvement : à la fin, retour automatique sur Free.`;
      trialBtn.style.display = 'none';
      if ((new Date(ent.trial.endsAt).getTime() - Date.now()) < 48 * 3600e3) remindBtn.style.display = '';
    } else if (ent.trial && ent.trial.used) {
      trialBox.style.display = '';
      $('trial-text').textContent = 'Votre essai gratuit a déjà été utilisé. Pour retrouver Premium, choisissez un abonnement sur la page Tarifs.';
      trialBtn.style.display = 'none';
    } else if (u.emailVerified) { trialBox.style.display = ''; }
    else { trialBox.style.display = ''; trialBtn.disabled = true; $('trial-text').textContent = 'Vérifiez d\u2019abord votre adresse e-mail pour activer l\u2019essai gratuit de 7 jours.'; }

    loadInvoices();

    const portalBtns = [$('btn-portal'), $('btn-portal-inline')];
    if (!sub) {
      portalBtns.forEach((b) => { b.style.display = 'none'; });
      $('portal-hint').textContent = 'Souscrivez un abonnement depuis la page Tarifs pour accéder au portail client.';
    } else { portalBtns.forEach((b) => b.style.display = ''); }

    async function portal() {
      /* Contrat API : { ok, url } — ouvre le véritable portail client Stripe. */
      const r = await DiaAPI.request('/api/billing/portal', { method: 'POST' });
      if (r.ok && r.data.url) { location.href = r.data.url; return; }
      show('err', r.message || 'Le portail client n\u2019est pas disponible (Stripe non configuré). Voir docs/SAAS.md.');
    }
    portalBtns.forEach((b) => { if (b) b.addEventListener('click', portal); });

    trialBtn.addEventListener('click', async () => {
      trialBtn.disabled = true;
      const r = await DiaAPI.request('/api/billing/trial/activate', { method: 'POST' });
      trialBtn.disabled = false;
      if (r.ok) { show('ok', r.data.message || 'Essai activé.'); loadPortal(); }
      else show('err', r.message || 'Activation impossible.');
    });
    remindBtn.addEventListener('click', async () => {
      remindBtn.disabled = true;
      const r = await DiaAPI.request('/api/billing/trial/remind', { method: 'POST' });
      remindBtn.disabled = false;
      show(r.ok && r.data.reminded ? 'ok' : 'err', r.ok && r.data.reminded ? 'Rappel envoyé.' : (r.data.reason === 'trop-tot' ? 'Le rappel est possible dans les 48 heures précédant la fin.' : 'Rappel non envoyé.'));
    });

    $('form-profile').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const form = ev.target; clearErrs(form);
      const firstName = $('p-first').value.trim(), lastName = $('p-last').value.trim();
      let bad = false;
      if (!firstName) { fieldErr(form, 'p-first', 'Prénom requis.'); bad = true; }
      if (!lastName) { fieldErr(form, 'p-last', 'Nom requis.'); bad = true; }
      if (bad) return;
      const r = await DiaAPI.request('/api/auth/profile', { method: 'PATCH', body: JSON.stringify({ firstName, lastName }) });
      if (r.ok) show('ok', 'Profil enregistré.'); else show('err', r.message || 'Enregistrement impossible.');
    });

    $('form-password').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const form = ev.target; clearErrs(form);
      const cur = $('w-current').value, nw = $('w-new').value, cf = $('w-confirm').value;
      let bad = false;
      if (!cur) { fieldErr(form, 'w-current', 'Mot de passe actuel requis.'); bad = true; }
      if (nw.length < 8 || !/[a-zA-Z]/.test(nw) || !/[0-9]/.test(nw)) { fieldErr(form, 'w-new', 'Au moins 8 caractères, dont une lettre et un chiffre.'); bad = true; }
      if (nw !== cf) { fieldErr(form, 'w-confirm', 'Les mots de passe ne correspondent pas.'); bad = true; }
      if (bad) return;
      const r = await DiaAPI.request('/api/auth/password', { method: 'POST', body: { currentPassword: cur, newPassword: nw } });
      if (r.ok) { show('ok', 'Mot de passe modifié. Vos autres sessions ont été déconnectées.'); form.reset(); }
      else show('err', r.message || 'Changement impossible.');
    });

    $('form-delete').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const form = ev.target; clearErrs(form);
      const pwd = $('d-pwd').value;
      if (!pwd) { fieldErr(form, 'd-pwd', 'Mot de passe requis.'); return; }
      if (!confirm('Supprimer définitivement votre compte ? Votre abonnement sera résilié (aucune facturation future) et cette action est irréversible.')) return;
      const r = await DiaAPI.request('/api/auth', { method: 'DELETE', body: { password: pwd } });
      if (r.ok) {
        alert(r.data.message || 'Compte supprimé.');
        location.href = '/?compte-supprime=1';
        return;
      }
      show('err', r.message || 'Suppression impossible.');
    });
  }

  async function loadInvoices() {
    const box = $('invoices');
    const r = await DiaAPI.request('/api/billing/invoices');
    if (!r.ok || !r.data.invoices || !r.data.invoices.length) return;
    box.innerHTML = '';
    const table = document.createElement('table');
    table.className = 'compare';
    table.innerHTML = '<thead><tr><th>Date</th><th>Description</th><th>Montant</th><th>Statut</th></tr></thead>';
    const tb = document.createElement('tbody');
    r.data.invoices.forEach((inv) => {
      const tr = document.createElement('tr');
      const cents = Number(inv.amount_total || 0);
      const amount = inv.amount_total != null ? (cents / 100).toFixed(2).replace('.', ',') + ' €' : '—';
      const label = inv.stripe_invoice_id ? 'Abonnement Diapos (' + String(inv.stripe_invoice_id).slice(0, 12) + '…)' : 'Abonnement Diapos';
      tr.innerHTML = `<td>${fmtDate(inv.period_start || inv.created_at)}</td><td>${label}</td><td>${amount}</td><td>${inv.status === 'paid' ? 'Payée' : (inv.status || '—')}</td>`;
      tb.appendChild(tr);
    });
    table.appendChild(tb);
    box.appendChild(table);
  }

  async function logout() { await DiaAPI.request('/api/auth/logout', { method: 'POST' }); location.href = '/'; }
  $('btn-logout').addEventListener('click', logout);
  $('btn-logout-top').addEventListener('click', logout);

  loadPortal().catch(() => show('err', 'Impossible de charger votre compte.'));
})();
