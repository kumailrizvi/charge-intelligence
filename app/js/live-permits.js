(function () {
  "use strict";

  const GTA = new Set([
    "Toronto", "Mississauga", "Brampton",
    "Caledon", "Oakville", "Burlington"
  ]);

  function convertPermit(p) {
    const city = p.city || "";
    const region = GTA.has(city)
      ? "gta"
      : city.toLowerCase();

    return {
      id: p.id,
      ct: city,
      rg: region,
      a: p.address || "",
      w: p.neighbourhood || "",
      f: p.postal_fsa || "",
      fs: p.postal_fsa || "",
      y: p.lat,
      x: p.lng,
      c: p.category || "",
      s: p.signal ?? 0,
      r: p.signal_reasons || [],
      cu: p.current_use || "",
      pu: p.proposed_use || "",
      ch: p.change_of_use ? 1 : 0,
      $: p.est_cost ?? 0,
      st: p.stage || "",
      ad: p.application_date || "",
      id8: p.issued_date || "",
      d: p.description || "",
      wk: p.work_type || ""
    };
  }

  window.chrgeConvertPermit = convertPermit;
})();
