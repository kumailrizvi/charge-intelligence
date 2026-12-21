(() => {
  "use strict";

  const TABLES = Object.freeze([
    "saved_opportunities",
    "saved_searches",
    "company_profiles",
    "opportunity_alert_state"
  ]);

  let running = false;

  async function check() {
    if (running) {
      throw new Error("Cloud check already running");
    }

    running = true;

    try {
      const client = window.chrgeSupabase;

      if (!client?.auth || !client?.from) {
        throw new Error("Supabase client unavailable");
      }

      const {data, error} = await client.auth.getUser();

      if (error || !data?.user?.id) {
        throw new Error("Sign in before testing cloud storage");
      }

      const userId = data.user.id;
      const counts = {};

      for (const table of TABLES) {
        const result = await client
          .from(table)
          .select("user_id", {
            count: "exact",
            head: true
          })
          .eq("user_id", userId);

        if (result.error) {
          throw new Error(
            table + ": " +
            (result.error.code || "query failed")
          );
        }

        if (!Number.isInteger(result.count) ||
            result.count < 0) {
          throw new Error(
            table + ": count unavailable"
          );
        }

        counts[table] = result.count;
      }

      return {
        ok: true,
        mode: "read-only",
        authenticated: true,
        tables: counts,
        verifiedAt: new Date().toISOString(),
        writesPerformed: 0
      };
    } finally {
      running = false;
    }
  }

  window.chrgeCloudWorkspaceReadiness = Object.freeze({
    check,
    tables: TABLES,
    mode: "read-only"
  });
})();
