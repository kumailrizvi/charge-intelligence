(() => {
  "use strict";

  const BASE = "http://127.0.0.1:3001/api/";
  const PREFIXES = Object.freeze({
    profile: "chrge.company.profile.v1:",
    opportunities: "chrge.saved.v2:",
    searches: "chrge.searches.v2:",
    alerts: "chrge.alerts.v1:"
  });

  const ROUTES = Object.freeze({
    profile: "company-profile",
    opportunities: "saved-opportunities",
    searches: "saved-searches",
    alerts: "opportunity-alert-state"
  });

  function readLocal(prefix, uid) {
    const raw = localStorage.getItem(prefix + uid);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function canonical(value) {
    if (Array.isArray(value)) {
      return value.map(canonical);
    }
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.keys(value).sort().map(key => [
          key, canonical(value[key])
        ])
      );
    }
    return value;
  }

  function signature(value) {
    return JSON.stringify(canonical(value));
  }

  function profileData(value) {
    if (!value || typeof value !== "object") return null;
    const copy = {...value};
    delete copy.updatedAt;
    return copy;
  }

  function alertData(value) {
    if (!value || typeof value !== "object") return null;
    return {
      preferences: value.preferences || {},
      seen: value.seen || {},
      lastChecked:
        value.lastChecked ?? value.last_checked_at ?? null
    };
  }

  function compareSingle(local, cloud) {
    if (local == null && cloud == null) return "empty";
    if (local != null && cloud == null) return "local-only";
    if (local == null && cloud != null) return "cloud-only";
    return signature(local) === signature(cloud)
      ? "identical" : "conflict";
  }

  function summarizeList(local, remote, identify, normalize) {
    const left = Array.isArray(local) ? local : [];
    const right = Array.isArray(remote) ? remote : [];
    const localMap = new Map(
      left.map(item => [identify(item), normalize(item)])
    );
    const remoteMap = new Map(
      right.map(item => [identify(item), normalize(item)])
    );

    let identical = 0;
    let conflicts = 0;
    let localOnly = 0;
    let cloudOnly = 0;

    for (const [key, value] of localMap) {
      if (!remoteMap.has(key)) {
        localOnly++;
      } else if (signature(value) === signature(remoteMap.get(key))) {
        identical++;
      } else {
        conflicts++;
      }
    }

    for (const key of remoteMap.keys()) {
      if (!localMap.has(key)) cloudOnly++;
    }

    return {
      local: left.length,
      cloud: right.length,
      identical,
      conflicts,
      localOnly,
      cloudOnly
    };
  }

  async function check() {
    const auth = window.chrgeSupabase?.auth;
    if (!auth) throw new Error("Supabase auth unavailable");

    const {data: sessionData, error: sessionError} =
      await auth.getSession();

    if (sessionError) throw sessionError;

    const token = sessionData?.session?.access_token;
    const uid = sessionData?.session?.user?.id;

    if (!token || !uid) {
      throw new Error("Sign in to CHRGE first");
    }

    const cloud = {};

    for (const [name, endpoint] of Object.entries(ROUTES)) {
      const response = await fetch(BASE + endpoint, {
        method: "GET",
        headers: {
          Authorization: "Bearer " + token
        },
        cache: "no-store"
      });

      if (!response.ok) {
        throw new Error(
          name + " endpoint returned HTTP " + response.status
        );
      }

      const result = await response.json();
      cloud[name] = result.data ?? null;
    }

    const {data: userData, error: userError} =
      await auth.getUser();

    if (userError || userData?.user?.id !== uid) {
      throw new Error("Account changed during preview");
    }

    const local = Object.fromEntries(
      Object.entries(PREFIXES).map(([name, prefix]) => [
        name, readLocal(prefix, uid)
      ])
    );

    const profile = compareSingle(
      profileData(local.profile),
      profileData(cloud.profile?.profile)
    );

    const alerts = compareSingle(
      alertData(local.alerts),
      alertData(cloud.alerts)
    );

    const opportunities = summarizeList(
      local.opportunities,
      cloud.opportunities,
      item => String(item.type) + ":" +
        String(item.id ?? item.external_id),
      item => ({
        type: item.type,
        id: item.id ?? item.external_id,
        title: item.title || "",
        source: item.source || ""
      })
    );

    // Local search IDs are not compatible with cloud UUID IDs.
    // Compare content, never infer that IDs can be reused.
    const searches = summarizeList(
      local.searches,
      cloud.searches,
      item => signature({
        type: item.type,
        name: item.name,
        filters: item.filters
      }),
      item => ({
        type: item.type,
        name: item.name,
        filters: item.filters
      })
    );

    const report = {
      mode: "read-only",
      writesPerformed: 0,
      automaticSyncEnabled: false,
      profile,
      alerts,
      opportunities,
      searches,
      requiresReview:
        profile === "conflict" ||
        alerts === "conflict" ||
        opportunities.conflicts > 0 ||
        searches.conflicts > 0,
      note: "Search IDs require explicit mapping before cloud writes."
    };

    console.table([
      {feature: "Company profile", result: profile},
      {feature: "Alerts", result: alerts},
      {
        feature: "Saved opportunities",
        result: signature(opportunities)
      },
      {
        feature: "Saved searches",
        result: signature(searches)
      }
    ]);

    console.log("Cloud preview:", report);
    return report;
  }

  window.chrgeCloudWorkspacePreview = Object.freeze({
    check,
    writeEnabled: false
  });
})();
