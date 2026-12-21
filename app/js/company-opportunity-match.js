(() => {
  "use strict";

  const STOP = new Set([
    "commercial", "business", "services", "service",
    "company", "contractor", "contractors", "general",
    "building", "buildings", "project", "projects",
    "construction", "work", "works", "provide",
    "providing", "including", "experienced", "years",
    "renovation", "renovations", "management", "solutions",
    "canada", "canadian"
  ]);

  const ALIASES = {
    janitorial: ["cleaning"],
    janitor: ["cleaning"],
    custodial: ["cleaning"],
    cleaners: ["cleaning"],
    hvac: ["heating", "ventilation", "cooling"],
    electrical: ["electric"],
    electrician: ["electric"],
    plumbing: ["plumber"],
    plumber: ["plumbing"],
    roofer: ["roofing"],
    signage: ["sign"],
    signs: ["signage"],
    landscaping: ["landscape"],
    daycare: ["childcare"],
    childcare: ["daycare"],
    restaurant: ["food", "kitchen"],
    restaurants: ["restaurant"],
    flooring: ["floor"],
    concrete: ["cement"],
    security: ["surveillance"],
    painting: ["paint"]
  };

  function tokens(value) {
    return [...new Set(
      String(value || "").toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .match(/[a-z]{4,}/g) || []
    )].filter(word => !STOP.has(word));
  }

  function serviceTerms(profile) {
    const base = tokens(
      [profile.services, profile.projects]
        .filter(Boolean).join(" ")
    );

    const result = new Set(base);
    for (const word of base) {
      for (const extra of (ALIASES[word] || [])) {
        result.add(extra);
      }
    }
    return [...result].slice(0, 60);
  }

  const REGIONS = {
    ontario: [
      "toronto", "mississauga", "brampton", "cal edon",
      "caledon", "oakville", "burlington",
      "ottawa", "hamilton", "london", "markham",
      "vaughan", "waterloo", "kitchener"
    ],
    alberta: ["calgary", "edmonton"],
    "british columbia": ["vancouver", "surrey", "burnaby"],
    bc: ["vancouver", "surrey", "burnaby"],
    manitoba: ["winnipeg"],
    gta: [
      "toronto", "mississauga", "brampton",
      "caledon", "oakville", "burlington",
      "markham", "vaughan"
    ]
  };

  function geography(profile, city) {
    const requested = String(profile.regions || "")
      .toLowerCase().trim();

    if (!requested) return {
      allowed: true, reason: "Service area not specified",
      verified: false
    };

    if (/\b(canada|nationwide|national|all provinces)\b/.test(requested)) {
      return {
        allowed: true, reason: "Nationwide coverage stated",
        verified: true
      };
    }

    const target = String(city || "").toLowerCase().trim();
    if (!target) return {
      allowed: false, reason: "Permit city unavailable",
      verified: false
    };

    const parts = requested.split(/[,;/|]+/)
      .map(x => x.trim()).filter(Boolean);

    for (const part of parts) {
      if (part === target || part.includes(target)) {
        return {
          allowed: true,
          reason: "City included in service area",
          verified: true
        };
      }
      for (const [region, cities] of Object.entries(REGIONS)) {
        if (part === region || part.includes(region)) {
          if (cities.includes(target)) {
            return {
              allowed: true,
              reason: "City included in stated region",
              verified: true
            };
          }
        }
      }
    }

    return {
      allowed: false,
      reason: "Outside recognized service area",
      verified: false
    };
  }

  function evaluate(profile, permit) {
    return window.chrgeMatchQuality.evaluatePermit(profile,permit);
  }

  function rank(profile, permits, limit = 6) {
    return window.chrgeMatchQuality.rankPermits(profile,permits,limit);
  }

  function element(tag, content, className) {
    const node = document.createElement(tag);
    if (content !== undefined) node.textContent = content;
    if (className) node.className = className;
    return node;
  }

  function init() {
    const view = document.getElementById("viewCompany");
    const form = document.getElementById("profileForm");
    if (!view || !form ||
        document.getElementById("chrgeMatchPreview")) return;

    const section = element(
      "section", undefined, "chrge-match-preview panel"
    );
    section.id = "chrgeMatchPreview";

    section.append(element("h2", "Opportunity fit preview"));
    section.append(element(
      "p",
      "Find relevant commercial permits using your company " +
      "services and geographic coverage. Results are screening " +
      "suggestions, not confirmed sales opportunities.",
      "note"
    ));

    const button = element(
      "button", "Find matching permits", "btn dark"
    );
    button.type = "button";

    const status = element(
      "p", "Uses your current Company form details.", "note"
    );
    status.setAttribute("role", "status");

    const results = element(
      "div", undefined, "chrge-match-results"
    );

    section.append(button, status, results);

    // Preserve current Company heading and form layout.
    view.append(section);

    button.addEventListener("click", () => {
      const profile = {};
      for (const key of [
        "services", "regions", "projects"
      ]) {
        profile[key] = String(
          form.elements[key]?.value || ""
        ).trim();
      }

      results.replaceChildren();

      if (!profile.services) {
        status.textContent =
          "Add your services to the Company form first.";
        return;
      }

      const getCandidates = window.chrgeGetPermitCandidates;
      const permits = typeof getCandidates === "function"
        ? getCandidates() : [];

      if (!Array.isArray(permits) || !permits.length) {
        status.textContent =
          "Permit records are not available yet.";
        return;
      }

      const matches = rank(profile, permits, 6);

      status.textContent = matches.length
        ? "Showing " + matches.length +
          " relevance matches from " +
          permits.length.toLocaleString() +
          " available permit records."
        : "No direct keyword matches in the available permits. " +
          "Try describing your services more specifically.";

      for (const match of matches) {
        const card = element(
          "article", undefined, "chrge-match-card"
        );
        const heading = element(
          "h3", match.title
        );
        const meta = element(
          "p",
          [match.city, match.category, match.date]
            .filter(Boolean).join(" · "),
          "note"
        );
        const reason = element(
          "p",
          "Matched terms: " + match.matched.join(", ") +
          ". " + match.locationReason + ".",
          "note"
        );
        const score = element(
          "strong",
          "Relevance: " + match.score + "/100"
        );

        card.append(heading, meta, reason, score);

        if (match.source) {
          const link = element(
            "a", "Official municipal source"
          );
          link.href = match.source;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          card.append(link);
        }
        window.chrgeMatchSave?.attach(
          card, "permit", match
        );
        results.append(card);
      }
    });
  }

  window.chrgeMatchEngine = Object.freeze({
    rank, evaluate, geography, serviceTerms
  });

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded", init, {once: true}
    );
  } else {
    init();
  }
})();
