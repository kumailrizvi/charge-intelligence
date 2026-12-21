(function () {
  "use strict";

  function init() {
    const container = document.querySelector("#viewFind");
    const store = window.chrgeSavedOpportunities;

    if (!container || !store) {
      console.warn("CHRGE saved panel unavailable");
      return;
    }

    if (document.getElementById("chrgeSavedPanel")) return;

    const section = document.createElement("section");
    section.id = "chrgeSavedPanel";
    section.style.cssText =
      "margin:20px 0;padding:18px;border:1px solid " +
      "var(--border,#d6dce4);border-radius:12px;";

    const header = document.createElement("div");
    header.style.cssText =
      "display:flex;justify-content:space-between;" +
      "align-items:center;gap:12px;flex-wrap:wrap;";

    const heading = document.createElement("h2");
    heading.textContent = "Saved opportunities";
    heading.style.margin = "0";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "btn small";
    toggle.setAttribute("aria-expanded", "false");

    const list = document.createElement("div");
    list.id = "chrgeSavedList";
    list.hidden = true;
    list.style.marginTop = "16px";

    const note = document.createElement("p");
    note.textContent =
      "Saved on this browser only. Account sync coming later.";
    note.style.cssText =
      "font-size:12px;opacity:.75;margin:12px 0 0;";

    header.append(heading, toggle);
    section.append(header, list, note);
    container.insertBefore(section, container.firstChild);

    function render() {
      const items = store.all();
      const visible = !list.hidden;

      toggle.textContent =
        (visible ? "Hide" : "Show") +
        " saved (" + items.length + ")";

      list.replaceChildren();

      if (!items.length) {
        const empty = document.createElement("p");
        empty.textContent =
          "No saved opportunities yet. Save a tender to see it here.";
        list.append(empty);
        return;
      }

      const ul = document.createElement("ul");
      ul.style.cssText =
        "list-style:none;padding:0;margin:0;";

      for (const item of items) {
        const li = document.createElement("li");
        li.style.cssText =
          "display:flex;align-items:center;justify-content:" +
          "space-between;gap:12px;padding:12px 0;" +
          "border-bottom:1px solid #ddd;";

        const info = document.createElement("div");

        const title = document.createElement("strong");
        title.textContent = item.title || item.id;

        const meta = document.createElement("div");
        meta.style.cssText = "font-size:12px;opacity:.7;";

        const savedDate = Date.parse(item.saved_at);
        const dateText = Number.isFinite(savedDate)
          ? new Date(savedDate).toLocaleDateString()
          : "Date unavailable";

        meta.textContent =
          item.type + " · " + dateText;

        info.append(title, meta);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "btn small";
        remove.textContent = "Remove";
        remove.setAttribute(
          "aria-label",
          "Remove saved opportunity " + (item.title || item.id)
        );

        remove.addEventListener("click", () => {
          store.remove(item.type, item.id);
          render();

          // Synchronize tender buttons without altering filters.
          const buttons = document.querySelectorAll(
            "[data-save-tender]"
          );

          buttons.forEach(button => {
            if (button.dataset.saveTender !== item.id) return;
            button.setAttribute("aria-pressed", "false");
            button.textContent = "Save tender";
          });
        });

        li.append(info, remove);
        ul.append(li);
      }

      list.append(ul);
    }

    toggle.addEventListener("click", () => {
      list.hidden = !list.hidden;
      toggle.setAttribute(
        "aria-expanded", String(!list.hidden)
      );
      render();
    });

    window.addEventListener("chrge:saved-changed", render);
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {
      once: true
    });
  } else {
    init();
  }
})();
