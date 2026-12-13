'use strict';

/*
 * DIAPOS V10.6 — PONT ÉDITEUR ⇄ COMPTES (saas-bridge.js)
 *
 * Chargé APRÈS app.js dans index.html. Il connecte l'éditeur historique au
 * serveur SaaS sans rien modifier à son fonctionnement :
 *
 *  - Aucune session détectée (GitHub Pages, déconnecté, fichier local) :
 *    le pont reste TOTALEMENT neutre — aucun DOM ajouté, aiChat et
 *    persistProject d'origine utilisés tels quels (non-régression garantie).
 *  - Session détectée : chip compte, sauvegarde cloud automatique,
 *    import guidé des projets locaux (jamais supprimés), panneau cloud,
 *    quotas et IA via le serveur.
 *
 * Contrat API : docs/API.md. Le pont embarque sa propre couche d'appel
 * (l'éditeur est servi à la racine sur Pages et sous /app/ sur le serveur,
 * les chemins de site/assets/api.js ne conviendraient pas aux deux).
 *
 * Sécurité : aucune clé secrète ici — l'IA passe par POST /api/ai/generate.
 */

(function () {
  if (window.__diaposSaasBridge) return;
  window.__diaposSaasBridge = true;

  var MAP_KEY = 'diapos-cloud-map-v1';
  var IMPORT_LATER_KEY = 'diapos-import-offer-v1';
  var PUSH_DEBOUNCE = 2500;

  /* ------------------------------------------------------------------ */
  /* Couche API (même contrat que site/assets/api.js)                    */
  /* ------------------------------------------------------------------ */

  function parseBody(raw) {
    try { return JSON.parse(raw); } catch (e) { return {}; }
  }

  async function api(path, opts) {
    opts = opts || {};
    var method = opts.method || 'GET';
    var res;
    try {
      res = await fetch(path, {
        method: method,
        headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        credentials: 'same-origin',
      });
    } catch (e) {
      return { ok: false, status: 0, data: {}, error: 'reseau', message: 'Réseau indisponible.' };
    }
    var raw = await res.text();
    var data = parseBody(raw) || {};
    return {
      ok: res.ok,
      status: res.status,
      data: data,
      error: res.ok ? null : (data.error || 'erreur-' + res.status),
      message: data.message || null,
    };
  }

  /* ------------------------------------------------------------------ */
  /* État                                                                */
  /* ------------------------------------------------------------------ */

  var state = {
    connected: false,
    expired: false,
    user: null,
    ent: null,
    cloudUp: true,
    quotaBlocked: false,   /* 402 reçu : on ne re-pousse pas en boucle */
    pushTimer: null,
    pushInFlight: false,
    pushAgain: false,
    offlineToastAt: 0,
    serverList: [],
  };

  function isPremium() {
    return Boolean(state.ent && state.ent.premium);
  }

  /*
   * Mapping identifiant local → { id: serveur, rev: révision connue }.
   * Format V10.6 (chaîne simple) toléré et migré à la lecture.
   */
  function loadMap() {
    try { return JSON.parse(localStorage.getItem(MAP_KEY) || '{}'); } catch (e) { return {}; }
  }
  function saveMap(map) {
    try { localStorage.setItem(MAP_KEY, JSON.stringify(map)); } catch (e) {}
  }
  function entryFor(localId) {
    var e = loadMap()[localId];
    if (!e) return null;
    if (typeof e === 'string') e = { id: e, rev: null }; /* format V10.6 */
    return e;
  }
  function serverIdFor(localId) {
    var e = entryFor(localId);
    return e ? e.id : null;
  }
  function revisionFor(localId) {
    var e = entryFor(localId);
    return e && e.rev ? e.rev : null;
  }
  function setMapping(localId, serverId, rev) {
    var map = loadMap();
    if (serverId) map[localId] = { id: serverId, rev: rev || null };
    else delete map[localId];
    saveMap(map);
  }
  function localIdForServer(serverId) {
    var map = loadMap();
    for (var k in map) {
      var id = (typeof map[k] === 'string') ? map[k] : map[k].id;
      if (id === serverId) return k;
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Neutre sans session : pont installé mais sans effet                 */
  /* ------------------------------------------------------------------ */

  if (typeof persistProject !== 'function' || typeof aiChat !== 'function') {
    /* app.js absent ou modifié : ne rien casser, rester inerte. */
    return;
  }

  /* --- Sauvegarde cloud : enveloppe persistProject ------------------- */

  var _persistProject = persistProject;
  persistProject = function (force, touch) {
    var result = _persistProject(force, touch);
    if (state.connected && !state.expired && doc && doc.projectId) scheduleCloudPush();
    return result;
  };

  /* --- Droits Premium : contrôle UI des contenus marqués premium ------
   * Les modèles/thèmes marqués premium: true dans app.js ne sont applicables
   * que par un compte dont les ENTITLEMENTS SERVEUR disent premium. La décision
   * vient du serveur (state.ent) — jamais de l'interface. Aucun modèle/thème
   * n'est marqué premium à ce jour (V10.7) : le mécanisme est prêt et testé,
   * il s'activera dès l'ajout de contenus Premium (rien n'est retiré à Free). */
  function saasPremiumOk() { return !!(state.connected && state.ent && state.ent.premium); }
  if (typeof applyTemplate === 'function') {
    var _applyTemplate = applyTemplate;
    applyTemplate = function (template) {
      if (template && template.premium && !saasPremiumOk()) {
        openUpsell('modeles-premium', 'Ce modèle fait partie de la bibliothèque complète, incluse dans Diapos Premium.');
        return;
      }
      return _applyTemplate(template);
    };
  }
  if (typeof applyTheme === 'function') {
    var _applyTheme = applyTheme;
    applyTheme = function (theme) {
      if (theme && theme.premium && !saasPremiumOk()) {
        openUpsell('themes-exclusifs', 'Ce thème exclusif est inclus dans Diapos Premium.');
        return;
      }
      return _applyTheme(theme);
    };
  }

  /* --- IA : enveloppe aiChat (Phase 7) -------------------------------- */

  var _aiChat = aiChat;
  aiChat = async function (messages, maxTokens) {
    if (state.connected && !state.expired && state.ent) {
      var r = await api('/api/ai/generate', { method: 'POST', body: { messages: messages, maxTokens: maxTokens } });
      if (r.ok && r.data && typeof r.data.content === 'string') return r.data.content;
      if (r.status === 402) { openUpsell('assistant-ia', r.message); throw new Error('PREMIUM_REQUIS'); }
      throw new Error(r.message || ('IA_ERREUR_' + r.status));
    }
    /* Non connecté : clé personnelle de l'utilisateur (fonctionnalité historique conservée). */
    return _aiChat(messages, maxTokens);
  };

  /* ------------------------------------------------------------------ */
  /* Détection de session                                                */
  /* ------------------------------------------------------------------ */

  /*
   * La sonde de session n'a lieu QUE sur le serveur SaaS (éditeur servi sous /app/)
   * ou sur activation explicite (localStorage 'diapos-saas-probe' = '1').
   * Sur un hébergement statique (GitHub Pages, serveur de fichiers), l'éditeur est
   * à la racine : aucune requête n'est émise — le pont reste 100 % silencieux
   * (aucune erreur console 404, non-régression parfaite).
   */
  function saasProbeWanted() {
    if (location.pathname.indexOf('/app') === 0) return true;
    try { return localStorage.getItem('diapos-saas-probe') === '1'; } catch (e) { return false; }
  }

  async function boot() {
    if (!saasProbeWanted()) return; /* Pages / statique : neutre, aucune requête. */
    var r = await api('/api/auth/me');
    if (r.ok && r.data && r.data.user) {
      state.connected = true;
      state.user = r.data.user;
      state.ent = r.data.entitlements || null;
      mountUI();
      refreshServerList().then(function () { offerLocalImportIfNeeded(); });
      handleDeepLink();
    }
    /* Sinon : déconnecté → le pont reste neutre. */
  }

  /* Lien profond depuis la page d'accueil : /app/?projet=<id serveur>.
     On attend la fin d'init() de l'éditeur (window.__diaposAppReady) pour ne
     pas courir contre loadStorage(), puis on ouvre le projet cloud (le pont
     gère déjà conflits de révision et mapping local). */
  function handleDeepLink() {
    var params;
    try { params = new URLSearchParams(location.search); } catch (e) { return; }
    var deep = params.get('projet');
    if (!deep || !/^[a-zA-Z0-9-]{8,64}$/.test(deep)) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      if (window.__diaposAppReady) {
        clearInterval(timer);
        openServerProject(deep);
      } else if (tries > 70) { /* ~7 s : abandon silencieux, éditeur utilisable. */
        clearInterval(timer);
      }
    }, 100);
  }

  function sessionExpired() {
    if (state.expired) return;
    state.expired = true;
    setCloudState('offline');
    toast('Votre session a expiré. Vos modifications restent enregistrées localement — reconnectez-vous pour resynchroniser.', 7000);
    var chip = document.getElementById('saas-account');
    if (chip) chip.title = 'Session expirée — cliquez pour vous reconnecter';
  }

  function refreshEntitlements() {
    return api('/api/billing/entitlements').then(function (r) {
      if (r.ok && r.data) state.ent = r.data;
      if (state.connected) updateAccountChip();
      return state.ent;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Sauvegarde cloud automatique                                        */
  /* ------------------------------------------------------------------ */

  function scheduleCloudPush() {
    if (state.quotaBlocked) return;
    clearTimeout(state.pushTimer);
    state.pushTimer = setTimeout(pushCurrent, PUSH_DEBOUNCE);
  }

  function setCloudState(s) {
    var chip = document.getElementById('saas-cloud-state');
    if (!chip) return;
    chip.dataset.state = s;
    chip.textContent = s === 'synced' ? 'Cloud ✓' : (s === 'pending' ? 'Cloud…' : 'Cloud hors ligne');
    chip.title = s === 'synced' ? 'Sauvegarde cloud à jour'
      : (s === 'pending' ? 'Synchronisation cloud en cours…'
      : 'Sauvegarde locale uniquement — reconnexion en attente');
  }

  async function pushCurrent() {
    if (!state.connected || state.expired || !doc || !doc.projectId || state.quotaBlocked) return;
    if (state.pushInFlight) { state.pushAgain = true; return; }
    state.pushInFlight = true;
    setCloudState('pending');
    try {
      var serverId = serverIdFor(doc.projectId);
      var localProjectId = doc.projectId;
      var payload = { title: doc.title || 'Sans titre', data: JSON.stringify(doc) };
      var r;
      if (serverId) {
        /* Contrôle de version optimiste : on transmet la révision connue de cet appareil. */
        payload.expectedRevision = revisionFor(localProjectId) || undefined;
        r = await api('/api/projects/' + encodeURIComponent(serverId), { method: 'PUT', body: payload });
        if (r.status === 409) { openConflictModal(localProjectId, serverId, r.data.currentRevision); return; }
        if (r.status === 404) {
          /* Le projet a disparu du serveur (supprimé ailleurs, base restaurée) : on le recrée. */
          setMapping(localProjectId, null);
          r = await api('/api/projects', { method: 'POST', body: payload });
          if (r.ok && r.data && r.data.id) setMapping(localProjectId, r.data.id, r.data.revision || 1);
        } else if (r.ok && r.data && r.data.revision) {
          setMapping(localProjectId, serverId, r.data.revision);
        }
      } else {
        r = await api('/api/projects', { method: 'POST', body: payload });
        if (r.ok && r.data && r.data.id) setMapping(localProjectId, r.data.id, r.data.revision || 1);
      }
      if (r.ok) {
        state.cloudUp = true;
        setCloudState('synced');
      } else if (r.status === 401) {
        sessionExpired();
      } else if (r.status === 402) {
        state.quotaBlocked = true;
        setCloudState('offline');
        toast('Limite de projets de votre formule atteinte : la sauvegarde cloud est en pause. Vos modifications restent enregistrées sur cet appareil.', 7000);
        openUpsell('projets-illimites', r.message);
      } else if (r.status === 413) {
        setCloudState('offline');
        toast('Ce projet dépasse la taille maximale de sauvegarde cloud (4 Mo). Il reste enregistré localement.', 7000);
      } else {
        cloudDown(r.message);
      }
    } finally {
      state.pushInFlight = false;
      if (state.pushAgain) { state.pushAgain = false; scheduleCloudPush(); }
    }
  }

  function cloudDown(message) {
    state.cloudUp = false;
    setCloudState('offline');
    var now = Date.now();
    if (now - state.offlineToastAt > 120000) {
      state.offlineToastAt = now;
      toast('Sauvegarde cloud momentanément indisponible' + (message ? ' (' + message + ')' : '') + '. Nouvelle tentative automatique ; vos modifications restent enregistrées localement.', 7000);
    }
  }

  /* Reprise après reconnexion. */
  window.addEventListener('online', function () { resync(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && state.connected && !state.expired) resync();
  });

  async function resync() {
    if (!state.connected || state.expired) return;
    var r = await api('/api/auth/me');
    if (r.status === 401) { sessionExpired(); return; }
    if (!r.ok) return;
    state.quotaBlocked = false;
    if (r.data && r.data.entitlements) state.ent = r.data.entitlements;
    scheduleCloudPush();
  }

  /* ------------------------------------------------------------------ */
  /* Chargement des projets cloud                                        */
  /* ------------------------------------------------------------------ */

  async function refreshServerList() {
    if (!state.connected || state.expired) return [];
    var r = await api('/api/projects');
    if (!r.ok) { if (r.status === 401) sessionExpired(); return []; }
    state.serverList = (r.data.projects || []);
    return state.serverList;
  }

  async function openServerProject(serverId) {
    var r = await api('/api/projects/' + encodeURIComponent(serverId));
    if (!r.ok) { toast(r.message || 'Impossible de charger ce projet.'); return; }
    var p = r.data.project;
    var parsed;
    try { parsed = JSON.parse(p.data); } catch (e) { toast('Ce projet cloud est illisible.'); return; }
    if (!parsed || !Array.isArray(parsed.slides)) { toast('Ce projet cloud est illisible.'); return; }

    /* Un projet cloud déjà mappé localement se rouvre sur sa copie locale —
       mais si le cloud est PLUS RÉCENT que ce que cet appareil connaît, on
       propose une résolution de conflit au lieu d'écraser quoi que ce soit. */
    var localId = localIdForServer(serverId);
    if (localId && loadProjects().some(function (x) { return x.id === localId; })) {
      var knownRev = revisionFor(localId);
      if (p.revision && knownRev && p.revision > knownRev) {
        openConflictModal(localId, serverId, p.revision);
        return;
      }
      setMapping(localId, serverId, p.revision || knownRev);
      openProjectById(localId);
      closeSaasOverlays();
      return;
    }
    localId = uid();
    var project = {
      id: localId,
      title: p.title || 'Sans titre',
      created: Date.parse(p.createdAt) || Date.now(),
      updated: Date.parse(p.updatedAt) || Date.now(),
      slides: parsed.slides.length,
      favorite: false,
      folder: '',
      deleted: false,
      deletedAt: 0,
      doc: parsed,
      versions: [],
    };
    projectsCache.push(project);
    saveProjects(projectsCache);
    setMapping(localId, serverId, p.revision || 1);
    openProjectById(localId);
    closeSaasOverlays();
    toast('Projet « ' + project.title + ' » chargé depuis votre compte.');
  }

  /*
   * CONFLIT DE VERSION (V10.7) — jamais d'écrasement silencieux.
   * L'utilisateur choisit : garder la version de cet appareil (écrase le cloud
   * explicitement), récupérer la version du cloud (remplace la copie locale),
   * ou créer une copie séparée pour ne rien perdre.
   */
  async function openConflictModal(localId, serverId, serverRevision) {
    var local = loadProjects().find(function (x) { return x.id === localId; });
    if (!local) return;
    if (document.getElementById('saas-conflict-modal')) return;
    clearTimeout(state.pushTimer); /* pas de re-poussée pendant la décision */
    var modal = document.createElement('div');
    modal.id = 'saas-conflict-modal';
    modal.className = 'saas-overlay';
    modal.innerHTML =
      '<div class="saas-modal" role="dialog" aria-label="Conflit de version">' +
      '<div class="saas-modal-head"><h2>Ce projet a été modifié ailleurs</h2>' +
      '<button type="button" class="saas-close" aria-label="Fermer">×</button></div>' +
      '<p class="saas-hint">La version dans votre compte (révision ' + esc(serverRevision) + ') n\'est pas la même que la version de cet appareil (projet « ' + esc(local.title || 'Sans titre') + ' »). Aucune version n\'a été écrasée — choisissez :</p>' +
      '<div class="saas-modal-foot" style="flex-direction:column;align-items:stretch">' +
      '<button type="button" class="saas-btn primary" id="saas-conflict-keep">Garder la version de cet appareil (remplace celle du cloud)</button>' +
      '<button type="button" class="saas-btn" id="saas-conflict-cloud">Récupérer la version du cloud (remplace la copie locale)</button>' +
      '<button type="button" class="saas-btn" id="saas-conflict-copy">Créer une copie séparée pour ne rien perdre</button>' +
      '</div></div>';
    document.body.appendChild(modal);
    modal.querySelector('.saas-close').addEventListener('click', closeSaasOverlays);
    modal.addEventListener('click', function (ev) { if (ev.target === modal) closeSaasOverlays(); });

    modal.querySelector('#saas-conflict-keep').addEventListener('click', async function () {
      /* Force l'écrasement du cloud : on récupère la révision distante actuelle, puis on la réutilise. */
      var g = await api('/api/projects/' + encodeURIComponent(serverId));
      var currentRev = (g.ok && g.data.project && g.data.project.revision) || serverRevision;
      var r = await api('/api/projects/' + encodeURIComponent(serverId), {
        method: 'PUT',
        body: { title: local.title || 'Sans titre', data: JSON.stringify(local.doc), expectedRevision: currentRev },
      });
      closeSaasOverlays();
      if (r.ok && r.data && r.data.revision) { setMapping(localId, serverId, r.data.revision); setCloudState('synced'); state.quotaBlocked = false; toast('Version de cet appareil enregistrée dans votre compte.'); }
      else toast(r.message || 'Enregistrement impossible pour le moment.', 6000);
    });

    modal.querySelector('#saas-conflict-cloud').addEventListener('click', async function () {
      var g = await api('/api/projects/' + encodeURIComponent(serverId));
      if (!g.ok) { toast('Impossible de récupérer la version du cloud.'); return; }
      var cloudDoc;
      try { cloudDoc = JSON.parse(g.data.project.data); } catch (e) { toast('Version cloud illisible.'); return; }
      /* La copie locale est mise à jour vers la version du cloud (choix explicite).
         Une sauvegarde de l'ancienne version reste disponible dans les versions locales de l'éditeur. */
      if (local.versions && local.versions.push) local.versions.push({ at: Date.now(), doc: JSON.parse(JSON.stringify(local.doc)) });
      if (local.versions && local.versions.length > 8) local.versions = local.versions.slice(-8);
      local.doc = cloudDoc;
      local.title = g.data.project.title || local.title;
      local.slides = cloudDoc.slides ? cloudDoc.slides.length : local.slides;
      local.updated = Date.now();
      saveProjects(projectsCache);
      setMapping(localId, serverId, g.data.project.revision);
      closeSaasOverlays();
      if (doc && doc.projectId === localId) openProjectById(localId);
      setCloudState('synced');
      toast('Version du cloud récupérée (l\'ancienne version locale est conservée dans les versions du projet).');
    });

    modal.querySelector('#saas-conflict-copy').addEventListener('click', async function () {
      var g = await api('/api/projects/' + encodeURIComponent(serverId));
      if (!g.ok) { toast('Impossible de récupérer la version du cloud.'); return; }
      var cloudDoc;
      try { cloudDoc = JSON.parse(g.data.project.data); } catch (e) { toast('Version cloud illisible.'); return; }
      /* Le projet local EXISTANT reste tel quel (non mappé : il repartira vers le
         cloud comme nouveau projet à sa prochaine modification) ; la version cloud
         devient un projet local distinct, mappé sur le serveur. */
      var copyId = uid();
      var copy = {
        id: copyId,
        title: (g.data.project.title || 'Sans titre') + ' — version cloud',
        created: Date.now(),
        updated: Date.now(),
        slides: cloudDoc.slides ? cloudDoc.slides.length : 0,
        favorite: false,
        folder: local.folder || '',
        deleted: false,
        deletedAt: 0,
        doc: cloudDoc,
        versions: [],
      };
      projectsCache.push(copy);
      saveProjects(projectsCache);
      setMapping(copyId, serverId, g.data.project.revision);
      setMapping(localId, null); /* l'ancien local n'est plus lié à cette entrée cloud */
      closeSaasOverlays();
      toast('Copie séparée créée : rien n\'a été perdu.');
    });
  }

  async function deleteServerProject(serverId, title) {
    if (!window.confirm('Supprimer « ' + (title || 'Sans titre') + ' » de votre compte ? La copie locale est conservée dans la corbeille.')) return;
    var r = await api('/api/projects/' + encodeURIComponent(serverId), { method: 'DELETE' });
    if (!r.ok && r.status !== 404) { toast(r.message || 'Suppression impossible.'); return; }
    var localId = localIdForServer(serverId);
    if (localId) {
      setMapping(localId, null);
      var local = loadProjects().find(function (x) { return x.id === localId; });
      if (local && !local.deleted) {
        local.deleted = true;
        local.deletedAt = Date.now();
        saveProjects(projectsCache);
      }
    }
    await refreshServerList();
    renderCloudPanel();
    toast('Projet supprimé du compte.');
  }

  /* ------------------------------------------------------------------ */
  /* Import des projets locaux (première connexion) — JAMAIS destructif   */
  /* ------------------------------------------------------------------ */

  function localImportCandidates() {
    return loadProjects().filter(function (p) {
      return p && p.doc && Array.isArray(p.doc.slides) && p.doc.slides.length && !p.deleted && !serverIdFor(p.id);
    });
  }

  async function offerLocalImportIfNeeded() {
    if (state.importOffered) return;
    var later = null;
    try { later = localStorage.getItem(IMPORT_LATER_KEY); } catch (e) {}
    if (later === 'later') return; /* l'utilisateur peut toujours importer depuis le panneau cloud */
    /*
     * Le stockage local est chargé de façon asynchrone par init() d'app.js :
     * on sonde jusqu'à 6 s pour ne jamais rater les projets locaux,
     * puis on renonce silencieusement (compte neuf, rien à importer).
     */
    var candidates = localImportCandidates();
    if (candidates.length) {
      state.importOffered = true;
      await refreshServerList();
      openImportModal(candidates, true);
      return;
    }
    if ((state.importTries = (state.importTries || 0) + 1) <= 15) {
      setTimeout(offerLocalImportIfNeeded, 400);
    } else {
      state.importOffered = true;
    }
  }

  async function verifyServerCopy(serverId, localProject) {
    var r = await api('/api/projects/' + encodeURIComponent(serverId));
    if (!r.ok) return false;
    try {
      var remote = JSON.parse(r.data.project.data);
      return r.data.project.title === (localProject.title || 'Sans titre')
        && JSON.stringify(remote) === JSON.stringify(localProject.doc);
    } catch (e) { return false; }
  }

  async function importProjects(items, progressEl) {
    /* items : [{ project, checked }] — importe les cochés un par un. */
    var imported = 0, skipped = 0, failed = 0;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (progressEl) progressEl.textContent = 'Import ' + (i + 1) + '/' + items.length + ' : ' + (item.project.title || 'Sans titre');
      if (!item.checked) { skipped++; continue; }
      var payload = { title: item.project.title || 'Sans titre', data: JSON.stringify(item.project.doc) };
      var r = await api('/api/projects', { method: 'POST', body: payload });
      if (r.status === 402) {
        state.quotaBlocked = true;
        openUpsell('projets-illimites', r.message);
        if (progressEl) progressEl.textContent = 'Import interrompu : limite de votre formule atteinte.';
        break;
      }
      if (r.status === 413) { failed++; continue; }
      if (!r.ok) { failed++; continue; }
      var serverId = r.data && r.data.id;
      /* Vérification que la copie est complète avant de lier. */
      var complete = serverId ? await verifyServerCopy(serverId, item.project) : false;
      if (!complete) { failed++; if (serverId) await api('/api/projects/' + encodeURIComponent(serverId), { method: 'DELETE' }); continue; }
      setMapping(item.project.id, serverId, (r.data && r.data.revision) || 1);
      imported++;
    }
    await refreshServerList();
    return { imported: imported, skipped: skipped, failed: failed };
  }

  /* ------------------------------------------------------------------ */
  /* Interface (uniquement si connecté)                                  */
  /* ------------------------------------------------------------------ */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function mountUI() {
    var actions = document.querySelector('#topbar .top-actions');
    if (!actions) return;

    /* Rangée « Réglages & compte » de l'accueil privé : compléter avec les
       entrées SaaS (Mon compte, Formule, Cloud) quand l'app les redessine. */
    document.addEventListener('diapos:home-tools', appendAccountTools);
    appendAccountTools();

    if (document.getElementById('saas-account')) return;

    /* Logo de l'éditeur → accueil privé (vue home « Bonjour » de l'éditeur,
       Section Accueil) — l'utilisateur reste dans l'application. */
    var brand = document.querySelector('#home-view .brand');
    if (brand && !brand.dataset.saasHome) {
      brand.dataset.saasHome = '1';
      brand.style.cursor = 'pointer';
      brand.title = 'Accueil';
      brand.setAttribute('role', 'button');
      brand.setAttribute('tabindex', '0');
      var goPrivateHome = function () {
        if (typeof goHome === 'function') goHome('acc');
        else location.href = '/app/';
      };
      brand.addEventListener('click', goPrivateHome);
      brand.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); goPrivateHome(); } });
    }

    var cloudChip = document.createElement('span');
    cloudChip.id = 'saas-cloud-state';
    cloudChip.dataset.state = 'pending';
    cloudChip.textContent = 'Cloud…';
    cloudChip.setAttribute('aria-live', 'polite');

    var account = document.createElement('button');
    account.id = 'saas-account';
    account.type = 'button';
    account.title = 'Mon compte';
    updateAccountChip(account);

    actions.insertBefore(cloudChip, actions.firstChild);
    actions.insertBefore(account, actions.firstChild);

    account.addEventListener('click', function (ev) {
      ev.stopPropagation();
      toggleAccountMenu(account);
    });
    document.addEventListener('click', closeSaasMenus);
    setCloudState('pending');
  }

  function appendAccountTools() {
    var row = document.getElementById('home-tools');
    if (!row) return;
    var existing = row.querySelector('.saas-tools');
    if (existing) existing.remove();
    var wrap = document.createElement('span');
    wrap.className = 'saas-tools';
    wrap.style.display = 'contents';
    var premium = isPremium();
    var planLabel = premium ? 'Premium' + (state.ent && state.ent.source === 'trial' ? ' (essai)' : '') : 'Free';
    var planBtn = saasToolCard('palette', 'Formule : ' + planLabel,
      premium ? 'Abonnement Premium actif, gérer depuis le portail' : '3 projets actifs, passer à Premium pour plus');
    planBtn.className += premium ? ' premium' : '';
    planBtn.addEventListener('click', function () { location.href = '/tarifs.html'; });
    var accountBtn = saasToolCard('user', 'Mon compte…', 'Profil, mot de passe, factures, suppression');
    accountBtn.addEventListener('click', function () { location.href = '/compte.html'; });
    var cloudBtn = saasToolCard('cloud', 'Mes projets cloud…', 'Projets sauvegardés sur ton compte');
    cloudBtn.addEventListener('click', function () { if (typeof openEditorView === 'function') openEditorView(); openCloudPanel(); });
    wrap.appendChild(planBtn);
    wrap.appendChild(accountBtn);
    wrap.appendChild(cloudBtn);
    var dangerBtn = row.querySelector('.home-tool.danger');
    row.insertBefore(wrap, dangerBtn || null);
  }

  function saasToolCard(icon, label, desc) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'home-tool saas-tool';
    btn.innerHTML =
      '<span class="tool-ico"><svg class="ico" aria-hidden="true"><use href="#i-' + icon + '"></use></svg></span>' +
      '<span class="tool-text"><b>' + esc(label) + '</b><span>' + esc(desc || '') + '</span></span>';
    return btn;
  }

  function updateAccountChip(btn) {
    btn = btn || document.getElementById('saas-account');
    if (!btn) return;
    var u = state.user || {};
    var initial = (u.firstName || u.email || '?').trim().charAt(0).toUpperCase();
    btn.innerHTML = '<span class="saas-avatar">' + esc(initial) + '</span><span class="saas-account-name">' + esc(u.firstName || 'Compte') + '</span>';
    if (isPremium()) btn.classList.add('premium'); else btn.classList.remove('premium');
  }

  function toggleAccountMenu(anchor) {
    var existing = document.getElementById('saas-account-menu');
    if (existing) { existing.remove(); return; }
    closeSaasOverlays();
    var u = state.user || {};
    var menu = document.createElement('div');
    menu.id = 'saas-account-menu';
    var planLabel = isPremium()
      ? '<span class="saas-plan-badge premium">Premium' + (state.ent && state.ent.source === 'trial' ? ' (essai)' : '') + '</span>'
      : '<span class="saas-plan-badge">Free</span>';
    menu.innerHTML =
      '<div class="saas-menu-head"><strong>' + esc(u.firstName + ' ' + (u.lastName || '')) + '</strong>' +
      '<span class="saas-menu-mail">' + esc(u.email || '') + '</span>' + planLabel + '</div>' +
      '<button type="button" data-act="home">Accueil…</button>' +
      '<button type="button" data-act="cloud">Mes projets cloud…</button>' +
      '<button type="button" data-act="account">Mon compte…</button>' +
      '<button type="button" data-act="logout">Se déconnecter</button>';
    document.body.appendChild(menu);
    var rect = anchor.getBoundingClientRect();
    menu.style.top = (rect.bottom + 6) + 'px';
    menu.style.right = Math.max(8, window.innerWidth - rect.right) + 'px';
    menu.addEventListener('click', function (ev) {
      var act = ev.target.closest('button') && ev.target.closest('button').dataset.act;
      if (!act) return;
      menu.remove();
      if (act === 'cloud') openCloudPanel();
      if (act === 'home') { if (typeof goHome === 'function') goHome('acc'); else location.href = '/app/'; }
      if (act === 'account') location.href = '/compte.html';
      if (act === 'logout') doLogout();
    });
  }

  async function doLogout() {
    clearTimeout(state.pushTimer);
    await pushCurrent();
    await api('/api/auth/logout', { method: 'POST' });
    location.reload();
  }

  function closeSaasMenus() {
    var m = document.getElementById('saas-account-menu');
    if (m) m.remove();
  }

  function closeSaasOverlays() {
    closeSaasMenus();
    ['saas-import-modal', 'saas-cloud-modal', 'saas-upsell-modal'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.remove();
    });
  }

  /* --- Panneau cloud -------------------------------------------------- */

  function fmtTs(iso) {
    var t = Date.parse(iso);
    if (!t) return '—';
    return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function openCloudPanel() {
    closeSaasOverlays();
    var modal = document.createElement('div');
    modal.id = 'saas-cloud-modal';
    modal.className = 'saas-overlay';
    modal.innerHTML =
      '<div class="saas-modal" role="dialog" aria-label="Projets cloud">' +
      '<div class="saas-modal-head"><h2>Mes projets cloud</h2>' +
      '<button type="button" class="saas-close" aria-label="Fermer">×</button></div>' +
      '<p class="saas-hint" id="saas-cloud-quota"></p>' +
      '<div class="saas-cloud-list" id="saas-cloud-list"><p class="saas-hint">Chargement…</p></div>' +
      '<div class="saas-modal-foot">' +
      '<button type="button" class="saas-btn" id="saas-import-again">Importer mes présentations locales…</button>' +
      '<button type="button" class="saas-btn primary" id="saas-cloud-done">Terminé</button>' +
      '</div></div>';
    document.body.appendChild(modal);
    modal.querySelector('.saas-close').addEventListener('click', closeSaasOverlays);
    modal.querySelector('#saas-cloud-done').addEventListener('click', closeSaasOverlays);
    modal.querySelector('#saas-import-again').addEventListener('click', function () {
      var candidates = localImportCandidates();
      if (!candidates.length) { toast('Aucune présentation locale à importer.'); return; }
      openImportModal(candidates, false);
    });
    modal.addEventListener('click', function (ev) { if (ev.target === modal) closeSaasOverlays(); });
    renderCloudPanel();
  }

  async function renderCloudPanel() {
    var listEl = document.getElementById('saas-cloud-list');
    var quotaEl = document.getElementById('saas-cloud-quota');
    if (!listEl) return;
    var list = await refreshServerList();
    var map = loadMap();
    var mappedCount = 0;
    for (var k in map) mappedCount++;
    if (quotaEl) {
      var max = state.ent && state.ent.limits && state.ent.limits.maxProjects;
      quotaEl.textContent = list.length + ' projet' + (list.length > 1 ? 's' : '') + ' dans votre compte' +
        (max ? ' · formule Free : ' + max + ' projets actifs maximum' : ' · projets illimités') +
        ' · ' + mappedCount + ' lié' + (mappedCount > 1 ? 's' : '') + ' à cet appareil';
    }
    if (!list.length) {
      listEl.innerHTML = '<p class="saas-hint">Aucun projet dans votre compte pour l’instant. ' +
        'Vos présentations sont sauvegardées automatiquement dès que vous les modifiez.</p>';
      return;
    }
    listEl.innerHTML = list.map(function (p) {
      return '<div class="saas-cloud-item" data-id="' + esc(p.id) + '">' +
        '<div class="saas-cloud-info"><strong>' + esc(p.title) + '</strong>' +
        '<span>' + fmtTs(p.updated_at) + ' · ' + Math.max(1, Math.round((p.size_bytes || 0) / 1024)) + ' Ko</span></div>' +
        '<div class="saas-cloud-actions">' +
        '<button type="button" class="saas-btn primary" data-act="open">Ouvrir</button>' +
        '<button type="button" class="saas-btn danger" data-act="delete">Supprimer</button>' +
        '</div></div>';
    }).join('');
    listEl.onclick = function (ev) {
      var btn = ev.target.closest('button[data-act]');
      if (!btn) return;
      var id = btn.closest('.saas-cloud-item').dataset.id;
      var p = list.find(function (x) { return x.id === id; });
      if (btn.dataset.act === 'open') { btn.disabled = true; btn.textContent = 'Ouverture…'; openServerProject(id); }
      if (btn.dataset.act === 'delete') deleteServerProject(id, p && p.title);
    };
  }

  /* --- Import guidé ---------------------------------------------------- */

  function openImportModal(candidates, firstRun) {
    closeSaasOverlays();
    var serverTitles = {};
    state.serverList.forEach(function (p) { serverTitles[(p.title || '').trim().toLowerCase()] = true; });
    var items = candidates.map(function (p) {
      var dup = serverTitles[(p.title || 'Sans titre').trim().toLowerCase()];
      return { project: p, checked: !dup, duplicate: dup };
    });

    var max = state.ent && state.ent.limits && state.ent.limits.maxProjects;
    var modal = document.createElement('div');
    modal.id = 'saas-import-modal';
    modal.className = 'saas-overlay';
    modal.innerHTML =
      '<div class="saas-modal" role="dialog" aria-label="Importer vos présentations">' +
      '<div class="saas-modal-head"><h2>' + (firstRun ? 'Bienvenue ' + esc((state.user && state.user.firstName) || '') + ' !' : 'Importer mes présentations locales') + '</h2>' +
      '<button type="button" class="saas-close" aria-label="Fermer">×</button></div>' +
      '<p class="saas-hint">' + (firstRun
        ? 'Vos présentations créées sur cet appareil peuvent être copiées dans votre compte pour y être sauvegardées et retrouvées partout. Les originaux restent sur cet appareil — rien n’est supprimé.'
        : 'Copiez vos présentations locales dans votre compte. Les originaux restent sur cet appareil — rien n’est supprimé.') +
      (max ? ' Formule Free : ' + max + ' projets actifs dans le compte.' : '') + '</p>' +
      '<div class="saas-import-list">' +
      items.map(function (item, i) {
        return '<label class="saas-import-item' + (item.duplicate ? ' duplicate' : '') + '">' +
          '<input type="checkbox" data-i="' + i + '"' + (item.checked ? ' checked' : '') + '>' +
          '<span class="saas-import-title">' + esc(item.project.title || 'Sans titre') + '</span>' +
          '<span class="saas-import-meta">' + item.project.doc.slides.length + ' diapo' + (item.project.doc.slides.length > 1 ? 's' : '') +
          (item.duplicate ? ' · déjà dans votre compte (même titre)' : '') + '</span></label>';
      }).join('') +
      '</div>' +
      '<p class="saas-hint" id="saas-import-progress"></p>' +
      '<div class="saas-modal-foot">' +
      '<button type="button" class="saas-btn" id="saas-import-later">' + (firstRun ? 'Plus tard' : 'Annuler') + '</button>' +
      '<button type="button" class="saas-btn primary" id="saas-import-go">Importer la sélection</button>' +
      '</div></div>';
    document.body.appendChild(modal);

    modal.querySelectorAll('.saas-import-item input').forEach(function (cb) {
      cb.addEventListener('change', function () { items[+cb.dataset.i].checked = cb.checked; });
    });
    modal.querySelector('.saas-close').addEventListener('click', function () { closeSaasOverlays(); if (firstRun) markImportLater(); });
    modal.querySelector('#saas-import-later').addEventListener('click', function () { closeSaasOverlays(); if (firstRun) markImportLater(); });
    modal.addEventListener('click', function (ev) {
      if (ev.target === modal) { closeSaasOverlays(); if (firstRun) markImportLater(); }
    });
    modal.querySelector('#saas-import-go').addEventListener('click', async function () {
      var go = modal.querySelector('#saas-import-go');
      var progress = modal.querySelector('#saas-import-progress');
      go.disabled = true;
      var res = await importProjects(items, progress);
      closeSaasOverlays();
      if (firstRun) markImportLater();
      var msg = res.imported + ' présentation' + (res.imported > 1 ? 's' : '') + ' importée' + (res.imported > 1 ? 's' : '') + ' dans votre compte.';
      if (res.skipped) msg += ' ' + res.skipped + ' ignorée' + (res.skipped > 1 ? 's' : '') + '.';
      if (res.failed) msg += ' ' + res.failed + ' échec' + (res.failed > 1 ? 's' : '') + ' — vous pouvez réessayer depuis « Mes projets cloud ».';
      toast(msg, 7000);
    });
  }

  function markImportLater() {
    try { localStorage.setItem(IMPORT_LATER_KEY, 'later'); } catch (e) {}
  }

  /* --- Upsell élégant (Phase 6) ----------------------------------------- */

  var UPSELL = {
    'assistant-ia': {
      title: 'L’assistant IA est inclus dans Premium',
      why: 'Premium permet d’utiliser l’assistant IA via le serveur Diapos : aucune clé à gérer, aucune limite de votre propre compte Mistral.',
      benefits: ['Assistant IA illimité à la création', 'Projets illimités', 'Modèles complets et thèmes exclusifs', 'Sauvegarde cloud de tous vos projets'],
    },
    'projets-illimites': {
      title: 'Passez à Premium pour les projets illimités',
      why: 'Votre formule Free inclut 3 projets actifs. Premium supprime cette limite et sauvegarde tous vos projets dans votre compte.',
      benefits: ['Projets illimités', 'Assistant IA via le serveur', 'Modèles complets et thèmes exclusifs', 'Export avancé'],
    },
  };

  function openUpsell(featureKey, serverMessage) {
    if (document.getElementById('saas-upsell-modal')) return;
    var info = UPSELL[featureKey] || { title: 'Cette fonctionnalité est incluse dans Premium', why: serverMessage || '', benefits: [] };
    var modal = document.createElement('div');
    modal.id = 'saas-upsell-modal';
    modal.className = 'saas-overlay';
    modal.innerHTML =
      '<div class="saas-modal upsell" role="dialog" aria-label="Diapos Premium">' +
      '<div class="saas-modal-head"><h2>' + esc(info.title) + '</h2>' +
      '<button type="button" class="saas-close" aria-label="Fermer">×</button></div>' +
      '<p class="saas-hint">' + esc(serverMessage || info.why) + '</p>' +
      '<ul class="saas-benefits">' + info.benefits.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>' +
      '<div class="saas-modal-foot">' +
      '<button type="button" class="saas-btn" id="saas-upsell-close">Plus tard</button>' +
      '<button type="button" class="saas-btn primary" id="saas-upsell-go">Voir les tarifs</button>' +
      '</div></div>';
    document.body.appendChild(modal);
    modal.querySelector('.saas-close').addEventListener('click', closeSaasOverlays);
    modal.querySelector('#saas-upsell-close').addEventListener('click', closeSaasOverlays);
    modal.querySelector('#saas-upsell-go').addEventListener('click', function () { location.href = '/tarifs.html'; });
    modal.addEventListener('click', function (ev) { if (ev.target === modal) closeSaasOverlays(); });
  }

  /* ------------------------------------------------------------------ */
  /* Démarrage                                                           */
  /* ------------------------------------------------------------------ */

  /* API publique minimale (tests, support, débogage) — aucune donnée sensible. */
  window.DiaSaaS = {
    get state() { return { connected: state.connected, premium: isPremium(), quotaBlocked: state.quotaBlocked, expired: state.expired }; },
    openCloudPanel: openCloudPanel,
    openImport: function () {
      var candidates = localImportCandidates();
      if (!candidates.length) { toast('Aucune présentation locale à importer.'); return; }
      openImportModal(candidates, false);
    },
    resync: resync,
    refreshEntitlements: refreshEntitlements,
  };

  boot();
})();
