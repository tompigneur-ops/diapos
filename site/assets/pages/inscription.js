(function () {
  const form = document.getElementById('form');
  const msg = document.getElementById('msg');
  const meter = document.getElementById('meter');
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function fieldOf(name) { return document.querySelector(`[data-f="${name}"]`); }
  function setError(name, text) {
    const f = fieldOf(name);
    if (!f) return;
    f.classList.toggle('invalid', Boolean(text));
    const e = f.querySelector('.err');
    if (e) e.textContent = text || '';
  }
  function setMsg(kind, text) { msg.className = 'form-msg ' + kind; msg.textContent = text; }

  document.getElementById('password').addEventListener('input', (e) => {
    const v = e.target.value;
    let score = 0;
    if (v.length >= 8) score++;
    if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++;
    if (/[0-9]/.test(v)) score++;
    if (/[^a-zA-Z0-9]/.test(v) || v.length >= 14) score++;
    meter.style.width = (score * 25) + '%';
    meter.style.background = score <= 1 ? 'var(--danger)' : score === 2 ? 'var(--warn)' : 'var(--ok)';
  });

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    ['firstName', 'lastName', 'email', 'password', 'password2', 'acceptCgus'].forEach((n) => setError(n, ''));
    setMsg('', '');

    const firstName = document.getElementById('firstName').value.trim();
    const lastName = document.getElementById('lastName').value.trim();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const password2 = document.getElementById('password2').value;
    const acceptCgus = document.getElementById('acceptCgus').checked;
    const marketing = document.getElementById('marketing').checked;
    let bad = false;

    if (!firstName) { setError('firstName', 'Indiquez votre prénom.'); bad = true; }
    if (!lastName) { setError('lastName', 'Indiquez votre nom.'); bad = true; }
    if (!emailRe.test(email)) { setError('email', 'Format d’e-mail invalide.'); bad = true; }
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      setError('password', '8 caractères minimum, avec au moins une lettre et un chiffre.');
      bad = true;
    }
    if (password2 !== password || !password2) { setError('password2', 'Les deux mots de passe ne correspondent pas.'); bad = true; }
    if (!acceptCgus) { setError('acceptCgus', 'Vous devez accepter les conditions générales pour continuer.'); bad = true; }
    if (bad) return;

    const submit = document.getElementById('submit');
    submit.disabled = true; submit.textContent = 'Création…';
    try {
      const r = await DiaAPI.request('/api/auth/register', {
        method: 'POST',
        body: { firstName, lastName, email, password, acceptCgus, marketing },
      });
      const data = r.data;
      if (r.status === 201) {
        setMsg('ok', (data.message || 'Compte créé.') + (data.emailDelivery === 'dev-outbox'
          ? ' (Mode développement : aucun e-mail réel n’a été envoyé, le lien de confirmation est dans les journaux du serveur.)' : ''));
        form.reset(); meter.style.width = '0';
      } else if (r.status === 409) {
        setError('email', r.message); setMsg('err', r.message);
      } else {
        if (data.field) setError(data.field, r.message);
        setMsg('err', r.message || 'Une erreur est survenue.');
      }
    } catch {
      setMsg('err', 'Impossible de contacter le serveur. Vérifiez votre connexion.');
    } finally {
      submit.disabled = false; submit.textContent = 'Créer mon compte';
    }
  });
})();
