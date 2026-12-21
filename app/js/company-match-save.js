(() => {
  "use strict";

  const TYPES = Object.freeze({
    permit: "permit",
    tender: "tender"
  });

  const active = new Map();

  function attach(card, kind, item) {
    const store = window.chrgeSavedOpportunities;
    const type = TYPES[kind];
    const id = String(item?.id || "").trim();

    if (!card || !type || !id || !store ||
        typeof store.has !== "function" ||
        typeof store.save !== "function" ||
        typeof store.remove !== "function") return false;

    if (card.querySelector("[data-chrge-match-save]")) return true;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn small";
    button.dataset.chrgeMatchSave = kind;

    const status = document.createElement("span");
    status.className = "note";
    status.setAttribute("role", "status");
    status.style.marginLeft = "8px";

    const title = String(item.title || "Opportunity");
    const url = String(item.source || item.url || "");

    const details = {
      title,
      name: title,
      label: title,
      t: title,
      city: String(item.city || ""),
      category: String(item.category || ""),
      buyer: String(item.buyer || ""),
      b: String(item.buyer || ""),
      date: String(item.date || item.deadline || ""),
      closing_date: String(item.deadline || ""),
      c: String(item.deadline || ""),
      url,
      description: kind === "permit"
        ? "Matched commercial permit"
        : "Matched government tender"
    };

    function update() {
      if (!button.isConnected) return;
      try {
        const saved = !!store.has(type, id);
        button.textContent = saved
          ? "Remove from saved"
          : "Save opportunity";
        button.setAttribute("aria-pressed", String(saved));
      } catch {
        status.textContent = "Saved status unavailable";
      }
    }

    const listener = () => update();
    window.addEventListener("chrge:saved-changed", listener);

    button.addEventListener("click", () => {
      button.disabled = true;
      try {
        const before = !!store.has(type, id);

        if (before) store.remove(type, id);
        else store.save(type, id, details);

        const after = !!store.has(type, id);
        status.textContent = before === after
          ? "Unable to update saved items"
          : after
            ? "Saved in this browser"
            : "Removed from saved items";
      } catch (error) {
        status.textContent = "Could not save this opportunity";
        console.warn("CHRGE: Match save failed", error);
      } finally {
        button.disabled = false;
        update();
      }
    });

    card.append(button, status);
    update();
    return true;
  }

  window.chrgeMatchSave = Object.freeze({
    attach,
    types: TYPES
  });
})();
