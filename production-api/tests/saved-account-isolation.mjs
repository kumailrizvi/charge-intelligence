
import vm from "node:vm";
import assert from "node:assert/strict";

const source = "(function () {\n  \"use strict\";\n\n  const PREFIX = \"chrge.saved.v2:\";\n  const LEGACY_KEY = \"chrge.saved.v1\";\n  const MAX_ITEMS = 500;\n\n  let activeUid = null;\n  let revision = 0;\n\n  function emit() {\n    window.dispatchEvent(new CustomEvent(\n      \"chrge:saved-changed\",\n      {detail:{count:all().length}}\n    ));\n  }\n\n  function setAccount(uid) {\n    revision++;\n    const next = typeof uid === \"string\" && uid.trim()\n      ? uid.trim() : null;\n\n    if (next === activeUid) return;\n\n    activeUid = next;\n    emit();\n  }\n\n  function storageKey() {\n    return activeUid ? PREFIX + activeUid : null;\n  }\n\n  function read() {\n    const key = storageKey();\n    if (!key) return [];\n\n    try {\n      const raw = localStorage.getItem(key);\n      const value = raw ? JSON.parse(raw) : [];\n\n      if (!Array.isArray(value)) return [];\n\n      return value.filter(item =>\n        item &&\n        typeof item.id === \"string\" &&\n        typeof item.type === \"string\"\n      ).slice(0, MAX_ITEMS);\n    } catch {\n      return [];\n    }\n  }\n\n  function requireAccount() {\n    if (!activeUid) {\n      throw new Error(\"Sign in to manage saved opportunities\");\n    }\n  }\n\n  function write(items) {\n    requireAccount();\n\n    const key = storageKey();\n    const value = JSON.stringify(items.slice(0, MAX_ITEMS));\n\n    localStorage.setItem(key, value);\n\n    if (localStorage.getItem(key) !== value) {\n      throw new Error(\"Saved opportunity storage verification failed\");\n    }\n\n    emit();\n  }\n\n  function itemKey(type, id) {\n    return String(type) + \":\" + String(id);\n  }\n\n  function all() {\n    return read();\n  }\n\n  function has(type, id) {\n    return read().some(item =>\n      itemKey(item.type, item.id) === itemKey(type, id)\n    );\n  }\n\n  function save(type, id, details = {}) {\n    requireAccount();\n\n    if (!type || !id) {\n      throw new Error(\"Opportunity type and ID required\");\n    }\n\n    const items = read();\n\n    if (items.some(item =>\n      itemKey(item.type, item.id) === itemKey(type, id)\n    )) return false;\n\n    items.unshift({\n      type:String(type),\n      id:String(id),\n      title:String(details.title || \"\"),\n      source:String(details.source || \"\"),\n      saved_at:new Date().toISOString()\n    });\n\n    write(items);\n    return true;\n  }\n\n  function remove(type, id) {\n    requireAccount();\n\n    const before = read();\n    const after = before.filter(item =>\n      itemKey(item.type, item.id) !== itemKey(type, id)\n    );\n\n    if (after.length === before.length) return false;\n\n    write(after);\n    return true;\n  }\n\n  function clear() {\n    requireAccount();\n    write([]);\n  }\n\n  async function refreshAccount() {\n    const ticket = ++revision;\n    const auth = window.chrgeSupabase?.auth;\n\n    if (!auth) {\n      if (ticket === revision) setAccount(null);\n      return;\n    }\n\n    try {\n      const {data, error} = await auth.getSession();\n      if (error) throw error;\n\n      if (ticket !== revision) return;\n\n      setAccount(data?.session?.user?.id || null);\n    } catch {\n      if (ticket === revision) setAccount(null);\n    }\n  }\n\n  function start() {\n    window.chrgeSupabase?.auth?.onAuthStateChange?.(\n      (_event, session) => {\n        setAccount(session?.user?.id || null);\n      }\n    );\n\n    void refreshAccount();\n  }\n\n  window.chrgeSavedOpportunities = Object.freeze({\n    all,\n    has,\n    save,\n    remove,\n    clear,\n    refreshAccount,\n    currentAccount:() => activeUid,\n    legacyKey:LEGACY_KEY\n  });\n\n  // Wait until the application's authentication client exists.\n  if (document.readyState === \"loading\") {\n    document.addEventListener(\"DOMContentLoaded\", start, {\n      once:true\n    });\n  } else {\n    start();\n  }\n})();\n";

const memory = new Map();
const notifications = [];
let uid = null;
let authListener = null;
let passed = 0;
let total = 0;

const legacy = JSON.stringify([
  {type:"permit",id:"LEGACY-1",title:"Old saved permit"}
]);

memory.set("chrge.saved.v1",legacy);

const storage = {
  getItem:k=>memory.has(k)?memory.get(k):null,
  setItem:(k,v)=>memory.set(k,String(v)),
  removeItem:k=>memory.delete(k)
};

function session() {
  return uid ? {user:{id:uid}} : null;
}

function instance() {
  const windowMock = {
    chrgeSupabase:{
      auth:{
        getSession:async()=>({
          data:{session:session()},
          error:null
        }),
        onAuthStateChange:callback=>{
          authListener=callback;
          return {data:{subscription:{unsubscribe(){}}}};
        }
      }
    },
    dispatchEvent:event=>notifications.push(event.type)
  };

  const sandbox = {
    window:windowMock,
    localStorage:storage,
    document:{readyState:"complete"},
    CustomEvent:class {
      constructor(type,options) {
        this.type=type;
        this.detail=options?.detail;
      }
    },
    Date,
    JSON,
    console
  };

  vm.runInNewContext(source,sandbox,{timeout:2000});
  return windowMock.chrgeSavedOpportunities;
}

async function check(name,callback) {
  total++;
  try {
    await callback();
    passed++;
    console.log("PASS:",name);
  } catch(error) {
    console.log("FAIL:",name,"-",error.message);
  }
}

async function switchTo(account) {
  uid=account;
  authListener?.("SIGNED_IN",session());
  await store.refreshAccount();
}

const store=instance();
await store.refreshAccount();

await check("Signed-out account sees no saved data",async()=>{
  assert.equal(store.currentAccount(),null);
  assert.equal(store.all().length,0);
});

await check("Legacy records are never assigned automatically",async()=>{
  assert.equal(store.has("permit","LEGACY-1"),false);
  assert.equal(memory.get("chrge.saved.v1"),legacy);
});

await check("Signed-out users cannot save",async()=>{
  assert.throws(
    ()=>store.save("permit","TEST-1"),
    /Sign in/
  );
});

await switchTo("synthetic-account-A");

await check("Account A saves its own opportunity",async()=>{
  assert.equal(
    store.save("permit","A-1",{title:"Account A"}),
    true
  );
  assert.equal(store.has("permit","A-1"),true);
});

await check("Account A duplicate saves are prevented",async()=>{
  assert.equal(store.save("permit","A-1"),false);
  assert.equal(store.all().length,1);
});

await switchTo("synthetic-account-B");

await check("Account B cannot read Account A saves",async()=>{
  assert.equal(store.has("permit","A-1"),false);
  assert.equal(store.all().length,0);
});

await check("Account B saves independently",async()=>{
  store.save("tender","B-1",{title:"Account B"});
  assert.equal(store.has("tender","B-1"),true);
  assert.equal(store.has("permit","A-1"),false);
});

await switchTo("synthetic-account-A");

await check("Account A saves survive account switching",async()=>{
  assert.equal(store.has("permit","A-1"),true);
  assert.equal(store.has("tender","B-1"),false);
});

await check("Removing A's item does not affect B",async()=>{
  assert.equal(store.remove("permit","A-1"),true);
  assert.equal(store.all().length,0);
  assert.ok(memory.get("chrge.saved.v2:synthetic-account-B"));
});

await switchTo("synthetic-account-B");

await check("B's item survives A's removal",async()=>{
  assert.equal(store.has("tender","B-1"),true);
});

await check("Clear affects only current account",async()=>{
  store.clear();
  assert.equal(store.all().length,0);
  assert.equal(
    JSON.parse(memory.get(
      "chrge.saved.v2:synthetic-account-A"
    )).length,0
  );
});

await check("Account changes trigger UI notifications",async()=>{
  assert.ok(
    notifications.filter(x=>x==="chrge:saved-changed").length>=3
  );
});

await switchTo(null);

await check("Signing out immediately hides saved items",async()=>{
  assert.equal(store.currentAccount(),null);
  assert.equal(store.all().length,0);
  assert.throws(()=>store.clear(),/Sign in/);
});

await check("Legacy storage remains untouched",async()=>{
  assert.equal(memory.get("chrge.saved.v1"),legacy);
});

uid="synthetic-account-C";
const reloaded=instance();
await reloaded.refreshAccount();

await check("Session restoration selects the right account",async()=>{
  assert.equal(
    reloaded.currentAccount(),"synthetic-account-C"
  );
  assert.equal(reloaded.all().length,0);
});

console.log(`RESULT: ${passed}/${total} passed`);
if (passed!==total) process.exitCode=1;
