// The "Email verified" page. Supabase sends people here after they open the link in their confirmation
// email. By the time they arrive, Supabase has already confirmed (or refused) the address; this page only
// reads the result from the address bar and says it in plain words.
//
// Supabase may add a sign-in token to the address (after the #). The website never uses it, so it is wiped
// from the address bar and history straight away and never stored, logged or sent anywhere.
(function (root) {
  'use strict';

  // 'verified', 'expired', 'failed' or 'unknown' (someone opened the page without a link).
  function verifyState(hash, search) {
    var p = new URLSearchParams((hash || '').replace(/^#/, ''));
    var q = new URLSearchParams((search || '').replace(/^\?/, ''));
    var code = (p.get('error_code') || q.get('error_code') || '').toLowerCase();
    var error = p.get('error') || q.get('error');
    if (error || code) return code === 'otp_expired' ? 'expired' : 'failed';
    if (p.get('access_token') || p.get('type') === 'signup' || q.get('code') || q.get('type') === 'signup') return 'verified';
    return 'unknown';
  }

  root.UNHEARD_VERIFY_STATE = verifyState;
  if (typeof document === 'undefined') return;

  var state = verifyState(location.hash, location.search);
  if (location.hash || location.search) {
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* old browsers: leave it */ }
  }
  document.documentElement.setAttribute('data-state', state);
  if (state !== 'verified') document.title = 'Unheard: confirm your email';
})(typeof window !== 'undefined' ? window : globalThis);
