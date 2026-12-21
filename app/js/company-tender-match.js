(() => {
  "use strict";

  const IGNORE = new Set([
    "commercial","company","companies","business","services",
    "service","general","construction","building","buildings",
    "project","projects","supply","supplies","supplier",
    "suppliers","work","works","contract","contracts",
    "management","support","solutions","canadian","canada",
    "experience","professional","including","provision",
    "required","government","federal","municipal"
  ]);

  const SYNONYMS = {
    janitorial:["cleaning","custodial"],
    cleaning:["janitorial","custodial"],
    custodial:["janitorial","cleaning"],
    hvac:["heating","ventilation","cooling"],
    electrical:["electric","electrician"],
    electrician:["electrical"],
    plumbing:["plumber"],
    roofing:["roof","roofer"],
    landscaping:["landscape"],
    childcare:["daycare"],
    daycare:["childcare"],
    cybersecurity:["security","cyber"],
    software:["technology","digital"],
    signage:["sign"],
    flooring:["floor"],
    waste:["recycling","garbage"],
    catering:["food","meal"],
    security:["surveillance"]
  };

  function words(value) {
    return [...new Set(
      String(value || "").toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .match(/[a-z]{4,}/g) || []
    )].filter(x => !IGNORE.has(x));
  }

  function terms(profile) {
    const base = words(
      [profile.services, profile.projects]
        .filter(Boolean).join(" ")
    ).slice(0, 55);

    const output = new Set(base);
    for (const word of base) {
      for (const synonym of (SYNONYMS[word] || [])) {
        output.add(synonym);
      }
    }
    return [...output];
  }

  function tenderFields(record) {
    const value = key => String(record?.[key] ?? "");
    return {
      id:value("id"),
      title:value("t") || value("title"),
      summary:value("d") || value("description"),
      solicitation:value("s"),
      category:value("cat") || value("category"),
      buyer:value("b") || value("buyer"),
      region:value("r") || value("region"),
      published:value("p"),
      deadline:value("c") || value("closing_date"),
      url:value("url")
    };
  }

  function evaluate(profile, record) {
    return window.chrgeMatchQuality.evaluateTender(profile,record);
  }

  function rank(profile, records, limit = 6) {
    return window.chrgeMatchQuality.rankTenders(profile,records,limit);
  }

  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function embeddedTenders() {
    const script = document.getElementById("tenderData");
    if (!script) return [];
    try {
      const records = JSON.parse(script.textContent);
      return Array.isArray(records) ? records : [];
    } catch {
      return [];
    }
  }

  function init() {
    const parent = document.getElementById("chrgeMatchPreview");
    const form = document.getElementById("profileForm");

    if (!parent || !form ||
        document.getElementById("chrgeTenderMatch"))
      return;

    const section = node(
      "div", undefined, "chrge-tender-match"
    );
    section.id = "chrgeTenderMatch";

    section.append(node("h3", "Government tender matches"));
    section.append(node(
      "p",
      "Screen procurement notices against your company. " +
      "Verify closing dates, eligibility, requirements and " +
      "official documents before pursuing a tender.",
      "note"
    ));

    const button = node(
      "button", "Find matching tenders", "btn dark"
    );
    button.type = "button";

    const status = node(
      "p", "Uses your current Company form details.", "note"
    );
    status.setAttribute("role", "status");

    const results = node(
      "div", undefined, "chrge-tender-match-grid"
    );

    section.append(button, status, results);
    parent.append(section);

    button.addEventListener("click", () => {
      results.replaceChildren();

      const profile = {
        services: String(
          form.elements.services?.value || ""
        ).trim(),
        projects: String(
          form.elements.projects?.value || ""
        ).trim(),
        regions: String(
          form.elements.regions?.value || ""
        ).trim()
      };

      if (!profile.services) {
        status.textContent =
          "Add your company services first.";
        return;
      }

      const records = embeddedTenders();
      if (!records.length) {
        status.textContent =
          "Tender snapshot unavailable.";
        return;
      }

      const matches = rank(profile, records);

      status.textContent = matches.length
        ? "Showing " + matches.length +
          " matches from " + records.length.toLocaleString() +
          " snapshot records. Live status not verified."
        : "No strong text matches in the current tender snapshot.";

      // CHRGE_TENDER_LINKS_START
      function chrgeTenderLinkActions(item, originalRecord) {
        const actions = [];
        const seen = new Set();

        function safeUrl(raw, attachment) {
          if (typeof raw !== "string") return null;
          const value = raw.trim();
          if (!value) return null;

          try {
            const parsed = new URL(value);

            if (parsed.protocol !== "https:" ||
                !parsed.hostname ||
                parsed.username ||
                parsed.password) return null;

            if (attachment) {
              const hostname = parsed.hostname.toLowerCase();
              if (hostname !== "canadabuys.canada.ca" &&
                  hostname !== "sscp2pspc.ssc-spc.gc.ca") {
                return null;
              }
            }

            return parsed.href;
          } catch {
            return null;
          }
        }

        function add(label, url, type) {
          if (!url || seen.has(url)) return;
          seen.add(url);
          actions.push({label, url, type});
        }

        add(
          "View official notice",
          safeUrl(item?.url || originalRecord?.url || "", false),
          "notice"
        );

        const attachments = Array.isArray(originalRecord?.a)
          ? originalRecord.a
          : Array.isArray(item?.a)
            ? item.a
            : [];

        let index = 0;
        for (const raw of attachments) {
          const url = safeUrl(raw, true);
          if (!url || seen.has(url)) continue;

          index++;
          add("View tender document " + index, url, "attachment");
        }

        return actions;
      }
      // CHRGE_TENDER_LINKS_END

      const originalById = new Map(
        records.map(record => [
          String(record.id || ""), record
        ])
      );

      for (const item of matches) {
        const card = node(
          "article", undefined, "chrge-tender-match-card"
        );

        card.append(node("h4", item.title));
        if (item.deadline) {
          card.append(node(
            "p",
            "Closing date listed: " + item.deadline +
            " (verify on official notice)",
            "note"
          ));
        }
        card.append(node(
          "p",
          [item.buyer, item.region]
            .filter(Boolean).join(" · "),
          "note"
        ));

        const keywords = [
          ...item.titleMatches,
          ...item.otherMatches
        ];

        card.append(node(
          "p",
          "Why matched: " + keywords.join(", ") +
          ". Text relevance " + item.score +
          "/100; eligibility and open status unverified.",
          "note"
        ));

          const sourceRecord =
            originalById.get(String(item.id || "")) || {};

          const linkActions = chrgeTenderLinkActions(
            item, sourceRecord
          );

          for (const action of linkActions) {
            const link = node("a", action.label);
            link.href = action.url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.style.marginRight = "12px";
            card.append(link);
          }

          if (!linkActions.length) {
            card.append(node(
              "p",
              "Source link unavailable. Tender reference: " +
                String(item.id || "Not provided") +
                ". Verify details through CanadaBuys.",
              "note"
            ));
          }

        window.chrgeMatchSave?.attach(
          card, "tender", item
        );
        results.append(card);
      }
    });
  }

  window.chrgeTenderMatch = Object.freeze({
    rank, evaluate, terms, tenderFields, embeddedTenders
  });

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded", init, {once:true}
    );
  } else {
    init();
  }
})();
