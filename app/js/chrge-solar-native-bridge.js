(() => {
  "use strict";

  let installed = false;
  let observer;

  function mount() {
    if (installed) return true;

    const host = document.getElementById("viewSolar");
    const dashboard = document.getElementById(
      "chrgeSolarDashboard"
    );
    const nativeTab = document.getElementById(
      "chrgeSolarNativeTab"
    );

    if (!host || !dashboard || !nativeTab) return false;

    installed = true;
    nativeTab.addEventListener("click", () => {
      // CHRGE loads its permit data asynchronously.
      for (const delay of [0, 600, 2000, 5000]) {
        setTimeout(() => {
          if (!host.hidden) {
            window.chrgeSolarRefresh?.();
          }
        }, delay);
      }
    });


    // Remove the obsolete custom navigation button.
    document.getElementById("chrgeSolarNav")?.remove();

    // Reuse CHRGE's real content section instead of an overlay.
    host.append(dashboard);
    dashboard.hidden = false;
    dashboard.style.cssText =
      "position:static;width:100%;max-width:none;" +
      "min-width:0;box-sizing:border-box;" +
      "background:transparent;color:inherit;" +
      "padding:0 0 36px;overflow:visible";

    const shell = dashboard.firstElementChild;
    if (shell) {
      shell.style.maxWidth = "none";
      shell.style.width = "100%";
      shell.style.margin = "0";
    }

    // Remove the obsolete Back button from the old overlay.
    for (const button of dashboard.querySelectorAll("button")) {
      if (button.textContent.trim() === "Back to CHRGE") {
        button.remove();
      }
    }

    if (observer) observer.disconnect();

    // CHRGE-133P-REFRESH: Native route and late permit data.
    document.addEventListener("chrge:permits-updated", () => {
      if (!host.hidden) window.chrgeSolarRefresh?.();
    });
    if (!host.hidden) window.chrgeSolarRefresh?.();

    window.chrgeSolarNativeReady = true;
    return true;
  }

  function start() {
    if (mount()) return;

    observer = new MutationObserver(() => mount());
    observer.observe(document.body, {
      childList:true,
      subtree:true
    });

    window.addEventListener("load", mount, {once:true});
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded",start,{once:true});
  } else {
    start();
  }
})();
