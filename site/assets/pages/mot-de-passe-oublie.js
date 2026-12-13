(function () {
  const form = document.getElementById('form');
  const msg = document.getElementById('msg');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    msg.className = 'form-msg';
    const email = document.getElementById('email').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      const f = document.querySelector('[data-f="email"]');
      f.classList.add('invalid'); f.querySelector('.err').textContent = 'Format d’e-mail invalide.';
      return;
    }
    const submit = document.getElementById('submit');
    submit.disabled = true;
    try {
      await DiaAPI.request('/api/auth/forgot', {
        method: 'POST',
        body: { email },
      });
      msg.className = 'form-msg ok';
      msg.textContent = 'Si cette adresse existe, un e-mail de réinitialisation vient d’être envoyé.';
    } catch {
      msg.className = 'form-msg err';
      msg.textContent = 'Impossible de contacter le serveur.';
    } finally { submit.disabled = false; }
  });
})();
