(function () {
  "use strict";

  const PREFIX = "chrge.saved.v2:";
  const LEGACY_KEY = "chrge.saved.v1";
  const MAX_ITEMS = 500;

  let activeUid = null;
  let revision = 0;

  function emit() {
    window.dispatchEvent(new CustomEvent(
      "chrge:saved-changed",
      {detail:{count:all().length}}
    ));
  }

  function setAccount(uid) {
    revision++;
    const next = typeof uid === "string" && uid.trim()
      ? uid.trim() : null;

    if (next === activeUid) return;

    activeUid = next;
    emit();
  }

  function storageKey() {
    return activeUid ? PREFIX + activeUid : null;
  }

  function read() {
    const key = storageKey();
    if (!key) return [];

    try {
      const raw = localStorage.getItem(key);
      const value = raw ? JSON.parse(raw) : [];

      if (!Array.isArray(value)) return [];

      return value.filter(item =>
        item &&
        typeof item.id === "string" &&
        typeof item.type === "string"
      ).slice(0, MAX_ITEMS);
    } catch {
      return [];
    }
  }

  function requireAccount() {
    if (!activeUid) {
      throw new Error("Sign in to manage saved opportunities");
    }
  }

  function write(items) {
    requireAccount();

    const key = storageKey();
    const value = JSON.stringify(items.slice(0, MAX_ITEMS));

    localStorage.setItem(key, value);

    if (localStorage.getItem(key) !== value) {
      throw new Error("Saved opportunity storage verification failed");
    }

    emit();
  }

  function itemKey(type, id) {
    return String(type) + ":" + String(id);
  }

  function all() {
    return read();
  }

  function has(type, id) {
    return read().some(item =>
      itemKey(item.type, item.id) === itemKey(type, id)
    );
  }

  function save(type, id, details = {}) {
    requireAccount();

    if (!type || !id) {
      throw new Error("Opportunity type and ID required");
    }

    const items = read();

    if (items.some(item =>
      itemKey(item.type, item.id) === itemKey(type, id)
    )) return false;

    items.unshift({
      type:String(type),
      id:String(id),
      title:String(details.title || ""),
      source:String(details.source || ""),
      saved_at:new Date().toISOString()
    });

    write(items);
    return true;
  }

  function remove(type, id) {
    requireAccount();

    const before = read();
    const after = before.filter(item =>
      itemKey(item.type, item.id) !== itemKey(type, id)
    );

    if (after.length === before.length) return false;

    write(after);
    return true;
  }

  function clear() {
    requireAccount();
    write([]);
  }

  async function refreshAccount() {
    const ticket = ++revision;
    const auth = window.chrgeSupabase?.auth;

    if (!auth) {
      if (ticket === revision) setAccount(null);
      return;
    }

    try {
      const {data, error} = await auth.getSession();
      if (error) throw error;

      if (ticket !== revision) return;

      setAccount(data?.session?.user?.id || null);
    } catch {
      if (ticket === revision) setAccount(null);
    }
  }

  function start() {
    window.chrgeSupabase?.auth?.onAuthStateChange?.(
      (_event, session) => {
        setAccount(session?.user?.id || null);
      }
    );

    void refreshAccount();
  }

  window.chrgeSavedOpportunities = Object.freeze({
    all,
    has,
    save,
    remove,
    clear,
    refreshAccount,
    currentAccount:() => activeUid,
    legacyKey:LEGACY_KEY
  });

  // Wait until the application's authentication client exists.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, {
      once:true
    });
  } else {
    start();
  }
})();
