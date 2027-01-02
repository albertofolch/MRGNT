const statusEl = document.getElementById('votar-status');
const form = document.getElementById('votar-form');
const categoriesEl = document.getElementById('votar-categories');
const errorEl = document.getElementById('votar-error');
const submitBtn = document.getElementById('votar-submit');

// A nominee's own link: ?nominado=<id>&ref=<name>. It only scrolls to them and frames
// their card; nothing is chosen for the visitor.
const params = new URLSearchParams(window.location.search);
const invitedBy = params.get('nominado');
const source = params.get('utm_source') || params.get('ref') || '';

function el(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content) node.textContent = content;
  return node;
}

function shuffle(items) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function showStatus(title, message, link) {
  statusEl.replaceChildren(el('h2', '', title), el('p', '', message));
  if (link) {
    const a = el('a', 'btn btn-md', link.label);
    a.href = link.href;
    statusEl.appendChild(a);
  }
  statusEl.hidden = false;
}

function option(category, nominee) {
  const wrap = el('div', `votar-opcion${nominee ? '' : ' votar-opcion--blanco'}`);
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = category.id;
  input.value = nominee ? nominee.id : '';
  input.checked = !nominee;
  label.appendChild(input);
  if (!nominee) {
    label.appendChild(el('span', '', 'Dejar en blanco'));
    wrap.appendChild(label);
    return wrap;
  }
  if (nominee.image) {
    const img = document.createElement('img');
    img.src = nominee.image;
    img.alt = '';
    img.loading = 'lazy';
    label.appendChild(img);
  }
  const body = el('span', 'premio-nominado-cuerpo');
  body.appendChild(el('strong', '', nominee.name));
  if (nominee.work) body.appendChild(el('span', '', nominee.work));
  label.appendChild(body);
  wrap.appendChild(label);
  if (nominee.link) {
    const a = el('a', '', 'Conocer ↗');
    a.href = nominee.link;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.setAttribute('aria-label', `Conocer a ${nominee.name}`);
    wrap.appendChild(a);
  }
  if (nominee.id === invitedBy) wrap.classList.add('votar-opcion--invita');
  return wrap;
}

function categoryFieldset(category, nominees) {
  const fieldset = el('fieldset', 'votar-categoria');
  const legend = document.createElement('legend');
  legend.appendChild(el('span', 'premio-numero', category.number));
  const title = el('span', category.id === 'mrgnt' ? 'premio-mrgnt' : '');
  title.textContent = category.id === 'mrgnt' ? 'mrGNT DEL AÑO' : category.title;
  legend.appendChild(title);
  const options = el('div', 'votar-opciones');
  options.append(...shuffle(nominees).map((n) => option(category, n)), option(category, null));
  fieldset.append(legend, options);
  return fieldset;
}

function readChoices() {
  const choices = {};
  categoriesEl.querySelectorAll('input[type=radio]:checked').forEach((input) => {
    if (input.value) choices[input.name] = input.value;
  });
  return choices;
}

function updateCount() {
  const total = categoriesEl.querySelectorAll('fieldset').length;
  document.getElementById('votar-count').textContent = `Elegiste en ${Object.keys(readChoices()).length} de ${total} categorías.`;
}

function render({ categories, nominees, voting }) {
  document.getElementById('votar-test').hidden = !voting.test;
  const now = Date.now();
  if (!voting.test && now < Date.parse(voting.opensAt)) {
    showStatus('La votación abre el 1 de febrero', 'Déjanos tu correo y te escribimos cuando abra.', { href: 'premios.html#avisame', label: 'Avísame' });
    return;
  }
  if (!voting.test && now >= Date.parse(voting.closesAt)) {
    showStatus('La votación ya cerró', 'Gracias por votar. Anunciamos a los ganadores el sábado 27 de febrero, en el Capítulo IX.', { href: 'premios.html', label: 'Los Premios' });
    return;
  }
  const withNominees = categories
    .map((category) => [category, nominees.filter((n) => n.category === category.id)])
    .filter(([, own]) => own.length);
  if (!withNominees.length) {
    showStatus('Todavía no hay nominados', 'Vuelve pronto para conocerlos.', { href: 'premios.html', label: 'Los Premios' });
    return;
  }
  categoriesEl.replaceChildren(...withNominees.map(([category, own]) => categoryFieldset(category, own)));
  updateCount();
  statusEl.hidden = true;
  form.hidden = false;
  const invited = categoriesEl.querySelector('.votar-opcion--invita');
  if (invited) invited.closest('fieldset').scrollIntoView();
}

categoriesEl.addEventListener('change', () => {
  errorEl.hidden = true;
  updateCount();
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorEl.hidden = true;
  const choices = readChoices();
  if (!Object.keys(choices).length) {
    errorEl.textContent = 'Elige al menos un nominado';
    errorEl.hidden = false;
    return;
  }
  const email = document.getElementById('votar-email').value.trim();
  submitBtn.disabled = true;
  try {
    const res = await fetch('/api/premios/votes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        choices,
        newsletter: document.getElementById('votar-newsletter').checked,
        website: document.getElementById('votar-website').value,
        source,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      errorEl.textContent = body.error || 'No se pudo enviar tu voto. Inténtalo de nuevo.';
      errorEl.hidden = false;
      return;
    }
    form.hidden = true;
    if (body.testConfirmPath) {
      showStatus('Prueba: confirma tu voto', 'El correo todavía no está conectado, así que aquí está el enlace que llegaría por correo.', { href: body.testConfirmPath, label: 'Confirmar mi voto' });
    } else {
      showStatus('Falta un paso: revisa tu correo', `Enviamos un enlace a ${email}. Ábrelo para que tu voto cuente. Si no lo ves en unos minutos, busca en spam.`);
    }
    window.scrollTo({ top: 0 });
  } catch {
    errorEl.textContent = 'No se pudo enviar tu voto. Revisa tu conexión e inténtalo de nuevo.';
    errorEl.hidden = false;
  } finally {
    submitBtn.disabled = false;
  }
});

fetch('/api/premios')
  .then((res) => (res.ok ? res.json() : Promise.reject()))
  .then(render)
  .catch(() => showStatus('No se pudo cargar la votación', 'Revisa tu conexión y recarga la página.'));
