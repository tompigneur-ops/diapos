(function () {
  const token = new URLSearchParams(location.search).get('token') || '';
  const form = document.getElementById('form');
  const msg = document.getElementById('msg');
  if (!token) { msg.className = 'form-msg err'; msg.textContent = 'Lien invalide : demandez un nouveau message de réinitialisation.'; form.style.display = 'none'; }

  function setError(name, text) {
    const f = document.querySelector(`[data-f="${name}"]`);
    f.classList.toggle('invalid', Boolean(text));
    f.querySelector('.err').textContent = text || '';
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    msg.className = 'form-msg';
    setError('password', ''); setError('password2', '');
    const password = document.getElementById('password').value;
    const password2 = document.getElementById('password2').value;
    let bad = false;
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) { setError('password', '8 caractères minimum, avec au moins une lettre et un chiffre.'); bad = true; }
    if (password2 !== password) { setError('password2', 'Les deux mots de passe ne correspondent pas.'); bad = true; }
    if (bad) return;
    const submit = document.getElementById('submit');
    submit.disabled = true;
    try {
      const r = await DiaAPI.request('/api/auth/reset', {
        method: 'POST',
        body: { token, password },
      });
      if (r.ok) {
        msg.className = 'form-msg ok';
        msg.textContent = r.message || 'Mot de passe modifié.';
        setTimeout(() => { location.href = '/connexion.html'; }, 1500);
      } else {
        msg.className = 'form-msg err';
        msg.textContent = r.message || 'Réinitialisation impossible.';
      }
    } finally { submit.disabled = false; }
  });
})();
