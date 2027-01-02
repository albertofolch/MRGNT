const nodemailer = require('nodemailer');
const { escapeHtml } = require('./html');

const FROM = 'Premios MRGNT <premios@mrgnt.mx>';

// GMAIL_USER / GMAIL_APP_PASSWORD are Firebase secrets, bound in index.js.
function isMailConfigured() {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

let transport = null;
function send(message) {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: process.env.GMAIL_USER.trim(), pass: process.env.GMAIL_APP_PASSWORD.replace(/\s/g, '') },
    });
  }
  return transport.sendMail({ from: FROM, ...message });
}

function layout(paragraphs) {
  return `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#181c22;max-width:560px">${paragraphs.join('')}</div>`;
}

// `choices` is a list of { category, nominee } display names.
function sendVoteConfirmation({ to, confirmUrl, choices }) {
  const list = choices.map((c) => `<li>${escapeHtml(c.category)}: <strong>${escapeHtml(c.nominee)}</strong></li>`).join('');
  return send({
    to,
    subject: 'Confirma tu voto en los Premios MRGNT 2026',
    text: [
      'Falta un paso: abre este enlace para que tu voto cuente.',
      confirmUrl,
      `Tu voto:\n${choices.map((c) => `- ${c.category}: ${c.nominee}`).join('\n')}`,
      'El enlace funciona hasta que cierre la votación. Una vez confirmado, el voto no se puede cambiar.',
      'Si no votaste tú, ignora este correo y no se contará nada.',
    ].join('\n\n'),
    html: layout([
      '<p>Falta un paso: confirma tu correo para que tu voto cuente.</p>',
      `<p><a href="${escapeHtml(confirmUrl)}" style="display:inline-block;background:#181c22;color:#ffdf70;padding:14px 24px;font-weight:bold;text-decoration:none">CONFIRMAR MI VOTO</a></p>`,
      `<p>Tu voto:</p><ul>${list}</ul>`,
      '<p>El enlace funciona hasta que cierre la votación. Una vez confirmado, el voto no se puede cambiar.</p>',
      '<p>Si no votaste tú, ignora este correo y no se contará nada.</p>',
    ]),
  });
}

function sendAlreadyVoted({ to }) {
  const lines = [
    'Recibimos otro voto con este correo, pero ya habías confirmado uno. Se cuenta un solo voto por correo, así que el primero sigue siendo el válido.',
    'Si no fuiste tú, no tienes que hacer nada.',
  ];
  return send({
    to,
    subject: 'Ya votaste en los Premios MRGNT 2026',
    text: lines.join('\n\n'),
    html: layout(lines.map((l) => `<p>${l}</p>`)),
  });
}

module.exports = { isMailConfigured, sendVoteConfirmation, sendAlreadyVoted };
