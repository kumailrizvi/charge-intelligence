(() => {
  "use strict";

  // Isolated development simulation; never calls fetch or Supabase.
  const PREFIX = "chrge.sandbox.workspace.v1:";
  const clone = x => JSON.parse(JSON.stringify(x));
  const empty = () => ({
    profile: null,
    alerts: null,
    opportunities: [],
    searches: []
  });

  function create(testAccount, storage, uuid) {
    if (!/^sandbox-[a-zA-Z0-9-]{1,64}$/.test(testAccount)) {
      throw new Error("Sandbox test account required");
    }

    if (!storage ||
        typeof storage.getItem !== "function" ||
        typeof storage.setItem !== "function") {
      throw new Error("Sandbox storage required");
    }

    const makeUUID = uuid || (() => crypto.randomUUID());
    const key = PREFIX + testAccount;

    function read() {
      const raw = storage.getItem(key);
      if (!raw) return empty();
      const value = JSON.parse(raw);

      if (!value || typeof value !== "object" ||
          !Array.isArray(value.opportunities) ||
          !Array.isArray(value.searches)) {
        throw new Error("Invalid sandbox state");
      }

      return value;
    }

    function write(value) {
      storage.setItem(key, JSON.stringify(value));
    }

    function profile(value) {
      if (!value || typeof value !== "object" ||
          Array.isArray(value)) {
        throw new Error("Invalid profile");
      }

      const allowed = [
        "name", "role", "website", "services", "regions",
        "years", "staff", "size", "insurance",
        "bonding", "certs", "projects"
      ];

      const cleaned = {};

      for (const name of allowed) {
        if (typeof value[name] === "string") {
          cleaned[name] = value[name];
        }
      }

      const state = read();
      state.profile = cleaned;
      write(state);
      return clone(cleaned);
    }

    function alerts(value) {
      const p = value?.preferences;

      if (!p || typeof p.permits !== "boolean" ||
          typeof p.tenders !== "boolean" ||
          !Number.isInteger(p.threshold) ||
          p.threshold < 0 || p.threshold > 100) {
        throw new Error("Invalid alert preferences");
      }

      const state = read();

      state.alerts = {
        preferences: clone(p),
        seen: clone(value.seen || {}),
        last_checked_at: value.last_checked_at || null
      };

      write(state);
      return clone(state.alerts);
    }

    function saveOpportunity(item) {
      if (!item || !["permit", "tender"].includes(item.type) ||
          typeof item.id !== "string" || !item.id ||
          item.id.length > 200) {
        throw new Error("Invalid opportunity");
      }

      const state = read();

      const exists = state.opportunities.some(x =>
        x.type === item.type && x.id === item.id
      );

      if (exists) return false;
      if (state.opportunities.length >= 500) {
        throw new Error("Opportunity limit reached");
      }

      state.opportunities.unshift({
        type: item.type,
        id: item.id,
        title: String(item.title || "").slice(0, 300),
        source: String(item.source || "").slice(0, 120)
      });

      write(state);
      return true;
    }

    function removeOpportunity(type, id) {
      const state = read();

      const before = state.opportunities.length;
      state.opportunities = state.opportunities.filter(x =>
        !(x.type === type && x.id === id)
      );

      write(state);
      return state.opportunities.length !== before;
    }

    function createSearch(item) {
      if (!item || !["permit", "tender"].includes(item.type) ||
          typeof item.name !== "string" ||
          !item.name.trim() ||
          item.name.length > 80 ||
          !item.filters ||
          typeof item.filters !== "object" ||
          Array.isArray(item.filters)) {
        throw new Error("Invalid saved search");
      }

      const state = read();

      if (state.searches.length >= 100) {
        throw new Error("Saved search limit reached");
      }

      const localId = String(item.id || "");

      if (localId) {
        const previous = state.searches.find(x =>
          x.local_id === localId
        );

        if (previous) return clone(previous);
      }

      const record = {
        id: makeUUID(),
        local_id: localId,
        type: item.type,
        name: item.name.trim(),
        filters: clone(item.filters)
      };

      state.searches.unshift(record);
      write(state);
      return clone(record);
    }

    function findSearchIndex(state, id) {
      return state.searches.findIndex(x =>
        x.id === id || (x.local_id && x.local_id === id)
      );
    }

    function renameSearch(id, name) {
      if (typeof name !== "string" ||
          !name.trim() || name.length > 80) {
        throw new Error("Invalid search name");
      }

      const state = read();
      const index = findSearchIndex(state, id);

      if (index < 0) return false;
      state.searches[index].name = name.trim();
      write(state);
      return true;
    }

    function removeSearch(id) {
      const state = read();
      const index = findSearchIndex(state, id);

      if (index < 0) return false;
      state.searches.splice(index, 1);
      write(state);
      return true;
    }

    return Object.freeze({
      mode: "local-sandbox",
      cloudWritesEnabled: false,
      snapshot: () => clone(read()),
      saveProfile: profile,
      saveAlerts: alerts,
      saveOpportunity,
      removeOpportunity,
      createSearch,
      renameSearch,
      removeSearch
    });
  }

  window.chrgeCloudLocalSandbox = Object.freeze({
    create,
    cloudWritesEnabled: false,
    prefix: PREFIX
  });
})();
