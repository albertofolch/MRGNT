const express = require('express');
const crypto = require('crypto');
const admin = require('firebase-admin');
const { requireAdmin } = require('../auth');
const { PREMIOS_CATEGORIES, PREMIOS_VOTING } = require('../constants');
const { collection, sha256, parseEmail, mailboxKey, parseSource, saveSignup } = require('../lib/premiosStore');
const { isMailConfigured, sendVoteConfirmation, sendAlreadyVoted } = require('../lib/premiosMail');

const router = express.Router();

const DAY_MS = 24 * 60 * 60 * 1000;
// Gmail stops an account from sending for up to 24 h past 2,000 messages a day, and the
// account is shared with a person's normal mail, so stay well below it.
const MAX_EMAILS_PER_DAY = 1500;
const MAX_EMAILS_PER_ADDRESS = 5;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
// Fixed on purpose: a link built from the Host header could be pointed at another site.
const SITE_URL = 'https://www.mrgnt.mx';
const DEV_SITE_URL = 'https://mrgnt-webpage-dev.web.app';

// Errors whose message is meant for the visitor.
class VoteError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function handle(fn) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof VoteError) return res.status(err.status).json({ error: err.message });
      console.error('Error en la votación:', err);
      res.status(500).json({ error: 'Algo falló. Inténtalo de nuevo.' });
    }
  };
}

// The dev site can always vote, so the flow can be tested before the real dates.
function requireOpen(req) {
  if (req.isDevSite) return;
  const now = Date.now();
  if (now < Date.parse(PREMIOS_VOTING.opensAt)) throw new VoteError('La votación todavía no abre', 403);
  if (now >= Date.parse(PREMIOS_VOTING.closesAt)) throw new VoteError('La votación ya cerró', 403);
}

async function fetchNominees() {
  const snap = await admin.firestore().collection('premios_nominees').get();
  return new Map(snap.docs.map((doc) => [doc.id, doc.data()]));
}

// Returns { [categoryId]: nomineeId } with only the categories the person chose.
function parseChoices(input, nominees) {
  if (!input || typeof input !== 'object') throw new VoteError('Elige al menos un nominado');
  const choices = {};
  PREMIOS_CATEGORIES.forEach(({ id }) => {
    const nomineeId = Object.hasOwn(input, id) ? input[id] : null;
    if (!nomineeId) return;
    const nominee = nominees.get(nomineeId);
    if (!nominee || nominee.published !== true || nominee.category !== id) {
      throw new VoteError('Uno de los nominados ya no está disponible. Recarga la página y vuelve a elegir.');
    }
    choices[id] = nomineeId;
  });
  if (!Object.keys(choices).length) throw new VoteError('Elige al menos un nominado');
  return choices;
}

// Counts one email against the address and the day, or throws when either is used up.
async function reserveEmail(req, key) {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const addressRef = collection(req, 'mail_limits').doc(key);
  const dayRef = collection(req, 'mail_limits').doc(`dia-${day}`);
  await admin.firestore().runTransaction(async (tx) => {
    const [addressSnap, daySnap] = await Promise.all([tx.get(addressRef), tx.get(dayRef)]);
    const sent = (addressSnap.exists ? addressSnap.data().sent : []).filter((t) => t > now - DAY_MS);
    if (sent.length >= MAX_EMAILS_PER_ADDRESS) {
      throw new VoteError('Ya enviamos varios enlaces a este correo. Revisa tu bandeja y el spam, o inténtalo mañana.', 429);
    }
    if ((daySnap.exists ? daySnap.data().count : 0) >= MAX_EMAILS_PER_DAY) {
      throw new VoteError('Hoy ya enviamos todos los correos de confirmación posibles. Por favor vuelve a votar mañana.', 429);
    }
    tx.set(addressRef, { sent: [...sent, now] });
    tx.set(dayRef, { count: admin.firestore.FieldValue.increment(1) }, { merge: true });
  });
}

// Public: stores the ballot as pending and emails the confirmation link. The answer never
// says whether the address had already voted; that is only told by email to its owner.
router.post('/', handle(async (req, res) => {
  const body = req.body || {};
  // Honeypot field: real users never fill this hidden input, bots often do.
  if (body.website) throw new VoteError('Solicitud inválida');
  requireOpen(req);
  const canMail = isMailConfigured();
  if (!canMail && !req.isDevSite) throw new VoteError('La votación no está disponible por el momento. Inténtalo más tarde.', 503);

  const email = parseEmail(body.email);
  if (!email) throw new VoteError('Escribe un correo válido');
  const nominees = await fetchNominees();
  const choices = parseChoices(body.choices, nominees);
  const key = mailboxKey(email);
  const voted = (await collection(req, 'votes').doc(key).get()).exists;
  if (canMail) await reserveEmail(req, key);

  if (voted && canMail) {
    await sendAlreadyVoted({ to: email });
    return res.status(202).json({});
  }

  // Only the token's hash is stored, so reading the database isn't enough to confirm votes.
  const token = crypto.randomBytes(32).toString('base64url');
  const ref = collection(req, 'vote_requests').doc(sha256(token));
  await ref.set({
    key,
    email,
    choices,
    newsletter: body.newsletter === true,
    source: parseSource(body.source),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  // After # so the token never reaches server logs or other sites.
  const confirmPath = `/confirmar-voto.html#${token}`;
  // Dev site without email set up: hand the link back so the flow can still be tested.
  if (!canMail) return res.status(202).json({ testConfirmPath: confirmPath });

  try {
    await sendVoteConfirmation({
      to: email,
      confirmUrl: `${req.isDevSite ? DEV_SITE_URL : SITE_URL}${confirmPath}`,
      choices: PREMIOS_CATEGORIES.filter((c) => choices[c.id]).map((c) => ({
        category: c.title,
        nominee: nominees.get(choices[c.id]).name,
      })),
    });
  } catch (err) {
    console.error('Error al enviar la confirmación de voto:', err);
    await ref.delete();
    throw new VoteError('No pudimos enviarte el correo de confirmación. Inténtalo de nuevo en unos minutos.', 502);
  }
  res.status(202).json({});
}));

// Public: the confirmation page posts the token here. The first confirmed vote of each
// mailbox wins; opening the same link again is fine.
router.post('/confirm', handle(async (req, res) => {
  const token = req.body && req.body.token;
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) throw new VoteError('El enlace no es válido', 404);
  const requestId = sha256(token);
  const requestRef = collection(req, 'vote_requests').doc(requestId);

  const result = await admin.firestore().runTransaction(async (tx) => {
    const requestSnap = await tx.get(requestRef);
    if (!requestSnap.exists) throw new VoteError('El enlace no es válido', 404);
    const pending = requestSnap.data();
    const voteRef = collection(req, 'votes').doc(pending.key);
    const voteSnap = await tx.get(voteRef);
    if (voteSnap.exists) {
      return { status: voteSnap.data().requestId === requestId ? 'confirmed' : 'already_voted', pending: null };
    }
    requireOpen(req);
    tx.set(voteRef, {
      email: pending.email,
      choices: pending.choices,
      source: pending.source,
      requestId,
      annulled: false,
      requestedAt: pending.createdAt,
      confirmedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return { status: 'confirmed', pending };
  });

  if (result.pending && result.pending.newsletter) {
    const { email, source } = result.pending;
    // The vote is already counted, so a failure here must not look like a failed vote.
    await saveSignup(req, { email, newsletter: true, source, verified: true })
      .catch((err) => console.error('Error al guardar el newsletter de un voto:', err));
  }
  res.json({ status: result.status });
}));

// Admin: every confirmed vote plus the count per nominee, leaving out annulled votes.
router.get('/', requireAdmin, handle(async (req, res) => {
  const [snap, nominees] = await Promise.all([
    collection(req, 'votes').orderBy('confirmedAt', 'desc').get(),
    fetchNominees(),
  ]);
  const votes = snap.docs.map((doc) => {
    const d = doc.data();
    return {
      id: doc.id,
      email: d.email,
      source: d.source,
      annulled: d.annulled === true,
      confirmedAt: d.confirmedAt.toDate().toISOString(),
      choices: Object.fromEntries(Object.entries(d.choices).map(([category, id]) => [
        category,
        nominees.has(id) ? nominees.get(id).name : 'Nominado eliminado',
      ])),
    };
  });

  const results = PREMIOS_CATEGORIES.map((category) => {
    const counts = new Map();
    nominees.forEach((n, id) => {
      if (n.category === category.id && n.published === true) counts.set(id, 0);
    });
    snap.docs.forEach((doc) => {
      const d = doc.data();
      const id = d.choices[category.id];
      if (id && d.annulled !== true) counts.set(id, (counts.get(id) || 0) + 1);
    });
    return {
      id: category.id,
      nominees: [...counts]
        .map(([id, count]) => ({ name: nominees.has(id) ? nominees.get(id).name : 'Nominado eliminado', votes: count }))
        .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name, 'es')),
    };
  });
  res.json({ votes, results });
}));

router.put('/:id', requireAdmin, handle(async (req, res) => {
  const ref = collection(req, 'votes').doc(req.params.id);
  if (!(await ref.get()).exists) throw new VoteError('No encontrado', 404);
  await ref.update({ annulled: (req.body || {}).annulled === true });
  res.status(204).end();
}));

module.exports = router;
