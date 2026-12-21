const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const code = fs.readFileSync(
  "app/js/chrge-opportunity-intelligence.js","utf8"
);
const ctx = {window:{}};
vm.runInNewContext(code,ctx);

const ai = ctx.window.chrgeOpportunityIntelligence;
let passed = 0;

function check(name,fn) {
  fn();
  passed++;
  console.log("PASS:",name);
}

const records = [
  {id:"1",title:"Solar photovoltaic installation",
   description:"Solar panels on residential roof",
   city:"Toronto",address:"Test Street"},
  {id:"2",title:"Residential basement renovation",
   description:"Renovate single-family dwelling",
   city:"Mississauga"},
  {id:"3",title:"New detached home construction",
   description:"Construct new dwelling",city:"Brampton"},
  {id:"4",title:"Roof replacement",
   description:"Commercial roof replacement",city:"Toronto"},
  {id:"5",title:"Office software procurement",
   description:"Cloud IT services",city:"Toronto"},
  {id:"6",title:"Electrical service upgrade",
   description:"Residential house panel upgrade",city:"Oakville"}
];

check("130A: engine installed",() => assert.ok(ai));
check("130A: local-only engine",() =>
  assert.equal(ai.mode,"local-rules"));
check("130A: cloud writes disabled",() =>
  assert.equal(ai.cloudWritesEnabled,false));
check("130A: natural-language solar query",() =>
  assert.equal(ai.search(records,"find solar projects Toronto")[0].id,"1"));
check("130A: generic software search retained",() =>
  assert.equal(ai.search(records,"software procurement")[0].id,"5"));
check("130A: no search terms gives no results",() =>
  assert.equal(ai.search(records,"show me").length,0));
check("130A: output capped",() =>
  assert.ok(ai.search(records,"Toronto",{limit:2}).length<=2));
check("130A: malformed data ignored",() =>
  assert.equal(ai.search([null,{},17],"solar").length,0));
check("130B: renovation classified",() =>
  assert.equal(ai.classify(ai.normalize(records[1])).renovation,true));
check("130B: new residential classified",() =>
  assert.equal(ai.classify(ai.normalize(records[2])).newResidential,true));
check("130B: commercial roof not residential",() =>
  assert.equal(ai.classify(ai.normalize(records[3])).residential,"unconfirmed"));
check("130B: residential query finds home",() =>
  assert.ok(ai.search(records,"residential homes").length>=1));
check("130C: explicit solar evidence",() =>
  assert.equal(ai.classify(ai.normalize(records[0])).solar,"explicit"));
check("130C: roof is inference, not confirmed",() =>
  assert.equal(ai.classify(ai.normalize(records[3])).solar,"inferred"));
check("130C: electrical upgrade is inference",() =>
  assert.equal(ai.classify(ai.normalize(records[5])).solar,"inferred"));
check("130C: unrelated IT not solar",() =>
  assert.equal(ai.classify(ai.normalize(records[4])).solar,"none"));
check("130C: no false solar confirmation",() =>
  assert.equal(ai.classify(ai.normalize(records[3])).evidence
    .includes("not confirmed"),true));
check("Security: no fetch or cloud API calls",() =>
  assert.equal(/\bfetch\s*\(|XMLHttpRequest|\.from\s*\(/.test(code),false));
check("Security: no localStorage writes",() =>
  assert.equal(/localStorage\.setItem/.test(code),false));
check("Data: duplicate source records suppressed",() =>
  assert.equal(ai.search([records[0],records[0]],"solar").length,1));

console.log("\n=== STEPS 130A-130C COMPLETE ===");
console.log("Tests passed:",passed+"/20");
console.log("Supabase writes: 0");
console.log("Deployments: 0");
