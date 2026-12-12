'use strict';

/* DIAPOS — Site public : comportements partagés (nav, prix, consentement). */

(async function () {
  /* Chargement de la configuration publique (prix, formules, drapeaux). */
  let CFG = null;
  try { CFG = await (await fetch('/api/config')).json(); } catch { CFG = null; }
  window.DIAPOS_CFG = CFG;

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  /* Prénom pour la barre de navigation si connecté. */
  try {
    const me = await (await fetch('/api/auth/me')).json();
    if (me && me.user) {
      $$('[data-auth-nav]').forEach((el) => {
        el.innerHTML = '<a class="btn-nav-ghost" href="/compte.html">Mon compte</a> <a class="btn btn-primary" href="/compte.html" style="padding:7px 14px;font-size:13.5px">Ouvrir l’éditeur</a>';
      });
      window.DIAPOS_ME = me;
    }
  } catch { /* non connecté */ }

  /* Injection des prix là où les pages le demandent. */
  if (CFG) {
    $$('[data-plan-name]').forEach((el) => { const p = CFG.plans[el.dataset.planName]; if (p) el.textContent = p.name; });
    $$('[data-plan-price]').forEach((el) => {
      const p = CFG.plans[el.dataset.planPrice];
      if (p) el.innerHTML = p.priceEur === 0 ? '0&nbsp;€' : `${p.priceEur.toFixed(2).replace('.', ',')}&nbsp;€<small>${p.code === 'free' ? '' : ' / ' + (p.code === 'premium_annual' ? 'an' : p.code === 'premium_quarterly' ? 'trimestre' : 'mois')}</small>`;
    });
    $$('[data-plan-period]').forEach((el) => { const p = CFG.plans[el.dataset.planPeriod]; if (p) el.textContent = p.billingPeriodLabel; });
    $$('[data-plan-equiv]').forEach((el) => { const p = CFG.plans[el.dataset.planEquiv]; if (p) el.textContent = p.monthlyEquivalentLabel; });
    $$('[data-plan-total]').forEach((el) => {
      const p = CFG.plans[el.dataset.planTotal];
      if (p) el.textContent = p.priceEur === 0 ? 'Aucun paiement.' : `Montant total débité : ${p.totalChargeEur.toFixed(2).replace('.', ',')} € TTC ${p.code === 'premium_annual' ? 'chaque année' : p.code === 'premium_quarterly' ? 'tous les 3 mois' : 'chaque mois'}.`;
    });
    $$('[data-plan-renewal]').forEach((el) => { const p = CFG.plans[el.dataset.planRenewal]; if (p) el.textContent = p.renewal; });
    $$('[data-plan-termination]').forEach((el) => { const p = CFG.plans[el.dataset.planTermination]; if (p) el.textContent = p.termination; });
  }

  /* Animations d'apparition discrètes. */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: .12 });
  $$('.reveal').forEach((el) => io.observe(el));

  /* ---------- Consentement cookies ---------- */
  const CONSENT_KEY = 'diapos-consent-v1';
  const readConsent = () => {
    try { return JSON.parse(localStorage.getItem(CONSENT_KEY)); } catch { return null; }
  };

  function bannerHtml() {
    const b = document.createElement('div');
    b.className = 'cookie-banner';
    b.setAttribute('role', 'dialog');
    b.setAttribute('aria-label', 'Gestion des cookies');
    b.innerHTML = `
      <h3>Vos préférences cookies</h3>
      <p>Nous utilisons des cookies strictement nécessaires au fonctionnement du site (connexion, sécurité).
         Les cookies analytiques et publicitaires ne sont déposés qu’avec votre accord.
         <a href="/legal/cookies.html" style="color:#cabdff">En savoir plus</a>.</p>
      <div class="actions">
        <button class="btn btn-primary" data-consent="all">Tout accepter</button>
        <button class="btn btn-ghost-light" data-consent="none">Tout refuser</button>
        <button class="btn btn-ghost-light" data-consent="custom">Personnaliser</button>
      </div>`;
    return b;
  }

  function modalHtml() {
    const m = document.createElement('div');
    m.className = 'cookie-modal';
    m.innerHTML = `
      <div class="box" role="dialog" aria-modal="true" aria-label="Personnaliser les cookies">
        <h3>Personnaliser les cookies</h3>
        <p class="sub">Choisissez les catégories que vous acceptez. Vous pourrez modifier votre choix à tout moment depuis le lien « Cookies » en pied de page.</p>
        <div class="cookie-cat">
          <div class="cat-head"><span>Strictement nécessaires</span><span class="badge ok">Toujours actifs</span></div>
          <p>Connexion, sécurité, sauvegarde de vos préférences. Indispensables au service.</p>
        </div>
        <div class="cookie-cat">
          <div class="cat-head">
            <span>Analytiques (facultatifs)</span>
            <span class="switch"><input type="checkbox" id="ck-analytics" checked aria-label="Cookies analytiques"><i></i></span>
          </div>
          <p>Mesure d’audience anonyme pour améliorer le site. Aucun outil de mesure n’est chargé sans votre accord.</p>
        </div>
        <div class="cookie-cat">
          <div class="cat-head">
            <span>Publicitaires (facultatifs)</span>
            <span class="switch"><input type="checkbox" id="ck-ads" aria-label="Cookies publicitaires"><i></i></span>
          </div>
          <p>Aucune régie publicitaire n’est utilisée aujourd’hui. Si cela change, votre accord sera requis au préalable.</p>
        </div>
        <div class="actions" style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px">
          <button class="btn btn-outline" data-consent="none">Tout refuser</button>
          <button class="btn btn-primary" data-consent="save-custom">Enregistrer mes choix</button>
        </div>
      </div>`;
    return m;
  }

  function applyConsent(consent) {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(consent));
    /* Aucun outil non essentiel n'est déclenché ici : il n'y a pas d'outil
       analytique/publicitaire intégré. Si un jour un outil est ajouté, il ne
       devra être chargé QUE si consent.analytics / consent.ads est vrai. */
    document.dispatchEvent(new CustomEvent('diapos:consent', { detail: consent }));
  }

  function ensureBanner(force) {
    if (readConsent() && !force) return;
    const old = $('.cookie-banner'); if (old) old.remove();
    const banner = bannerHtml();
    document.body.appendChild(banner);
    requestAnimationFrame(() => banner.classList.add('show'));
    banner.addEventListener('click', (e) => {
      const choice = e.target.closest('[data-consent]');
      if (!choice) return;
      const v = choice.dataset.consent;
      if (v === 'all') { applyConsent({ necessary: true, analytics: true, ads: true, at: new Date().toISOString() }); banner.remove(); }
      else if (v === 'none') { applyConsent({ necessary: true, analytics: false, ads: false, at: new Date().toISOString() }); banner.remove(); }
      else if (v === 'custom') {
        const modal = modalHtml();
        document.body.appendChild(modal);
        modal.classList.add('show');
        modal.addEventListener('click', (ev) => {
          const c = ev.target.closest('[data-consent]');
          if (!c) return;
          if (c.dataset.consent === 'save-custom') {
            applyConsent({ necessary: true, analytics: $('#ck-analytics', modal).checked, ads: $('#ck-ads', modal).checked, at: new Date().toISOString() });
            modal.remove(); banner.remove();
          } else if (c.dataset.consent === 'none') {
            applyConsent({ necessary: true, analytics: false, ads: false, at: new Date().toISOString() });
            modal.remove(); banner.remove();
          }
        });
        banner.remove();
      }
    });
  }

  ensureBanner(false);
  /* Lien « Cookies » du pied de page : rouvre les préférences. */
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-reopen-consent]')) { e.preventDefault(); ensureBanner(true); }
  });
})();
