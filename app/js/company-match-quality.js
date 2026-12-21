(() => {
  "use strict";

  const DEFINITIONS = {
    cleaning: {
      profile: /\b(janitorial|cleaning|custodial|cleaners?)\b/i,
      positive: /\b(janitorial|cleaning|custodial|washroom sanitation|floor cleaning)\b/i,
      evidence: "Cleaning or custodial services"
    },
    hvac: {
      profile: /\b(hvac|heating|ventilation|air conditioning|air conditioning systems)\b/i,
      positive: /\b(hvac|ventilation|air conditioning|air handling unit|heating system|furnace|heat pump)\b/i,
      exclude: /\b(home heating fuel|fuel delivery|fuel oil|diesel supply|gasoline)\b/i,
      evidence: "HVAC or mechanical climate systems"
    },
    kitchen: {
      profile: /\b(restaurant|commercial kitchen|kitchen equipment|foodservice equipment)\b/i,
      positive: /\b(restaurant|commercial kitchen|foodservice|kitchen equipment|commercial cooking)\b/i,
      evidence: "Restaurant or commercial kitchen"
    },
    cyber: {
      profile: /\b(cybersecurity|cyber security|information security|network security|cloud security)\b/i,
      positive: /\b(cybersecurity|cyber security|information technology security|information security|network security|security threat and risk assessment)\b/i,
      evidence: "Cybersecurity or information security"
    },
    software: {
      profile: /\b(software|application development|programming|cloud platform)\b/i,
      positive: /\b(software|application development|programmer|programming|cloud-based platform|digital platform)\b/i,
      evidence: "Software or digital platforms"
    },
    electrical: {
      profile: /\b(electrical|electrician|wiring|lighting installation)\b/i,
      positive: /\b(electrical work|electrical installation|electrical systems|electrical panels|electrical upgrades?|wiring|lighting installation|electrician)\b/i,
      exclude: /\b(electric (?:bus|buses|van|vehicle|truck|car)|battery electric|electric fleet)\b/i,
      evidence: "Electrical installation or building systems"
    },
    flooring: {
      profile: /\b(flooring|floor installation|floor refinishing|floor covering)\b/i,
      positive: /\b(flooring|floor installation|floor refinishing|floor covering|carpet replacement|tile flooring)\b/i,
      evidence: "Flooring installation or refurbishment"
    },
    plumbing: {
      profile: /\b(plumbing|plumber|pipefitting)\b/i,
      positive: /\b(plumbing|plumber|pipefitting|water piping|sanitary piping)\b/i,
      evidence: "Plumbing systems"
    },
    roofing: {
      profile: /\b(roofing|roofer|roof replacement)\b/i,
      positive: /\b(roofing|roof replacement|roof repair|roof membrane)\b/i,
      evidence: "Roofing services"
    },
    landscaping: {
      profile: /\b(landscaping|landscape maintenance|groundskeeping)\b/i,
      positive: /\b(landscaping|landscape maintenance|groundskeeping|grounds maintenance)\b/i,
      evidence: "Landscaping or grounds maintenance"
    }
  };

  const STOP = new Set([
    "commercial","company","business","services","service",
    "general","projects","project","construction","building",
    "buildings","contractor","contractors","installation",
    "installations","equipment","technology","systems",
    "work","supply","supplychain","maintenance","renovation",
    "professional","office","support","operations","management"
  ]);

  function tokens(text) {
    return [...new Set(
      (String(text || "").toLowerCase().match(/[a-z]{5,}/g) || [])
    )].filter(x => !STOP.has(x));
  }

  function capabilities(profile) {
    const text = [
      profile?.services, profile?.projects
    ].filter(Boolean).join(" ");
    return Object.entries(DEFINITIONS)
      .filter(([, d]) => d.profile.test(text))
      .map(([key]) => key);
  }

  function detected(profile, text) {
    const result = [];
    for (const key of capabilities(profile)) {
      const d = DEFINITIONS[key];
      if (d.positive.test(text) &&
          !(d.exclude && d.exclude.test(text))) {
        result.push(key);
      }
    }
    return result;
  }

  function permitGeo(regions, city) {
    const value = String(regions || "").toLowerCase();
    const target = String(city || "").toLowerCase();
    if (!value.trim()) return {
      allowed:true, verified:false, reason:"Service area not specified"
    };
    if (/\b(canada|nationwide|national|all provinces)\b/.test(value)) {
      return {
        allowed:true, verified:true,
        reason:"Nationwide service area stated"
      };
    }

    const groups = {
      ontario:["toronto","mississauga","brampton","caledon",
        "oakville","burlington","markham","vaughan"],
      gta:["toronto","mississauga","brampton","caledon",
        "oakville","burlington","markham","vaughan"],
      alberta:["calgary","edmonton"],
      "british columbia":["vancouver"],
      bc:["vancouver"],
      manitoba:["winnipeg"]
    };

    const parts = value.split(/[,;/|]+/).map(x => x.trim());
    const allowed = parts.some(part =>
      part === target ||
      (groups[part] || []).includes(target)
    );

    return {
      allowed, verified:allowed,
      reason:allowed
        ? "City is inside the stated service area"
        : "City is outside the recognized service area"
    };
  }

  function evaluatePermit(profile, record) {
    if (!record || typeof record !== "object") return null;
    record = window.chrgePermitNormalize(record);
    const city = String(record.city || "");
    const geo = window.chrgeOpportunityGeography.permit(profile?.regions, city);
    if (!geo.allowed) return null;

    const text = [
      record.description, record.category, record.work_type,
      record.structure_type, record.proposed_use
    ].map(x => String(x || "")).join(" ");

    const matches = detected(profile, text).filter(key =>
      window.chrgeIndustryRelevanceGuard.permit(key, record)
    );
    if (!matches.length) return null;

    const signalValue = Number(record.signal);
    const signal = Number.isFinite(signalValue)
      ? Math.max(0, Math.min(signalValue,100)) : 0;

    const reasons = matches.map(x => DEFINITIONS[x].evidence);
    const score = Math.min(100, Math.round(
      48 + Math.min(matches.length,3) * 12 +
      (geo.verified ? 8 : 0) + signal * .1
    ));

    const url = String(record.source_url || "");
    return {
      id:String(record.id || record.permit_num || ""),
      city,
      category:String(record.category || "Other"),
      title:String(
        record.proposed_use || record.description ||
        record.work_type || "Commercial permit"
      ).slice(0,150),
      date:String(record.application_date || "").slice(0,10),
      score, signal, matched:reasons,
      locationReason:geo.reason,
      source:/^https:\/\//i.test(url) ? url : null
    };
  }

  function evaluateTender(profile, record) {
    if (!record || typeof record !== "object") return null;
    const title = String(record.t || record.title || "");
    const description = String(record.d || record.description || "");
    if (!title) return null;
    const tenderGeo = window.chrgeOpportunityGeography.tender(profile?.regions, record);
    if (!tenderGeo.allowed) return null;
    if (!window.chrgeTenderDateQuality.isCandidate(record)) return null;

    const categories = capabilities(profile);
    if (!categories.length) return null;

    const combined = title + " " + description;
    const relevant = detected(profile, combined).filter(key =>
      window.chrgeIndustryRelevanceGuard.tender(key, record)
    );
    if (!relevant.length) return null;

    const titleRelevant = detected(profile, title).filter(key =>
      relevant.includes(key)
    );
    const titleMatches = titleRelevant.map(
      key => DEFINITIONS[key].evidence
    );
    const otherMatches = relevant
      .filter(x => !titleRelevant.includes(x))
      .map(key => DEFINITIONS[key].evidence);

    // A relevant description is acceptable, but cannot rely on a
    // solicitation ID or a generic word such as "equipment".
    const score = Math.min(100,
      40 + Math.min(titleMatches.length,3)*20 +
      Math.min(otherMatches.length,3)*10
    );

    const url = String(record.url || "");
    return {
      id:String(record.id || ""),
      title,
      summary:description,
      solicitation:String(record.s || ""),
      category:String(record.cat || record.category || ""),
      buyer:String(record.b || record.buyer || ""),
      region:String(record.r || record.region || ""),
      published:String(record.p || ""),
      deadline:String(record.c || record.closing_date || ""),
      score, titleMatches, otherMatches,
      eligibility:"Not verified",
        locationReason:tenderGeo.reason,
        locationVerified:tenderGeo.verified,
      closingStatus:"Not verified",
      url:/^https:\/\//i.test(url) ? url : null
    };
  }

  function rank(evaluator, profile, records, limit) {
    if (!Array.isArray(records)) return [];
    const found = [];
    const seen = new Set();

    for (const record of records) {
      const item = evaluator(profile,record);
      if (!item) continue;
      const key = item.id || item.title + "|" + item.city;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(item);
    }

    found.sort((a,b) =>
      b.score-a.score ||
      (b.signal || 0)-(a.signal || 0) ||
      a.title.localeCompare(b.title)
    );

    return found.slice(
      0,Math.max(1,Math.min(Number(limit)||6,50))
    );
  }

  window.chrgeMatchQuality = Object.freeze({
    evaluatePermit,
    evaluateTender,
    rankPermits:(p,r,n=6)=>rank(evaluatePermit,p,r,n),
    rankTenders:(p,r,n=6)=>rank(evaluateTender,p,r,n),
    capabilities
  });
})();
