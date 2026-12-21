
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.argv[2];
const temp = fs.mkdtempSync(
  path.join(os.tmpdir(), "chrge-security-")
);

const original = {
  profile: fs.readFileSync(
    path.join(root, "production-api/api/company-profile.js"),
    "utf8"
  ),
  alerts: fs.readFileSync(
    path.join(root, "production-api/api/opportunity-alert-state.js"),
    "utf8"
  )
};

const mock = `
export async function authorize(req, res) {
  if (req.forceAuthError) throw Error("auth unavailable");
  return req.auth || null;
}
`;

fs.writeFileSync(path.join(temp, "_mock.mjs"), mock);

for (const [key, source] of Object.entries(original)) {
  if (!source.includes("from './_saved.js'")) {
    throw new Error("Unrecognized authentication import: " + key);
  }

  fs.writeFileSync(
    path.join(temp, key + ".mjs"),
    source.replace(
      "from './_saved.js'",
      "from './_mock.mjs'"
    )
  );
}

let passed = 0;
let total = 0;

const test = async (name, task) => {
  total++;
  try {
    await task();
    passed++;
    console.log("PASS:", name);
  } catch (error) {
    console.log("FAIL:", name, error.message);
  }
};

let writes = [];
let reads = [];
let dbFail = false;

function database() {
  return {
    from(table) {
      const query = {
        select(fields) {
          this.fields = fields;
          return this;
        },
        eq(field, value) {
          reads.push({table, field, value});
          return this;
        },
        async maybeSingle() {
          return {
            data: null,
            error: dbFail ? {message:"test failure"} : null
          };
        },
        async upsert(row, options) {
          writes.push({table, row, options});
          return {
            error: dbFail ? {message:"test failure"} : null
          };
        }
      };
      return query;
    }
  };
}

const db = database();

function request(method, body, user = "user-A") {
  return {
    method, body,
    auth: user ? {db, user:{id:user}} : null
  };
}

function response() {
  return {
    statusCode:200,
    headers:{},
    headersSent:false,
    setHeader(name,value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode=code;
      return this;
    },
    json(value) {
      this.body=value;
      this.headersSent=true;
      return this;
    }
  };
}

async function call(handler, req) {
  const res=response();
  await handler(req,res);
  return res;
}

try {
  const profile = (await import(
    pathToFileURL(path.join(temp,"profile.mjs")).href
  )).default;

  const alerts = (await import(
    pathToFileURL(path.join(temp,"alerts.mjs")).href
  )).default;

  await test("Profile: anonymous access denied", async () => {
    const r=await call(profile,request("GET",null,null));
    assert.equal(r.statusCode,401);
  });

  await test("Alerts: anonymous access denied", async () => {
    const r=await call(alerts,request("GET",null,null));
    assert.equal(r.statusCode,401);
  });

  await test("Profile: GET belongs to user A", async () => {
    reads=[];
    const r=await call(profile,request("GET",null,"user-A"));
    assert.equal(r.statusCode,200);
    assert(reads.some(x =>
      x.table==="company_profiles" &&
      x.field==="user_id" && x.value==="user-A"
    ));
  });

  await test("Alerts: GET belongs to user B", async () => {
    reads=[];
    const r=await call(alerts,request("GET",null,"user-B"));
    assert.equal(r.statusCode,200);
    assert(reads.some(x =>
      x.table==="opportunity_alert_state" &&
      x.field==="user_id" && x.value==="user-B"
    ));
  });

  await test("Profile: write uses authenticated user", async () => {
    writes=[];
    const r=await call(profile,request("PUT",{
      profile:{name:"Example Company",services:"Solar"}
    },"user-B"));
    assert.equal(r.statusCode,200);
    assert(writes.some(x =>
      x.table==="company_profiles" &&
      x.row.user_id==="user-B"
    ));
  });

  await test("Profile: injected user ID rejected", async () => {
    const r=await call(profile,request("PUT",{
      user_id:"user-A",
      profile:{name:"Example",user_id:"user-A"}
    },"user-B"));
    assert.equal(r.statusCode,400);
  });

  await test("Profile: unexpected field rejected", async () => {
    const r=await call(profile,request("PUT",{
      profile:{admin:true}
    }));
    assert.equal(r.statusCode,400);
  });

  await test("Profile: array rejected", async () => {
    const r=await call(profile,request("PUT",{
      profile:[1,2,3]
    }));
    assert.equal(r.statusCode,400);
  });

  await test("Profile: oversized input rejected", async () => {
    const r=await call(profile,request("PUT",{
      profile:{services:"x".repeat(65000)}
    }));
    assert.equal(r.statusCode,400);
  });

  await test("Alerts: valid preferences accepted", async () => {
    writes=[];
    const r=await call(alerts,request("PUT",{
      preferences:{
        permits:true,tenders:false,threshold:70
      },
      seen:{"tender:test":"2026-11-20T15:00:00Z"},
      last_checked_at:"2026-11-20T15:00:00Z"
    }));
    assert.equal(r.statusCode,200);
    assert(writes.some(x =>
      x.table==="opportunity_alert_state" &&
      x.row.user_id==="user-A"
    ));
  });

  await test("Alerts: invalid threshold rejected", async () => {
    const r=await call(alerts,request("PUT",{
      preferences:{
        permits:true,tenders:true,threshold:101
      },
      seen:{}
    }));
    assert.equal(r.statusCode,400);
  });

  await test("Alerts: malformed seen history rejected", async () => {
    const r=await call(alerts,request("PUT",{
      preferences:{
        permits:true,tenders:true,threshold:60
      },
      seen:{"permit:test":123}
    }));
    assert.equal(r.statusCode,400);
  });

  await test("Alerts: invalid timestamp rejected", async () => {
    const r=await call(alerts,request("PUT",{
      preferences:{
        permits:true,tenders:true,threshold:60
      },
      seen:{},
      last_checked_at:"not-a-date"
    }));
    assert.equal(r.statusCode,400);
  });

  await test("Profile: database errors handled", async () => {
    dbFail=true;
    try {
      const r=await call(profile,request("GET"));
      assert.equal(r.statusCode,500);
    } finally {
      dbFail=false;
    }
  });

  await test("Alerts: database errors handled", async () => {
    dbFail=true;
    try {
      const r=await call(alerts,request("GET"));
      assert.equal(r.statusCode,500);
    } finally {
      dbFail=false;
    }
  });

  await test("Authentication errors do not bypass checks", async () => {
    const req=request("GET");
    req.forceAuthError=true;
    const r=await call(profile,req);
    assert.equal(r.statusCode,500);
  });

  await test("Unsupported HTTP methods rejected", async () => {
    const a=await call(profile,request("DELETE"));
    const b=await call(alerts,request("POST"));
    assert.equal(a.statusCode,405);
    assert.equal(b.statusCode,405);
  });

  await test("API responses disable caching", async () => {
    const a=await call(profile,request("GET"));
    const b=await call(alerts,request("GET"));
    assert.equal(a.headers["Cache-Control"],"no-store");
    assert.equal(b.headers["Cache-Control"],"no-store");
  });

  console.log(`RESULT: ${passed}/${total} passed`);
  if (passed!==total) process.exitCode=1;
} finally {
  fs.rmSync(temp,{recursive:true,force:true});
}
