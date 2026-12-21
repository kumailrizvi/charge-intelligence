(() => {
  "use strict";

  function displayPermitStatus(value) {
    const status = String(value ?? "").trim();
    if (!status) return "Unavailable";
    return status.replace(/\b(issued|applied)\b/gi,
      word => word.charAt(0).toUpperCase() +
        word.slice(1).toLowerCase());
  }


  const TYPES = Object.freeze([
    "All residential",
    "New construction",
    "Renovations",
    "Additions",
    "Basement conversions"
  ]);

  const CITIES = [
    "All cities","Toronto","Mississauga","Brampton",
    "Caledon","Oakville","Burlington","Calgary",
    "Edmonton","Vancouver","Winnipeg"
  ];

  function element(tag, text, className = "") {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  }

  function classify(item) {
    const text = [
      item.title,item.description,item.permitType
    ].filter(Boolean).join(" ").toLowerCase();

    const residential =
      /\b(residential|dwelling|single.family|semi.detached|detached house|townhouse|townhome|duplex|triplex|fourplex|row housing|condominium|apartment building|secondary suite|basement apartment)\b/.test(text);

    const commercial =
      /\b(funeral home|long.term care|nursing home|retail|restaurant|coffee store|coffee shop|warehouse|industrial|office|commercial|veterinary|clinic|brewery|hotel|motel|shopping centre|shopping center|tenant improvement|food service)\b/.test(text);

    if (!residential || commercial) return null;

    let type = "Residential other";

    if (/\b(new dwelling|new house|new home|new residential|new detached|construct(?:ion)? of (?:a )?(?:house|home|dwelling)|new build)\b/.test(text)) {
      type = "New construction";
    } else if (/\b(basement apartment|basement conversion|secondary suite|basement finish)\b/.test(text)) {
      type = "Basement conversions";
    } else if (/\b(addition|extension|second storey|second story)\b/.test(text)) {
      type = "Additions";
    } else if (/\b(renovat\w*|remodel\w*|alteration|retrofit|repair)\b/.test(text)) {
      type = "Renovations";
    }

    return {
      type,
      evidence:"Residential terminology found in permit text",
      verifiedPropertyType:false
    };
  }

  function sourceListedContact(raw) {
    const pick = (...keys) => {
      for (const key of keys) {
        const value = raw?.[key];
        if (typeof value === "string" && value.trim()) {
          return value.trim().slice(0,250);
        }
      }
      return "";
    };

    return {
      applicantCompany:pick(
        "applicant_company","applicant_organization",
        "applicant_business_name"
      ),
      contractorCompany:pick(
        "contractor_company","contractor_business_name",
        "builder_company"
      ),
      businessEmail:pick(
        "business_email","contractor_business_email"
      ),
      businessPhone:pick(
        "business_phone","contractor_business_phone"
      )
    };
  }

  function records() {
    const ai = window.chrgeOpportunityIntelligence;
    if (!ai) return [];

    const seen = new Set();
    const output = [];

    for (const raw of ai.candidates()) {
      if (!raw || typeof raw !== "object") continue;
      if (raw.kind === "tender" || raw.type === "tender") continue;

      const item = ai.normalize(raw,"permit");
      if (!item) continue;

      const classification = classify(item);
      if (!classification) continue;

      const key = item.id || [
        item.address,item.title,item.description
      ].join(":");

      if (seen.has(key)) continue;
      seen.add(key);

      output.push({
        ...item,
        residential:classification,
        contact:sourceListedContact(raw)
      });
    }

    return output.sort((a,b) => {
      const date = x => {
        const d = Date.parse(
          x.issuedDate || x.appliedDate || x.publishedDate || ""
        );
        return Number.isFinite(d) ? d : 0;
      };
      return date(b)-date(a);
    });
  }

  function matches(rows, city, type) {
    return rows.filter(item => {
      const location = [
        item.city,item.municipality,item.address
      ].filter(Boolean).join(" ");

      if (city !== "All cities" &&
          !new RegExp("\\b"+city+"\\b","i").test(location)) {
        return false;
      }

      return type === "All residential" ||
        item.residential.type === type;
    });
  }

  function init() {
    const host = document.getElementById("viewResidential");
    const nav = document.querySelector('[data-view="residential"]');
    if (!host || !nav || host.dataset.ready) return;
    host.dataset.ready = "true";

    const style = element("style");
    style.textContent = `
      #viewResidential { padding-bottom:36px; }
      #viewResidential .res-intro {color:#5b6870;max-width:850px}
      #viewResidential .res-filters {
        display:grid;grid-template-columns:repeat(2,minmax(0,1fr));
        gap:12px;padding:16px;background:white;
        border:1px solid #e0e6df;border-radius:14px;margin:20px 0;
      }
      #viewResidential select {
        width:100%;padding:12px;border:1px solid #d5ddd5;
        border-radius:8px;background:white;
      }
      #viewResidential .res-stats {
        display:flex;flex-wrap:wrap;gap:12px;margin:18px 0;
      }
      #viewResidential .res-stat, #viewResidential article {
        background:white;border:1px solid #e0e6df;border-radius:12px;
        padding:18px;
      }
      #viewResidential .res-stat strong {
        display:block;font-size:24px;margin-top:5px;
      }
      #viewResidential .res-grid {
        display:grid;
        grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));
        gap:14px;align-items:stretch;
      }
      #viewResidential article h3 {margin:8px 0;overflow-wrap:anywhere}
      #viewResidential article p {line-height:1.5;overflow-wrap:anywhere}
      #viewResidential article button {
        padding:10px 13px;background:#103d32;color:white;
        border:0;border-radius:8px;cursor:pointer;
      }
      @media(max-width:700px) {
        #viewResidential .res-filters {grid-template-columns:1fr}
      }
    `;


    style.textContent += `
      #viewResidential .res-table-wrap {
        overflow-x:auto;
        border:1px solid #e0e6df;
        border-radius:12px;
        background:white;
        margin-top:16px;
      }
      #viewResidential .res-table {
        width:100%;
        min-width:830px;
        border-collapse:collapse;
        font-size:13px;
      }
      #viewResidential .res-table th {
        text-align:left;
        padding:13px;
        background:#f6f8f6;
        color:#526159;
        border-bottom:1px solid #e0e6df;
      }
      #viewResidential .res-table td {
        padding:13px;
        border-bottom:1px solid #edf0ed;
        vertical-align:top;
        overflow-wrap:anywhere;
      }
      #viewResidential .res-table .res-project {
        max-width:340px;
        font-weight:600;
      }
      #viewResidential .res-table summary {
        cursor:pointer;
        color:#103d32;
        font-weight:700;
      }
      #viewResidential .res-expanded {
        padding:12px;
        margin-top:10px;
        background:#f7faf8;
        border-radius:8px;
        max-width:430px;
        line-height:1.5;
      }
      #viewResidential .res-more {
        padding:10px 16px;
        margin:14px;
        background:white;
        color:#103d32;
        border:1px solid #b7cabe;
        border-radius:8px;
        cursor:pointer;
      }
    `;


    // res-redesign-v1 — scoped to Residential Intelligence only.
    style.textContent += `
      #viewResidential {
        --res-ink:#172420;
        --res-muted:#687570;
      }
      #viewResidential .res-table-wrap {
        margin-top:20px;
        overflow-x:auto;
        border:1px solid #e3e8e4;
        border-radius:14px;
        background:#fff;
      }
      #viewResidential table.res-table {
        width:100%;
        min-width:750px;
        border-collapse:separate;
        border-spacing:0;
        table-layout:fixed;
        font-size:14px;
        line-height:1.5;
      }
      #viewResidential .res-table thead th {
        background:#f8faf9;
        padding:15px 18px;
        color:#66736d;
        font-size:12px;
        font-weight:700;
        letter-spacing:.025em;
        text-transform:uppercase;
        border-bottom:1px solid #e6ebe7;
        text-align:left;
      }
      #viewResidential .res-table tbody tr.res-main td {
        padding:20px 18px;
        border-bottom:1px solid #edf0ee;
        vertical-align:middle;
        background:#fff;
      }
      #viewResidential .res-table tbody tr.res-main:hover td {
        background:#fafcfb;
      }
      #viewResidential .res-table .res-heading {
        color:#172420;
        font-size:15px;
        font-weight:700;
        line-height:1.4;
        margin-bottom:6px;
        overflow-wrap:anywhere;
      }
      #viewResidential .res-table .res-sub {
        color:#687570;
        font-size:12px;
        overflow-wrap:anywhere;
      }
      #viewResidential .res-table .res-pill {
        display:inline-block;
        padding:5px 10px;
        border-radius:99px;
        background:#edf4ef;
        color:#235342;
        font-size:12px;
        font-weight:700;
        max-width:100%;
        overflow-wrap:anywhere;
      }
      #viewResidential .res-table button.res-expand {
        border:1px solid #cbdad0;
        background:#fff;
        color:#174534;
        border-radius:8px;
        font-size:13px;
        font-weight:700;
        padding:10px 14px;
        cursor:pointer;
      }
      #viewResidential .res-table button.res-expand:hover {
        background:#edf5f0;
      }
      #viewResidential .res-table tr.res-detail-row td {
        background:#f7faf8;
        padding:20px 24px;
        border-bottom:1px solid #e1e8e3;
      }
      #viewResidential .res-detail-panel {
        display:grid;
        grid-template-columns:repeat(2,minmax(0,1fr));
        gap:18px;
        max-width:1050px;
      }
      #viewResidential .res-detail-panel p {
        margin:0;
        overflow-wrap:anywhere;
        white-space:pre-wrap;
      }
      #viewResidential .res-detail-label {
        display:block;
        color:#69766f;
        font-size:12px;
        font-weight:700;
        margin-bottom:5px;
      }
      #viewResidential .res-detail-wide {
        grid-column:1/-1;
      }
      #viewResidential .res-detail-panel button {
        width:auto;
        margin-top:8px;
      }
      #viewResidential .res-more {
        margin:16px;
        border:1px solid #bfd1c5;
        padding:11px 18px;
        border-radius:8px;
        color:#174534;
        background:white;
        font-weight:700;
      }
      @media(max-width:800px) {
        #viewResidential .res-detail-panel {
          grid-template-columns:1fr;
        }
      }
    `;

    const title = element("h1","Residential intelligence");
    const intro = element("p",
      "Explore residential construction and renovation signals from " +
      "available municipal permits. Classification is based on the " +
      "permit description and does not independently verify property use.",
      "res-intro"
    );

    const filters = element("div",undefined,"res-filters");
    const city = element("select");
    city.setAttribute("aria-label","Residential city");
    for (const name of CITIES) {
      const option = element("option",name);
      option.value = name;
      city.append(option);
    }

    const type = element("select");
    type.setAttribute("aria-label","Residential project type");
    for (const name of TYPES) {
      const option = element("option",name);
      option.value = name;
      type.append(option);
    }
    filters.append(city,type);

    const stats = element("div",undefined,"res-stats");
    const status = element("p");
    status.setAttribute("role","status");
    const grid = element("div",undefined,"res-table-wrap");

    const summary = (name,count) => {
      const node = element("div",undefined,"res-stat");
      node.append(element("span",name),element("strong",count));
      return node;
    };

    let visibleLimit = 50;

    function render() {
      const rows = matches(records(),city.value,type.value);
      stats.replaceChildren(
        summary("Matching opportunities",rows.length),
        summary("New construction",rows.filter(
          x => x.residential.type === "New construction"
        ).length),
        summary("Renovations and additions",rows.filter(
          x => ["Renovations","Additions"].includes(x.residential.type)
        ).length)
      );

      status.textContent = rows.length
        ? "Showing " + Math.min(100,rows.length) + " of " +
          rows.length + " matching records."
        : "No matching classified residential permits in the loaded data.";

      grid.replaceChildren();

      const table = element("table",undefined,"res-table");
      table.setAttribute(
        "aria-label","Residential permit opportunities"
      );

      const thead = element("thead");
      const header = element("tr");

      const columns = [
        ["Date","15%"],
        ["Opportunity","40%"],
        ["Location","22%"],
        ["Status","12%"],
        ["Details","11%"]
      ];

      for (const [name,width] of columns) {
        const th = element("th",name);
        th.scope = "col";
        th.style.width = width;
        header.append(th);
      }

      thead.append(header);
      const tbody = element("tbody");

      function cell(row) {
        const td = element("td");
        row.append(td);
        return td;
      }

      function field(panel,label,value,wide=false) {
        if (value === undefined || value === null ||
            String(value).trim() === "") return;

        const box = element("div");
        if (wide) box.className = "res-detail-wide";

        box.append(
          element("span",label,"res-detail-label"),
          element("p",String(value))
        );

        panel.append(box);
      }

      for (const item of rows.slice(0,visibleLimit)) {
        const main = element("tr");
        main.className = "res-main";

        const dateCell = cell(main);
        dateCell.append(
          element("strong",
            item.appliedDate ||
            item.issuedDate ||
            "Date unavailable"
          ),
          element("div",
            item.appliedDate ? "Application date"
              : item.issuedDate ? "Issue date" : "",
            "res-sub"
          )
        );

        const projectCell = cell(main);
        const description =
          item.description ||
          item.title ||
          "Residential permit";

        const heading = description.length > 110
          ? description.slice(0,107).trimEnd() + "…"
          : description;

        projectCell.append(
          element("div",heading,"res-heading"),
          element("div",
            item.residential.type +
            " · Classification not independently verified",
            "res-sub"
          )
        );

        const locationCell = cell(main);
        locationCell.append(
          element("strong",
            item.municipality || item.city ||
            "Location unavailable"
          ),
          element("div",
            item.address || "Address unavailable",
            "res-sub"
          )
        );

        const statusCell = cell(main);
        statusCell.append(
          element("span",
            displayPermitStatus(item.status),
            "res-pill"
          )
        );

        const actionCell = cell(main);
        const expand = element(
          "button","Expand","res-expand"
        );
        expand.type = "button";
        expand.setAttribute("aria-expanded","false");
        actionCell.append(expand);

        const detailRow = element("tr");
        detailRow.className = "res-detail-row";
        detailRow.hidden = true;

        const detailCell = element("td");
        detailCell.colSpan = 5;

        const panel = element(
          "div",undefined,"res-detail-panel"
        );

        field(panel,"Permit reference",item.id || "Unavailable");
        field(panel,"Project category",item.residential.type);
        field(panel,"Municipality",item.municipality || item.city);
        field(panel,"Address",item.address);
        field(panel,"Application date",item.appliedDate || "Unavailable");
        field(panel,"Issue date",item.issuedDate || "Unavailable");
        field(panel,"Status",displayPermitStatus(item.status));
        field(panel,"Project value (as reported)",item.projectValue);
        field(panel,"Source dataset",item.sourceName);
        field(panel,"Applicant organization",
          item.contact?.applicantCompany);
        field(panel,"Contractor company",
          item.contact?.contractorCompany);
        field(panel,"Source-listed business email",
          item.contact?.businessEmail);
        field(panel,"Source-listed business phone",
          item.contact?.businessPhone);

        if (!Object.values(item.contact || {}).some(Boolean)) {
          field(panel,"Contact details",
            "Not available in the current permit record.");
        } else {
          field(panel,"Contact provenance",
            "Source-listed business data; not independently verified.");
        }
        field(panel,"Full work description",description,true);

        field(
          panel,
          "Classification",
          item.residential.evidence +
          ". Residential property use is not independently verified.",
          true
        );

        const actions = element("div");
        actions.className = "res-detail-wide";

        if (/^https:\/\//i.test(item.url || "")) {
          const link = element(
            "a","Open source-listed URL (not independently checked)"
          );
          link.href = item.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          actions.append(link,element("p",""));
        } else {
          actions.append(element(
            "p","Direct official source URL unavailable."
          ));
          if (item.id) {
            const lookup = element(
              "a","Web search for permit (not an official link)"
            );
            lookup.href =
              "https://www.google.com/search?q=" +
              encodeURIComponent([
                item.municipality || item.city || "",
                "building permit",item.id
              ].filter(Boolean).join(" "));
            lookup.target = "_blank";
            lookup.rel = "noopener noreferrer";
            actions.append(lookup,element("p",""));
          }
        }

        const view = element(
          "button","View opportunity details"
        );
        view.type = "button";
        view.addEventListener("click",() => {
          const ai = window.chrgeOpportunityIntelligence;
          if (!ai) return;

          ai.openDetails({
            ...item,
            classification:ai.classify(item),
            reasons:[item.residential.evidence]
          });
        });

        actions.append(view);
        panel.append(actions);
        detailCell.append(panel);
        detailRow.append(detailCell);

        expand.addEventListener("click",() => {
          const opening = detailRow.hidden;
          detailRow.hidden = !opening;
          expand.textContent = opening ? "Collapse" : "Expand";
          expand.setAttribute(
            "aria-expanded",String(opening)
          );
        });

        tbody.append(main,detailRow);
      }

      table.append(thead,tbody);
      grid.append(table);

      if (rows.length > visibleLimit) {
        const more = element(
          "button",
          "Show more (" +
          Math.min(50,rows.length-visibleLimit) + ")",
          "res-more"
        );
        more.type = "button";

        more.addEventListener("click",() => {
          visibleLimit += 50;
          render();
        });

        grid.append(more);
      }

      return rows.length;
    }

    host.append(style,title,intro,filters,stats,status,grid);
    city.addEventListener("change",() => {
      visibleLimit = 50;
      render();
    });
    type.addEventListener("change",() => {
      visibleLimit = 50;
      render();
    });
    nav.addEventListener("click",() => {
      for (const delay of [0,500,2000]) {
        setTimeout(() => {
          if (!host.hidden) render();
        },delay);
      }
    });
    window.chrgeResidentialRefresh = render;

    // CHRGE-133P-REFRESH: Refresh after route/load events.
    document.addEventListener("chrge:permits-updated", () => {
      if (!host.hidden) render();
    });
    if (!host.hidden) render();
    window.chrgeResidentialReady = true;
  }

  window.chrgeResidentialIntelligence = Object.freeze({
    classify,records,matches,
    mode:"local-read-only",
    cloudWritesEnabled:false
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded",init,{once:true});
  } else init();
})();
