(function () {
  "use strict";

  const MAX_RESULTS = 15;

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function init() {
    const view = document.querySelector("#viewPermits");
    const store = window.chrgeSavedOpportunities;

    if (!view || !store) return;
    if (document.querySelector("#chrgePermitSaves")) return;

    const section = el("section");
    section.id = "chrgePermitSaves";
    section.style.cssText =
      "margin:18px 0;padding:18px;" +
      "border:1px solid var(--border,#d6dce4);" +
      "border-radius:12px;";

    const heading = el("h2", "Saved permits");
    heading.style.margin = "0 0 8px";

    const description = el(
      "p",
      "Find and save permits for follow-up. " +
      "Saved on this browser only; account sync is not active."
    );

    const search = el("input");
    search.type = "search";
    search.id = "chrgePermitSaveSearch";
    search.placeholder =
      "Search permit ID, address, city or description";
    search.setAttribute("aria-label", "Search permits to save");
    search.style.cssText =
      "width:100%;max-width:650px;padding:11px;" +
      "margin:12px 0;border-radius:8px;";

    const controls = el("div");
    controls.style.cssText =
      "display:flex;align-items:center;gap:12px;" +
      "flex-wrap:wrap;margin:8px 0;";

    const filter = el("select");
    filter.id = "chrgeSavedPermitFilter";
    filter.setAttribute("aria-label", "Saved permits filter");

    for (const [value, label] of [
      ["all", "All saved permits"],
      ["recent", "Recently saved (30 days)"]
    ]) {
      const option = el("option", label);
      option.value = value;
      filter.append(option);
    }

    const sort = el("select");
    sort.id = "chrgeSavedPermitSort";
    sort.setAttribute("aria-label", "Sort saved permits");

    for (const [value, label] of [
      ["newest", "Newest saved first"],
      ["oldest", "Oldest saved first"],
      ["az", "Address A–Z"]
    ]) {
      const option = el("option", label);
      option.value = value;
      sort.append(option);
    }

    controls.append(filter, sort);

    const results = el("div");
    results.id = "chrgePermitSearchResults";
    results.setAttribute("aria-live", "polite");

    const savedHeading = el("h3", "Your saved permits");
    const savedList = el("div");
    savedList.id = "chrgeSavedPermitList";
    savedList.setAttribute("aria-live", "polite");

    const status = el("p");
    status.id = "chrgePermitSaveStatus";
    status.setAttribute("role", "status");

    section.append(
      heading, description, search, controls,
      results, savedHeading, savedList, status
    );

    view.insertBefore(section, view.firstChild);

    function permits() {
      const getter = window.chrgeGetPermitCandidates;
      const rows = typeof getter === "function" ? getter() : [];
      return Array.isArray(rows) ? rows : [];
    }

    function permitId(p) {
      return String(p.id ?? "");
    }

    function label(p) {
      return [p.a || p.address || p.id,
              p.ct || p.city || ""]
        .filter(Boolean).join(", ");
    }

    function descriptionOf(p) {
      return String(p.d || p.description || "");
    }

    function itemRow(title, subtitle, action, actionLabel) {
      const row = el("div");
      row.style.cssText =
        "display:flex;justify-content:space-between;" +
        "align-items:center;gap:12px;flex-wrap:wrap;" +
        "padding:12px 0;border-bottom:1px solid " +
        "var(--border,#ddd);";

      const info = el("div");
      info.style.flex = "1";
      const strong = el("strong", title);
      const detail = el("div", subtitle);
      detail.style.cssText =
        "font-size:12px;opacity:.75;margin-top:4px;";
      info.append(strong, detail);

      const button = el("button", actionLabel, "btn small");
      button.type = "button";
      button.addEventListener("click", action);

      row.append(info, button);
      return row;
    }

    function renderSaved() {
      savedList.replaceChildren();

      let items = store.all().filter(x => x.type === "permit");

      if (filter.value === "recent") {
        const cutoff = Date.now() - 30 * 86400000;
        items = items.filter(x =>
          Date.parse(x.saved_at) >= cutoff
        );
      }

      if (sort.value === "oldest") {
        items.sort((a, b) =>
          Date.parse(a.saved_at) - Date.parse(b.saved_at)
        );
      } else if (sort.value === "az") {
        items.sort((a, b) =>
          a.title.localeCompare(b.title)
        );
      } else {
        items.sort((a, b) =>
          Date.parse(b.saved_at) - Date.parse(a.saved_at)
        );
      }

      savedHeading.textContent =
        "Your saved permits (" + items.length + ")";

      if (!items.length) {
        savedList.append(el(
          "p", "No permits match this saved view."
        ));
        return;
      }

      for (const item of items) {
        const date = Date.parse(item.saved_at);
        const dateText = Number.isFinite(date)
          ? new Date(date).toLocaleDateString()
          : "Date unavailable";

        savedList.append(itemRow(
          item.title || item.id,
          item.id + " · Saved " + dateText,
          () => {
            try {
              store.remove("permit", item.id);
              renderResults();
            } catch (e) {
              status.textContent =
                "Could not remove permit: " + e.message;
            }
          },
          "Remove"
        ));
      }
    }

    function renderResults() {
      results.replaceChildren();
      const query = search.value.trim().toLowerCase();

      if (query.length < 2) {
        results.append(el(
          "p", "Enter at least 2 characters to find a permit."
        ));
        return;
      }

      const matches = permits().filter(p => {
        const text = [
          permitId(p), label(p), descriptionOf(p)
        ].join(" ").toLowerCase();
        return text.includes(query);
      }).slice(0, MAX_RESULTS);

      if (!matches.length) {
        results.append(el(
          "p", "No permits found for this search."
        ));
        return;
      }

      for (const p of matches) {
        const id = permitId(p);
        if (!id) continue;

        const saved = store.has("permit", id);
        const row = itemRow(
          label(p),
          id + " · " + descriptionOf(p).slice(0, 120),
          () => {
            try {
              if (store.has("permit", id)) {
                store.remove("permit", id);
              } else {
                store.save("permit", id, {
                  title: label(p),
                  source: p.ct || p.city || "municipal"
                });
              }
              status.textContent =
                "Saved permits updated successfully.";
              renderResults();
            } catch (e) {
              status.textContent =
                "Could not update saved permits: " +
                e.message;
            }
          },
          saved ? "Saved ✓ — Remove" : "Save permit"
        );

        row.querySelector("button").dataset.permitId = id;
        results.append(row);
      }
    }

    let timer;
    search.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(renderResults, 150);
    });

    filter.addEventListener("change", renderSaved);
    sort.addEventListener("change", renderSaved);

    window.addEventListener("chrge:saved-changed", () => {
      renderSaved();
      if (search.value.trim().length >= 2) {
        renderResults();
      }
    });

    renderResults();
    renderSaved();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {
      once: true
    });
  } else {
    init();
  }
})();
