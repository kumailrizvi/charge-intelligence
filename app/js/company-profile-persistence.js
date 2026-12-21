(() => {
  "use strict";

  const FIELDS = [
    "name", "role", "website", "services", "regions",
    "years", "staff", "size", "insurance", "bonding",
    "certs", "projects"
  ];

  const PREFIX = "chrge.company.profile.v1:";
  let activeUid = null;
  let dirty = false;
  let revision = 0;

  const form = () => document.getElementById("profileForm");
  const status = text => {
    const node = document.getElementById("profileState");
    if (node) node.textContent = text;
  };

  function readFields() {
    const result = {};
    for (const key of FIELDS) {
      result[key] = String(
        form().elements[key]?.value || ""
      ).trim();
    }
    return result;
  }

  function clearFields() {
    for (const key of FIELDS) {
      const field = form().elements[key];
      if (field) field.value = "";
    }
    form().dispatchEvent(new Event("input"));
    dirty = false;
  }

  function fillFields(data) {
    for (const key of FIELDS) {
      const field = form().elements[key];
      if (field && typeof data[key] === "string") {
        field.value = data[key];
      }
    }
    form().dispatchEvent(new Event("input"));
    dirty = false;
  }

  function stored(uid) {
    try {
      const raw = localStorage.getItem(PREFIX + uid);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && typeof data === "object" &&
        !Array.isArray(data) ? data : null;
    } catch {
      return null;
    }
  }

  async function sync() {
    const request = ++revision;
    const auth = window.chrgeSupabase?.auth;

    if (!auth) {
      status("Authentication unavailable");
      return;
    }

    let uid = null;
    try {
      const { data, error } = await auth.getSession();
      if (error) throw error;
      uid = data?.session?.user?.id || null;
    } catch {
      if (request === revision) {
        status("Could not verify your account");
      }
      return;
    }

    if (request !== revision) return;

    if (!uid) {
      if (activeUid !== null) clearFields();
      activeUid = null;
      status("Sign in to save your company");
      return;
    }

    if (uid === activeUid) return;

    if (activeUid !== null && activeUid !== uid) {
      clearFields();
    }

    activeUid = uid;

    const saved = stored(uid);

    if (saved && !dirty) {
      fillFields(saved);
      status("Loaded from this browser (not cloud synced)");
    } else if (saved && dirty) {
      status("Unsaved changes — save to keep them");
    } else {
      status("Not saved on this browser");
    }
  }

  async function save(event) {
    event.preventDefault();
    const button = document.getElementById("saveProfile");
    if (button) button.disabled = true;

    try {
      const auth = window.chrgeSupabase?.auth;
      if (!auth) throw new Error("Authentication unavailable");

      const { data, error } = await auth.getSession();
      if (error) throw error;

      const uid = data?.session?.user?.id;
      if (!uid) throw new Error("Sign in first");

      if (activeUid && activeUid !== uid) {
        throw new Error("Account changed; reload before saving");
      }

      const payload = JSON.stringify({
        ...readFields(),
        updatedAt: new Date().toISOString()
      });

      localStorage.setItem(PREFIX + uid, payload);

      if (localStorage.getItem(PREFIX + uid) !== payload) {
        throw new Error("Storage verification failed");
      }

      activeUid = uid;
      dirty = false;

      status("Saved on this browser (not cloud synced)");

      window.dispatchEvent(new CustomEvent(
        "chrge:company-profile-saved"
      ));
    } catch (error) {
      status("Not saved: " + (error?.message || "Storage error"));
    } finally {
      if (button) button.disabled = false;
    }
  }

  function init() {
    const f = form();
    if (!f || f.dataset.chrgePersistenceReady) return;

    f.dataset.chrgePersistenceReady = "true";

    f.addEventListener("submit", save);
    f.addEventListener("input", () => {
      dirty = true;
      status("Unsaved changes");
    });

    window.chrgeSupabase?.auth?.onAuthStateChange?.(() => {
      setTimeout(() => { void sync(); }, 0);
    });

    void sync();
  }

  window.chrgeCompanyProfile = Object.freeze({
    load: sync,
    fields: [...FIELDS]
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {
      once: true
    });
  } else {
    init();
  }
})();
