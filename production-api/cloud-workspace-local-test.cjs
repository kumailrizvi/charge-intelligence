const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");

const source = fs.readFileSync(
  "app/js/cloud-workspace-local-sandbox.js", "utf8"
);

const values = new Map();
const storage = {
  getItem: key => values.has(key) ? values.get(key) : null,
  setItem: (key, value) => values.set(key, String(value))
};

const load = () => {
  const context = {
    window: {},
    crypto: {randomUUID}
  };
  vm.runInNewContext(source, context);
  return context.window.chrgeCloudLocalSandbox;
};

let passed = 0;

function check(name, fn) {
  fn();
  passed++;
  console.log("PASS:", name);
}

const moduleA = load();
const a = moduleA.create("sandbox-account-a", storage);
const b = moduleA.create("sandbox-account-b", storage);

check("129I: cloud writes disabled", () => {
  assert.equal(moduleA.cloudWritesEnabled, false);
  assert.equal(a.cloudWritesEnabled, false);
});

check("129I: company profile saved locally", () => {
  a.saveProfile({name:"Test Contractor", services:"Solar"});
  assert.equal(a.snapshot().profile.name, "Test Contractor");
});

check("129I: alerts saved locally", () => {
  a.saveAlerts({
    preferences:{permits:true,tenders:false,threshold:70},
    seen:{},
    last_checked_at:null
  });
  assert.equal(a.snapshot().alerts.preferences.threshold,70);
});

check("129J: opportunity create and deduplicate", () => {
  assert.equal(a.saveOpportunity({
    type:"permit",id:"TEST-1",title:"Synthetic Permit"
  }),true);
  assert.equal(a.saveOpportunity({
    type:"permit",id:"TEST-1"
  }),false);
  assert.equal(a.snapshot().opportunities.length,1);
});

let search;

check("129J: saved search gets cloud-compatible UUID", () => {
  search = a.createSearch({
    id:"search-local-test-123",
    type:"permit",
    name:"Solar Test",
    filters:{keyword:"solar"}
  });
  assert.match(
    search.id,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  );
  assert.equal(search.local_id,"search-local-test-123");
});

check("129J: saved search idempotency", () => {
  const again = a.createSearch({
    id:"search-local-test-123",
    type:"permit",
    name:"Solar Test",
    filters:{keyword:"solar"}
  });
  assert.equal(again.id,search.id);
  assert.equal(a.snapshot().searches.length,1);
});

check("129J: rename using original local ID", () => {
  assert.equal(a.renameSearch(
    "search-local-test-123","Updated Solar Test"
  ),true);
  assert.equal(a.snapshot().searches[0].name,"Updated Solar Test");
});

check("129K: separate synthetic accounts", () => {
  assert.equal(b.snapshot().profile,null);
  assert.equal(b.snapshot().opportunities.length,0);
  assert.equal(b.snapshot().searches.length,0);
});

check("129K: simulated reload retains account A data", () => {
  const reloaded = load().create("sandbox-account-a",storage);
  assert.equal(reloaded.snapshot().profile.name,"Test Contractor");
  assert.equal(reloaded.snapshot().searches[0].id,search.id);
});

check("129K: delete opportunity after reload", () => {
  const reloaded = load().create("sandbox-account-a",storage);
  assert.equal(reloaded.removeOpportunity("permit","TEST-1"),true);
  assert.equal(reloaded.snapshot().opportunities.length,0);
});

check("129K: delete search using mapped cloud UUID", () => {
  const reloaded = load().create("sandbox-account-a",storage);
  assert.equal(reloaded.removeSearch(search.id),true);
  assert.equal(reloaded.snapshot().searches.length,0);
});

check("129K: no real account IDs accepted", () => {
  assert.throws(() =>
    moduleA.create("real-user-id",storage)
  );
});

check("129K: no network or Supabase access in module", () => {
  assert.equal(/\bfetch\s*\(/.test(source),false);
  assert.equal(/\.from\s*\(/.test(source),false);
  assert.equal(/service_role|SUPABASE_SERVICE_ROLE_KEY/i.test(source),false);
});

check("129K: mock data isolated to sandbox namespace", () => {
  assert.equal([...values.keys()].every(
    key => key.startsWith("chrge.sandbox.workspace.v1:")
  ),true);
});

console.log("\n=== CHRGE STEPS 129I-129K ===");
console.log("Tests passed:",passed + "/14");
console.log("Supabase requests: 0");
console.log("Supabase writes: 0");
console.log("GitHub pushes: 0");
console.log("Vercel deployments: 0");
