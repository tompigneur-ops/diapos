'use strict';

/*
 * DIAPOS — Couche API centralisée côté navigateur (V10.6).
 * Toutes les pages du site public passent par ici : un seul point pour
 * l'envoi JSON, la lecture des erreurs serveur, les sessions expirées
 * et les erreurs réseau. Le contrat des réponses est documenté dans docs/API.md.
 */

(function () {
  function parseBody(raw) {
    try { return JSON.parse(raw); } catch { return null; }
  }

  /**
   * Requête API.
   * @param {string} path  chemin commençant par /api/
   * @param {object} opts  { method, body }
   * @returns {Promise<{ok:boolean,status:number,data:object,error:string|null,message:string|null}>}
   *   ok        : true si HTTP 2xx
   *   data      : corps JSON ({} si vide)
   *   error     : code d'erreur serveur (ex. 'quota-atteint') ou 'reseau'
   *   message   : message utilisateur fourni par le serveur si présent
   */
  async function request(path, opts) {
    const method = (opts && opts.method) || 'GET';
    let res;
    try {
      res = await fetch(path, {
        method,
        headers: opts && opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: opts && opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        credentials: 'same-origin',
      });
    } catch {
      return { ok: false, status: 0, data: {}, error: 'reseau', message: 'Impossible de contacter le serveur. Vérifiez votre connexion.' };
    }

    const raw = await res.text();
    const data = parseBody(raw) || {};
    if (res.status === 401 && path !== '/api/auth/me' && path !== '/api/auth/login') {
      /* Session expirée : les pages peuvent écouter cet événement pour rediriger. */
      document.dispatchEvent(new CustomEvent('diapos:session-expiree', { detail: { path } }));
    }
    return {
      ok: res.ok,
      status: res.status,
      data,
      error: res.ok ? null : (data.error || 'erreur-' + res.status),
      message: data.message || null,
    };
  }

  /* Contrat : GET /api/auth/me renvoie 401 quand déconnecté — ce n'est pas une erreur. */
  async function me() {
    const r = await request('/api/auth/me');
    return { connected: r.ok, user: r.data.user || null, entitlements: r.data.entitlements || null, raw: r };
  }

  window.DiaAPI = { request, me };
})();
