(() => {
  "use strict";

  const money = amount => {
    if (amount >= 1e9) return "$" + (amount / 1e9).toFixed(2) + "B";
    if (amount >= 1e6) return "$" + (amount / 1e6).toFixed(1) + "M";
    if (amount >= 1e3) return "$" + (amount / 1e3).toFixed(0) + "K";
    return "$" + Math.round(amount).toLocaleString();
  };

  const fmt = number => Number(number || 0).toLocaleString();

  function el(tag, content, cls) {
    const node = document.createElement(tag);
    if (content !== undefined) node.textContent = content;
    if (cls) node.className = cls;
    return node;
  }

  function init() {
    const parent = document.getElementById("chrgeAreaIntelligence");
    if (!parent || document.getElementById("chrgeMarketComparison"))
      return;

    const section = el("section", undefined, "chrge-market");
    section.id = "chrgeMarketComparison";

    const heading = el("h3", "Compare markets");
    const intro = el(
      "p",
      "Compare permit activity, estimated project values, " +
      "industry mix and neighbourhood signals across cities."
    );

    const controls = el("div", undefined, "chrge-market-controls");
    const a = el("select");
    const b = el("select");

    a.setAttribute("aria-label", "First comparison city");
    b.setAttribute("aria-label", "Second comparison city");

    controls.append(a, b);

    const cards = el("div", undefined, "chrge-market-cards");
    const trends = el("div", undefined, "chrge-market-trends");
    const districts = el("div", undefined, "chrge-market-districts");
    const note = el("p", "", "chrge-market-note");

    section.append(
      heading, intro, controls, cards, trends, districts, note
    );
    parent.append(section);

    function options(select, names) {
      select.replaceChildren();
      names.forEach(name => {
        const option = el("option", name);
        option.value = name;
        select.append(option);
      });
    }

    function metric(label, value) {
      const row = el("div", undefined, "chrge-market-metric");
      row.append(el("span", label), el("strong", value));
      return row;
    }

    function renderCity(name, city) {
      const card = el("div", undefined, "chrge-market-card");
      card.append(el("h4", name));
      card.append(metric("Permits", fmt(city.permits)));
      card.append(metric("Priority leads · score 80+", fmt(city.priority)));
      card.append(metric("Change of use", fmt(city.change_of_use)));
      card.append(metric("Est. project costs", money(city.cost_total)));
      card.append(metric(
        "Permits with cost estimates",
        fmt(city.cost_count) + " of " + fmt(city.permits)
      ));

      const top = Object.entries(city.categories).slice(0, 5);
      const list = el("div", undefined, "chrge-market-categories");
      list.append(el("h5", "Leading categories"));

      top.forEach(([category, number]) => {
        list.append(metric(category, fmt(number)));
      });

      card.append(list);
      return card;
    }

    function trendPanel(name, city) {
      const panel = el("div", undefined, "chrge-market-trend");
      panel.append(el("h4", name + " · Applications by month"));

      const months = Object.entries(city.months)
        .sort(([x], [y]) => x.localeCompare(y));
      const max = Math.max(
        1, ...months.map(([, value]) => value)
      );

      months.forEach(([month, value]) => {
        const row = el("div", undefined, "chrge-market-bar-row");
        const track = el("div", undefined, "chrge-market-bar-track");
        const fill = el("div", undefined, "chrge-market-bar-fill");
        fill.style.width = (100 * value / max) + "%";
        track.append(fill);

        row.append(
          el("span", month),
          track,
          el("strong", fmt(value))
        );
        panel.append(row);
      });

      if (!months.length) {
        panel.append(el("p", "No dated applications available."));
      }

      return panel;
    }

    function districtPanel(name, city) {
      const panel = el("div", undefined, "chrge-market-district");
      panel.append(el("h4", name + " · Neighbourhood activity"));

      const neighborhoods = Object.entries(city.neighbourhoods)
        .slice(0, 10);

      if (!neighborhoods.length) {
        panel.append(el("p", "Neighbourhood data unavailable."));
      }

      neighborhoods.forEach(([neighbourhood, value]) => {
        panel.append(metric(neighbourhood, fmt(value)));
      });

      return panel;
    }

    function render(data) {
      const left = data.cities[a.value];
      const right = data.cities[b.value];

      if (!left || !right) return;

      cards.replaceChildren(
        renderCity(a.value, left),
        renderCity(b.value, right)
      );

      trends.replaceChildren(
        trendPanel(a.value, left),
        trendPanel(b.value, right)
      );

      districts.replaceChildren(
        districtPanel(a.value, left),
        districtPanel(b.value, right)
      );

      note.textContent =
        "Source: " + data.source +
        " · " + fmt(data.record_count) +
        " source permits. Not normalized for population, " +
        "municipal reporting differences or data completeness. " +
        "Cost estimates are incomplete. Do not interpret " +
        "differences as comprehensive city market rankings.";
    }

    fetch("./data/market-intelligence.json", {
      cache: "no-store"
    })
      .then(response => {
        if (!response.ok) throw new Error("Data fetch failed");
        return response.json();
      })
      .then(data => {
        if (!data.cities || !data.record_count)
          throw new Error("Invalid comparison data");

        const names = Object.keys(data.cities);
        if (names.length < 2)
          throw new Error("Two cities required");

        options(a, names);
        options(b, names);

        a.value = names.includes("Toronto") ? "Toronto" : names[0];
        b.value = names.includes("Edmonton") ?
          "Edmonton" : names.find(name => name !== a.value);

        a.addEventListener("change", () => render(data));
        b.addEventListener("change", () => render(data));

        render(data);
        section.dataset.ready = "true";
      })
      .catch(error => {
        section.dataset.ready = "false";
        note.textContent =
          "Market comparison unavailable: " + error.message;
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {once: true});
  } else {
    init();
  }
})();
