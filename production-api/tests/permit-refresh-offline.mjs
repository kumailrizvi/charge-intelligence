
import vm from "node:vm";
import assert from "node:assert/strict";

const actualFunction = "async function refreshPermitsIfDue() {\n    if (document.visibilityState !== \"visible\") return;\n    if (permitLoadPromise) return;\n    if (permitLastRefreshAt &&\n        Date.now() - permitLastRefreshAt < PERMIT_REFRESH_MS) return;\n\n    try {\n      const { data: { session }, error } =\n        await authClient.auth.getSession();\n      if (error || !session?.user?.id) return;\n\n      await loadAuthenticatedPermits(session.user.id, true);\n    } catch (error) {\n      console.warn(\"CHRGE: Permit refresh check failed.\", error);\n    }\n  }";
const intervalExpression = "15 * 60 * 1000";

let passed = 0;
let total = 0;

async function test(name, callback) {
  total++;
  try {
    await callback();
    passed++;
    console.log("PASS:", name);
  } catch (error) {
    console.log("FAIL:", name, "-", error.message);
  }
}

function setup(options = {}) {
  const calls = [];

  const state = {
    document: {
      visibilityState: options.visibility || "visible"
    },
    permitLoadPromise: options.loading
      ? Promise.resolve()
      : null,
    permitLastRefreshAt: 0,
    authClient: {
      auth: {
        getSession: async () => {
          if (options.authThrows) {
            throw new Error("Simulated auth failure");
          }

          return {
            data: {
              session: options.userId === null
                ? null
                : {user:{id:options.userId || "test-account-a"}}
            },
            error: options.authError
              ? new Error("Simulated session error")
              : null
          };
        }
      }
    },
    loadAuthenticatedPermits: async (...args) => {
      calls.push(args);
      if (options.loadThrows) {
        throw new Error("Simulated permit API outage");
      }
    },
    console: {
      warn: () => {}
    }
  };

  const setupCode =
    `const PERMIT_REFRESH_MS = ${intervalExpression};\n` +
    actualFunction +
    "\nglobalThis.__refresh = refreshPermitsIfDue;" +
    "\nglobalThis.__interval = PERMIT_REFRESH_MS;";

  vm.runInNewContext(setupCode, state, {
    timeout: 2000
  });

  state.permitLastRefreshAt = options.lastRefreshAt ??
    (Date.now() - state.__interval - 1000);

  return {state, calls};
}

await test("Refresh is skipped in hidden tab", async () => {
  const {state, calls} = setup({visibility:"hidden"});
  await state.__refresh();
  assert.equal(calls.length, 0);
});

await test("Pending load prevents duplicate refresh", async () => {
  const {state, calls} = setup({loading:true});
  await state.__refresh();
  assert.equal(calls.length, 0);
});

await test("Recent successful refresh skips request", async () => {
  const {state, calls} = setup({
    lastRefreshAt:Date.now()
  });
  await state.__refresh();
  assert.equal(calls.length, 0);
});

await test("Missing session blocks refresh", async () => {
  const {state, calls} = setup({userId:null});
  await state.__refresh();
  assert.equal(calls.length, 0);
});

await test("Authentication error blocks refresh", async () => {
  const {state, calls} = setup({authError:true});
  await state.__refresh();
  assert.equal(calls.length, 0);
});

await test("Authenticated due refresh executes", async () => {
  const {state, calls} = setup();
  await state.__refresh();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "test-account-a");
  assert.equal(calls[0][1], true);
});

await test("Auth exception does not crash refresh", async () => {
  const {state, calls} = setup({authThrows:true});
  await state.__refresh();
  assert.equal(calls.length, 0);
});

await test("Permit outage is handled", async () => {
  const {state, calls} = setup({loadThrows:true});
  await state.__refresh();
  assert.equal(calls.length, 1);
});

await test("Actual refresh interval is positive", async () => {
  const {state} = setup();
  assert.ok(Number.isFinite(state.__interval));
  assert.ok(state.__interval > 0);
});

console.log(`RESULT: ${passed}/${total} passed`);

if (passed !== total) {
  process.exitCode = 1;
}
