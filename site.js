// Small page behaviours: text arriving as it scrolls into view, the header backdrop, and the shuffle button.
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('js');

  var items = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        // A small stagger between items that arrive together.
        var siblings = Array.prototype.indexOf.call(e.target.parentNode.children, e.target);
        e.target.style.transitionDelay = Math.min(siblings, 5) * 70 + 'ms';
        e.target.classList.add('in');
        seen.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    items.forEach(function (el) { seen.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add('in'); });
  }

  function onScroll() { root.classList.toggle('scrolled', window.scrollY > 24); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  var shuffle = document.getElementById('shuffle');
  if (shuffle) {
    if (!window.UNHEARD_SHUFFLE) shuffle.hidden = true;
    shuffle.addEventListener('click', function () { if (window.UNHEARD_SHUFFLE) window.UNHEARD_SHUFFLE(); });
  }
})();
