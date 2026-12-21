(function () {
  "use strict";

  const API = window.chrgeApiBase || "http://localhost:3001";
  const REFRESH_MS = 15 * 60 * 1000;
  const PAGE_SIZE = 500;
  const MAX_PAGES = 20;

  let loading = false;
  let lastSuccess = 0;
  let started = false;

  function notify(message) {
    window.dispatchEvent(new CustomEvent(
      "chrge:tender-status", { detail: message }
    ));
  }

  async function fetchPage(token, page) {
    const url = new URL("/api/tenders", API);
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("page", String(page));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);

    try {
      const response = await fetch(url.toString(), {
        headers: { Authorization: "Bearer " + token },
        signal: controller.signal,
        cache: "no-store"
      });

      if (!response.ok) {
        throw new Error("Tender API HTTP " + response.status);
      }

      const result = await response.json();

      if (!Array.isArray(result.data) ||
          !Number.isSafeInteger(result.count) ||
          result.count < 0) {
        throw new Error("Invalid tender API response");
      }

      return result;
    } finally {
      clearTimeout(timer);
    }
  }

  async function refresh(force = false) {
    if (loading || document.hidden) return;
    if (!force && lastSuccess &&
        Date.now() - lastSuccess < REFRESH_MS) return;

    const client = window.chrgeSupabase;
    if (!client?.auth) return;

    loading = true;

    try {
      const { data, error } = await client.auth.getSession();
      const session = data?.session;

      if (error || !session?.access_token) {
        notify("Sign in to load live tenders. Snapshot retained.");
        return;
      }

      const all = [];
      let total = null;

      for (let page = 0; page < MAX_PAGES; page++) {
        const result = await fetchPage(
          session.access_token, page
        );

        if (total === null) total = result.count;

        if (result.count !== total) {
          throw new Error("Tender count changed during pagination");
        }

        all.push(...result.data);

        if (all.length >= total) break;

        if (!result.data.length) {
          throw new Error("Incomplete tender pagination");
        }
      }

      if (all.length !== total) {
        throw new Error("Tender pagination limit reached");
      }

      if (!all.length) {
        notify("Live tender database is empty. Snapshot retained.");
        lastSuccess = Date.now();
        return;
      }

      const normalized = all.map(t => ({
        ...t,
        id: String(t.id || ""),
        t: String(t.t || ""),
        b: String(t.b || ""),
        s: String(t.s || ""),
        p: String(t.p || ""),
        c: String(t.c || ""),
        d: String(t.d || ""),
        u: String(t.u || ""),
        n: String(t.n || ""),
        m: String(t.m || ""),
        url: String(t.url || ""),
        cat: Array.isArray(t.cat) ? t.cat : [],
        r: Array.isArray(t.r) ? t.r : [],
        a: Array.isArray(t.a) ? t.a : []
      }));

      if (normalized.some(t => !t.id || !t.t)) {
        throw new Error("Invalid tender identifiers");
      }

      const keys = normalized.map(t =>
        String(t.source || "canadabuys") + ":" + t.id
      );

      if (new Set(keys).size !== keys.length) {
        throw new Error("Duplicate tender records");
      }

      if (typeof window.chrgeApplyLiveTenders !== "function") {
        throw new Error("Tender dashboard integration unavailable");
      }

      window.chrgeApplyLiveTenders(normalized);
      lastSuccess = Date.now();

      notify(
        "Live CanadaBuys data: " +
        normalized.length.toLocaleString() +
        " records. Refreshed " +
        new Date(lastSuccess).toLocaleString() +
        ". Confirm deadlines with official sources."
      );

    } catch (e) {
      console.warn("CHRGE tender refresh:", e.message);
      notify("Live refresh unavailable. Existing tender data retained.");
    } finally {
      loading = false;
    }
  }

  function start() {
    if (started) return;
    started = true;

    const client = window.chrgeSupabase;

    if (client?.auth?.onAuthStateChange) {
      client.auth.onAuthStateChange((_event, session) => {
        if (session?.access_token) {
          setTimeout(() => refresh(true), 0);
        }
      });
    }

    void refresh(true);

    setInterval(() => {
      void refresh();
    }, 60000);

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) void refresh();
    });
  }

  window.chrgeStartTenderRefresh = function () {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start, {
        once: true
      });
    } else {
      start();
    }
  };
})();
