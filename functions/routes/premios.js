const express = require('express');
const crypto = require('crypto');
const admin = require('firebase-admin');
const { requireAdmin, resolveRole, decodeToken } = require('../auth');
const { PREMIOS_CATEGORIES, PREMIOS_MAX_PER_CATEGORY, PREMIOS_MAX_PER_NOMINEE } = require('../constants');
const { saveEventImage } = require('../lib/images');
const { slugify } = require('../lib/slugify');
const { setPublicCache } = require('../lib/cache');
const { deleteMediaFile } = require('../storage');

const router = express.Router();

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

const nominees = () => admin.firestore().collection('premios_nominees');
const signups = () => admin.firestore().collection('premios_signups');

// Errors whose message is meant for the admin, as opposed to a Firestore failure.
class RuleError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function toClient(doc, { withStatus }) {
  const d = doc.data();
  return {
    id: doc.id,
    category: d.category,
    name: d.name,
    work: d.work || null,
    link: d.link || null,
    image: d.image || null,
    ...(withStatus ? { published: d.published === true } : {}),
  };
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// Returns the normalized fields, or throws a RuleError.
function parseNominee(body) {
  const name = text(body.name);
  const work = text(body.work);
  const link = text(body.link);
  if (!name) throw new RuleError('El nombre es requerido');
  if (name.length > 120 || work.length > 200) throw new RuleError('El nombre o la obra son demasiado largos');
  if (!PREMIOS_CATEGORIES.some((c) => c.id === body.category)) throw new RuleError('Categoría inválida');
  if (link) {
    let protocol = null;
    try {
      ({ protocol } = new URL(link));
    } catch {
      // handled below
    }
    if (protocol !== 'https:' && protocol !== 'http:') throw new RuleError('El enlace debe empezar con https://');
  }
  return { category: body.category, name, work: work || null, link: link || null, published: body.published === true };
}

// Same person regardless of accents, capitals or punctuation. slugify drops non-Latin
// characters entirely, so fall back to the plain name when nothing is left.
function nameKey(name) {
  return slugify(name) || name.toLowerCase();
}

// Drafts count too, so the limits can't be exceeded later by publishing.
function checkLimits(docs, data, ownId) {
  const others = docs.filter((d) => d.id !== ownId).map((d) => d.data());
  if (others.filter((d) => d.category === data.category).length >= PREMIOS_MAX_PER_CATEGORY) {
    throw new RuleError(`Esta categoría ya tiene ${PREMIOS_MAX_PER_CATEGORY} nominados`);
  }
  const key = nameKey(data.name);
  if (others.filter((d) => nameKey(d.name) === key).length >= PREMIOS_MAX_PER_NOMINEE) {
    throw new RuleError(`${data.name} ya tiene ${PREMIOS_MAX_PER_NOMINEE} nominaciones`);
  }
}

// Creates the nominee, or updates it when `id` is given.
async function saveNominee(req, res, id) {
  const body = req.body || {};
  let uploaded = null;
  try {
    const data = parseNominee(body);
    if (body.image_data) {
      try {
        uploaded = await saveEventImage(body.image_data, 'premios');
      } catch (err) {
        throw new RuleError(err.message);
      }
      data.image = uploaded.url;
      data.image_path = uploaded.path;
    } else if (body.remove_image === true) {
      data.image = null;
      data.image_path = null;
    }

    const ref = id ? nominees().doc(id) : nominees().doc();
    const oldPath = await admin.firestore().runTransaction(async (tx) => {
      const { docs } = await tx.get(nominees());
      const current = docs.find((d) => d.id === ref.id);
      if (id && !current) throw new RuleError('No encontrado', 404);
      checkLimits(docs, data, ref.id);
      if (current) tx.update(ref, data);
      else tx.set(ref, { ...data, createdAt: admin.firestore.FieldValue.serverTimestamp() });
      return current ? current.data().image_path : null;
    });

    if (oldPath && data.image_path !== undefined) await deleteMediaFile(oldPath);
    res.status(id ? 200 : 201).json(toClient(await ref.get(), { withStatus: true }));
  } catch (err) {
    if (uploaded) await deleteMediaFile(uploaded.path);
    if (err instanceof RuleError) return res.status(err.status).json({ error: err.message });
    console.error('Error al guardar nominado:', err);
    res.status(500).json({ error: 'Error al guardar el nominado' });
  }
}

router.get('/', async (req, res) => {
  try {
    const decoded = await decodeToken(req);
    const isAdmin = Boolean(decoded) && resolveRole(decoded) === 'admin';
    const query = isAdmin ? nominees() : nominees().where('published', '==', true);
    const snap = await query.get();
    setPublicCache(req, res);
    res.json({
      categories: PREMIOS_CATEGORIES,
      nominees: snap.docs.map((doc) => toClient(doc, { withStatus: isAdmin })),
    });
  } catch {
    res.status(500).json({ error: 'Error al obtener los premios' });
  }
});

router.post('/nominees', requireAdmin, (req, res) => saveNominee(req, res, null));
router.put('/nominees/:id', requireAdmin, (req, res) => saveNominee(req, res, req.params.id));

router.delete('/nominees/:id', requireAdmin, async (req, res) => {
  try {
    const ref = nominees().doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'No encontrado' });
    await ref.delete();
    await deleteMediaFile(snap.data().image_path);
    res.status(204).end();
  } catch {
    res.status(500).json({ error: 'Error al eliminar el nominado' });
  }
});

// Public: "avísame cuando abra la votación". One document per email (its hash is the id);
// the answer is the same for new and repeated emails so it doesn't reveal who signed up.
router.post('/signups', async (req, res) => {
  const body = req.body || {};
  // Honeypot field: real users never fill this hidden input, bots often do.
  if (body.website) return res.status(400).json({ error: 'Solicitud inválida' });

  const email = text(body.email).toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) return res.status(400).json({ error: 'Escribe un correo válido' });
  const newsletter = body.newsletter === true;
  const source = text(body.source).toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 60) || 'directo';

  const now = admin.firestore.FieldValue.serverTimestamp();
  const ref = signups().doc(crypto.createHash('sha256').update(email).digest('hex'));
  try {
    await admin.firestore().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        tx.set(ref, { email, newsletter, source, createdAt: now, ...(newsletter ? { newsletterAt: now } : {}) });
      } else if (newsletter && !snap.data().newsletter) {
        // Signing up again can add the newsletter but never removes it; the first source is kept.
        tx.update(ref, { newsletter: true, newsletterAt: now });
      }
    });
    res.status(204).end();
  } catch {
    res.status(500).json({ error: 'No se pudo guardar tu correo. Inténtalo de nuevo.' });
  }
});

router.get('/signups', requireAdmin, async (req, res) => {
  try {
    const snap = await signups().orderBy('createdAt', 'desc').get();
    res.set('Cache-Control', 'private, no-store');
    res.json(snap.docs.map((doc) => {
      const d = doc.data();
      return {
        email: d.email,
        newsletter: d.newsletter === true,
        source: d.source,
        createdAt: d.createdAt ? d.createdAt.toDate().toISOString() : null,
      };
    }));
  } catch {
    res.status(500).json({ error: 'Error al obtener los registros' });
  }
});

module.exports = router;
