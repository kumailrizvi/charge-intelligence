(function () {
  "use strict";

  const KEY = "chrge.opportunityFilters.v1";
  const DAY = 86400000;

  const defaults = {
    tender: { view: "all", sort: "relevance", region: "" },
    permit: { view: "all", sort: "newest", search: "", city: "" }
  };

  function getState(type) {
    try {
      const all = JSON.parse(localStorage.getItem(KEY) || "{}");
      return { ...defaults[type], ...(all[type] || {}) };
    } catch {
      return { ...defaults[type] };
    }
  }

  function setState(type, state) {
    const next = {
      tender: getState("tender"),
      permit: getState("permit")
    };
    next[type] = { ...next[type], ...state };
    try { localStorage.setItem(KEY, JSON.stringify(next)); }
    catch {}
    return next[type];
  }

  function dateOf(value) {
    if (value == null || value === "") return NaN;
    const time = Date.parse(String(value));
    return Number.isFinite(time) ? time : NaN;
  }

  function first(record, keys) {
    for (const key of keys) {
      if (record[key] !== undefined &&
          record[key] !== null &&
          record[key] !== "") return record[key];
    }
    return "";
  }

  function dateFrom(record, keys) {
    return dateOf(first(record, keys));
  }

  function compareText(a, b) {
    return String(a || "").localeCompare(
      String(b || ""), undefined, { sensitivity: "base" }
    );
  }

  function matchesView(record, view, type, now) {
    if (view === "all") return true;

    const published = type === "tender"
      ? dateFrom(record, ["p", "published_on", "published_at"])
      : dateFrom(record, [
          "issued_date", "issue_date", "date", "dte",
          "applied_date", "created_at"
        ]);

    const firstSeen = dateFrom(record, [
      "first_seen_at", "firstSeen"
    ]);
    const lastSeen = dateFrom(record, [
      "last_seen_at", "lastSeen"
    ]);

    if (view === "recent") {
      return Number.isFinite(published) &&
        published <= now && published >= now - 30 * DAY;
    }
    if (view === "new") {
      const created = Number.isFinite(firstSeen)
        ? firstSeen : published;
      return Number.isFinite(created) &&
        created <= now && created >= now - 7 * DAY;
    }
    if (view === "updated") {
      const amendment = Number(first(record, [
        "amendment", "amendment_number"
      ])) || 0;

      return amendment > 0 ||
        (Number.isFinite(firstSeen) &&
         Number.isFinite(lastSeen) &&
         lastSeen > firstSeen + 60000);
    }
    return true;
  }

  function sortRecords(records, type, sort) {
    if (sort === "relevance") return records;

    const title = r => type === "tender"
      ? first(r, ["t", "title"])
      : first(r, ["a", "address", "location", "id"]);

    const publishedKeys = type === "tender"
      ? ["p", "published_on", "published_at"]
      : ["issued_date", "issue_date", "date", "dte",
         "applied_date", "created_at"];

    const valid = x => Number.isFinite(x);

    return records.sort((a, b) => {
      if (sort === "az") return compareText(title(a), title(b));
      if (sort === "za") return compareText(title(b), title(a));

      const keys = sort.startsWith("closing")
        ? ["c", "closing_at_local", "closing_date"]
        : publishedKeys;

      const da = dateFrom(a, keys);
      const db = dateFrom(b, keys);

      if (!valid(da) && !valid(db)) return 0;
      if (!valid(da)) return 1;
      if (!valid(db)) return -1;

      return sort === "oldest" || sort === "closing-later"
        ? da - db : db - da;
    });
  }

  function filterTenders(records, options, now = Date.now()) {
    if (!Array.isArray(records)) return [];
    let result = records.filter(record =>
      matchesView(record, options.view || "all", "tender", now)
    );

    if (options.region) {
      result = result.filter(record => {
        const regions = first(record, ["r", "regions", "region"]);
        const values = Array.isArray(regions)
          ? regions : [regions];
        return values.some(value =>
          String(value).toLowerCase()
            .includes(options.region.toLowerCase())
        );
      });
    }

    return sortRecords([...result], "tender",
      options.sort || "relevance");
  }

  function filterPermits(records, options, now = Date.now()) {
    if (!Array.isArray(records)) return [];
    const query = String(options.search || "").trim().toLowerCase();

    let result = records.filter(record => {
      if (!matchesView(record, options.view || "all", "permit", now))
        return false;

      const city = String(first(record,
        ["ct", "city", "municipality"]) || "");

      if (options.city &&
          !city.toLowerCase().includes(options.city.toLowerCase()))
        return false;

      if (!query) return true;

      const text = [
        first(record, ["id", "permit_number"]),
        first(record, ["a", "address"]),
        city,
        first(record, ["description", "desc", "project_description"]),
        first(record, ["d", "type"])
      ].join(" ").toLowerCase();

      return text.includes(query);
    });

    return sortRecords([...result], "permit",
      options.sort || "newest");
  }

  window.chrgeFilterEngine = Object.freeze({
    filterTenders, filterPermits, getState, setState
  });

  window.chrgeApplyTenderFilters = records =>
    filterTenders(records, getState("tender"));

  function make(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }

  function select(choices, value, onChange, label) {
    const field = make("select");
    field.setAttribute("aria-label", label);
    for (const [id, title] of choices) {
      const option = make("option", title);
      option.value = id;
      field.append(option);
    }
    field.value = value;
    field.addEventListener("change", () => onChange(field.value));
    return field;
  }

  const views = [
    ["all", "All"],
    ["recent", "Recent · 30 days"],
    ["new", "New · 7 days"],
    ["updated", "Updated / amended"]
  ];

  function toolbar(type, label, onUpdate) {
    const state = getState(type);
    const wrapper = make("section", undefined, "chrge-filter-toolbar");
    wrapper.setAttribute("aria-label", label);

    const title = make("strong", label);
    const fields = make("div", undefined, "chrge-filter-fields");

    const view = select(views, state.view, value => {
      setState(type, { view: value }); onUpdate();
    }, label + " activity filter");

    const sortChoices = type === "tender"
      ? [
          ["relevance", "Existing relevance order"],
          ["newest", "Newest published"],
          ["oldest", "Oldest published"],
          ["closing-soon", "Closing soon"],
          ["closing-later", "Closing later"],
          ["az", "Title A–Z"],
          ["za", "Title Z–A"]
        ]
      : [
          ["newest", "Newest permit"],
          ["oldest", "Oldest permit"],
          ["az", "Address A–Z"],
          ["za", "Address Z–A"]
        ];

    const sort = select(sortChoices, state.sort, value => {
      setState(type, { sort: value }); onUpdate();
    }, label + " sort order");

    const reset = make("button", "Reset filters", "btn small");
    reset.type = "button";
    reset.addEventListener("click", () => {
      setState(type, { ...defaults[type] });
      view.value = defaults[type].view;
      sort.value = defaults[type].sort;
      if (type === "permit") {
        const input = wrapper.querySelector("[data-permit-query]");
        if (input) input.value = "";
      }
      onUpdate();
    });

    fields.append(view, sort);

    if (type === "permit") {
      const search = make("input");
      search.type = "search";
      search.dataset.permitQuery = "1";
      search.placeholder = "Address, city, permit ID or description";
      search.setAttribute("aria-label", "Search permit records");
      search.value = state.search;

      let debounce;
      search.addEventListener("input", () => {
        clearTimeout(debounce);
        debounce = setTimeout(() => {
          setState(type, { search: search.value });
          onUpdate();
        }, 180);
      });
      fields.prepend(search);
    }

    fields.append(reset);
    wrapper.append(title, fields);
    return wrapper;
  }

  function initTenders() {
    const view = document.querySelector("#viewFind");
    if (!view || view.querySelector(".chrge-filter-toolbar")) return;

    const refresh = () => {
      if (typeof window.chrgeRefreshTenderFilterUI === "function")
        window.chrgeRefreshTenderFilterUI();
    };

    view.prepend(toolbar("tender", "Tender filters & sorting", refresh));
    refresh();
  }

  function initPermits() {
    const view = document.querySelector("#viewPermits");
    const getter = window.chrgeGetPermitCandidates;
    if (!view || typeof getter !== "function") return;

    if (document.querySelector("#chrgePermitDiscovery")) return;

    const section = make("section", undefined, "chrge-permit-discovery");
    section.id = "chrgePermitDiscovery";

    const heading = make("h2", "Explore permit records");
    const note = make("p",
      "Search and sort the currently loaded permits. " +
      "Records with missing dates are excluded from date filters.");
    const count = make("p");
    count.setAttribute("role", "status");
    const list = make("div");

    function render() {
      const records = getter();
      const filtered = filterPermits(records, getState("permit"));

      count.textContent = filtered.length.toLocaleString() +
        " matching permit records" +
        (filtered.length > 50 ? " · showing first 50" : "");

      list.replaceChildren();

      for (const record of filtered.slice(0, 50)) {
        const id = String(first(record,
          ["id", "permit_number"]) || "");
        const address = String(first(record,
          ["a", "address", "location"]) || "Address unavailable");
        const city = String(first(record,
          ["ct", "city", "municipality"]) || "");
        const desc = String(first(record,
          ["description", "desc", "project_description", "d"]) || "");

        const row = make("div", undefined, "chrge-permit-result");
        const info = make("div");
        info.append(make("strong", address));
        info.append(make("p",
          [city, id, desc.slice(0, 100)].filter(Boolean).join(" · ")));

        row.append(info);

        if (id && window.chrgeSavedOpportunities) {
          const store = window.chrgeSavedOpportunities;
          const button = make("button",
            store.has("permit", id) ? "Saved ✓" : "Save",
            "btn small");
          button.type = "button";
          button.setAttribute("aria-pressed",
            String(store.has("permit", id)));

          button.addEventListener("click", () => {
            try {
              if (store.has("permit", id)) store.remove("permit", id);
              else store.save("permit", id, {
                title: [address, city].filter(Boolean).join(", "),
                source: city || "municipal"
              });
              render();
            } catch (error) {
              count.textContent = error.message;
            }
          });
          row.append(button);
        }

        list.append(row);
      }
    }

    const controls = toolbar(
      "permit", "Permit filters & sorting", render
    );
    section.append(heading, note, controls, count, list);
    view.prepend(section);

    window.addEventListener("chrge:saved-changed", render);
    window.addEventListener("chrge:permits-updated", render);
    render();
  }

  function init() {
    initTenders();
    initPermits();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
