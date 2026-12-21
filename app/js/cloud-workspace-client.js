(() => {
  "use strict";

  const BASE = "http://127.0.0.1:3001/api/";
  const WRITES_ENABLED = false;

  const ROUTES = Object.freeze({
    profile: "company-profile",
    alerts: "opportunity-alert-state",
    opportunities: "saved-opportunities",
    searches: "saved-searches"
  });

  async function credentials() {
    const auth = window.chrgeSupabase?.auth;

    if (!auth) {
      throw new Error("Supabase authentication unavailable");
    }

    const {data, error} = await auth.getSession();

    if (error) throw error;

    const token = data?.session?.access_token;
    const uid = data?.session?.user?.id;

    if (!token || !uid) {
      throw new Error("Sign in to CHRGE first");
    }

    const verified = await auth.getUser(token);

    if (verified.error || verified.data?.user?.id !== uid) {
      throw new Error("Account verification failed");
    }

    return {token, uid};
  }

  async function request(route, method = "GET", body = null) {
    if (!Object.hasOwn(ROUTES, route)) {
      throw new Error("Invalid workspace endpoint");
    }

    if (method !== "GET" && !WRITES_ENABLED) {
      throw new Error(
        "Cloud writes are disabled pending approval"
      );
    }

    const {token} = await credentials();

    const options = {
      method,
      headers: {
        Authorization: "Bearer " + token
      },
      cache: "no-store"
    };

    if (body !== null) {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(body);
    }

    const response = await fetch(BASE + ROUTES[route], options);

    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error("Cloud returned an invalid response");
    }

    if (!response.ok) {
      throw new Error(
        result.error ||
        "Cloud request failed: HTTP " + response.status
      );
    }

    return result;
  }

  const client = Object.freeze({
    writeEnabled: WRITES_ENABLED,

    getProfile: () => request("profile"),
    getAlerts: () => request("alerts"),
    getOpportunities: () => request("opportunities"),
    getSearches: () => request("searches"),

    saveProfile: profile =>
      request("profile", "PUT", {profile}),

    saveAlerts: state =>
      request("alerts", "PUT", state),

    saveOpportunity: item =>
      request("opportunities", "POST", item),

    removeOpportunity: (type, id) =>
      request("opportunities", "DELETE", {type, id}),

    createSearch: search =>
      request("searches", "POST", search),

    renameSearch: (id, name) =>
      request("searches", "PATCH", {id, name}),

    removeSearch: id =>
      request("searches", "DELETE", {id})
  });

  window.chrgeCloudWorkspaceClient = client;
})();
