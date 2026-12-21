(() => {
  "use strict";

  function displayPermitStatus(value) {
    const status = String(value ?? "").trim();
    if (!status) return "Unavailable";
    return status.replace(/\b(issued|applied)\b/gi,
      word => word.charAt(0).toUpperCase() +
        word.slice(1).toLowerCase());
  }


  const CITIES = [
    "All cities", "Toronto", "Mississauga", "Brampton",
    "Caledon", "Oakville", "Burlington",
    "Calgary", "Edmonton", "Vancouver", "Winnipeg"
  ];

  function create(tag, text, css = "") {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (css) el.style.cssText = css;
    return el;
  }

  function all() {
    const ai = window.chrgeOpportunityIntelligence;
    if (!ai) return [];

    const result = [];
    const seen = new Set();

    for (const raw of ai.candidates()) {
      const item = ai.normalize(raw, raw.kind || "permit");
      if (!item) continue;

      const cls = ai.classify(item);
      if (cls.solar === "none") continue;

      const key = item.kind + ":" +
        (item.id || [
          item.title,item.description,item.address
        ].join(":"));

      if (seen.has(key)) continue;
      seen.add(key);

      result.push({...item,classification:cls});
    }

    const activityDate = item => {
      const raw =
        item.issuedDate ||
        item.appliedDate ||
        item.publishedDate ||
        "";
      const timestamp = Date.parse(raw);
      return Number.isFinite(timestamp) ? timestamp : 0;
    };

    result.sort((a,b) => {
      const evidenceA =
        a.classification.solar === "explicit" ? 1 : 0;
      const evidenceB =
        b.classification.solar === "explicit" ? 1 : 0;

      return evidenceB-evidenceA ||
        activityDate(b)-activityDate(a) ||
        a.title.localeCompare(b.title);
    });

    return result;
  }

  function filter(rows, city, category) {
    return rows.filter(item => {
      if (city !== "All cities") {
        const evidence = [
          item.city,item.municipality,item.address
        ].filter(Boolean).join(" ");

        if (!new RegExp("\\b" + city + "\\b","i")
              .test(evidence)) return false;
      }

      return category === "All solar signals" ||
        item.classification.solar === category;
    });
  }

  function init() {
    if (document.getElementById("chrgeSolarDashboard")) return;

    // CHRGE uses custom sidebar elements, not only buttons/links.
    const targets = [
      ...document.querySelectorAll("body *")
    ];

    const matching = targets.filter(el =>
      el.children.length === 0 &&
      el.textContent?.trim() === "Permit leads"
    );

    const existing = matching.find(el => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.left < 350;
    }) || matching[0] || null;

    // If sidebar navigation is unavailable, keep a visible shortcut.
    const navParent = existing
      ? (existing.closest(
          "button,a,[role=button],[role=tab]"
        ) || existing.parentElement)
      : null;

    const nav = create("button","Solar intelligence");
    nav.id = "chrgeSolarNav";
    nav.type = "button";
    nav.style.cssText =
      "display:block;width:100%;margin:5px 0;" +
      "padding:12px 15px;text-align:left;" +
      "background:transparent;color:inherit;" +
      "border:0;border-radius:8px;" +
      "font:inherit;font-weight:600;cursor:pointer";

    const screen = create("section");
    screen.id = "chrgeSolarDashboard";
    screen.hidden = true;
    screen.setAttribute("aria-label","Solar intelligence");
    screen.style.cssText =
      "position:fixed;inset:0;z-index:8000;" +
      "background:#f8faf8;color:#172d26;" +
      "overflow:auto;padding:30px;" +
      "box-sizing:border-box";

    const styles = document.createElement("style");
    styles.textContent = `
      #chrgeSolarDashboard .solar-filters {
        display:grid !important;
        grid-template-columns:repeat(2,minmax(0,1fr));
        gap:12px !important;
        background:#fff;
        padding:16px !important;
        border:1px solid #e1e7e2;
        border-radius:14px;
        margin:18px 0;
      }
      #chrgeSolarDashboard .solar-filters select {
        width:100%;
        min-width:0;
        padding:12px !important;
      }
      #chrgeSolarDashboard .solar-metrics {
        display:grid !important;
        grid-template-columns:repeat(3,minmax(0,1fr));
        gap:12px !important;
        margin:18px 0 !important;
      }
      #chrgeSolarDashboard .solar-results {
        display:grid !important;
        grid-template-columns:repeat(
          auto-fill,minmax(min(100%,320px),1fr)
        ) !important;
        align-items:stretch;
        gap:16px !important;
      }
      #chrgeSolarDashboard .solar-card {
        padding:20px !important;
        border:1px solid #e1e7e2 !important;
        border-radius:14px !important;
        display:flex;
        flex-direction:column;
        gap:6px;
        min-width:0;
      }
      #chrgeSolarDashboard .solar-card h3 {
        font-size:17px;
        line-height:1.35;
        margin:8px 0;
        overflow-wrap:anywhere;
      }
      #chrgeSolarDashboard .solar-card p {
        line-height:1.5;
        margin:4px 0;
        overflow-wrap:anywhere;
      }
      #chrgeSolarDashboard .solar-card button {
        margin-top:12px;
      }
      #chrgeSolarDashboard .solar-card a {
        overflow-wrap:anywhere;
      }
      @media (max-width:700px) {
        #chrgeSolarDashboard .solar-filters,
        #chrgeSolarDashboard .solar-metrics {
          grid-template-columns:1fr !important;
        }
      }
    `;

    const shell = create("div");
    shell.style.cssText =
      "max-width:1150px;margin:auto";

    const top = create("div");
    top.style.cssText =
      "display:flex;justify-content:space-between;" +
      "align-items:center;gap:15px;flex-wrap:wrap";

    const title = create("h1","Solar intelligence");
    const close = create("button","Back to CHRGE");
    close.type = "button";
    close.style.cssText =
      "padding:10px 16px;border-radius:8px;" +
      "border:1px solid #bccbc4;background:white;" +
      "cursor:pointer";

    top.append(title,close);

    const intro = create(
      "p",
      "Discover permits that mention solar and separate " +
      "roofing or electrical projects that may be relevant. " +
      "Dates and source URLs are taken from available records; " +
      "links and project details are not independently verified."
    );

    const filters = create("div");
    filters.style.cssText =
      "display:flex;flex-wrap:wrap;gap:12px;" +
      "padding:15px 0";

    const city = create("select");
    city.setAttribute("aria-label","Filter solar opportunities by city");

    for (const name of CITIES) {
      const option = create("option",name);
      option.value = name;
      city.append(option);
    }

    const category = create("select");
    category.setAttribute(
      "aria-label","Filter by solar evidence type"
    );

    for (const [value,label] of [
      ["All solar signals","All solar signals"],
      ["explicit","Explicit solar projects"],
      ["inferred","Potential solar leads"]
    ]) {
      const option = create("option",label);
      option.value = value;
      category.append(option);
    }

    for (const select of [city,category]) {
      select.style.cssText =
        "padding:10px;border-radius:8px;" +
        "border:1px solid #bdcfc4;background:white";
    }

    filters.classList.add("solar-filters");
    // Native CHRGE-style filter panel.
    filters.append(city,category);

    const metrics = create("div");
    metrics.classList.add("solar-metrics");
    metrics.style.cssText =
      "display:flex;flex-wrap:wrap;gap:12px;margin:12px 0";

    const results = create("div");
    results.classList.add("solar-results");
    results.style.cssText =
      "display:grid;" +
      "grid-template-columns:repeat(auto-fill,minmax(270px,1fr));" +
      "gap:14px;padding-bottom:45px";

    const note = create("p");
    note.setAttribute("role","status");

    let records = [];

    function metric(label, value) {
      const box = create("div");
      box.style.cssText =
        "background:white;border:1px solid #dce5df;" +
        "border-radius:12px;padding:18px;min-width:150px";

      box.append(
        create("div",label),
        create("strong",String(value),
          "display:block;font-size:26px;margin-top:6px")
      );
      return box;
    }

    function render() {
      const shown = filter(records,city.value,category.value);

      const confirmed = shown.filter(
        x => x.classification.solar === "explicit"
      ).length;

      const potential = shown.length - confirmed;

      metrics.replaceChildren(
        metric("Explicit solar records",confirmed),
        metric("Inferred opportunities",potential),
        metric("Total opportunities",shown.length)
      );

      note.textContent = shown.length
        ? "Showing " + Math.min(shown.length,100) +
          " of " + shown.length + " matching records."
        : "No matching solar signals in this area or category. " +
          "This does not establish that no solar activity exists.";

      results.replaceChildren();

      for (const item of shown.slice(0,100)) {
        const card = create("article");
        card.classList.add("solar-card");
        card.style.cssText =
          "background:white;border:1px solid #dde6df;" +
          "border-radius:13px;padding:20px";

        const badge = create(
          "strong",
          item.classification.solar === "explicit"
            ? "Solar mentioned in permit"
            : "Potential solar lead"
        );

        badge.style.cssText =
          "color:#145943;font-size:13px";

        const heading = create(
          "h3",
          (!item.title ||
           /^(other|interior alterations|miscellaneous)(\(|$)/i
             .test(item.title))
            ? (item.description || item.title ||
               "Solar-related opportunity").slice(0,110)
            : item.title
        );

        const place = create(
          "p",
          [item.municipality || item.city,item.address]
            .filter(Boolean).join(" · ") ||
          "Location not confirmed"
        );

        const description = create(
          "p",
          item.description
            ? item.description.slice(0,220)
            : "No work description available"
        );

        const evidence = create(
          "small",
          item.classification.evidence ||
          "Solar terms detected in the record"
        );

        const view = create("button","View opportunity details");
        view.type = "button";
        view.style.cssText =
          "display:block;margin-top:15px;" +
          "padding:10px 13px;background:#103d32;" +
          "color:white;border:0;border-radius:8px;" +
          "cursor:pointer";

        view.addEventListener("click", () => {
          window.chrgeOpportunityIntelligence.openDetails(item);
        });

        const dates = create("p");
        dates.style.cssText =
          "font-size:13px;color:#58655f";

        const dateValues = [
          item.appliedDate
            ? "Applied: " + item.appliedDate : "",
          item.issuedDate
            ? "Issued: " + item.issuedDate : "",
          item.publishedDate
            ? "Published: " + item.publishedDate : ""
        ].filter(Boolean);

        dates.textContent = dateValues.length
          ? dateValues.join(" · ")
          : "Permit date unavailable";

        const reference = create(
          "p",
          item.id ? "Permit reference: " + item.id
                  : "Reference unavailable"
        );
        reference.style.cssText =
          "font-size:13px;overflow-wrap:anywhere";

        const status = create(
          "p",
          item.status ? "Status: " + displayPermitStatus(item.status)
                      : "Status unavailable"
        );

        const actions = create("div");
        actions.style.cssText =
          "display:flex;gap:12px;flex-wrap:wrap;" +
          "align-items:center;margin-top:12px";

        const sourceLink = create("a");
        const direct = /^https:\/\//i.test(item.url || "");

        const lookup = item.id
          ? "https://www.google.com/search?q=" +
            encodeURIComponent(
              [
                item.municipality || item.city || "",
                "building permit",
                item.id
              ].filter(Boolean).join(" ")
            )
          : "";

        if (direct || lookup) {
          sourceLink.href = direct ? item.url : lookup;
          sourceLink.target = "_blank";
          sourceLink.rel = "noopener noreferrer";
          sourceLink.textContent = direct
            ? "Open source URL (not independently checked)"
            : "Web search for permit (not an official link)";
          sourceLink.style.cssText =
            "color:#103d32;font-weight:600";
          actions.append(sourceLink);
        }

        actions.append(view);

        card.append(
          badge,heading,place,reference,dates,status,
          description,evidence,actions
        );

        results.append(card);
      }
    }

    window.chrgeSolarRefresh = () => {
      records = all();
      render();
      return records.length;
    };

    function open() {
      records = all();
      screen.hidden = false;
      render();
      window.scrollTo(0,0);
    }

    function dismiss() {
      screen.hidden = true;
    }

    nav.addEventListener("click",open);
    close.addEventListener("click",dismiss);
    city.addEventListener("change",render);
    category.addEventListener("change",render);

    shell.append(top,intro,filters,metrics,note,results);
    screen.append(styles,shell);

    if (navParent && navParent.parentElement) {
      navParent.insertAdjacentElement("afterend",nav);
    } else {
      nav.style.cssText =
        "position:fixed;left:18px;bottom:18px;" +
        "z-index:8500;padding:12px 16px;" +
        "background:#103d32;color:white;" +
        "border:0;border-radius:10px;" +
        "font-weight:700;cursor:pointer;" +
        "box-shadow:0 4px 14px #0003";
      document.body.append(nav);
    }

    document.body.append(screen);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded",init,{once:true});
  } else {
    init();
  }

  // Some CHRGE navigation is rendered after page load.
  window.addEventListener("load",init,{once:true});

  window.chrgeSolarIntelligence = Object.freeze({
    all,filter,
    mode:"local-read-only",
    cloudWritesEnabled:false
  });
})();
