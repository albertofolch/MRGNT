const titleEl = document.getElementById('confirmar-title');
const textEl = document.getElementById('confirmar-text');
const actionsEl = document.getElementById('confirmar-actions');
const retryBtn = document.getElementById('confirmar-retry');
const voteLink = document.getElementById('confirmar-vote');

function show(title, text, { retry = false, vote = false } = {}) {
  titleEl.textContent = title;
  textEl.textContent = text;
  retryBtn.hidden = !retry;
  voteLink.hidden = !vote;
  actionsEl.hidden = false;
}

async function confirmVote() {
  actionsEl.hidden = true;
  titleEl.textContent = 'Confirmando tu voto…';
  textEl.textContent = 'Un momento.';
  try {
    const res = await fetch('/api/premios/votes/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: window.location.hash.slice(1) }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.status === 'already_voted') {
      show('Ya habías votado', 'Se cuenta un solo voto por correo. El primero que confirmaste sigue siendo el válido.');
    } else if (res.ok) {
      show('¡Tu voto cuenta!', 'Gracias por votar. Anunciamos a los ganadores el sábado 27 de febrero, en el Capítulo IX.');
    } else if (res.status === 404) {
      show('El enlace no es válido', 'Revisa que esté completo o vuelve a votar para recibir uno nuevo.', { vote: true });
    } else if (res.status === 403) {
      show(body.error || 'La votación ya cerró', 'Tu voto no alcanzó a confirmarse.');
    } else {
      show('No pudimos confirmar tu voto', 'Inténtalo de nuevo en un momento.', { retry: true });
    }
  } catch {
    show('No pudimos confirmar tu voto', 'Revisa tu conexión e inténtalo de nuevo.', { retry: true });
  }
}

retryBtn.addEventListener('click', confirmVote);
confirmVote();
