/**
 * Shared Cross-Platform Progressive Web App Controller (RichVine / BursarIQ)
 * - Registers sw.js on https / localhost without errors on file://
 * - Wires [data-pwa-install] buttons across Desktop, Tablet, iOS, and Android:
 *   - Uses standard beforeinstallprompt where supported (Android / Desktop Chrome & Edge)
 *   - Opens a native <dialog> install guide on iOS/iPadOS Safari or browsers without beforeinstallprompt
 * - Tracks online/offline status class on document.body
 */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  var p = window.location.pathname || "";
  var prefix = (p.indexOf("/admin/") !== -1 || p.indexOf("/cbt/") !== -1) ? "../" : "./";

  function isStandalone() {
    return (
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      (window.matchMedia && window.matchMedia("(display-mode: window-controls-overlay)").matches) ||
      window.navigator.standalone === true
    );
  }

  function isIOSDevice() {
    var ua = window.navigator.userAgent || "";
    var isAppleMobile = /iPad|iPhone|iPod/.test(ua);
    var isIPadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
    return isAppleMobile || isIPadOS;
  }

  function isAndroidDevice() {
    return /Android/i.test(window.navigator.userAgent || "");
  }

  // Register Service Worker safely in secure contexts (skip file://)
  if (
    "serviceWorker" in navigator &&
    (window.location.protocol === "https:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1")
  ) {
    window.addEventListener("load", function () {
      navigator.serviceWorker
        .register(prefix + "sw.js")
        .then(function (reg) {
          if (reg && typeof reg.update === "function") {
            reg.update().catch(function () {});
          }
        })
        .catch(function () {});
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

  // Native <dialog> fallback guide for iOS/iPadOS Safari & manual desktop/tablet install
  function ensureGuideStyle() {
    if (document.getElementById("pwa-guide-dialog-styles")) return;
    var style = document.createElement("style");
    style.id = "pwa-guide-dialog-styles";
    style.textContent = [
      "#pwa-install-guide-dialog{margin:auto;width:min(460px,94vw);max-height:90dvh;border:none;border-radius:18px;padding:0;background:#fff;color:#0f172a;box-shadow:0 25px 50px -12px rgba(15,23,42,.38);overflow:hidden}",
      "#pwa-install-guide-dialog[open]{display:flex;flex-direction:column}",
      "#pwa-install-guide-dialog:modal{overscroll-behavior:contain}",
      "#pwa-install-guide-dialog::backdrop{overflow:hidden;overscroll-behavior:contain;background:rgba(15,23,42,.62);backdrop-filter:blur(4px)}",
      "#pwa-install-guide-dialog .pwa-guide-head{background:linear-gradient(135deg,#0b2b48 0%,#0284c7 100%);color:#fff;padding:16px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px}",
      "#pwa-install-guide-dialog .pwa-guide-body{padding:18px 20px;overflow-y:auto;font-size:13.5px;line-height:1.55;color:#334155;-webkit-overflow-scrolling:touch}",
      "#pwa-install-guide-dialog .pwa-guide-step{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;margin-bottom:8px}",
      "#pwa-install-guide-dialog .pwa-guide-num{width:24px;height:24px;border-radius:999px;background:#0284c7;color:#fff;font-weight:800;font-size:12px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}",
      "#pwa-install-guide-dialog .pwa-guide-foot{padding:12px 20px;border-top:1px solid #e2e8f0;display:flex;justify-content:flex-end;background:#f8fafc}"
    ].join("");
    document.head.appendChild(style);
  }

  function getOrCreateGuideDialog() {
    ensureGuideStyle();
    var existing = document.getElementById("pwa-install-guide-dialog");
    if (existing) return existing;

    var dlg = document.createElement("dialog");
    dlg.id = "pwa-install-guide-dialog";
    dlg.setAttribute("closedby", "any");
    dlg.setAttribute("aria-labelledby", "pwa-guide-title");
    dlg.innerHTML =
      '<div class="pwa-guide-head">' +
        '<div>' +
          '<h2 id="pwa-guide-title" style="margin:0;font-size:16px;font-weight:800;color:#fff">Install RichVine App</h2>' +
          '<div style="font-size:11.5px;color:#bae6fd;margin-top:2px">Desktop, Tablet, iOS &amp; Android Web App</div>' +
        '</div>' +
        '<button type="button" id="pwa-guide-close-x" aria-label="Close install instructions" style="background:rgba(255,255,255,.16);border:none;color:#fff;width:36px;height:36px;border-radius:999px;font-size:20px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center">&times;</button>' +
      '</div>' +
      '<div class="pwa-guide-body" id="pwa-guide-body"></div>' +
      '<div class="pwa-guide-foot">' +
        '<button type="button" id="pwa-guide-close-btn" autofocus style="background:#0284c7;color:#fff;border:none;padding:9px 20px;border-radius:8px;font-weight:700;font-size:13px;cursor:pointer">Got It</button>' +
      '</div>';

    document.body.appendChild(dlg);

    var closeDlg = function () {
      if (dlg.open) dlg.close();
    };
    dlg.querySelector("#pwa-guide-close-x").addEventListener("click", closeDlg);
    dlg.querySelector("#pwa-guide-close-btn").addEventListener("click", closeDlg);

    // Fallback light dismiss when dialog[closedby] is not yet supported (e.g. Safari)
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      var outside = function (e) {
        var r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      var pressedOutside = false;
      dlg.addEventListener("pointerdown", function (e) {
        pressedOutside = outside(e);
      });
      dlg.addEventListener("pointerup", function (e) {
        if (pressedOutside && outside(e)) closeDlg();
      });
    }
    return dlg;
  }

  function openInstallGuide() {
    var dlg = getOrCreateGuideDialog();
    var body = dlg.querySelector("#pwa-guide-body");
    var html = "";
    if (isIOSDevice()) {
      html =
        '<p style="margin:0 0 12px">Add <strong>RichVine College</strong> directly to your iPhone or iPad Home Screen for full-screen app launch:</p>' +
        '<div class="pwa-guide-step"><span class="pwa-guide-num">1</span><div>Open this page in <strong>Safari</strong> and tap the <strong>Share</strong> button (<span style="font-weight:800">&#x2B06;&#xFE0E;</span> box with upward arrow in the toolbar).</div></div>' +
        '<div class="pwa-guide-step"><span class="pwa-guide-num">2</span><div>Scroll down the share sheet and tap <strong>&ldquo;Add to Home Screen&rdquo;</strong>.</div></div>' +
        '<div class="pwa-guide-step"><span class="pwa-guide-num">3</span><div>Tap <strong>&ldquo;Add&rdquo;</strong> in the top-right corner to install the app icon.</div></div>';
    } else if (isAndroidDevice()) {
      html =
        '<p style="margin:0 0 12px">Install <strong>RichVine College</strong> on your Android phone or tablet:</p>' +
        '<div class="pwa-guide-step"><span class="pwa-guide-num">1</span><div>Open Chrome or Edge browser menu (<strong>&#x22EE;</strong> at the top-right).</div></div>' +
        '<div class="pwa-guide-step"><span class="pwa-guide-num">2</span><div>Tap <strong>&ldquo;Install app&rdquo;</strong> or <strong>&ldquo;Add to Home screen&rdquo;</strong> and confirm.</div></div>';
    } else {
      html =
        '<p style="margin:0 0 12px">Install <strong>RichVine College</strong> as a standalone desktop or tablet app:</p>' +
        '<div class="pwa-guide-step"><span class="pwa-guide-num">1</span><div>In <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong>, click the <strong>Install icon</strong> on the right side of the address bar, or open menu (<strong>&#x22EE;</strong>) &rarr; <strong>Install RichVine</strong>.</div></div>' +
        '<div class="pwa-guide-step"><span class="pwa-guide-num">2</span><div>On <strong>macOS Safari</strong>, open <strong>File &rarr; Add to Dock</strong>.</div></div>';
    }
    body.innerHTML = html;
    if (typeof dlg.showModal === "function") {
      dlg.showModal();
    } else {
      dlg.setAttribute("open", "");
    }
  }

  // Standard beforeinstallprompt handler (Android & Desktop Chromium)
  var deferredInstallPrompt = null;

  function getInstallButtons() {
    return Array.prototype.slice.call(document.querySelectorAll("[data-pwa-install]"));
  }

  function revealButtons() {
    if (isStandalone()) {
      hideButtons();
      return;
    }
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

    // Always reveal install affordance when not yet running in standalone app mode
    revealButtons();

    getInstallButtons().forEach(function (btn) {
      if (btn.getAttribute("data-pwa-wired") === "true") return;
      btn.setAttribute("data-pwa-wired", "true");

      btn.addEventListener("click", async function () {
        if (btn.getAttribute("aria-disabled") === "true") return;
        btn.setAttribute("aria-disabled", "true");

        try {
          if (deferredInstallPrompt) {
            var promptEvent = deferredInstallPrompt;
            deferredInstallPrompt = null;
            await promptEvent.prompt();
            var choice = await promptEvent.userChoice;
            if (choice && choice.outcome === "accepted") {
              hideButtons();
            }
          } else {
            openInstallGuide();
          }
        } catch (err) {
          if (!err || err.name !== "AbortError") {
            openInstallGuide();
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
    if (!isStandalone()) {
      revealButtons();
    }
  });

  window.addEventListener("appinstalled", function () {
    deferredInstallPrompt = null;
    hideButtons();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wireInstallButtons);
  } else {
    wireInstallButtons();
  }
})();
