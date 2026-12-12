// MRGNT site analytics (Google Analytics 4).
// Loaded on every public page by nav.js. Does nothing until GA_MEASUREMENT_ID is set.
// Not loaded on localhost, in browsers signed in to the admin panel (mrgnt_staff),
// or when the visitor has Do Not Track / Global Privacy Control on.
(function () {
  var GA_MEASUREMENT_ID = ''; // e.g. 'G-ABC123XYZ' from GA4 > Admin > Data streams

  var host = location.hostname;
  var isLocal = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost');
  var isStaff = false;
  try { isStaff = !!localStorage.getItem('mrgnt_staff'); } catch (e) {}
  var optedOut = navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true;
  if (!GA_MEASUREMENT_ID || isLocal || isStaff || optedOut) {
    window.mrgntTrack = function () {};
    return;
  }

  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_MEASUREMENT_ID);
  document.head.appendChild(s);

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', GA_MEASUREMENT_ID, { page_title: document.title });

  // Small helper so page scripts can send their own events: mrgntTrack('event_name', {...})
  window.mrgntTrack = function (name, params) { gtag('event', name, params || {}); };

  // Classify outbound clicks. Passline clicks are the key conversion ("ticket_click").
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a) return;
    var url;
    try { url = new URL(a.href, location.href); } catch (e) { return; }
    if (url.host === location.host) return;
    var page = document.body && document.body.dataset ? document.body.dataset.page || '' : '';
    var base = { link_url: url.origin + url.pathname, link_text: (a.textContent || '').trim().slice(0, 80), page_section: page };
    if (/passline\./i.test(url.host)) {
      base.event_slug = url.pathname.split('/').filter(Boolean).pop() || '';
      gtag('event', 'ticket_click', base);
    } else if (/instagram\.com$/i.test(url.host)) {
      gtag('event', 'instagram_click', base);
    } else if (/spotify\.com$/i.test(url.host)) {
      gtag('event', 'spotify_click', base);
    } else if (/(wa\.me|whatsapp\.com)$/i.test(url.host)) {
      gtag('event', 'whatsapp_click', base);
    }
  }, true);
})();
