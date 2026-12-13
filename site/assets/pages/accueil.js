/*
 * DIAPOS — Page d'accueil connecté (« Mes projets »).
 * Hub après connexion : liste des projets du compte, création, ouverture,
 * renommage, suppression, accès aux autres espaces (compte, tarifs, site public).
 * Sécurité : tout passe par l'API avec la session ; aucune donnée sensible affichée.
 * Contrat API : docs/API.md — réponses via DiaAPI.request : { ok, data, error, message }.
 */
(function () {
  'use strict';

  const grid = document.getElementById('grid');
  const empty = document.getElementById('empty');
  const msg = document.getElementById('msg');
  const statusEl = document.getElementById('dash-status');
  const chip = document.getElementById('user-chip');
  const badges = document.getElementById('dash-badges');
  const badgePlan = document.getElementById('badge-plan');
  const badgeQuota = document.getElementById('badge-quota');
  const greeting = document.getElementById('greeting');
  const btnLogout = document.getElementById('btn-logout');

  let projects = [];
  let quota = { count: 0, maxProjects: 3, plan: 'free' };
  let entitlements = null;

  function showMsg(text, isError) {
    msg.hidden = false;
    msg.className = 'form-msg ' + (isError ? 'err' : 'ok');
    msg.textContent = text;
  }
  function hideMsg() { msg.hidden = true; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function fmtDate(iso) {
    const t = Date.parse(iso);
    if (!t) return '—';
    return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function fmtSize(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' o';
    if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' Ko';
    return (n / (1024 * 1024)).toFixed(1) + ' Mo';
  }

  /* ---------- Chargement ---------- */

  async function init() {
    const me = await DiaAPI.request('/api/auth/me');
    if (!me.ok || !me.data || !me.data.user) {
      /* Session absente ou expirée → connexion. */
      location.href = '/connexion.html';
      return;
    }
    const user = me.data.user;
    entitlements = me.data.entitlements || null;
    chip.hidden = false;
    chip.textContent = (user.firstName || '') + ' ' + (user.lastName || '').charAt(0).toUpperCase() + '.';
    chip.title = user.email || '';
    greeting.textContent = 'Bonjour ' + (user.firstName || '') + ' 👋';
    btnLogout.hidden = false;
    btnLogout.addEventListener('click', doLogout);

    await refresh();
  }

  async function refresh() {
    hideMsg();
    statusEl.textContent = 'Chargement de vos projets…';
    const r = await DiaAPI.request('/api/projects');
    if (!r.ok) {
      showMsg(r.message || 'Impossible de charger vos projets.', true);
      statusEl.textContent = '';
      return;
    }
    projects = r.data.projects || [];
    quota = { count: r.data.count || 0, maxProjects: r.data.maxProjects, plan: r.data.plan || 'free' };
    renderBadges();
    render();
    statusEl.textContent = projects.length === 0
      ? 'Votre espace est prêt.'
      : projects.length + ' présentation' + (projects.length > 1 ? 's' : '') + ' dans votre compte.';
  }

  function renderBadges() {
    badges.hidden = false;
    const trial = entitlements && entitlements.trial;
    if (quota.plan === 'premium') {
      badgePlan.textContent = 'Premium';
      badgePlan.className = 'badge premium';
      badgeQuota.hidden = true;
    } else if (trial && trial.active) {
      badgePlan.textContent = 'Essai Premium';
      badgePlan.className = 'badge premium';
      const end = trial.endsAt ? new Date(trial.endsAt) : null;
      if (end) badgePlan.textContent += ' — jusqu\u2019au ' + end.toLocaleDateString('fr-FR');
      badgeQuota.hidden = true;
    } else {
      badgePlan.textContent = 'Free';
      badgePlan.className = 'badge';
      if (quota.maxProjects) {
        badgeQuota.hidden = false;
        badgeQuota.textContent = quota.count + ' / ' + quota.maxProjects + ' projets';
      }
    }
  }

  /* ---------- Rendu ---------- */

  function render() {
    grid.innerHTML = '';
    grid.appendChild(newCard());
    empty.hidden = projects.length > 0;
    for (const p of projects) grid.appendChild(projectCard(p));
  }

  function newCard() {
    const card = document.createElement('a');
    card.className = 'dash-card new';
    card.href = '/app/?nouveau=1';
    card.innerHTML =
      '<div class="dash-new-plus" aria-hidden="true">+</div>' +
      '<div class="dash-new-label">Nouvelle présentation</div>' +
      '<div class="dash-new-sub">Vierge, prête à personnaliser</div>';
    return card;
  }

  function projectCard(p) {
    const card = document.createElement('article');
    card.className = 'dash-card project';
    card.dataset.id = p.id;
    card.innerHTML =
      '<a class="dash-card-open" href="/app/?projet=' + encodeURIComponent(p.id) + '" aria-label="Ouvrir ' + esc(p.title) + '">' +
        '<div class="dash-thumb" aria-hidden="true">' +
          '<div class="dash-thumb-title">' + esc(p.title || 'Sans titre') + '</div>' +
        '</div>' +
        '<div class="dash-card-body">' +
          '<h3 class="dash-card-title">' + esc(p.title || 'Sans titre') + '</h3>' +
          '<p class="dash-card-meta">Modifié le ' + fmtDate(p.updatedAt) + ' · ' + fmtSize(p.sizeBytes) + '</p>' +
        '</div>' +
      '</a>' +
      '<div class="dash-card-actions">' +
        '<button type="button" data-act="rename" title="Renommer">Renommer</button>' +
        '<button type="button" data-act="delete" title="Supprimer" class="danger">Supprimer</button>' +
      '</div>';
    return card;
  }

  /* ---------- Actions ---------- */

  grid.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    ev.preventDefault();
    const card = btn.closest('.dash-card.project');
    const id = card && card.dataset.id;
    const p = projects.find((x) => x.id === id);
    if (!id || !p) return;

    if (btn.dataset.act === 'rename') {
      const title = (window.prompt('Nouveau titre de la présentation :', p.title || 'Sans titre') || '').trim();
      if (!title || title === p.title) return;
      btn.disabled = true;
      /* Le PUT exige les données complètes : on les récupère d'abord, puis on
         transmet expectedRevision — jamais d'écrasement silencieux (409 sinon). */
      const get = await DiaAPI.request('/api/projects/' + encodeURIComponent(id));
      if (!get.ok) { showMsg(get.message || 'Impossible de renommer ce projet.', true); btn.disabled = false; return; }
      const put = await DiaAPI.request('/api/projects/' + encodeURIComponent(id), {
        method: 'PUT',
        body: { title, data: get.data.project.data, expectedRevision: get.data.project.revision },
      });
      btn.disabled = false;
      if (!put.ok) {
        showMsg(put.error === 'conflit-revision'
          ? 'Ce projet a été modifié ailleurs. Rechargez la page pour voir la version la plus récente.'
          : (put.message || 'Renommage impossible.'), true);
        return;
      }
      await refresh();
      return;
    }

    if (btn.dataset.act === 'delete') {
      const ok = window.confirm('Supprimer définitivement « ' + (p.title || 'Sans titre') + ' » de votre compte ?\n\nCette action est irréversible.');
      if (!ok) return;
      btn.disabled = true;
      const del = await DiaAPI.request('/api/projects/' + encodeURIComponent(id), { method: 'DELETE' });
      btn.disabled = false;
      if (!del.ok) { showMsg(del.message || 'Suppression impossible.', true); return; }
      await refresh();
    }
  });

  async function doLogout() {
    btnLogout.disabled = true;
    try { await DiaAPI.request('/api/auth/logout', { method: 'POST' }); } catch (e) { /* session déjà perdue */ }
    location.href = '/';
  }

  init();
})();
