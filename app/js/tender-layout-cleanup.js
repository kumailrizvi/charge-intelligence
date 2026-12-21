(() => {
  "use strict";

  function directChild(view, element) {
    let node = element;
    while (node && node.parentElement !== view) {
      node = node.parentElement;
    }
    return node && node.parentElement === view ? node : null;
  }

  function init() {
    const view = document.getElementById("viewFind");
    if (!view) return;

    const heading = [...view.querySelectorAll("h1,h2")]
      .find(element =>
        element.textContent.trim().toLowerCase() === "tenders"
      );

    if (!heading) {
      console.warn("CHRGE: Tender heading not found; layout untouched");
      return;
    }

    const mainBlock = directChild(view, heading);
    if (!mainBlock) return;

    const toolbar = view.querySelector(
      ".chrge-filter-toolbar"
    );

    const searches = document.getElementById(
      "chrgeSavedSearches-tender"
    );

    const saved = document.getElementById(
      "chrgeSavedPanel"
    );

    // Put the core Tender page first.
    // Reposition the existing toolbar under the page heading
    // rather than creating another set of filters.
    if (toolbar && toolbar !== mainBlock) {
      toolbar.classList.add("chrge-tender-compact-toolbar");
      mainBlock.insertAdjacentElement("afterend", toolbar);
    }

    // Saved-workspace tools are secondary to the tender list.
    // Moving DOM nodes preserves their listeners and saved data.
    const secondary = [searches, saved].filter(
      item => item && view.contains(item)
    );

    for (const section of secondary) {
      section.classList.add("chrge-tender-secondary");
      view.appendChild(section);
    }

    // Remove any previous sidebar decoration left in the DOM.
    document.querySelectorAll(
      ".chrge-nav-upgraded"
    ).forEach(nav => {
      nav.classList.remove(
        "chrge-nav-upgraded", "chrge-nav-collapsed"
      );
      nav.querySelectorAll(
        ".chrge-nav-heading"
      ).forEach(element => element.remove());
    });

    console.info("CHRGE: Clean tender layout restored");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {
      once: true
    });
  } else {
    init();
  }
})();
