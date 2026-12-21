(() => {
  "use strict";

  // Production activation requires a separate security review.
  const CLOUD_ENABLED = false;

  const KEYS = Object.freeze({
    profile: "chrge.company.profile.v1:",
    alerts: "chrge.alerts.v1:"
  });

  const allowedProfileFields = new Set([
    "name", "role", "website", "services", "regions",
    "years", "staff", "size", "insurance",
    "bonding", "certs", "projects"
  ]);

  function object(value) {
    return value !== null &&
      typeof value === "object" &&
      !Array.isArray(value);
  }

  function parse(raw) {
    if (!raw) return null;
    try {
      const value = JSON.parse(raw);
      return object(value) ? value : null;
    } catch {
      return null;
    }
  }

  function cleanProfile(value) {
    if (!object(value)) return null;
    const result = {};

    for (const [key, input] of Object.entries(value)) {
      if (!allowedProfileFields.has(key) ||
          typeof input !== "string") continue;
      result[key] = input;
    }

    return result;
  }

  function cleanAlerts(value) {
    if (!object(value)) return null;

    const prefs = object(value.preferences)
      ? value.preferences : {};

    const threshold = Number(prefs.threshold);

    return {
      preferences: {
        permits: prefs.permits !== false,
        tenders: prefs.tenders !== false,
        threshold: Number.isFinite(threshold)
          ? Math.max(0, Math.min(100, threshold))
          : 60
      },
      seen: object(value.seen) ? value.seen : {},
      lastChecked:
        typeof value.lastChecked === "string"
          ? value.lastChecked : null
    };
  }

  function snapshot(uid) {
    if (typeof uid !== "string" ||
        !uid.trim() || uid.length > 256) {
      throw new Error("Valid account ID required");
    }

    // Read-only: never modifies browser storage.
    const profile = cleanProfile(
      parse(localStorage.getItem(KEYS.profile + uid))
    );

    const alerts = cleanAlerts(
      parse(localStorage.getItem(KEYS.alerts + uid))
    );

    return {
      profile,
      alerts,
      source: "browser-local"
    };
  }

  function signature(value) {
    if (!object(value)) return null;

    function normalize(input) {
      if (Array.isArray(input)) {
        return input.map(normalize);
      }
      if (object(input)) {
        return Object.fromEntries(
          Object.keys(input).sort().map(key => [
            key, normalize(input[key])
          ])
        );
      }
      return input;
    }

    return JSON.stringify(normalize(value));
  }

  function compare(localValue, remoteValue) {
    const local = signature(localValue);
    const remote = signature(remoteValue);

    if (local === null && remote === null) {
      return "empty";
    }
    if (local !== null && remote === null) {
      return "local-only";
    }
    if (local === null && remote !== null) {
      return "cloud-only";
    }
    if (local === remote) {
      return "identical";
    }
    return "conflict";
  }

  function plan(uid, remote = {}) {
    const local = snapshot(uid);
    const cloud = object(remote) ? remote : {};

    const profile = compare(
      local.profile, cleanProfile(cloud.profile)
    );
    const alerts = compare(
      local.alerts, cleanAlerts(cloud.alerts)
    );

    return {
      accountId: uid,
      cloudEnabled: CLOUD_ENABLED,
      profile,
      alerts,
      requiresReview: [
        profile, alerts
      ].includes("conflict"),
      automaticWritesAllowed: false,
      nextAction:
        [profile, alerts].includes("conflict")
          ? "Review conflicting browser and cloud records"
          : "Await cloud migration and security approval"
    };
  }

  async function fetchRemote() {
    // This gate intentionally blocks every network attempt.
    if (!CLOUD_ENABLED) {
      return {
        available: false,
        reason: "Cloud synchronization is not activated"
      };
    }

    throw new Error(
      "Cloud client not approved for activation"
    );
  }

  window.chrgeCloudAccountSync = Object.freeze({
    snapshot,
    compare,
    plan,
    fetchRemote,
    enabled: CLOUD_ENABLED
  });
})();
