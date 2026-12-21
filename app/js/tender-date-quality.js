(() => {
  "use strict";

  const MAX_REASONABLE_YEAR = 2035;

  function datePart(value) {
    const text = String(value ?? "").trim();
    const match = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/.exec(text);
    if (!match) return null;

    const day = match[1];
    const parsed = new Date(day + "T12:00:00Z");

    if (Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== day) {
      return null;
    }
    return day;
  }

  function classify(record, referenceDay) {
    const raw = record?.c ?? record?.closing_date ?? "";
    const day = datePart(raw);
    const today = datePart(referenceDay) ||
      new Date().toISOString().slice(0, 10);

    if (!day) {
      return {
        status: "unknown",
        eligible: false,
        reason: "Closing date missing or invalid"
      };
    }

    if (Number(day.slice(0, 4)) > MAX_REASONABLE_YEAR) {
      return {
        status: "review",
        eligible: false,
        day,
        reason: "Unusually distant closing date"
      };
    }

    if (day < today) {
      return {
        status: "past-date",
        eligible: false,
        day,
        reason: "Listed closing date has passed"
      };
    }

    return {
      status: "future-date-unverified",
      eligible: true,
      day,
      reason: "Listed closing date is not past; verify notice"
    };
  }

  function isCandidate(record, referenceDay) {
    return classify(record, referenceDay).eligible;
  }

  window.chrgeTenderDateQuality = Object.freeze({
    classify,
    isCandidate,
    maximumYear: MAX_REASONABLE_YEAR
  });
})();
