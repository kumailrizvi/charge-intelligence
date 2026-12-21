(() => {
  "use strict";

  const KEY = "chrge.last.custom.route.v1";
  const custom = new Set(["solar","residential"]);

  function saveRoute(view) {
    if (custom.has(view)) {
      sessionStorage.setItem(KEY,view);
      history.replaceState(
        history.state,"","#" + view
      );
    } else {
      sessionStorage.removeItem(KEY);
    }
  }

  // Native CHRGE handles displaying sections. This module
  // only remembers the selected custom route.
  document.addEventListener("click",event => {
    const tab = event.target.closest?.("[data-view]");
    if (!tab) return;
    const view = tab.dataset.view;

    // Let CHRGE's existing click handler execute first.
    setTimeout(() => saveRoute(view),0);
  },false);

  const initialHash = location.hash.slice(1).toLowerCase();
  const desired = custom.has(initialHash)
    ? initialHash
    : sessionStorage.getItem(KEY);

  if (!custom.has(desired)) return;

  let restored = false;
  let attempts = 0;

  function restore() {
    if (restored) return;

    const app = document.querySelector(".wrap");
    const tab = document.querySelector(
      '[data-view="' + desired + '"]'
    );

    if (!app || app.hidden || !tab) return;

    tab.click();

    const host = document.getElementById(
      desired === "solar"
        ? "viewSolar" : "viewResidential"
    );

    if (host && !host.hidden) {
      restored = true;
      saveRoute(desired);
    }
  }

  function start() {
    restore();

    if (restored) return;

    const interval = setInterval(() => {
      restore();
      attempts++;
      if (restored || attempts >= 100) {
        clearInterval(interval);
      }
    },300);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded",start,{once:true});
  } else {
    start();
  }
})();
