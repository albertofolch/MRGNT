const crypto = require('crypto');
const admin = require('firebase-admin');

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

// The dev and production sites share one Firestore database. Everything visitors send
// (votes, sign-ups, email counters) goes to separate collections on the dev site, so
// testing there never touches real votes. Nominees are shared, like the rest of the content.
function collection(req, name) {
  return admin.firestore().collection(`${req.isDevSite ? 'dev_' : ''}premios_${name}`);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

// Returns the lowercased email, or null when it isn't valid.
function parseEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

// Identifies the mailbox behind an address: «+etiqueta» suffixes, and dots in Gmail, all
// deliver to the same person, so they share a single vote.
function mailboxKey(email) {
  const at = email.lastIndexOf('@');
  let local = email.slice(0, at).split('+')[0] || email.slice(0, at);
  let domain = email.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return sha256(`${local}@${domain}`);
}

function parseSource(value) {
  const source = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return source.replace(/[^a-z0-9_.-]/g, '').slice(0, 60) || 'directo';
}

// One document per email. Signing up again can add the newsletter but never removes it,
// and the first source is kept. `verified` means the person opened a link we emailed them.
async function saveSignup(req, { email, newsletter, source, verified = false }) {
  const now = admin.firestore.FieldValue.serverTimestamp();
  const ref = collection(req, 'signups').doc(sha256(email));
  await admin.firestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      tx.set(ref, { email, newsletter, source, verified, createdAt: now, ...(newsletter ? { newsletterAt: now } : {}) });
      return;
    }
    const changes = {};
    if (newsletter && !snap.data().newsletter) Object.assign(changes, { newsletter: true, newsletterAt: now });
    if (verified && !snap.data().verified) changes.verified = true;
    if (Object.keys(changes).length) tx.update(ref, changes);
  });
}

module.exports = { collection, sha256, parseEmail, mailboxKey, parseSource, saveSignup };
