// Load site analytics (see analytics.js) from the same folder as this script.
(function () {
  var me = document.currentScript;
  var s = document.createElement('script');
  s.src = me && me.src ? me.src.replace(/nav\.js(\?.*)?$/, 'analytics.js') : '/analytics.js';
  document.head.appendChild(s);
})();

document.addEventListener('DOMContentLoaded', () => {
  const toggle = document.getElementById('nav-toggle');
  const menu = document.getElementById('nav-menu');

  if (toggle && menu) {
    toggle.addEventListener('click', () => {
      const isOpen = menu.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(isOpen));
    });
    menu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        menu.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  const currentPage = document.body.dataset.page;
  if (currentPage) {
    document.querySelectorAll('.nav-link[data-page]').forEach((link) => {
      if (link.dataset.page === currentPage) link.classList.add('active');
    });
  }
});
