/**
 * Shared Progressive Web App Controller (RichVine / BursarIQ)
 * - Registers sw.js on https / localhost without errors on file://
 * - Wires [data-pwa-install] buttons using navigator.install() with beforeinstallprompt fallback
 * - Tracks online/offline status class on document.body
 */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  var p = window.location.pathname || "";
  var prefix = (p.indexOf("/admin/") !== -1 || p.indexOf("/cbt/") !== -1) ? "../" : "./";

  function isStandalone() {
    return (
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true
    );
  }

  // Register Service Worker safely in secure contexts (skip file://)
  if ("serviceWorker" in navigator && (window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register(prefix + "sw.js").catch(function () {});
    });
  }

  // Offline status indicator class
  function updateOnlineClass() {
    if (!document.body) return;
    if (navigator.onLine === false) {
      document.body.classList.add("is-offline");
    } else {
      document.body.classList.remove("is-offline");
    }
  }
  window.addEventListener("online", updateOnlineClass);
  window.addEventListener("offline", updateOnlineClass);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", updateOnlineClass);
  } else {
    updateOnlineClass();
  }

  // Web Install API (navigator.install) + beforeinstallprompt fallback
  var supportsWebInstall =
    typeof Navigator !== "undefined" && typeof Navigator.prototype.install === "function";
  var deferredInstallPrompt;

  function getInstallButtons() {
    return Array.prototype.slice.call(document.querySelectorAll("[data-pwa-install]"));
  }

  function revealButtons() {
    if (isStandalone()) return;
    getInstallButtons().forEach(function (btn) {
      btn.hidden = false;
      btn.style.display = btn.getAttribute("data-pwa-display") || "inline-flex";
    });
  }

  function hideButtons() {
    getInstallButtons().forEach(function (btn) {
      btn.hidden = true;
      btn.style.display = "none";
    });
  }

  function wireInstallButtons() {
    if (isStandalone()) {
      hideButtons();
      return;
    }

    if (supportsWebInstall || deferredInstallPrompt) {
      revealButtons();
    }

    getInstallButtons().forEach(function (btn) {
      if (btn.getAttribute("data-pwa-wired") === "true") return;
      btn.setAttribute("data-pwa-wired", "true");

      btn.addEventListener("click", async function () {
        if (btn.getAttribute("aria-disabled") === "true") return;
        btn.setAttribute("aria-disabled", "true");

        try {
          if (supportsWebInstall) {
            await navigator.install();
            hideButtons();
          } else if (deferredInstallPrompt) {
            var promptEvent = deferredInstallPrompt;
            deferredInstallPrompt = undefined;
            await promptEvent.prompt();
            var choice = await promptEvent.userChoice;
            if (choice && choice.outcome === "accepted") {
              hideButtons();
            } else if (!deferredInstallPrompt) {
              hideButtons();
            }
          }
        } catch (err) {
          if (!err || err.name !== "AbortError") {
            console.warn("[PWA] Install failed:", err);
          }
        } finally {
          btn.removeAttribute("aria-disabled");
        }
      });
    });
  }

  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (!supportsWebInstall && !isStandalone()) {
      revealButtons();
    }
  });

  window.addEventListener("appinstalled", function () {
    deferredInstallPrompt = undefined;
    hideButtons();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wireInstallButtons);
  } else {
    wireInstallButtons();
  }
})();
