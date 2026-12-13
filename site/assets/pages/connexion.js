(function () {
  const params = new URLSearchParams(location.search);
  if (params.get('verifie') === '1') document.getElementById('verifie-ok').style.display = 'block';
  if (params.get('verifie') === '0') {
    const msg = document.getElementById('msg');
    msg.className = 'form-msg err';
    msg.textContent = 'Ce lien de vérification est invalide ou a expiré. Connectez-vous puis demandez un nouveau message depuis votre compte.';
  }
  if (location.hash === '#forgot') location.href = '/mot-de-passe-oublie.html';

  const form = document.getElementById('form');
  const msg = document.getElementById('msg');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    msg.className = 'form-msg';
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const submit = document.getElementById('submit');
    submit.disabled = true; submit.textContent = 'Connexion…';
    try {
      const r = await DiaAPI.request('/api/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      if (r.ok) {
        /* Redirection vers l'accueil privé de l'éditeur (« Bonjour » + projets). */
        location.href = '/app/';
      } else {
        msg.className = 'form-msg err';
        msg.textContent = r.message || 'Connexion impossible.';
      }
    } finally {
      submit.disabled = false; submit.textContent = 'Se connecter';
    }
  });
})();
