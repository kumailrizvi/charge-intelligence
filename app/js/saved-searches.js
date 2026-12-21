(function () {
  "use strict";

  // Local prototype only. Not account-scoped persistence.
  const LEGACY_KEY = "chrge.searches.v1";
  const MAX = 100;

  const PREFIX = "chrge.searches.v2:";
  let activeUid = null;
  let accountRevision = 0;

  function accountKey() {
    return activeUid ? PREFIX + activeUid : null;
  }

  function requireAccount() {
    if (!activeUid) {
      throw new Error("Sign in to manage saved searches");
    }
  }

  function updateAccount(uid) {
    ++accountRevision;
    const next = typeof uid === "string" && uid.trim()
      ? uid.trim() : null;

    if (next === activeUid) return;

    activeUid = next;
    window.dispatchEvent(new CustomEvent(
      "chrge:searches-changed"
    ));
  }

  async function refreshAccount() {
    const ticket = ++accountRevision;
    const auth = window.chrgeSupabase?.auth;

    if (!auth) {
      if (ticket === accountRevision) updateAccount(null);
      return;
    }

    try {
      const {data, error} = await auth.getSession();
      if (error) throw error;
      if (ticket !== accountRevision) return;
      updateAccount(data?.session?.user?.id || null);
    } catch {
      if (ticket === accountRevision) updateAccount(null);
    }
  }

  function startAccountSync() {
    window.chrgeSupabase?.auth?.onAuthStateChange?.(
      (_event, session) => {
        updateAccount(session?.user?.id || null);
      }
    );
    void refreshAccount();
  }


  const definitions = {
    tender: {
      view: "#viewFind",
      fields: {
        keyword: ["#fq", "value"],
        category: ["#fCat", "value"],
        region: ["#fReg", "value"],
        closing: ["#fClose", "value"],
        sort: ["#fSort", "value"],
        openOnly: ["#fOpen", "checked"]
      }
    },
    permit: {
      view: "#viewPermits",
      fields: {
        keyword: ["#chrgePermitSaveSearch", "value"],
        viewFilter: ["#chrgeSavedPermitFilter", "value"],
        sort: ["#chrgeSavedPermitSort", "value"]
      }
    }
  };

  function read() {
    if (!activeUid) return [];
    try {
      const value = JSON.parse(
        localStorage.getItem(accountKey()) || "[]"
      );
      return Array.isArray(value)
        ? value.filter(x =>
            x && typeof x.id === "string" &&
            typeof x.name === "string" &&
            Object.hasOwn(definitions, x.type) &&
            x.filters &&
            typeof x.filters === "object"
          ).slice(0, MAX)
        : [];
    } catch {
      return [];
    }
  }

  function write(items) {
    requireAccount();
    localStorage.setItem(
      accountKey(), JSON.stringify(items.slice(0, MAX))
    );
    window.dispatchEvent(new CustomEvent(
      "chrge:searches-changed"
    ));
  }

  function save(type, name, filters) {
    requireAccount();
    if (!Object.hasOwn(definitions, type)) {
      throw new Error("Invalid search type");
    }
    if (typeof name !== "string" ||
        !name.trim() || name.length > 80) {
      throw new Error("Enter a search name (up to 80 characters)");
    }
    if (!filters || typeof filters !== "object" ||
        Array.isArray(filters)) {
      throw new Error("Invalid search filters");
    }

    const items = read();
    if (items.length >= MAX) {
      throw new Error("Saved search limit reached");
    }

    const id = "search-" +
      Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 10);

    const allowed = definitions[type].fields;
    const clean = {};

    for (const field of Object.keys(allowed)) {
      const value = filters[field];
      if (typeof value === "boolean") {
        clean[field] = value;
      } else {
        clean[field] = String(value ?? "").slice(0, 200);
      }
    }

    items.unshift({
      id,
      type,
      name: name.trim(),
      filters: clean,
      created_at: new Date().toISOString()
    });

    write(items);
    return id;
  }

  function remove(id) {
    requireAccount();
    const items = read();
    const result = items.filter(x => x.id !== id);
    if (result.length === items.length) return false;
    write(result);
    return true;
  }

  function rename(id, name) {
    requireAccount();
    if (!name || !name.trim() || name.length > 80) {
      throw new Error("Invalid search name");
    }
    const items = read();
    const item = items.find(x => x.id === id);
    if (!item) return false;
    item.name = name.trim();
    write(items);
    return true;
  }

  function capture(type) {
    const result = {};
    for (const [name, [selector, property]] of
      Object.entries(definitions[type].fields)) {
      const element = document.querySelector(selector);
      if (element) result[name] = element[property];
    }
    return result;
  }

  function apply(item) {
    const definition = definitions[item.type];
    if (!definition) return;

    for (const [name, [selector, property]] of
      Object.entries(definition.fields)) {
      if (!Object.hasOwn(item.filters, name)) continue;
      const element = document.querySelector(selector);
      if (!element) continue;

      const value = item.filters[name];

      if (property === "checked") {
        element.checked = value === true;
      } else {
        const desired = String(value ?? "");
        if (element.tagName === "SELECT" &&
            !Array.from(element.options).some(
              option => option.value === desired
            )) {
          continue;
        }
        element.value = desired;
      }

      element.dispatchEvent(new Event(
        property === "checked" ? "change" :
        element.tagName === "INPUT" ? "input" : "change",
        { bubbles: true }
      ));
    }
  }

  
  window.chrgeSavedSearchAccount = Object.freeze({
    refreshAccount,
    currentAccount: () => activeUid,
    legacyKey: LEGACY_KEY
  });

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded", startAccountSync, {once:true}
    );
  } else {
    startAccountSync();
  }

  window.chrgeSavedSearches = Object.freeze({
    all: read,
    save,
    remove,
    rename
  });

  function element(tag, text) {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function initPanel(type) {
    const view = document.querySelector(
      definitions[type].view
    );
    if (!view) return;

    const section = element("section");
    section.id = "chrgeSavedSearches-" + type;
    section.style.cssText =
      "margin:18px 0;padding:18px;" +
      "border:1px solid var(--border,#d6dce4);" +
      "border-radius:12px;";

    const title = element(
      "h2",
      type === "tender" ?
        "Saved tender searches" :
        "Saved permit workspace searches"
    );

    const note = element(
      "p",
      "Save and restore your filters. Stored on this browser " +
      "only; not synchronized with your account."
    );
    note.style.cssText = "font-size:12px;opacity:.75;";

    const controls = element("div");
    controls.style.cssText =
      "display:flex;gap:8px;flex-wrap:wrap;margin:12px 0;";

    const input = element("input");
    input.type = "text";
    input.maxLength = 80;
    input.placeholder = "Name this search";
    input.setAttribute("aria-label", "Saved search name");
    input.style.cssText =
      "flex:1;min-width:180px;padding:10px;";

    const saveButton = element("button", "Save current filters");
    saveButton.type = "button";
    saveButton.className = "btn small dark";
    controls.append(input, saveButton);

    const list = element("div");
    const status = element("p");
    status.setAttribute("role", "status");
    status.style.cssText = "font-size:12px;";

    section.append(title, note, controls, list, status);

    // Place after the page's first heading when possible.
    const heading = view.querySelector("h1");
    if (heading && heading.parentNode === view) {
      heading.after(section);
    } else {
      view.prepend(section);
    }

    function render() {
      list.replaceChildren();

      const items = read().filter(x => x.type === type);

      if (!items.length) {
        list.append(element("p", "No saved searches yet."));
        return;
      }

      for (const item of items) {
        const row = element("div");
        row.style.cssText =
          "display:flex;align-items:center;gap:8px;" +
          "flex-wrap:wrap;padding:10px 0;" +
          "border-bottom:1px solid var(--border,#ddd);";

        const name = element("strong", item.name);
        name.style.cssText = "flex:1;min-width:120px;";

        const use = element("button", "Apply");
        const edit = element("button", "Rename");
        const del = element("button", "Delete");

        for (const button of [use, edit, del]) {
          button.type = "button";
          button.className = "btn small";
        }

        use.addEventListener("click", () => {
          apply(item);
          status.textContent =
            'Applied filters from "' + item.name + '".';
        });

        edit.addEventListener("click", () => {
          const next = input.value.trim();
          if (!next) {
            status.textContent =
              "Enter a new name above before clicking Rename.";
            return;
          }
          try {
            rename(item.id, next);
            input.value = "";
            status.textContent = "Search renamed.";
          } catch (error) {
            status.textContent = error.message;
          }
        });

        del.addEventListener("click", () => {
          remove(item.id);
          status.textContent = "Saved search deleted.";
        });

        row.append(name, use, edit, del);
        list.append(row);
      }
    }

    saveButton.addEventListener("click", () => {
      try {
        save(type, input.value, capture(type));
        input.value = "";
        status.textContent = "Search saved locally.";
      } catch (error) {
        status.textContent = error.message;
      }
    });

    window.addEventListener(
      "chrge:searches-changed", render
    );

    render();
  }

  function init() {
    for (const type of Object.keys(definitions)) {
      initPanel(type);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded", init, { once: true }
    );
  } else {
    init();
  }
})();
