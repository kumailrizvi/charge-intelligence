
import vm from "node:vm";
import assert from "node:assert/strict";

const actual = "async function loadAuthenticatedPermits(userId, force = false) {\n    if (!userId || typeof window.chrgeLoadLivePermits !== \"function\") return;\n    if (!force && permitLoadedUserId === userId) return;\n    if (permitLoadingUserId === userId && permitLoadPromise) return permitLoadPromise;\n\n    const epoch = ++permitLoadEpoch;\n    permitLoadingUserId = userId;\n\n    const task = (async () => {\n      try {\n        const fresh = await window.chrgeLoadLivePermits();\n        if (epoch !== permitLoadEpoch) return;\n\n        const { data: { session }, error } = await authClient.auth.getSession();\n        if (error || session?.user?.id !== userId) return;\n        if (!Array.isArray(fresh) || fresh.length === 0) {\n          throw new Error(\"Live permit response was empty or invalid\");\n        }\n\n        const cat = document.querySelector(\"#pCat\").value;\n        const ward = document.querySelector(\"#pWard\").value;\n\n        PERMITS = fresh;\n        OPEN_CACHE = null;\n        permitLoadedUserId = userId;\n        permitLastRefreshAt = Date.now();\n        pState.matches = null;\n        pState.sel = null;\n        pState.pop = null;\n\n        renderRegions();\n        buildFilters();\n\n        for (const [selector, value] of [\n          [\"#pCat\", cat], [\"#pWard\", ward]\n        ]) {\n          const element = document.querySelector(selector);\n          if ([...element.options].some(o => o.value === value)) {\n            element.value = value;\n          }\n        }\n\n        renderPermits();\n        if (currentRoute === \"areas\") renderAreas();\n        if (currentRoute === \"home\") renderLanding();\n        console.info(\"CHRGE: Live permits loaded:\", PERMITS.length);\n      } catch (error) {\n        if (epoch === permitLoadEpoch) {\n          console.warn(\"CHRGE: Live permits unavailable; retaining existing data.\", error);\n        }\n      } finally {\n        if (epoch === permitLoadEpoch) {\n          permitLoadingUserId = null;\n          permitLoadPromise = null;\n        }\n      }\n    })();\n\n    permitLoadPromise = task;\n    return task;\n  }";
let passed = 0, total = 0;

async function test(name, fn) {
  total++;
  try {
    await fn();
    passed++;
    console.log("PASS:", name);
  } catch (error) {
    console.log("FAIL:", name, error.message);
  }
}

function deferred() {
  let resolve;
  const promise = new Promise(r => resolve = r);
  return {promise,resolve};
}

function setup(opts = {}) {
  const calls = {loads:0,renders:0,regions:0,filters:0};
  const fields = {
    "#pCat": {value:"hvac",options:[{value:"hvac"}]},
    "#pWard": {value:"ward-1",options:[{value:"ward-1"}]}
  };
  const get = name => {
    if (!fields[name]) throw Error("Unexpected selector: "+name);
    return fields[name];
  };

  const state = {
    window:{
      chrgeLoadLivePermits:async () => {
        calls.loads++;
        if (opts.failure) throw Error("Simulated API outage");
        if (opts.pending) return opts.pending.promise;
        return opts.rows === undefined
          ? [{id:"FRESH-1"}] : opts.rows;
      }
    },
    $:get,
    document:{querySelector:get},
    authClient:{auth:{
      getSession:async () => ({
        data:{session:opts.signedOut ? null :
          {user:{id:opts.sessionUser || "account-A"}}},
        error:null
      })
    }},
    PERMITS:[{id:"ORIGINAL-1"}],
    OPEN_CACHE:{old:true},
    permitLoadedUserId:null,
    permitLoadingUserId:null,
    permitLoadPromise:null,
    permitLoadEpoch:0,
    permitLastRefreshAt:0,
    pState:{matches:[1],sel:1,pop:1},
    currentRoute:"permits",
    renderRegions:()=>calls.regions++,
    buildFilters:()=>calls.filters++,
    renderPermits:()=>calls.renders++,
    renderAreas:()=>{},
    renderLanding:()=>{},
    console:{warn:()=>{},info:()=>{}}
  };

  vm.runInNewContext(
    actual+"\nglobalThis.runPermitLoad=loadAuthenticatedPermits;",
    state,{timeout:2000}
  );
  return {state,calls,fields};
}

await test("Successful load replaces records",async()=>{
  const {state,calls}=setup();
  await state.runPermitLoad("account-A");
  assert.equal(state.PERMITS[0].id,"FRESH-1");
  assert.equal(calls.renders,1);
});

await test("Successful load clears old cache",async()=>{
  const {state}=setup();
  await state.runPermitLoad("account-A");
  assert.equal(state.OPEN_CACHE,null);
  assert.equal(state.pState.matches,null);
  assert.ok(state.permitLastRefreshAt>0);
});

await test("Empty API response retains existing records",async()=>{
  const {state,calls}=setup({rows:[]});
  await state.runPermitLoad("account-A");
  assert.equal(state.PERMITS[0].id,"ORIGINAL-1");
  assert.equal(calls.renders,0);
});

await test("API failure retains existing records",async()=>{
  const {state,calls}=setup({failure:true});
  await state.runPermitLoad("account-A");
  assert.equal(state.PERMITS[0].id,"ORIGINAL-1");
  assert.equal(calls.renders,0);
});

await test("Account mismatch rejects results",async()=>{
  const {state,calls}=setup({sessionUser:"account-B"});
  await state.runPermitLoad("account-A");
  assert.equal(state.PERMITS[0].id,"ORIGINAL-1");
  assert.equal(calls.renders,0);
});

await test("Signed-out account rejects results",async()=>{
  const {state,calls}=setup({signedOut:true});
  await state.runPermitLoad("account-A");
  assert.equal(state.PERMITS[0].id,"ORIGINAL-1");
  assert.equal(calls.renders,0);
});

await test("Concurrent requests are deduplicated",async()=>{
  const pending=deferred();
  const {state,calls}=setup({pending});
  const first=state.runPermitLoad("account-A");
  const second=state.runPermitLoad("account-A");
  assert.equal(calls.loads,1);
  pending.resolve([{id:"CONCURRENT-1"}]);
  await Promise.all([first,second]);
  assert.equal(state.PERMITS[0].id,"CONCURRENT-1");
  assert.equal(calls.renders,1);
});

await test("Invalidated request cannot replace data",async()=>{
  const pending=deferred();
  const {state,calls}=setup({pending});
  const task=state.runPermitLoad("account-A");
  state.permitLoadEpoch++;
  pending.resolve([{id:"STALE-1"}]);
  await task;
  assert.equal(state.PERMITS[0].id,"ORIGINAL-1");
  assert.equal(calls.renders,0);
});

await test("Existing filters are preserved",async()=>{
  const {state,fields}=setup();
  await state.runPermitLoad("account-A");
  assert.equal(fields["#pCat"].value,"hvac");
  assert.equal(fields["#pWard"].value,"ward-1");
});

await test("Already loaded account avoids refetch",async()=>{
  const {state,calls}=setup();
  await state.runPermitLoad("account-A");
  await state.runPermitLoad("account-A");
  assert.equal(calls.loads,1);
});

await test("In-flight state clears after load",async()=>{
  const {state}=setup();
  await state.runPermitLoad("account-A");
  assert.equal(state.permitLoadingUserId,null);
  assert.equal(state.permitLoadPromise,null);
});

console.log(`RESULT: ${passed}/${total} passed`);
if(passed!==total)process.exitCode=1;
