(() => {
  "use strict";

  function displayPermitStatus(value) {
    const status = String(value ?? "").trim();
    if (!status) return "Unavailable";
    return status.replace(/\b(issued|applied)\b/gi,
      word => word.charAt(0).toUpperCase() +
        word.slice(1).toLowerCase());
  }


  // Read-only, deterministic opportunity intelligence.
  // No LLM calls, external requests, or database writes.
  const MAX_RESULTS = 30;

  const patterns = Object.freeze({
    solar: /\b(solar|photovoltaic|pv panels?|solar panels?|solar array|rooftop pv)\b/i,
    solarPotential: /\b(roof replacement|reroof|re-roof|roof renovation|electrical service upgrade|panel upgrade)\b/i,
    residential: /\b(residential|single.family|detached|semi.detached|townhome|townhouse|dwelling|house|home construction|duplex|triplex)\b/i,
    renovation: /\b(renovat|remodel|addition|alteration|basement finish|basement apartment|interior finish|retrofit|extension|repair)\w*/i,
    newBuild: /\b(new (house|home|dwelling|residence|residential|single.family)|construct (a |one )?(house|home|dwelling)|new build|new construction)\b/i,
    commercial: /\b(commercial|warehouse|industrial|office building|retail plaza|shopping mall)\b/i
  });

  const stop = new Set([
    "a","an","the","in","at","near","for","to","of","on",
    "and","or","show","find","give","me","which","what",
    "are","is","with","all","opportunities","opportunity",
    "permits","permit","projects","project","leads","lead",
    "please","around","from","work"
  ]);

  function text(value) {
    return typeof value === "string" ? value : "";
  }

  function normalize(record, kind = "permit") {
    if (!record || typeof record !== "object") return null;
    const details = record.properties && typeof record.properties === "object"
      ? {...record.properties, ...record} : record;

    const title = text(
      details.title || details.t || details.project_name ||
      details.work_type || details.permit_type || details.wk
    );

    const description = text(
      details.description || details.d || details.work_description ||
      details.scope || details.details || details.permit_description
    );

    const address = text(
      details.address || details.site_address || details.a ||
      details.location || details.full_address
    );

    const city = text(
      details.city || details.municipality || details.ct || details.region
    );

    const id = String(
      details.id || details.external_id || details.permit_number ||
      details.permit_id || details.solicitation_number || ""
    );

    const url = text(
      details.url || details.notice_url || details.source_url ||
      details.permit_url || details.record_url ||
      details.application_url || details.document_url ||
      details.link
    );

    if (!title && !description && !address) return null;

    const recordKind =
      details.kind === "tender" ||
      details.type === "tender" ||
      Boolean(details.solicitation_number) ||
      Boolean(details.buyer)
        ? "tender" : kind;

    const pick = (...fields) => {
      for (const field of fields) {
        const value = details[field];
        if (typeof value === "string" && value.trim()) {
          return value.trim();
        }
        if (typeof value === "number" &&
            Number.isFinite(value)) {
          return String(value);
        }
      }
      return "";
    };

    return {
      id,title,description,address,city,url,
      kind:recordKind,
      municipality:pick("municipality","jurisdiction") || city,
      sourceName:pick("source_name","source","dataset"),
      permitType:pick("permit_type","work_type","category","wk"),
      status:pick("permit_status","status","stage","st"),
      appliedDate:pick("application_date","applied_date","ad"),
      issuedDate:pick("issued_date","date_issued","id8"),
      publishedDate:pick("published_on","publication_date"),
      closingDate:pick("closing_at_local","closing_date"),
      projectValue:pick(
        "construction_value","estimated_value",
        "project_value","declared_value","$"
      )
    };
  }

  function classify(item) {
    const value = [
      item.title,item.description,item.address
    ].join(" ");

    const explicitSolar = patterns.solar.test(value);
    const solarPotential =
      !explicitSolar && patterns.solarPotential.test(value);

    const residential = patterns.residential.test(value) &&
      !patterns.commercial.test(value);

    const renovation = residential &&
      patterns.renovation.test(value);

    const newResidential = residential &&
      patterns.newBuild.test(value);

    return {
      solar: explicitSolar ? "explicit"
        : solarPotential ? "inferred" : "none",
      residential: residential ? "explicit" : "unconfirmed",
      renovation,
      newResidential,
      evidence: explicitSolar
        ? "Record explicitly mentions solar"
        : solarPotential
          ? "Roof/electrical work may be relevant; solar is not confirmed"
          : ""
    };
  }

  function tokenize(query) {
    return [...new Set(
      String(query || "").toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(word => word.length >= 2 && !stop.has(word))
    )].slice(0,25);
  }

  const CITIES = [
    "Toronto","Mississauga","Brampton","Caledon",
    "Oakville","Burlington","Calgary","Edmonton",
    "Vancouver","Winnipeg"
  ];

  function requestedCity(query) {
    return CITIES.find(city =>
      new RegExp("\\b" + city + "\\b", "i")
        .test(String(query || ""))
    ) || null;
  }

  function matchesCity(item, city) {
    if (!city) return true;
    return new RegExp("\\b" + city + "\\b", "i")
      .test([item.city,item.address].join(" "));
  }

  function search(records, query, opts = {}) {
    const terms = tokenize(query);
    if (!terms.length) return [];

    const q = String(query).toLowerCase();
    const cityFilter = requestedCity(query);
    const topicTerms = terms.filter(term =>
      !CITIES.some(city => city.toLowerCase() === term)
    );
    const solarIntent = /\b(solar|photovoltaic|pv)\b/.test(q);
    const residentialIntent =
      /\b(residential|houses?|homes?|dwellings?)\b/.test(q);
    const renovationIntent =
      /\b(renovat\w*|remodel\w*|addition\w*|retrofit\w*)\b/.test(q);

    const results = [];
    const dedupe = new Set();

    for (const raw of Array.isArray(records) ? records : []) {
      const item = normalize(raw, opts.kind || "permit");
      if (!item) continue;
      if (!matchesCity(item, cityFilter)) continue;

      const classification = classify(item);
      const corpus = [
        item.title,item.description,item.address,item.city
      ].join(" ").toLowerCase();

      const key = item.kind + ":" +
        (item.id || corpus.slice(0,160));

      if (dedupe.has(key)) continue;
      dedupe.add(key);

      let score = 0;
      const reasons = [];

      for (const term of topicTerms) {
        if (corpus.includes(term)) {
          score += 3;
          reasons.push("Text matches: " + term);
        }
      }

      if (solarIntent && classification.solar !== "none") {
        score += classification.solar === "explicit" ? 12 : 4;
        reasons.push(classification.evidence);
      }

      if (residentialIntent &&
          classification.residential === "explicit") {
        score += 8;
        reasons.push("Residential terms in record");
      }

      if (renovationIntent && classification.renovation) {
        score += 8;
        reasons.push("Residential renovation terms");
      }

      // Solar intent must have solar evidence, not just a city match.
      if (solarIntent && classification.solar === "none") {
        continue;
      }

      // Location-only searches may still return records.
      if (!topicTerms.length && cityFilter && score === 0) {
        score = 1;
        reasons.push("Record matches requested city");
      }

      if (score <= 0) continue;

      results.push({
        ...item,
        classification,
        score,
        reasons: [...new Set(reasons)].slice(0,5)
      });
    }

    return results.sort((a,b) =>
      b.score-a.score || a.title.localeCompare(b.title)
    ).slice(0,Math.min(Number(opts.limit) || MAX_RESULTS,100));
  }

  function candidates() {
    const sources = [
      {kind:"permit",get:() => window.chrgeGetPermitCandidates?.()},
      {kind:"tender",get:() => window.chrgeGetTenderCandidates?.()},
      {kind:"permit",get:() => window.chrgeLivePermits},
      {kind:"tender",get:() => window.chrgeLiveTenders}
    ];

    const result = [];
    for (const source of sources) {
      try {
        const value = source.get();
        const rows = Array.isArray(value)
          ? value : Array.isArray(value?.data) ? value.data : [];

        for (const row of rows) {
          if (row && typeof row === "object") {
            result.push({...row,kind:source.kind});
          }
        }
      } catch {
        // An unavailable data source cannot interrupt the interface.
      }
    }
    return result;
  }

  const api = Object.freeze({
    normalize,classify,tokenize,search,candidates,
    openDetails: item => showOpportunityDetails(item),
    mode:"local-rules",
    cloudWritesEnabled:false
  });

  window.chrgeOpportunityIntelligence = api;

  if (typeof document === "undefined") return;

  function sourceLookup(item) {
    const reference = String(item.id || "").trim();
    const place = String(
      item.municipality || item.city || ""
    ).trim();

    if (!reference) return "";

    const query = [
      place, "building permit", reference
    ].filter(Boolean).join(" ");

    return "https://www.google.com/search?q=" +
      encodeURIComponent(query);
  }

  function showOpportunityDetails(item) {
    const existing = document.getElementById(
      "chrgeOpportunityDetailOverlay"
    );
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "chrgeOpportunityDetailOverlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute(
      "aria-label", "Opportunity details"
    );
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:10000;" +
      "background:rgba(10,25,20,.55);" +
      "display:flex;align-items:center;justify-content:center;" +
      "padding:18px";

    const content = document.createElement("article");
    content.style.cssText =
      "background:white;color:#172b26;width:min(660px,100%);" +
      "max-height:85vh;overflow:auto;padding:26px;" +
      "border-radius:15px;box-shadow:0 12px 50px #0005";

    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.style.cssText =
      "float:right;border:1px solid #aaa;background:white;" +
      "border-radius:6px;padding:7px 12px;cursor:pointer";

    const dismiss = () => overlay.remove();
    close.addEventListener("click", dismiss);

    const heading = document.createElement("h2");
    heading.textContent =
      item.title ||
      item.description?.slice(0,120) ||
      "Opportunity details";

    const category = document.createElement("p");
    category.textContent =
      item.kind === "tender"
        ? "Government tender"
        : "Building permit";

    content.append(close, heading, category);

    const fields = [
      ["Reference", item.id],
      ["Municipality", item.municipality || item.city],
      ["Address", item.address],
      ["Project type", item.permitType],
      ["Status", displayPermitStatus(item.status)],
      ["Application date", item.appliedDate],
      ["Issue date", item.issuedDate],
      ["Published date", item.publishedDate],
      ["Closing date", item.closingDate],
      ["Project value (as reported)", item.projectValue],
      ["Description", item.description],
      ["Source dataset", item.sourceName],
      ["Solar classification",
        item.classification?.solar === "none"
          ? "" : item.classification?.solar],
      ["Residential classification",
        item.classification?.residential],
      ["Solar evidence", item.classification?.evidence],
      ["Why CHRGE matched this",
        Array.isArray(item.reasons)
          ? item.reasons.join("; ") : ""]
    ];

    for (const [label, value] of fields) {
      if (!value) continue;

      const section = document.createElement("section");
      section.style.cssText =
        "padding:11px 0;border-top:1px solid #e5e8e6";

      const name = document.createElement("strong");
      name.textContent = label;

      const detail = document.createElement("p");
      detail.textContent = String(value);
      detail.style.cssText =
        "white-space:pre-wrap;overflow-wrap:anywhere;" +
        "margin:5px 0 0";

      section.append(name, detail);
      content.append(section);
    }

    const note = document.createElement("p");
    note.style.cssText =
      "font-size:13px;color:#5b6761";
    note.textContent =
      "Information comes from the available CHRGE record. " +
      "Inferred solar potential is not a confirmed solar project.";
    content.append(note);

    if (/^https:\/\//i.test(item.url || "")) {
      const source = document.createElement("a");
      source.href = item.url;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      source.textContent = "View original permit or tender source";
      source.style.cssText =
        "display:inline-block;margin-top:12px;" +
        "padding:10px 14px;background:#103d32;" +
        "color:white;border-radius:8px";
      content.append(source);
    } else {
      const missing = document.createElement("p");
      missing.textContent =
        "No verified direct permit URL in this dataset.";
      content.append(missing);

      const lookup = sourceLookup(item);
      if (lookup) {
        const link = document.createElement("a");
        link.href = lookup;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Search for original permit";
        content.append(link);
      }
    }

    const saved = window.chrgeSavedOpportunities;

    if (saved && typeof saved.save === "function" &&
        item.id && ["permit","tender"].includes(item.kind)) {
      const saveButton = document.createElement("button");
      saveButton.type = "button";
      saveButton.textContent = "Save opportunity";
      saveButton.style.cssText =
        "margin:12px 0;padding:10px 14px;" +
        "background:#103d32;color:white;" +
        "border:0;border-radius:8px;cursor:pointer";

      const feedback = document.createElement("p");
      feedback.setAttribute("role","status");

      saveButton.addEventListener("click", () => {
        try {
          const added = saved.save(
            item.kind,item.id,{
              title:item.title,
              source:item.sourceName || item.municipality
            }
          );
          feedback.textContent = added
            ? "Saved on this browser."
            : "Already saved on this browser.";
        } catch (error) {
          feedback.textContent =
            error?.message || "Could not save opportunity.";
        }
      });

      content.append(saveButton,feedback);
    }

    overlay.append(content);
    overlay.addEventListener("click", event => {
      if (event.target === overlay) dismiss();
    });

    document.body.append(overlay);
    close.focus();
  }

  function init() {
    if (document.getElementById("chrgeIntelligencePanel")) return;

    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Ask CHRGE";
    button.setAttribute("aria-expanded","false");
    button.style.cssText =
      "position:fixed;right:20px;bottom:20px;z-index:9000;" +
      "background:#103d32;color:white;border:0;border-radius:28px;" +
      "padding:12px 20px;font-weight:700;cursor:pointer;" +
      "box-shadow:0 4px 18px #0003";

    const panel = document.createElement("section");
    panel.id = "chrgeIntelligencePanel";
    panel.hidden = true;
    panel.setAttribute("aria-label","CHRGE opportunity intelligence");
    panel.style.cssText =
      "position:fixed;right:20px;bottom:76px;z-index:9000;" +
      "width:min(440px,calc(100vw - 40px));max-height:70vh;" +
      "overflow:auto;background:white;color:#172b26;" +
      "border:1px solid #ccd8d3;border-radius:16px;" +
      "padding:18px;box-shadow:0 8px 32px #0003";

    const heading = document.createElement("h3");
    heading.textContent = "Ask CHRGE · Opportunity intelligence";

    const subtitle = document.createElement("p");
    subtitle.textContent =
      "Search available permits and tenders. " +
      "Solar-fit suggestions are not confirmed solar projects.";

    const input = document.createElement("input");
    input.type = "search";
    input.placeholder = "e.g. solar roofing Toronto";
    input.setAttribute("aria-label","Opportunity search");
    input.style.cssText =
      "box-sizing:border-box;width:100%;padding:10px;" +
      "border:1px solid #aabdb4;border-radius:8px";

    const run = document.createElement("button");
    run.type = "button";
    run.textContent = "Search opportunities";
    run.style.cssText =
      "margin:10px 0;padding:10px 14px;border:0;" +
      "border-radius:8px;background:#103d32;color:white;cursor:pointer";

    const status = document.createElement("p");
    status.setAttribute("role","status");

    const output = document.createElement("div");

    function execute() {
      const all = candidates();
      const matches = search(all,input.value);
      output.replaceChildren();

      status.textContent = all.length
        ? matches.length + " relevant results from " +
          all.length + " available candidate records."
        : "No candidate records are exposed to Ask CHRGE yet. " +
          "Open the permit or tender view and try again.";

      for (const item of matches) {
        const article = document.createElement("article");
        article.style.cssText =
          "padding:12px 0;border-top:1px solid #e4eae7";

        const title = document.createElement("strong");
        title.textContent = item.title ||
          item.description.slice(0,100) || "Opportunity";

        const details = document.createElement("p");
        details.textContent = [
          item.city,item.address,
          item.classification.solar !== "none"
            ? "Solar: " + item.classification.solar : ""
        ].filter(Boolean).join(" · ");

        const why = document.createElement("small");
        why.textContent = item.reasons.join("; ");

        article.append(title,details,why);

        const actions = document.createElement("div");
        actions.style.cssText =
          "display:flex;flex-wrap:wrap;gap:12px;margin-top:10px";

        const view = document.createElement("button");
        view.type = "button";
        view.textContent = "View opportunity details";
        view.style.cssText =
          "border:1px solid #103d32;background:white;" +
          "color:#103d32;border-radius:7px;padding:7px 10px;" +
          "cursor:pointer;font-weight:600";

        view.addEventListener("click",() =>
          showOpportunityDetails(item)
        );

        actions.append(view);

        if (/^https:\/\//i.test(item.url)) {
          const link = document.createElement("a");
          link.href = item.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = "View original source";
          link.style.cssText =
            "padding:7px 0;color:#103d32;font-weight:600";
          actions.append(link);
        }

        article.append(actions);
        output.append(article);
      }
    }

    button.addEventListener("click",() => {
      panel.hidden = !panel.hidden;
      button.setAttribute("aria-expanded",String(!panel.hidden));
      if (!panel.hidden) input.focus();
    });

    run.addEventListener("click",execute);
    input.addEventListener("keydown",e => {
      if (e.key === "Enter") execute();
    });

    panel.append(heading,subtitle,input,run,status,output);
    document.body.append(panel,button);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded",init,{once:true});
  } else {
    init();
  }
})();
