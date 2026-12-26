/**
 * Preview URL bridge (child side).
 *
 * The Angular CMS shows this website inside an <iframe> on its Home screen and
 * prints the previewed URL in the top navigator. Because the CMS runs on a
 * different origin (dev: http://localhost:4200 vs http://localhost:3000) it
 * cannot read `iframe.contentWindow.location`, so this script reports the
 * current page URL to the embedding page with `postMessage`:
 *
 *   { type: 'mirrel9:preview-url', url: location.href }
 *
 * Sent once the page is ready and after every navigation (history
 * pushState/replaceState, popstate, hashchange). The CMS may also ask for the
 * URL with `{ type: 'mirrel9:preview-url-request' }`; the answer is sent back
 * to the origin that asked (`event.origin`).
 *
 * When the website is opened directly (not inside an iframe) the script does
 * nothing. Loaded by `themes/view/partials/head.ejs` for every view.
 */
(function () {
  'use strict';

  var MESSAGE_TYPE = 'mirrel9:preview-url';
  var REQUEST_TYPE = 'mirrel9:preview-url-request';

  // Not embedded: there is no parent page to inform.
  if (window.parent === window) return;

  /**
   * Tell the embedding page which URL is open. `targetOrigin` defaults to `'*'`
   * because the parent origin is unknown here; the CMS validates `event.origin`
   * and `event.source` before using the value.
   */
  function reportUrl(targetOrigin) {
    try {
      window.parent.postMessage(
        { type: MESSAGE_TYPE, url: window.location.href },
        targetOrigin || '*'
      );
    } catch (error) {
      // A blocked parent frame must never break the website.
    }
  }

  function reportCurrentUrl() {
    reportUrl('*');
  }

  // The CMS asks again after the iframe `load` event, as a fallback for a first
  // report that happened before its listener was ready.
  window.addEventListener('message', function (event) {
    if (!event.data || event.data.type !== REQUEST_TYPE) return;
    reportUrl(event.origin || '*');
  });

  // Single-page navigations: patch the history API and follow history events.
  ['pushState', 'replaceState'].forEach(function (method) {
    var original = window.history[method];
    if (typeof original !== 'function') return;

    window.history[method] = function () {
      var result = original.apply(this, arguments);
      reportCurrentUrl();
      return result;
    };
  });

  window.addEventListener('popstate', reportCurrentUrl);
  window.addEventListener('hashchange', reportCurrentUrl);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', reportCurrentUrl);
  } else {
    reportCurrentUrl();
  }
})();
