(function () {
  "use strict";

  const STORAGE_KEY = "chrge.sidebar.collapsed.v1";

  function init() {
    if (document.querySelector(".chrge-nav-upgraded")) return;

    const buttons = Array.from(
      document.querySelectorAll("[data-view]")
    ).filter(el => el instanceof HTMLElement);

    if (buttons.length < 3) {
      console.info("CHRGE sidebar: navigation not found");
      return;
    }

    // Identify the existing navigation container without
    // moving or replacing its buttons.
    const candidates = new Set();

    for (const button of buttons) {
      let node = button.parentElement;
      for (let depth = 0; node && depth < 4; depth++) {
        const count = Array.from(
          node.querySelectorAll("[data-view]")
        ).filter(el => buttons.includes(el)).length;

        if (count >= 3 && count <= 12) {
          candidates.add(node);
        }

        node = node.parentElement;
      }
    }

    const ranked = Array.from(candidates)
      .map(node => ({
        node,
        count: node.querySelectorAll("[data-view]").length,
        width: node.getBoundingClientRect().width
      }))
      .filter(x => x.width > 0 && x.width <= 420)
      .sort((a, b) => {
        if (a.count !== b.count) return b.count - a.count;
        return a.width - b.width;
      });

    const nav = ranked[0]?.node;

    if (!nav) {
      console.info(
        "CHRGE sidebar: no safe narrow navigation container found"
      );
      return;
    }

    nav.classList.add("chrge-nav-upgraded");
    nav.setAttribute("aria-label",
      nav.getAttribute("aria-label") || "CHRGE workspace navigation"
    );

    const header = document.createElement("div");
    header.className = "chrge-nav-heading";

    const heading = document.createElement("span");
    heading.textContent = "WORKSPACE";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "chrge-nav-toggle";
    toggle.setAttribute("aria-label",
      "Collapse or expand navigation"
    );

    header.append(heading, toggle);
    nav.prepend(header);

    let collapsed = false;

    try {
      collapsed = localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      // Navigation remains functional without storage.
    }

    function sync() {
      nav.classList.toggle("chrge-nav-collapsed", collapsed);
      toggle.setAttribute("aria-expanded", String(!collapsed));
      toggle.textContent = collapsed ? "Expand" : "Collapse";
    }

    toggle.addEventListener("click", () => {
      collapsed = !collapsed;

      try {
        localStorage.setItem(
          STORAGE_KEY, collapsed ? "1" : "0"
        );
      } catch {}

      sync();
    });

    // Always make the active page visible when navigating.
    nav.addEventListener("click", event => {
      if (event.target.closest("[data-view]") && collapsed) {
        collapsed = false;
        sync();
      }
    });

    // Add accessible arrow-key navigation.
    nav.addEventListener("keydown", event => {
      if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;

      const target = event.target.closest("[data-view]");
      if (!target) return;

      const visible = Array.from(
        nav.querySelectorAll("[data-view]")
      ).filter(el => el.getClientRects().length);

      const index = visible.indexOf(target);
      if (index === -1 || visible.length < 2) return;

      const direction = event.key === "ArrowDown" ? 1 : -1;

      visible[
        (index + direction + visible.length) % visible.length
      ].focus();

      event.preventDefault();
    });

    sync();
    console.info("CHRGE sidebar enhancement initialized");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {
      once: true
    });
  } else {
    init();
  }
})();
