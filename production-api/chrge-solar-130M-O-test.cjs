
const fs=require("node:fs");
const vm=require("node:vm");
const assert=require("node:assert/strict");

const engine=fs.readFileSync(
  "app/js/chrge-opportunity-intelligence.js","utf8"
);

const context={window:{}};
vm.runInNewContext(engine,context);
const ai=context.window.chrgeOpportunityIntelligence;

let passed=0;
const check=(name,fn)=>{
  fn();passed++;console.log("PASS:",name);
};

const records=[
  {id:"A",d:"INSTALL ROOF TOP SOLAR PANEL SYSTEM.",
   ct:"Toronto",a:"Test address",st:"Issued",ad:"2026-10-01"},
  {id:"B",d:"Rooftop photovoltaic panel installation",
   ct:"Vancouver"},
  {id:"C",d:"Renovate single-family dwelling",
   ct:"Mississauga"},
  {id:"D",d:"Electrical service upgrade",
   ct:"Toronto"},
  {id:"E",d:"Office software procurement",
   ct:"Toronto",type:"tender",buyer:"Public buyer"}
];

check("130M: compact city normalized",()=>{
  assert.equal(ai.normalize(records[0]).city,"Toronto");
});
check("130M: compact address normalized",()=>{
  assert.equal(ai.normalize(records[0]).address,"Test address");
});
check("130M: compact description normalized",()=>{
  assert.equal(
    ai.normalize(records[0]).description,
    "INSTALL ROOF TOP SOLAR PANEL SYSTEM."
  );
});
check("130M: compact status normalized",()=>{
  assert.equal(ai.normalize(records[0]).status,"Issued");
});
check("130M: compact application date normalized",()=>{
  assert.equal(ai.normalize(records[0]).appliedDate,"2026-10-01");
});
check("130M: explicit solar recognized",()=>{
  assert.equal(ai.classify(ai.normalize(records[0])).solar,"explicit");
});
check("130M: Toronto solar now found",()=>{
  const result=ai.search(records,"Solar projects in Toronto");
  assert.ok(result.some(x=>x.id==="A"));
});
check("130M: Vancouver excluded from Toronto",()=>{
  assert.ok(!ai.search(records,"solar in Toronto")
    .some(x=>x.id==="B"));
});
check("130M: inferred electrical lead kept separate",()=>{
  const x=ai.normalize(records[3]);
  assert.equal(ai.classify(x).solar,"inferred");
});
check("130M: multi-industry software retained",()=>{
  assert.equal(
    ai.search(records,"software procurement Toronto")[0].id,
    "E"
  );
});
check("130N: details API exposed",()=>{
  assert.equal(typeof ai.openDetails,"function");
});
check("130N: original source fallback preserved",()=>{
  assert.ok(engine.includes("A direct original-source URL"));
});
check("130O: no new network API calls",()=>{
  assert.equal(/\bfetch\s*\(|XMLHttpRequest/.test(engine),false);
});
check("130O: no automatic cloud writes",()=>{
  assert.equal(ai.cloudWritesEnabled,false);
});

console.log("\nREGRESSION TESTS:",passed+"/14 PASSED");
