(() => {
  "use strict";

  const PREFIX = "chrge.alerts.v1:";
  const DEFAULTS = Object.freeze({
    permits: true,
    tenders: true,
    threshold: 60
  });

  const cloneDefaults = () => ({...DEFAULTS});

  function cleanPrefs(value) {
    const raw = value || {};
    const number = Number(raw.threshold);
    return {
      permits: raw.permits !== false,
      tenders: raw.tenders !== false,
      threshold: Number.isFinite(number)
        ? Math.max(0, Math.min(100, number))
        : 60
    };
  }

  function read(uid) {
    if (!uid) return null;
    try {
      const raw = localStorage.getItem(PREFIX + uid);
      if (!raw) return null;

      const data = JSON.parse(raw);
      if (!data || typeof data !== "object" ||
          Array.isArray(data)) return null;

      return {
        preferences: cleanPrefs(data.preferences),
        seen: data.seen &&
          typeof data.seen === "object" &&
          !Array.isArray(data.seen)
          ? data.seen : {},
        lastChecked: data.lastChecked || null
      };
    } catch {
      return null;
    }
  }

  function write(uid, state) {
    if (!uid) throw new Error("Sign-in required");
    const value = JSON.stringify(state);
    localStorage.setItem(PREFIX + uid, value);
    if (localStorage.getItem(PREFIX + uid) !== value) {
      throw new Error("Browser storage verification failed");
    }
  }

  function savePreferences(uid, preferences) {
    const previous = read(uid);
    write(uid, {
      preferences: cleanPrefs(preferences),
      seen: previous?.seen || {},
      lastChecked: previous?.lastChecked || null
    });
  }

  function matches(profile, permits, tenders, preferences) {
    const engine = window.chrgeMatchQuality;
    if (!engine) throw new Error("Matching engine unavailable");

    const prefs = cleanPrefs(preferences);
    const found = [];

    if (prefs.permits && Array.isArray(permits)) {
      for (const item of engine.rankPermits(profile, permits, 50)) {
        if (item.id && item.score >= prefs.threshold) {
          found.push({
            type: "permit",
            id: String(item.id),
            title: item.title,
            score: item.score,
            detail: item.city || "",
            reason: (item.matched || []).join(", ")
          });
        }
      }
    }

    if (prefs.tenders && Array.isArray(tenders)) {
      for (const item of engine.rankTenders(profile, tenders, 50)) {
        if (item.id && item.score >= prefs.threshold) {
          found.push({
            type: "tender",
            id: String(item.id),
            title: item.title,
            score: item.score,
            detail: item.buyer || "",
            reason: [
              ...(item.titleMatches || []),
              ...(item.otherMatches || [])
            ].join(", ")
          });
        }
      }
    }

    return found.sort((a, b) =>
      b.score - a.score ||
      a.title.localeCompare(b.title)
    );
  }

  function scan(uid, profile, permits, tenders, preferences) {
    if (!uid) throw new Error("Sign-in required");

    const previous = read(uid);
    // Preferences alone do NOT count as a previous scan.
    const firstRun = !previous?.lastChecked;
    const seen = {...(previous?.seen || {})};
    const items = matches(
      profile, permits, tenders, preferences
    );

    const newItems = firstRun ? [] : items.filter(
      item => !seen[item.type + ":" + item.id]
    );

    const now = new Date().toISOString();

    for (const item of items) {
      const key = item.type + ":" + item.id;
      if (!seen[key]) seen[key] = now;
    }

    const history = Object.entries(seen)
      .sort((a, b) => String(b[1]).localeCompare(String(a[1])))
      .slice(0, 3000);

    write(uid, {
      preferences: cleanPrefs(preferences),
      seen: Object.fromEntries(history),
      lastChecked: now
    });

    return {
      firstRun,
      items,
      newItems,
      baselineCount: firstRun ? items.length : 0,
      checkedAt: now
    };
  }

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function init() {
    if (document.getElementById("chrgeAlerts")) return;

    const parent = document.getElementById("chrgeMatchPreview");
    const form = document.getElementById("profileForm");

    if (!parent || !form) {
      console.warn("CHRGE: Alert panel parent unavailable");
      return;
    }

    const section = el("section", undefined, "chrge-alerts");
    section.id = "chrgeAlerts";
    section.append(el("h3", "Opportunity alerts"));
    section.append(el(
      "p",
      "Manually check for newly discovered matches. " +
      "No background monitoring, email or push notifications " +
      "are active. History is stored only in this browser.",
      "note"
    ));

    const controls = el("div", undefined, "chrge-alert-controls");

    const permitLabel = el("label");
    const permitInput = el("input");
    permitInput.type = "checkbox";
    permitInput.checked = true;
    permitLabel.append(permitInput, " Commercial permits");

    const tenderLabel = el("label");
    const tenderInput = el("input");
    tenderInput.type = "checkbox";
    tenderInput.checked = true;
    tenderLabel.append(tenderInput, " Government tenders");

    const thresholdLabel = el("label");
    thresholdLabel.append("Minimum relevance ");
    const thresholdInput = el("select");
    thresholdInput.setAttribute(
      "aria-label", "Minimum alert relevance"
    );

    for (const score of [40,50,60,70,80,90]) {
      const option = el("option", score + "/100");
      option.value = String(score);
      thresholdInput.append(option);
    }
    thresholdInput.value = "60";
    thresholdLabel.append(thresholdInput);

    controls.append(permitLabel, tenderLabel, thresholdLabel);

    const button = el("button", "Check for new matches", "btn dark");
    button.type = "button";

    const status = el("p", "Sign in to check matches.", "note");
    status.setAttribute("role", "status");

    const list = el("div", undefined, "chrge-alert-list");

    section.append(controls, button, status, list);
    parent.append(section);

    function preferences() {
      return {
        permits: permitInput.checked,
        tenders: tenderInput.checked,
        threshold: Number(thresholdInput.value)
      };
    }

    function fillPreferences(p) {
      permitInput.checked = p.permits;
      tenderInput.checked = p.tenders;
      thresholdInput.value = String(p.threshold);
    }

    async function getUid() {
      const auth = window.chrgeSupabase?.auth;
      if (!auth) return null;
      const {data, error} = await auth.getSession();
      if (error) throw error;
      return data?.session?.user?.id || null;
    }

    let activeUid = null;
    let version = 0;

    async function syncAccount() {
      const ticket = ++version;

      try {
        const current = await getUid();
        if (ticket !== version) return;
        if (current === activeUid) return;

        activeUid = current;
        list.replaceChildren();

        const saved = current ? read(current) : null;
        fillPreferences(saved?.preferences || cloneDefaults());

        status.textContent = !current
          ? "Sign in to check matches."
          : saved?.lastChecked
            ? "Previous check: " +
              new Date(saved.lastChecked).toLocaleString()
            : "No previous match checks on this browser.";
      } catch {
        status.textContent = "Could not verify account.";
      }
    }

    for (const input of [
      permitInput, tenderInput, thresholdInput
    ]) {
      input.addEventListener("change", async () => {
        try {
          const uid = await getUid();
          if (!uid) throw new Error("Sign in first");
          savePreferences(uid, preferences());
          status.textContent =
            "Preferences saved on this browser.";
        } catch (error) {
          status.textContent =
            "Preferences not saved: " + error.message;
        }
      });
    }

    button.addEventListener("click", async () => {
      button.disabled = true;
      list.replaceChildren();

      try {
        const uid = await getUid();
        if (!uid) throw new Error("Sign in first");

        const profile = {
          services: String(
            form.elements.services?.value || ""
          ).trim(),
          regions: String(
            form.elements.regions?.value || ""
          ).trim(),
          projects: String(
            form.elements.projects?.value || ""
          ).trim()
        };

        if (!profile.services) {
          throw new Error("Add your company services first");
        }

        const permits = typeof window.chrgeGetPermitCandidates
          === "function"
          ? window.chrgeGetPermitCandidates() : [];

        const tenders = window.chrgeTenderMatch
          ?.embeddedTenders?.() || [];

        if (!Array.isArray(permits) ||
            !Array.isArray(tenders) ||
            (!permits.length && !tenders.length)) {
          throw new Error("Opportunity records not available");
        }

        const result = scan(
          uid, profile, permits, tenders, preferences()
        );

        status.textContent = result.firstRun
          ? "Baseline created: " + result.baselineCount +
            " matching opportunities. Future checks will " +
            "highlight newly discovered IDs."
          : result.newItems.length
            ? result.newItems.length +
              " newly discovered matches."
            : "No newly discovered matches since your last check.";

        const display = result.firstRun
          ? result.items.slice(0, 12)
          : result.newItems.slice(0, 12);

        if (!display.length) {
          list.append(el("p", "Nothing new to show.", "note"));
        }

        for (const item of display) {
          const card = el(
            "article", undefined, "chrge-alert-item"
          );
          card.append(el("strong", item.title));
          card.append(el(
            "p",
            (item.type === "permit" ? "Permit" : "Tender") +
            " · " + item.detail +
            " · Relevance " + item.score + "/100",
            "note"
          ));
          card.append(el(
            "p", "Matched: " + item.reason, "note"
          ));
          list.append(card);
        }
      } catch (error) {
        status.textContent =
          "Check unavailable: " + error.message;
      } finally {
        button.disabled = false;
      }
    });

    window.chrgeSupabase?.auth?.onAuthStateChange?.(() => {
      setTimeout(() => { void syncAccount(); }, 0);
    });

    void syncAccount();
  }

  window.chrgeOpportunityAlerts = Object.freeze({
    read, scan, matches, savePreferences,
    defaults: DEFAULTS
  });

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded", init, {once:true}
    );
  } else {
    init();
  }
})();
