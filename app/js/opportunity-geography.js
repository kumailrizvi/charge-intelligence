(() => {
  "use strict";

  const PROVINCES = {
    ontario: [
      "toronto","mississauga","brampton","caledon",
      "oakville","burlington","markham","vaughan",
      "ottawa","hamilton","london","kitchener",
      "waterloo"
    ],
    alberta: ["calgary","edmonton"],
    "british columbia": ["vancouver"],
    manitoba: ["winnipeg"],
    saskatchewan: ["regina","saskatoon","dillon"],
    quebec: ["montreal","quebec city"],
    "nova scotia": ["halifax"],
    "new brunswick": ["moncton","fredericton"],
    "newfoundland and labrador": ["st johns"],
    "prince edward island": ["charlottetown"],
    yukon: ["whitehorse"],
    nunavut: ["iqaluit"],
    "northwest territories": ["yellowknife"]
  };

  const ALIASES = {
    gta: ["toronto","mississauga","brampton",
      "caledon","oakville","burlington",
      "markham","vaughan"],
    bc: PROVINCES["british columbia"],
    ab: PROVINCES.alberta,
    on: PROVINCES.ontario,
    mb: PROVINCES.manitoba,
    sk: PROVINCES.saskatchewan,
    qc: PROVINCES.quebec,
    ns: PROVINCES["nova scotia"]
  };

  const FOREIGN = [
    "kenya","united states","usa","mexico",
    "united kingdom","india","pakistan",
    "south africa","australia","france",
    "germany","uae"
  ];

  function normalized(value) {
    return String(value ?? "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g,"")
      .replace(/\s+/g," ")
      .trim();
  }

  function contains(text, term) {
    const pattern = new RegExp(
      "(^|[^a-z])" +
      term.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")
        .replace(/\s+/g,"\\s+") +
      "(?=$|[^a-z])"
    );
    return pattern.test(text);
  }

  function provinceOf(city) {
    const value = normalized(city);
    for (const [province,cities] of Object.entries(PROVINCES)) {
      if (contains(value,province) ||
          cities.some(c => contains(value,c))) return province;
    }
    return null;
  }

  function requestedAreas(regions) {
    const value = normalized(regions);
    const explicit = new Set();
    const cities = new Set();

    for (const [province,members] of Object.entries(PROVINCES)) {
      if (contains(value,province)) explicit.add(province);
      for (const city of members) {
        if (contains(value,city)) cities.add(city);
      }
    }

    for (const [alias,members] of Object.entries(ALIASES)) {
      if (contains(value,alias)) {
        for (const city of members) cities.add(city);
      }
    }

    const nationwide = (
      contains(value,"canada") ||
      contains(value,"nationwide") ||
      contains(value,"national") ||
      contains(value,"all provinces")
    ) && !explicit.size && !cities.size;

    return {value,explicit,cities,nationwide};
  }

  function permit(regions,city) {
    const area = requestedAreas(regions);
    const target = normalized(city);

    if (!area.value) return {
      allowed:true,verified:false,
      reason:"Service area not specified"
    };

    if (!target) return {
      allowed:false,verified:false,
      reason:"Permit city unavailable"
    };

    if (area.nationwide) return {
      allowed:true,verified:true,
      reason:"Nationwide service area stated"
    };

    const province = provinceOf(target);
    const allowed = area.cities.has(target) ||
      (province && area.explicit.has(province));

    return {
      allowed:!!allowed,
      verified:!!allowed,
      reason:allowed
        ? "Permit inside stated service area"
        : "Permit outside stated service area"
    };
  }

  function tender(regions,record) {
    const area = requestedAreas(regions);
    const title = normalized(record?.t || record?.title);
    const region = normalized(record?.r || record?.region);
    const combined = region + " " + title;

    const foreign = FOREIGN.find(place =>
      contains(combined,place)
    );

    if (foreign) return {
      allowed:false,verified:true,
      reason:"Explicit international work-location signal"
    };

    const places = new Set();
    for (const [province,cities] of Object.entries(PROVINCES)) {
      if (contains(combined,province) ||
          cities.some(city => contains(combined,city))) {
        places.add(province);
      }
    }

    if (!places.size) return {
      allowed:true,verified:false,
      reason:"Tender work location not verified"
    };

    if (!area.value) return {
      allowed:true,verified:false,
      reason:"Company service area not specified"
    };

    if (area.nationwide) return {
      allowed:true,verified:true,
      reason:"Canadian location within nationwide coverage"
    };

    const allowed = [...places].some(p =>
      area.explicit.has(p) ||
      [...area.cities].some(city =>
        PROVINCES[p]?.includes(city) &&
        contains(combined,city)
      )
    );

    return {
      allowed,
      verified:allowed,
      reason:allowed
        ? "Tender location compatible with service area"
        : "Tender location outside stated service area"
    };
  }

  window.chrgeOpportunityGeography = Object.freeze({
    permit,tender,requestedAreas
  });
})();
