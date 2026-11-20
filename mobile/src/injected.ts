/**
 * JavaScript injected into the site.
 */

/** Internal message type the history patch posts (not part of the bridge contract). */
export const NAV_MESSAGE = "__kaguNav";

/**
 * Runs before the page's own scripts. The site is a Next.js SPA, so client-side
 * route changes don't always reach onNavigationStateChange; this reports every
 * pushState / replaceState / popstate / hashchange so the app always knows the
 * current path (for push suppression and screen-capture protection).
 */
export const HISTORY_PATCH = `
(function () {
  if (window.__kaguNavPatched) return;
  window.__kaguNavPatched = true;
  var last = "";
  function report() {
    var href = location.href;
    if (href === last || !window.ReactNativeWebView) return;
    last = href;
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: "${NAV_MESSAGE}", url: href }));
  }
  ["pushState", "replaceState"].forEach(function (name) {
    var orig = history[name];
    history[name] = function () {
      var r = orig.apply(this, arguments);
      setTimeout(report, 0);
      return r;
    };
  });
  window.addEventListener("popstate", report);
  window.addEventListener("hashchange", report);
  document.addEventListener("DOMContentLoaded", report);
})();
true;
`;

/** Navigate the page (full load) to an absolute URL. */
export function navigateScript(url: string): string {
  return `window.location.assign(${JSON.stringify(url)});true;`;
}

/**
 * Open the command palette. Sent a few times because, right after a page load,
 * React may not have hydrated and attached its listener yet. Opening is
 * idempotent (the palette's handler sets open = true), so repeats are harmless.
 */
export const OPEN_PALETTE = `
(function () {
  function open() { window.dispatchEvent(new Event("open-command-palette")); }
  [150, 800, 2000].forEach(function (ms) { setTimeout(open, ms); });
})();
true;
`;
