// The page a shared song link opens (https://zachcorbs.github.io/listen/#<preview id>).
// The preview id is after the #, so the website's host never receives it. This page only builds the
// "Open in Unheard" link from it (unheard://listen/<id>); it never looks the song up, stores, logs or
// sends the id anywhere. The id itself says nothing about the artist: it is the anonymous preview id
// Discover already uses.
(function (root) {
  'use strict';

  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  // The app link for a page address's hash, or null when the hash isn't a song.
  function appLink(hash) {
    var id = (hash || '').replace(/^#/, '').trim();
    return UUID.test(id) ? 'unheard://listen/' + id.toLowerCase() : null;
  }

  root.UNHEARD_APP_LINK = appLink;
  if (typeof document === 'undefined') return;

  var link = appLink(location.hash);
  document.documentElement.setAttribute('data-state', link ? 'song' : 'unknown');
  if (!link) return;
  document.addEventListener('DOMContentLoaded', function () {
    var open = document.getElementById('open-app');
    if (open) open.setAttribute('href', link);
  });
})(typeof window !== 'undefined' ? window : globalThis);
