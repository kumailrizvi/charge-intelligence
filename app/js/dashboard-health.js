(() => {
  "use strict";

  function make(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function countEmbeddedTenders() {
    const source = document.getElementById("tenderData");
    if (!source) return null;

    try {
      const rows = JSON.parse(source.textContent);
      return Array.isArray(rows) ? rows.length : null;
    } catch {
      return null;
    }
  }

  function permitCount() {
    try {
      const get = window.chrgeGetPermitCandidates;
      if (typeof get !== "function") return null;
      const rows = get();
      return Array.isArray(rows) ? rows.length : null;
    } catch {
      return null;
    }
  }

  function initStatus(viewId, type) {
    const view = document.getElementById(viewId);
    if (!view || view.querySelector(
      '[data-chrge-health="' + type + '"]'
    )) return;

    const banner = make(
      "div", undefined, "chrge-health-status"
    );
    banner.dataset.chrgeHealth = type;
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");

    const indicator = make(
      "span", "●", "chrge-health-dot"
    );
    indicator.setAttribute("aria-hidden", "true");

    const label = make("span");
    label.dataset.chrgeHealthLabel = type;

    banner.append(indicator, label);

    // Place beside the existing heading when possible,
    // never ahead of the dashboard or inside its filters.
    const heading = Array.from(
      view.querySelectorAll("h1,h2")
    ).find(h =>
      !h.closest(
        "#chrgePermitToolsDrawer," +
        "#chrgeSavedPanel," +
        ".chrge-permit-discovery"
      )
    );

    if (heading && heading.parentElement) {
      heading.insertAdjacentElement("afterend", banner);
    } else {
      view.append(banner);
    }

    function refresh() {
      const count = type === "tender"
        ? countEmbeddedTenders()
        : permitCount();

      if (type === "tender") {
        label.textContent =
          "Tender snapshot: " +
          (count === null ? "count unavailable"
            : count.toLocaleString() + " records") +
          " · Live API freshness not verified";
      } else {
        label.textContent =
          "Loaded permit dataset: " +
          (count === null ? "count unavailable"
            : count.toLocaleString() + " records") +
          " · Cloud refresh status not verified";
      }
    }

    refresh();

    const button = make(
      "button", "Check count", "chrge-health-check"
    );
    button.type = "button";
    button.setAttribute(
      "aria-label", "Recheck loaded " + type + " count"
    );
    button.addEventListener("click", refresh);
    banner.append(button);

    if (type === "permit") {
      window.addEventListener(
        "chrge:permits-updated", refresh
      );
    }

    // An API status event is not proof of a successful
    // production refresh; we deliberately avoid claiming
    // live data from ambiguous event payloads.
  }

  function init() {
    initStatus("viewFind", "tender");
    initStatus("viewPermits", "permit");
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded", init, { once: true }
    );
  } else {
    init();
  }
})();
