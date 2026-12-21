(() => {
  "use strict";

  const PREFIX = {
    profile: "chrge.company.profile.v1:",
    alerts: "chrge.alerts.v1:",
    opportunities: "chrge.saved.v2:",
    searches: "chrge.searches.v2:"
  };

  const FIELDS = [
    "name", "role", "website", "services", "regions",
    "years", "staff", "size", "insurance",
    "bonding", "certs", "projects"
  ];

  function local(prefix, uid) {
    try {
      const raw = localStorage.getItem(prefix + uid);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.keys(value).sort().map(k => [
          k, canonical(value[k])
        ])
      );
    }
    return value;
  }

  const signature = value => JSON.stringify(canonical(value));

  function profile(value) {
    if (!value || Array.isArray(value) ||
        typeof value !== "object") return null;

    const result = {};
    for (const key of FIELDS) {
      if (typeof value[key] === "string") {
        result[key] = value[key];
      }
    }
    return result;
  }

  function normalizeAlerts(value) {
    if (!value || typeof value !== "object") return null;
    const prefs = value.preferences || {};
    return {
      preferences: {
        permits: prefs.permits !== false,
        tenders: prefs.tenders !== false,
        threshold: Number.isFinite(Number(prefs.threshold))
          ? Math.max(0, Math.min(100, Number(prefs.threshold)))
          : 60
      },
      seen: value.seen || {},
      last_checked_at:
        value.last_checked_at ?? value.lastChecked ?? null
    };
  }

  const opportunityKey = x =>
    String(x.type) + ":" + String(x.id ?? x.external_id);

  const searchKey = x => signature({
    type: x.type,
    name: x.name,
    filters: x.filters
  });

  function listPlan(localRows, cloudRows, key) {
    const left = Array.isArray(localRows) ? localRows : [];
    const right = Array.isArray(cloudRows) ? cloudRows : [];

    const remote = new Map(right.map(item => [key(item), item]));
    const seen = new Set();
    const uploadCandidates = [];
    const alreadyInCloud = [];
    const duplicateLocal = [];

    for (const item of left) {
      const id = key(item);

      if (seen.has(id)) {
        duplicateLocal.push(id);
      } else if (remote.has(id)) {
        alreadyInCloud.push(id);
      } else {
        uploadCandidates.push(item);
      }

      seen.add(id);
    }

    return {
      localCount: left.length,
      cloudCount: right.length,
      uploadCandidates,
      uploadCandidateCount: uploadCandidates.length,
      alreadyInCloudCount: alreadyInCloud.length,
      duplicateLocalCount: duplicateLocal.length,
      cloudOnlyCount: right.filter(item => !seen.has(key(item))).length
    };
  }

  function singlePlan(localValue, cloudValue, normalize) {
    const left = normalize(localValue);
    const right = normalize(cloudValue);

    if (!left && !right) return "empty";
    if (left && !right) return "local-only";
    if (!left && right) return "cloud-only";

    return signature(left) === signature(right)
      ? "identical" : "conflict";
  }

  async function inspect() {
    const client = window.chrgeCloudWorkspaceClient;
    const auth = window.chrgeSupabase?.auth;

    if (!client || !auth || client.writeEnabled) {
      throw new Error("Read-only cloud client required");
    }

    const {data, error} = await auth.getUser();
    if (error || !data?.user?.id) {
      throw new Error("Sign in first");
    }

    const uid = data.user.id;

    const responses = await Promise.all([
      client.getProfile(),
      client.getAlerts(),
      client.getOpportunities(),
      client.getSearches()
    ]);

    const {data: after, error: afterError} = await auth.getUser();
    if (afterError || after?.user?.id !== uid) {
      throw new Error("Account changed during inspection");
    }

    const current = Object.fromEntries(
      Object.entries(PREFIX).map(([name, prefix]) => [
        name, local(prefix, uid)
      ])
    );

    const [p, a, o, s] = responses;

    const result = {
      mode: "read-only",
      writesPerformed: 0,
      automaticWritesAllowed: false,
      profile: singlePlan(
        current.profile, p.data?.profile, profile
      ),
      alerts: singlePlan(
        current.alerts, a.data, normalizeAlerts
      ),
      opportunities: listPlan(
        current.opportunities, o.data, opportunityKey
      ),
      searches: listPlan(
        current.searches, s.data, searchKey
      ),
      requiresExplicitReview: true,
      notes: [
        "Browser records are never overwritten",
        "Cloud-only records are never deleted",
        "Saved-search local IDs must not be sent as cloud UUIDs",
        "No operations are executed by this planner"
      ]
    };

    console.table([
      {feature: "Profile", status: result.profile},
      {feature: "Alerts", status: result.alerts},
      {
        feature: "Opportunities",
        candidates: result.opportunities.uploadCandidateCount,
        cloudOnly: result.opportunities.cloudOnlyCount
      },
      {
        feature: "Saved searches",
        candidates: result.searches.uploadCandidateCount,
        cloudOnly: result.searches.cloudOnlyCount
      }
    ]);

    return result;
  }

  window.chrgeCloudMigrationPlan = Object.freeze({
    inspect,
    writeEnabled: false
  });
})();
