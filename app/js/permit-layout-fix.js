(() => {
  "use strict";

  function organizePermitWorkspace() {
    const view = document.querySelector("#viewPermits");
    if (!view) return;

    if (view.querySelector("#chrgePermitToolsDrawer")) return;

    const ids = [
      "chrgeSavedSearches-permit",
      "chrgePermitSaves",
      "chrgePermitDiscovery"
    ];

    const panels = ids
      .map(id => document.getElementById(id))
      .filter(panel => panel && view.contains(panel));

    if (!panels.length) return;

    const drawer = document.createElement("details");
    drawer.id = "chrgePermitToolsDrawer";
    drawer.className = "chrge-permit-tools";

    const summary = document.createElement("summary");
    summary.className = "chrge-permit-tools-summary";

    const label = document.createElement("span");
    label.textContent = "Saved & advanced permit tools";

    const hint = document.createElement("span");
    hint.className = "chrge-permit-tools-hint";
    hint.textContent = "Saved searches · Bookmarks · Advanced discovery";

    summary.append(label, hint);

    const body = document.createElement("div");
    body.className = "chrge-permit-tools-body";

    for (const panel of panels) {
      body.append(panel);
    }

    drawer.append(summary, body);

    // CRITICAL: append after the existing Permit leads
    // dashboard, rather than prepending more panels.
    view.append(drawer);

    console.info(
      "CHRGE permit workspace: existing dashboard prioritized"
    );
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      organizePermitWorkspace,
      { once: true }
    );
  } else {
    organizePermitWorkspace();
  }
})();
