const { onRequest } = require('firebase-functions/v2/https');
const { setGlobalOptions } = require('firebase-functions/v2');
const app = require('./app');
const { SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, GOOGLE_MAPS_API_KEY } = require('./secrets');

setGlobalOptions({ region: 'us-central1' });

const secrets = [SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, GOOGLE_MAPS_API_KEY];

// Email for the Premios votes. Turn on only after both secrets exist: binding a secret that
// doesn't exist makes the deploy fail. Listed by name instead of with defineSecret() for the
// same reason. Until then the live site refuses votes and the dev site shows the link on screen.
const PREMIOS_MAIL_READY = false;
if (PREMIOS_MAIL_READY) secrets.push('GMAIL_USER', 'GMAIL_APP_PASSWORD');

exports.api = onRequest({ invoker: 'public', secrets }, app);
exports.apiDev = onRequest({ invoker: 'public', secrets }, (req, res) => {
  req.isDevSite = true; // See lib/premiosStore.js.
  return app(req, res);
});
