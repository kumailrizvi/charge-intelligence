(() => {
  "use strict";

  const DATA_URL = "./data/area-intelligence.json";

  const money = value => {
    if (value >= 1e9) return "$" + (value / 1e9).toFixed(2) + "B";
    if (value >= 1e6) return "$" + (value / 1e6).toFixed(1) + "M";
    if (value >= 1e3) return "$" + (value / 1e3).toFixed(0) + "K";
    return "$" + Math.round(value).toLocaleString();
  };

  const count = value => Number(value).toLocaleString();

  function make(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function aggregate(rows, key) {
    const result = new Map();
    for (const row of rows) {
      const name = row[key];
      if (!result.has(name)) {
        result.set(name, {
          name, count: 0, high_signal: 0,
          cost_count: 0, cost_total: 0
        });
      }
      const current = result.get(name);
      current.count += row.count;
      current.high_signal += row.high_signal;
      current.cost_count += row.cost_count;
      current.cost_total += row.cost_total;
    }
    return [...result.values()];
  }

  function renderBars(container, records, options = {}) {
    container.replaceChildren();
    const sorted = [...records].sort(
      (a, b) => b.count - a.count
    ).slice(0, options.limit || 12);

    if (!sorted.length) {
      container.append(make("p", "No matching records."));
      return;
    }

    const max = Math.max(...sorted.map(r => r.count), 1);
    for (const record of sorted) {
      const row = make("div", undefined, "chrge-ai-bar-row");
      const label = make(
        "span", record.name, "chrge-ai-bar-label"
      );
      const track = make("div", undefined, "chrge-ai-bar-track");
      const fill = make("div", undefined, "chrge-ai-bar-fill");
      fill.style.width = (
        record.count / max * 100
      ).toFixed(2) + "%";
      track.append(fill);
      const value = make(
        "strong", count(record.count), "chrge-ai-bar-number"
      );
      row.append(label, track, value);
      container.append(row);
    }
  }

  function init() {
    const view = document.querySelector("#viewAreas");
    if (!view || document.getElementById(
      "chrgeAreaIntelligence"
    )) return;

    const section = make(
      "section", undefined, "chrge-area-intelligence"
    );
    section.id = "chrgeAreaIntelligence";

    const header = make("div", undefined, "chrge-ai-header");
    const titleGroup = make("div");
    titleGroup.append(make("h2", "Market intelligence"));
    titleGroup.append(make(
      "p",
      "Commercial building permit activity from verified local source data."
    ));
    header.append(titleGroup);

    const filters = make("div", undefined, "chrge-ai-filters");
    const city = make("select");
    const category = make("select");
    city.setAttribute("aria-label", "Intelligence city filter");
    category.setAttribute(
      "aria-label", "Intelligence category filter"
    );
    filters.append(city, category);

    const kpis = make("div", undefined, "chrge-ai-kpis");
    const breakdown = make("div", undefined, "chrge-ai-layout");
    const cityCard = make("div", undefined, "chrge-ai-chart");
    const categoryCard = make("div", undefined, "chrge-ai-chart");
    const monthCard = make("div", undefined, "chrge-ai-chart");
    const cityBars = make("div");
    const categoryBars = make("div");
    const monthBars = make("div");

    cityCard.append(make("h3", "Activity by city"), cityBars);
    categoryCard.append(make("h3", "Activity by industry"), categoryBars);
    monthCard.append(make("h3", "Application month"), monthBars);
    breakdown.append(cityCard, categoryCard, monthCard);

    const footnote = make("p", "", "chrge-ai-footnote");

    section.append(header, filters, kpis, breakdown, footnote);

    // Respect existing Area Insights content: no giant panels
    // are inserted above the original page heading.
    view.append(section);

    function options(select, values, allLabel) {
      select.replaceChildren();
      const first = make("option", allLabel);
      first.value = "";
      select.append(first);
      for (const item of values) {
        const option = make("option", item);
        option.value = item;
        select.append(option);
      }
    }

    function stat(name, value, note) {
      const card = make("div", undefined, "chrge-ai-kpi");
      card.append(make("span", name));
      card.append(make("strong", value));
      card.append(make("small", note));
      return card;
    }

    function render(data) {
      const rows = data.groups.filter(row =>
        (!city.value || row.city === city.value) &&
        (!category.value || row.category === category.value)
      );

      const total = rows.reduce((s, r) => s + r.count, 0);
      const high = rows.reduce(
        (s, r) => s + r.high_signal, 0
      );
      const known = rows.reduce(
        (s, r) => s + r.cost_count, 0
      );
      const cost = rows.reduce(
        (s, r) => s + r.cost_total, 0
      );
      const cities = new Set(rows.map(r => r.city)).size;

      kpis.replaceChildren(
        stat("Permits analyzed", count(total), "Selected source records"),
        stat("Cities", count(cities), "In current selection"),
        stat("High-priority leads", count(high), "Signal score 80+"),
        stat("Reported project value", money(cost),
          "Only " + count(known) + " permits with cost estimates")
      );

      renderBars(cityBars, aggregate(rows, "city"), {limit: 15});
      renderBars(categoryBars, aggregate(rows, "category"),
        {limit: 17});
      renderBars(monthBars, aggregate(rows, "month")
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(x => x), {limit: 24});

      footnote.textContent =
        "Snapshot: " + data.source_run +
        " · Application dates: " +
        (data.coverage.first_application_date || "unknown") +
        " to " +
        (data.coverage.last_application_date || "unknown") +
        ". Coverage varies by municipality. " +
        "Estimated costs are not verified spending. " +
        "High-priority is a heuristic, not confirmed purchase intent.";
    }

    fetch(DATA_URL, { cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error(
          "Data request failed (" + response.status + ")"
        );
        return response.json();
      })
      .then(data => {
        if (!data || !Array.isArray(data.groups) ||
            !data.coverage) {
          throw new Error("Invalid intelligence dataset");
        }
        options(city, data.coverage.cities, "All cities");
        options(category, data.coverage.categories, "All industries");
        city.addEventListener("change", () => render(data));
        category.addEventListener("change", () => render(data));
        render(data);
        section.dataset.ready = "true";
      })
      .catch(error => {
        section.dataset.ready = "false";
        footnote.textContent =
          "Intelligence data unavailable: " + error.message;
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {
      once: true
    });
  } else {
    init();
  }
})();
