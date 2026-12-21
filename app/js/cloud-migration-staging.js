(() => {
  "use strict";

  const WRITES_ENABLED = false;

  const PREFIX = Object.freeze({
    profile: "chrge.company.profile.v1:",
    alerts: "chrge.alerts.v1:",
    opportunities: "chrge.saved.v2:",
    searches: "chrge.searches.v2:"
  });

  const PROFILE_FIELDS = [
    "name", "role", "website", "services", "regions",
    "years", "staff", "size", "insurance",
    "bonding", "certs", "projects"
  ];

  function read(uid, prefix) {
    try {
      const raw = localStorage.getItem(prefix + uid);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function cleanProfile(value) {
    if (!value || typeof value !== "object" ||
        Array.isArray(value)) return null;

    const result = {};
    for (const field of PROFILE_FIELDS) {
      if (typeof value[field] === "string") {
        result[field] = value[field];
      }
    }
    return result;
  }

  function cleanAlerts(state) {
    if (!state || typeof state !== "object" ||
        Array.isArray(state)) return null;

    const p = state.preferences || {};
    const threshold = Number(p.threshold);

    return {
      preferences: {
        permits: p.permits !== false,
        tenders: p.tenders !== false,
        threshold: Number.isFinite(threshold)
          ? Math.max(0, Math.min(100, threshold))
          : 60
      },
      seen: state.seen &&
        typeof state.seen === "object" &&
        !Array.isArray(state.seen)
        ? state.seen : {},
      last_checked_at:
        state.lastChecked ?? state.last_checked_at ?? null
    };
  }

  function stageOpportunity(item) {
    if (!item || typeof item !== "object" ||
        typeof item.type !== "string" ||
        typeof item.id !== "string") return null;

    return {
      type: item.type,
      id: item.id,
      title: String(item.title || "").slice(0, 300),
      source: String(item.source || "").slice(0, 120)
    };
  }

  function stageSearch(item) {
    if (!item || typeof item !== "object" ||
        !["permit", "tender"].includes(item.type) ||
        typeof item.name !== "string" ||
        !item.name.trim() ||
        !item.filters ||
        typeof item.filters !== "object" ||
        Array.isArray(item.filters)) return null;

    return {
      type: item.type,
      name: item.name.trim().slice(0, 80),
      filters: item.filters
    };
  }

  async function prepare() {
    const auth = window.chrgeSupabase?.auth;
    const client = window.chrgeCloudWorkspaceClient;
    const planner = window.chrgeCloudMigrationPlan;

    if (!auth || !client || !planner ||
        client.writeEnabled) {
      throw new Error("Read-only workspace required");
    }

    const {data, error} = await auth.getUser();
    if (error || !data?.user?.id) {
      throw new Error("Sign in to CHRGE first");
    }

    const uid = data.user.id;
    const plan = await planner.inspect();

    const operations = [];
    const blockers = [];

    const profile = read(uid, PREFIX.profile);
    const alerts = read(uid, PREFIX.alerts);

    if (plan.profile === "local-only") {
      const cleaned = cleanProfile(profile);
      if (cleaned) {
        operations.push({
          route: "profile",
          method: "PUT",
          body: {profile: cleaned}
        });
      } else {
        blockers.push("Invalid local company profile");
      }
    } else if (plan.profile === "conflict") {
      blockers.push("Company profile conflict");
    }

    if (plan.alerts === "local-only") {
      const cleaned = cleanAlerts(alerts);
      if (cleaned) {
        operations.push({
          route: "alerts",
          method: "PUT",
          body: cleaned
        });
      } else {
        blockers.push("Invalid local alert state");
      }
    } else if (plan.alerts === "conflict") {
      blockers.push("Alert preferences conflict");
    }

    for (const item of plan.opportunities.uploadCandidates) {
      const cleaned = stageOpportunity(item);
      if (!cleaned) {
        blockers.push("Invalid saved opportunity");
      } else {
        operations.push({
          route: "opportunities",
          method: "POST",
          body: cleaned
        });
      }
    }

    for (const item of plan.searches.uploadCandidates) {
      const cleaned = stageSearch(item);
      if (!cleaned) {
        blockers.push("Invalid saved search");
      } else {
        operations.push({
          route: "searches",
          method: "POST",
          body: cleaned
        });
      }
    }

    if (plan.opportunities.duplicateLocalCount > 0) {
      blockers.push("Duplicate local opportunity IDs");
    }

    if (plan.searches.duplicateLocalCount > 0) {
      blockers.push("Duplicate local saved searches");
    }

    const {data: verified, error: verifyError} =
      await auth.getUser();

    if (verifyError || verified?.user?.id !== uid) {
      throw new Error("Account changed during staging");
    }

    return {
      mode: "dry-run",
      writesEnabled: WRITES_ENABLED,
      writesPerformed: 0,
      stagedCount: operations.length,
      byFeature: {
        profile: operations.filter(
          x => x.route === "profile").length,
        alerts: operations.filter(
          x => x.route === "alerts").length,
        opportunities: operations.filter(
          x => x.route === "opportunities").length,
        searches: operations.filter(
          x => x.route === "searches").length
      },
      blockers,
      operations,
      savedSearchIds: "New cloud UUIDs required",
      automaticSyncEnabled: false
    };
  }

  async function execute() {
    throw new Error(
      "Cloud writes remain disabled. " +
      "Only explicit, reviewed migration is permitted."
    );
  }

  window.chrgeCloudMigrationStaging = Object.freeze({
    prepare,
    execute,
    writeEnabled: WRITES_ENABLED
  });
})();
