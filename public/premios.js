function shuffle(items) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function nomineeItem(nominee) {
  const li = document.createElement('li');
  li.className = 'premio-nominado';
  if (nominee.image) {
    const img = document.createElement('img');
    img.src = nominee.image;
    img.alt = '';
    img.loading = 'lazy';
    li.appendChild(img);
  }
  const body = document.createElement('div');
  body.className = 'premio-nominado-cuerpo';
  const name = document.createElement('strong');
  name.textContent = nominee.name;
  body.appendChild(name);
  if (nominee.work) {
    const work = document.createElement('span');
    work.textContent = nominee.work;
    body.appendChild(work);
  }
  if (nominee.link) {
    const link = document.createElement('a');
    link.href = nominee.link;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Conocer ↗';
    link.setAttribute('aria-label', `Conocer a ${nominee.name}`);
    body.appendChild(link);
  }
  li.appendChild(body);
  return li;
}

// The page is complete without nominees, so a failed request just leaves them out.
fetch('/api/premios')
  .then((res) => (res.ok ? res.json() : Promise.reject()))
  .then(({ nominees, voting }) => {
    const now = Date.now();
    const closed = now >= Date.parse(voting.closesAt);
    const open = voting.test || (now >= Date.parse(voting.opensAt) && !closed);
    const cta = document.getElementById('premios-cta');
    if (open) {
      cta.href = 'votar.html';
      cta.textContent = 'Vota ahora';
    } else if (closed) {
      cta.hidden = true;
    }
    // «Avísame cuando abra» makes no sense once voting has started. Kept on the dev site.
    if ((open || closed) && !voting.test) document.getElementById('avisame').hidden = true;

    document.querySelectorAll('.premio[data-category]').forEach((card) => {
      const own = shuffle(nominees.filter((n) => n.category === card.dataset.category));
      if (!own.length) return;
      const list = card.querySelector('.premio-nominados');
      list.replaceChildren(...own.map(nomineeItem));
      list.hidden = false;
    });
  })
  .catch(() => {});

const form = document.getElementById('premios-form');
const errorEl = document.getElementById('premios-error');
const successEl = document.getElementById('premios-success');
const submitBtn = document.getElementById('premios-submit');

// Channel the visitor came from, taken from the link they opened (?utm_source=… or ?ref=…).
const params = new URLSearchParams(window.location.search);
const source = params.get('utm_source') || params.get('ref') || '';

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorEl.hidden = true;
  successEl.hidden = true;
  submitBtn.disabled = true;
  try {
    const res = await fetch('/api/premios/signups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: document.getElementById('premios-email').value,
        newsletter: document.getElementById('premios-newsletter').checked,
        website: document.getElementById('premios-website').value,
        source,
      }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      errorEl.textContent = body.error || 'No se pudo guardar tu correo. Inténtalo de nuevo.';
      errorEl.hidden = false;
      return;
    }
    form.reset();
    successEl.textContent = '¡Listo! Te escribimos cuando abra la votación.';
    successEl.hidden = false;
  } catch {
    errorEl.textContent = 'No se pudo guardar tu correo. Revisa tu conexión e inténtalo de nuevo.';
    errorEl.hidden = false;
  } finally {
    submitBtn.disabled = false;
  }
});
