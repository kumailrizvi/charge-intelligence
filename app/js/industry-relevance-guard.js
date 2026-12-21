(() => {
  "use strict";

  const MARINE_SPECIALTY =
    /\b(?:in.water vessel cleaning|vessel cleaning|ship cleaning|hull cleaning|underwater cleaning|under.water cleaning|scientific diving|diving services|diver services|aquatic invasive species)\b/i;

  const DIRECT_CLEANING_TENDER =
    /\b(?:janitorial services?|commercial cleaning|office cleaning|building cleaning|custodial services?|housekeeping services?|cleaning services?|post.construction clean(?:ing|up))\b/i;

  const INCIDENTAL_PERMIT =
    /\b(?:easier cleaning|easy to clean|for cleaning|janitorial area|cleaning closet|dry cleaning facilit(?:y|ies)|dry cleaners?|laundromat|washing.drying facility|cleaning\/maintenance)\b/i;

  const EXPLICIT_CLEANING_WORK =
    /\b(?:post.construction cleaning|construction clean(?:ing|up)|janitorial services? (?:required|contracted|requested)|cleaning services? (?:required|contracted|requested))\b/i;

  function text(value) {
    return String(value ?? "");
  }

  function permit(category, record) {
    if (category !== "cleaning") return true;

    const description = text(record?.description || record?.d);
    const workType = text(record?.work_type || record?.wk);
    const combined = description + " " + workType;

    if (INCIDENTAL_PERMIT.test(combined)) return false;

    // Permits are not procurement solicitations.
    // Only an explicit cleaning scope is suitable for screening.
    return EXPLICIT_CLEANING_WORK.test(combined);
  }

  function tender(category, record) {
    if (category !== "cleaning") return true;

    const title = text(record?.t || record?.title);
    const description = text(record?.d || record?.description);

    if (MARINE_SPECIALTY.test(title + " " + description))
      return false;

    // Generic mentions of cleaning inside unrelated scopes are
    // insufficient evidence for a commercial-cleaning lead.
    return DIRECT_CLEANING_TENDER.test(title) ||
      DIRECT_CLEANING_TENDER.test(description);
  }

  window.chrgeIndustryRelevanceGuard =
    Object.freeze({permit, tender});
})();
