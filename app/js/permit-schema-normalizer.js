(() => {
  "use strict";

  function first(...values) {
    return values.find(value =>
      value !== null &&
      value !== undefined &&
      value !== ""
    );
  }

  function safeText(value) {
    return typeof value === "string" ||
      typeof value === "number"
      ? String(value) : "";
  }

  function validDay(value) {
    const text = safeText(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
    const date = new Date(text + "T12:00:00Z");
    return Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== text
      ? "" : text;
  }

  function coord(value) {
    const number = Number(value);
    return value === "" || value === null ||
      value === undefined ||
      !Number.isFinite(number)
      ? null : number;
  }

  function normalize(record) {
    if (!record || typeof record !== "object" ||
        Array.isArray(record)) return null;

    // Retain original properties and their original meanings.
    // Expand abbreviated fields only for downstream matching.
    const result = {...record};

    result.id = safeText(first(record.id, ""));
    result.city = safeText(
      first(record.city, record.ct)
    );
    result.region = safeText(
      first(record.region, record.rg)
    );
    result.address = safeText(
      first(record.address, record.a)
    );
    result.description = safeText(
      first(record.description, record.d)
    );
    result.category = safeText(
      first(record.category, record.c)
    );
    result.work_type = safeText(
      first(record.work_type, record.wk)
    );
    result.proposed_use = safeText(
      first(record.proposed_use, record.pu)
    );
    result.current_use = safeText(
      first(record.current_use, record.cu)
    );
    result.status = safeText(
      first(record.status, record.st)
    );
    result.application_date = validDay(
      first(record.application_date, record.ad)
    );
    result.issued_date = validDay(
      first(record.issued_date, record.id8)
    );
    result.signal = Number(
      first(record.signal, record.s, 0)
    ) || 0;

    const rawCost = first(record.est_cost, record["$"]);
    const cost = Number(rawCost);
    result.est_cost = rawCost === undefined ||
      rawCost === null || rawCost === "" ||
      !Number.isFinite(cost)
      ? null : cost;

    result.lat = coord(first(record.lat, record.y));
    result.lng = coord(first(
      record.lng, record.lon, record.x
    ));

    return result;
  }

  window.chrgePermitNormalize = normalize;
})();
