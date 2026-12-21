(function () {
  "use strict";

  const API_URL = "http://localhost:3001";

  async function loadLivePermits() {
    const client = window.chrgeSupabase;

    if (!client) throw new Error("Supabase client unavailable");
    if (typeof window.chrgeConvertPermit !== "function") {
      throw new Error("Permit converter unavailable");
    }

    const { data: { session }, error } = await client.auth.getSession();

    if (error || !session) {
      throw new Error("Please sign in to load permits");
    }

    const all = [];
    const limit = 500;
    let page = 0;
    let total = null;

    while (true) {
      const response = await fetch(
        `${API_URL}/api/permits?limit=${limit}&page=${page}`,
        {
          headers: {
            Authorization: `Bearer ${session.access_token}`
          }
        }
      );

      if (!response.ok) {
        throw new Error(`Permit API returned HTTP ${response.status}`);
      }

      const result = await response.json();
      const batch = result.data;

      if (!Array.isArray(batch)) {
        throw new Error("Invalid permit API response");
      }

      total = result.count;
      all.push(...batch.map(window.chrgeConvertPermit));

      console.log(`Loaded ${all.length} of ${total} permits`);

      if (batch.length === 0 || all.length >= total) break;

      page++;

      if (page > 100) {
        throw new Error("Permit pagination safety limit reached");
      }
    }

    return all;
  }

  window.chrgeLoadLivePermits = loadLivePermits;
})();
