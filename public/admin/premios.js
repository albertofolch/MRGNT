import { apiFetch, requireAdminSession, renderAdminNav } from '/admin/admin-common.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PER_CATEGORY = 5;

const $ = (id) => document.getElementById(id);
const form = $('nominee-form');
const errorEl = $('nominee-error');
const categorySelect = $('nominee-category');
const listEl = $('nominees-list');

let categories = [];
let nominees = [];
let signups = [];
let votes = [];
let editingId = null;

function el(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content) node.textContent = content;
  return node;
}

function showError(message) {
  errorEl.textContent = message;
  errorEl.hidden = false;
  errorEl.scrollIntoView({ block: 'center' });
}

function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.readAsDataURL(file);
  });
}

// Keeps the category selected, since nominees are usually loaded one category at a time.
function resetForm() {
  const category = categorySelect.value;
  editingId = null;
  form.reset();
  categorySelect.value = category;
  errorEl.hidden = true;
  $('nominee-image-current').hidden = true;
  $('nominee-cancel').hidden = true;
  $('form-heading').textContent = 'NUEVO NOMINADO';
}

function startEdit(nominee) {
  resetForm();
  editingId = nominee.id;
  categorySelect.value = nominee.category;
  $('nominee-name').value = nominee.name;
  $('nominee-work').value = nominee.work || '';
  $('nominee-link').value = nominee.link || '';
  $('nominee-published').checked = nominee.published;
  if (nominee.image) {
    $('nominee-image-preview').src = nominee.image;
    $('nominee-image-current').hidden = false;
  }
  $('nominee-cancel').hidden = false;
  $('form-heading').textContent = 'EDITAR NOMINADO';
  window.scrollTo({ top: 0 });
}

// The link opens the ballot at the nominee's category; `ref` records who brought the vote.
async function copyShareLink(nominee, button) {
  const ref = nominee.name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const url = `${window.location.origin}/votar.html?nominado=${nominee.id}${ref ? `&ref=${ref}` : ''}`;
  try {
    await navigator.clipboard.writeText(url);
    button.textContent = 'Copiado';
    setTimeout(() => { button.textContent = 'Copiar enlace'; }, 2000);
  } catch {
    prompt('Copia el enlace:', url);
  }
}

function nomineeRow(nominee) {
  const row = el('div', 'admin-row');
  if (nominee.image) {
    const img = el('img', 'admin-row-thumb');
    img.src = nominee.image;
    img.alt = '';
    row.appendChild(img);
  }
  const main = el('div', 'admin-row-main');
  const title = el('div', 'admin-row-title', nominee.name);
  title.appendChild(el(
    'span',
    `admin-status-badge ${nominee.published ? 'admin-status-published' : 'admin-status-draft'}`,
    nominee.published ? 'Publicado' : 'Borrador',
  ));
  main.appendChild(title);
  if (nominee.work) main.appendChild(el('div', 'admin-row-sub', nominee.work));
  row.appendChild(main);

  const actions = el('div', 'admin-row-actions');
  if (nominee.published) {
    const share = el('button', '', 'Copiar enlace');
    share.type = 'button';
    share.title = 'Enlace para que invite a votar';
    share.addEventListener('click', () => copyShareLink(nominee, share));
    actions.appendChild(share);
  }
  const edit = el('button', '', 'Editar');
  edit.type = 'button';
  edit.addEventListener('click', () => startEdit(nominee));
  const remove = el('button', 'admin-delete', 'Eliminar');
  remove.type = 'button';
  remove.addEventListener('click', () => removeNominee(nominee));
  actions.append(edit, remove);
  row.appendChild(actions);
  return row;
}

function renderNominees() {
  listEl.replaceChildren(...categories.map((category) => {
    const own = nominees.filter((n) => n.category === category.id).sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const section = el('section', 'admin-premios-category');
    section.appendChild(el('h3', '', `${category.number} · ${category.title} (${own.length}/${MAX_PER_CATEGORY})`));
    const list = el('div', 'admin-list');
    list.append(...own.map(nomineeRow));
    section.appendChild(list);
    return section;
  }));
}

function renderCategoryOptions() {
  const groups = [...new Set(categories.map((c) => c.group))];
  categorySelect.replaceChildren(...groups.map((group) => {
    const optgroup = document.createElement('optgroup');
    optgroup.label = group;
    categories.filter((c) => c.group === group).forEach((c) => optgroup.appendChild(new Option(`${c.number} · ${c.title}`, c.id)));
    return optgroup;
  }));
}

async function loadNominees() {
  const res = await apiFetch('/api/premios');
  if (!res.ok) throw new Error('No se pudieron cargar los nominados');
  const data = await res.json();
  if (!categories.length) {
    categories = data.categories;
    renderCategoryOptions();
  }
  nominees = data.nominees;
  renderNominees();
}

async function removeNominee(nominee) {
  if (!confirm(`¿Eliminar la nominación de "${nominee.name}"?`)) return;
  const res = await apiFetch(`/api/premios/nominees/${nominee.id}`, { method: 'DELETE' });
  if (!res.ok) {
    alert('No se pudo eliminar el nominado');
    return;
  }
  if (editingId === nominee.id) resetForm();
  await loadNominees();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorEl.hidden = true;
  const file = $('nominee-image').files[0];
  if (file && file.size > MAX_IMAGE_BYTES) {
    showError('La imagen no debe pesar más de 5 MB');
    return;
  }

  const submitBtn = $('nominee-submit');
  submitBtn.disabled = true;
  try {
    const payload = {
      category: categorySelect.value,
      name: $('nominee-name').value,
      work: $('nominee-work').value,
      link: $('nominee-link').value,
      published: $('nominee-published').checked,
      remove_image: $('nominee-image-remove').checked,
    };
    if (file) payload.image_data = await readImageAsDataUrl(file);
    const res = await apiFetch(editingId ? `/api/premios/nominees/${editingId}` : '/api/premios/nominees', {
      method: editingId ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      showError(body.error || 'No se pudo guardar el nominado');
      return;
    }
    resetForm();
    await loadNominees();
  } catch (err) {
    showError(err.message || 'No se pudo guardar el nominado');
  } finally {
    submitBtn.disabled = false;
  }
});

$('nominee-cancel').addEventListener('click', resetForm);

async function loadSignups() {
  const res = await apiFetch('/api/premios/signups');
  if (!res.ok) throw new Error('No se pudieron cargar los correos');
  signups = await res.json();
  const withNewsletter = signups.filter((s) => s.newsletter).length;
  $('signups-summary').textContent = `${signups.length} correos · ${withNewsletter} aceptaron el newsletter`;

  const bySource = new Map();
  signups.forEach((s) => bySource.set(s.source, (bySource.get(s.source) || 0) + 1));
  $('signups-sources').textContent = bySource.size
    ? `Por canal: ${[...bySource].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name} ${n}`).join(' · ')}`
    : '';
  $('signups-download').disabled = !signups.length;
}

// Quotes every cell, and defuses values a spreadsheet would run as a formula.
function csvCell(value) {
  const str = String(value ?? '');
  return `"${(/^[=+\-@]/.test(str) ? `'${str}` : str).replace(/"/g, '""')}"`;
}

function downloadCsv(filename, rows) {
  const csv = `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('signups-download').addEventListener('click', () => downloadCsv('premios-2026-correos.csv', [
  ['correo', 'newsletter', 'verificado', 'canal', 'fecha'],
  ...signups.map((s) => [s.email, s.newsletter ? 'sí' : 'no', s.verified ? 'sí' : 'no', s.source, s.createdAt]),
]));

async function loadVotes() {
  const res = await apiFetch('/api/premios/votes');
  if (!res.ok) throw new Error('No se pudieron cargar los votos');
  const data = await res.json();
  votes = data.votes;
  const annulled = votes.filter((v) => v.annulled).length;
  $('votes-summary').textContent = `${votes.length - annulled} votos confirmados · ${annulled} anulados`;
  $('votes-download').disabled = !votes.length;

  $('votes-results').replaceChildren(...data.results.filter((r) => r.nominees.length).map((result) => {
    const category = categories.find((c) => c.id === result.id);
    const top = result.nominees[0].votes;
    const leaders = result.nominees.filter((n) => n.votes === top).length;
    const section = el('section', 'admin-premios-category');
    section.appendChild(el('h3', '', `${category.number} · ${category.title}${top > 0 && leaders > 1 ? ' — EMPATE' : ''}`));
    const list = el('ol', 'admin-premios-results');
    list.append(...result.nominees.map((n) => {
      const item = el('li', n.votes === top && top > 0 ? 'admin-premios-leader' : '');
      item.append(el('span', '', n.name), el('span', '', String(n.votes)));
      return item;
    }));
    section.appendChild(list);
    return section;
  }));
}

$('votes-download').addEventListener('click', () => downloadCsv('premios-2026-votos.csv', [
  ['correo', 'anulado', 'canal', 'confirmado', ...categories.map((c) => c.title)],
  ...votes.map((v) => [v.email, v.annulled ? 'sí' : 'no', v.source, v.confirmedAt, ...categories.map((c) => v.choices[c.id])]),
]));

$('annul-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = $('annul-status');
  const email = $('annul-email').value.trim().toLowerCase();
  const vote = votes.find((v) => v.email === email);
  if (!vote) {
    status.textContent = 'No hay un voto confirmado con ese correo.';
    return;
  }
  const action = vote.annulled ? 'Restaurar' : 'Anular';
  if (!confirm(`¿${action} el voto de ${vote.email} (canal: ${vote.source})?`)) return;
  const res = await apiFetch(`/api/premios/votes/${vote.id}`, { method: 'PUT', body: JSON.stringify({ annulled: !vote.annulled }) });
  status.textContent = res.ok ? `Voto ${vote.annulled ? 'restaurado' : 'anulado'}.` : 'No se pudo cambiar el voto.';
  if (res.ok) await loadVotes();
});

requireAdminSession(['admin']).then(async (session) => {
  if (!session) return;
  renderAdminNav('premios', session.role);
  // Results use the category names that come with the nominees.
  loadNominees()
    .then(() => loadVotes().catch((err) => { $('votes-summary').textContent = err.message; }))
    .catch((err) => showError(err.message));
  loadSignups().catch((err) => { $('signups-summary').textContent = err.message; });
});
