
import vm from "node:vm";
import assert from "node:assert/strict";

const source = "(function () {\n  \"use strict\";\n\n  // Local prototype only. Not account-scoped persistence.\n  const LEGACY_KEY = \"chrge.searches.v1\";\n  const MAX = 100;\n\n  const PREFIX = \"chrge.searches.v2:\";\n  let activeUid = null;\n  let accountRevision = 0;\n\n  function accountKey() {\n    return activeUid ? PREFIX + activeUid : null;\n  }\n\n  function requireAccount() {\n    if (!activeUid) {\n      throw new Error(\"Sign in to manage saved searches\");\n    }\n  }\n\n  function updateAccount(uid) {\n    ++accountRevision;\n    const next = typeof uid === \"string\" && uid.trim()\n      ? uid.trim() : null;\n\n    if (next === activeUid) return;\n\n    activeUid = next;\n    window.dispatchEvent(new CustomEvent(\n      \"chrge:searches-changed\"\n    ));\n  }\n\n  async function refreshAccount() {\n    const ticket = ++accountRevision;\n    const auth = window.chrgeSupabase?.auth;\n\n    if (!auth) {\n      if (ticket === accountRevision) updateAccount(null);\n      return;\n    }\n\n    try {\n      const {data, error} = await auth.getSession();\n      if (error) throw error;\n      if (ticket !== accountRevision) return;\n      updateAccount(data?.session?.user?.id || null);\n    } catch {\n      if (ticket === accountRevision) updateAccount(null);\n    }\n  }\n\n  function startAccountSync() {\n    window.chrgeSupabase?.auth?.onAuthStateChange?.(\n      (_event, session) => {\n        updateAccount(session?.user?.id || null);\n      }\n    );\n    void refreshAccount();\n  }\n\n\n  const definitions = {\n    tender: {\n      view: \"#viewFind\",\n      fields: {\n        keyword: [\"#fq\", \"value\"],\n        category: [\"#fCat\", \"value\"],\n        region: [\"#fReg\", \"value\"],\n        closing: [\"#fClose\", \"value\"],\n        sort: [\"#fSort\", \"value\"],\n        openOnly: [\"#fOpen\", \"checked\"]\n      }\n    },\n    permit: {\n      view: \"#viewPermits\",\n      fields: {\n        keyword: [\"#chrgePermitSaveSearch\", \"value\"],\n        viewFilter: [\"#chrgeSavedPermitFilter\", \"value\"],\n        sort: [\"#chrgeSavedPermitSort\", \"value\"]\n      }\n    }\n  };\n\n  function read() {\n    if (!activeUid) return [];\n    try {\n      const value = JSON.parse(\n        localStorage.getItem(accountKey()) || \"[]\"\n      );\n      return Array.isArray(value)\n        ? value.filter(x =>\n            x && typeof x.id === \"string\" &&\n            typeof x.name === \"string\" &&\n            Object.hasOwn(definitions, x.type) &&\n            x.filters &&\n            typeof x.filters === \"object\"\n          ).slice(0, MAX)\n        : [];\n    } catch {\n      return [];\n    }\n  }\n\n  function write(items) {\n    requireAccount();\n    localStorage.setItem(\n      accountKey(), JSON.stringify(items.slice(0, MAX))\n    );\n    window.dispatchEvent(new CustomEvent(\n      \"chrge:searches-changed\"\n    ));\n  }\n\n  function save(type, name, filters) {\n    requireAccount();\n    if (!Object.hasOwn(definitions, type)) {\n      throw new Error(\"Invalid search type\");\n    }\n    if (typeof name !== \"string\" ||\n        !name.trim() || name.length > 80) {\n      throw new Error(\"Enter a search name (up to 80 characters)\");\n    }\n    if (!filters || typeof filters !== \"object\" ||\n        Array.isArray(filters)) {\n      throw new Error(\"Invalid search filters\");\n    }\n\n    const items = read();\n    if (items.length >= MAX) {\n      throw new Error(\"Saved search limit reached\");\n    }\n\n    const id = \"search-\" +\n      Date.now().toString(36) + \"-\" +\n      Math.random().toString(36).slice(2, 10);\n\n    const allowed = definitions[type].fields;\n    const clean = {};\n\n    for (const field of Object.keys(allowed)) {\n      const value = filters[field];\n      if (typeof value === \"boolean\") {\n        clean[field] = value;\n      } else {\n        clean[field] = String(value ?? \"\").slice(0, 200);\n      }\n    }\n\n    items.unshift({\n      id,\n      type,\n      name: name.trim(),\n      filters: clean,\n      created_at: new Date().toISOString()\n    });\n\n    write(items);\n    return id;\n  }\n\n  function remove(id) {\n    requireAccount();\n    const items = read();\n    const result = items.filter(x => x.id !== id);\n    if (result.length === items.length) return false;\n    write(result);\n    return true;\n  }\n\n  function rename(id, name) {\n    requireAccount();\n    if (!name || !name.trim() || name.length > 80) {\n      throw new Error(\"Invalid search name\");\n    }\n    const items = read();\n    const item = items.find(x => x.id === id);\n    if (!item) return false;\n    item.name = name.trim();\n    write(items);\n    return true;\n  }\n\n  function capture(type) {\n    const result = {};\n    for (const [name, [selector, property]] of\n      Object.entries(definitions[type].fields)) {\n      const element = document.querySelector(selector);\n      if (element) result[name] = element[property];\n    }\n    return result;\n  }\n\n  function apply(item) {\n    const definition = definitions[item.type];\n    if (!definition) return;\n\n    for (const [name, [selector, property]] of\n      Object.entries(definition.fields)) {\n      if (!Object.hasOwn(item.filters, name)) continue;\n      const element = document.querySelector(selector);\n      if (!element) continue;\n\n      const value = item.filters[name];\n\n      if (property === \"checked\") {\n        element.checked = value === true;\n      } else {\n        const desired = String(value ?? \"\");\n        if (element.tagName === \"SELECT\" &&\n            !Array.from(element.options).some(\n              option => option.value === desired\n            )) {\n          continue;\n        }\n        element.value = desired;\n      }\n\n      element.dispatchEvent(new Event(\n        property === \"checked\" ? \"change\" :\n        element.tagName === \"INPUT\" ? \"input\" : \"change\",\n        { bubbles: true }\n      ));\n    }\n  }\n\n  \n  window.chrgeSavedSearchAccount = Object.freeze({\n    refreshAccount,\n    currentAccount: () => activeUid,\n    legacyKey: LEGACY_KEY\n  });\n\n  if (document.readyState === \"loading\") {\n    document.addEventListener(\n      \"DOMContentLoaded\", startAccountSync, {once:true}\n    );\n  } else {\n    startAccountSync();\n  }\n\n  window.chrgeSavedSearches = Object.freeze({\n    all: read,\n    save,\n    remove,\n    rename\n  });\n\n  function element(tag, text) {\n    const e = document.createElement(tag);\n    if (text !== undefined) e.textContent = text;\n    return e;\n  }\n\n  function initPanel(type) {\n    const view = document.querySelector(\n      definitions[type].view\n    );\n    if (!view) return;\n\n    const section = element(\"section\");\n    section.id = \"chrgeSavedSearches-\" + type;\n    section.style.cssText =\n      \"margin:18px 0;padding:18px;\" +\n      \"border:1px solid var(--border,#d6dce4);\" +\n      \"border-radius:12px;\";\n\n    const title = element(\n      \"h2\",\n      type === \"tender\" ?\n        \"Saved tender searches\" :\n        \"Saved permit workspace searches\"\n    );\n\n    const note = element(\n      \"p\",\n      \"Save and restore your filters. Stored on this browser \" +\n      \"only; not synchronized with your account.\"\n    );\n    note.style.cssText = \"font-size:12px;opacity:.75;\";\n\n    const controls = element(\"div\");\n    controls.style.cssText =\n      \"display:flex;gap:8px;flex-wrap:wrap;margin:12px 0;\";\n\n    const input = element(\"input\");\n    input.type = \"text\";\n    input.maxLength = 80;\n    input.placeholder = \"Name this search\";\n    input.setAttribute(\"aria-label\", \"Saved search name\");\n    input.style.cssText =\n      \"flex:1;min-width:180px;padding:10px;\";\n\n    const saveButton = element(\"button\", \"Save current filters\");\n    saveButton.type = \"button\";\n    saveButton.className = \"btn small dark\";\n    controls.append(input, saveButton);\n\n    const list = element(\"div\");\n    const status = element(\"p\");\n    status.setAttribute(\"role\", \"status\");\n    status.style.cssText = \"font-size:12px;\";\n\n    section.append(title, note, controls, list, status);\n\n    // Place after the page's first heading when possible.\n    const heading = view.querySelector(\"h1\");\n    if (heading && heading.parentNode === view) {\n      heading.after(section);\n    } else {\n      view.prepend(section);\n    }\n\n    function render() {\n      list.replaceChildren();\n\n      const items = read().filter(x => x.type === type);\n\n      if (!items.length) {\n        list.append(element(\"p\", \"No saved searches yet.\"));\n        return;\n      }\n\n      for (const item of items) {\n        const row = element(\"div\");\n        row.style.cssText =\n          \"display:flex;align-items:center;gap:8px;\" +\n          \"flex-wrap:wrap;padding:10px 0;\" +\n          \"border-bottom:1px solid var(--border,#ddd);\";\n\n        const name = element(\"strong\", item.name);\n        name.style.cssText = \"flex:1;min-width:120px;\";\n\n        const use = element(\"button\", \"Apply\");\n        const edit = element(\"button\", \"Rename\");\n        const del = element(\"button\", \"Delete\");\n\n        for (const button of [use, edit, del]) {\n          button.type = \"button\";\n          button.className = \"btn small\";\n        }\n\n        use.addEventListener(\"click\", () => {\n          apply(item);\n          status.textContent =\n            'Applied filters from \"' + item.name + '\".';\n        });\n\n        edit.addEventListener(\"click\", () => {\n          const next = input.value.trim();\n          if (!next) {\n            status.textContent =\n              \"Enter a new name above before clicking Rename.\";\n            return;\n          }\n          try {\n            rename(item.id, next);\n            input.value = \"\";\n            status.textContent = \"Search renamed.\";\n          } catch (error) {\n            status.textContent = error.message;\n          }\n        });\n\n        del.addEventListener(\"click\", () => {\n          remove(item.id);\n          status.textContent = \"Saved search deleted.\";\n        });\n\n        row.append(name, use, edit, del);\n        list.append(row);\n      }\n    }\n\n    saveButton.addEventListener(\"click\", () => {\n      try {\n        save(type, input.value, capture(type));\n        input.value = \"\";\n        status.textContent = \"Search saved locally.\";\n      } catch (error) {\n        status.textContent = error.message;\n      }\n    });\n\n    window.addEventListener(\n      \"chrge:searches-changed\", render\n    );\n\n    render();\n  }\n\n  function init() {\n    for (const type of Object.keys(definitions)) {\n      initPanel(type);\n    }\n  }\n\n  if (document.readyState === \"loading\") {\n    document.addEventListener(\n      \"DOMContentLoaded\", init, { once: true }\n    );\n  } else {\n    init();\n  }\n})();\n";
const memory = new Map();
const notifications = [];
const documentListeners = {};
let uid = null;
let authListener = null;
let passed = 0;
let total = 0;

const legacy = JSON.stringify([
  {
    id:"LEGACY-SEARCH",
    type:"permit",
    name:"Existing search",
    filters:{city:"Toronto"}
  }
]);
memory.set("chrge.searches.v1", legacy);

const storage = {
  getItem:k=>memory.has(k)?memory.get(k):null,
  setItem:(k,v)=>memory.set(k,String(v)),
  removeItem:k=>memory.delete(k)
};

const windowMock = {
  chrgeSupabase:{
    auth:{
      getSession:async()=>({
        data:{session:uid?{user:{id:uid}}:null},
        error:null
      }),
      onAuthStateChange:callback=>{
        authListener=callback;
        return {data:{subscription:{unsubscribe(){}}}};
      }
    }
  },
  dispatchEvent:e=>notifications.push(e.type),
  addEventListener:()=>{}
};

const documentMock = {
  readyState:"loading",
  addEventListener:(name,callback)=>{
    (documentListeners[name] ||= []).push(callback);
  },
  getElementById:()=>null,
  querySelector:()=>null,
  querySelectorAll:()=>[]
};

vm.runInNewContext(source,{
  window:windowMock,
  document:documentMock,
  localStorage:storage,
  CustomEvent:class {
    constructor(type,init) {
      this.type=type;
      this.detail=init?.detail;
    }
  },
  crypto:{
    randomUUID:()=>String(Math.random())
  },
  console,
  Date,
  Math,
  JSON,
  setTimeout
},{timeout:3000});

const store=windowMock.chrgeSavedSearches;
const account=windowMock.chrgeSavedSearchAccount;

if (!store || !account) {
  throw new Error("Saved-search APIs failed to initialize");
}

async function check(label,fn) {
  ++total;
  try {
    await fn();
    ++passed;
    console.log("PASS:",label);
  } catch(e) {
    console.log("FAIL:",label,e.message);
  }
}

await check("Signed-out users see no searches",()=>{
  assert.equal(store.all().length,0);
});

await check("Signed-out saves are denied",()=>{
  assert.throws(
    ()=>store.save("permit","Test",{}),
    /Sign in/
  );
});

await check("Signed-out rename and remove are denied",()=>{
  assert.throws(()=>store.remove("anything"),/Sign in/);
  assert.throws(()=>store.rename("anything","New"),/Sign in/);
});

await check("Legacy searches remain unchanged",()=>{
  assert.equal(memory.get("chrge.searches.v1"),legacy);
  assert.equal(store.all().length,0);
});

// Test authentication initialization and account switching.
for (const cb of documentListeners["DOMContentLoaded"] || []) {
  cb();
}

uid="synthetic-account-A";
authListener?.("SIGNED_IN",{user:{id:uid}});
await account.refreshAccount();

await check("Account A becomes active",()=>{
  assert.equal(account.currentAccount(),uid);
});

await check("Account A can save a search",()=>{
  const result=store.save("permit","A Permit Search",{
    city:"Toronto"
  });
  assert.ok(result !== false);
  assert.equal(store.all().length,1);
});

const aId=store.all()[0]?.id;

await check("Account A search has an ID",()=>{
  assert.ok(typeof aId==="string" && aId.length>0);
});

uid="synthetic-account-B";
authListener?.("SIGNED_IN",{user:{id:uid}});
await account.refreshAccount();

await check("Account B cannot see Account A searches",()=>{
  assert.equal(store.all().length,0);
});

await check("Account B can save separately",()=>{
  store.save("permit","B Permit Search",{
    city:"Calgary"
  });
  assert.equal(store.all().length,1);
  assert.equal(store.all()[0].name,"B Permit Search");
});

const bId=store.all()[0]?.id;

uid="synthetic-account-A";
authListener?.("SIGNED_IN",{user:{id:uid}});
await account.refreshAccount();

await check("Account A search survives account switching",()=>{
  assert.equal(store.all().length,1);
  assert.equal(store.all()[0].name,"A Permit Search");
});

await check("Account A can rename its own search",()=>{
  const result=store.rename(aId,"A Renamed Search");
  assert.ok(result !== false);
  assert.equal(store.all()[0].name,"A Renamed Search");
});

await check("Account A can remove its own search",()=>{
  const result=store.remove(aId);
  assert.ok(result !== false);
  assert.equal(store.all().length,0);
});

uid="synthetic-account-B";
authListener?.("SIGNED_IN",{user:{id:uid}});
await account.refreshAccount();

await check("Account B remains unaffected",()=>{
  assert.equal(store.all().length,1);
  assert.equal(store.all()[0].id,bId);
});

uid=null;
authListener?.("SIGNED_OUT",null);

await check("Sign-out immediately hides saved searches",()=>{
  assert.equal(account.currentAccount(),null);
  assert.equal(store.all().length,0);
});

await check("Account changes notify the UI",()=>{
  assert.ok(notifications.includes("chrge:searches-changed"));
});

await check("Original legacy data preserved",()=>{
  assert.equal(memory.get("chrge.searches.v1"),legacy);
});

console.log(`RESULT: ${passed}/${total} passed`);
if (passed!==total) process.exitCode=1;
