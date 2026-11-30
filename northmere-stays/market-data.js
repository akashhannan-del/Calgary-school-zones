/* =====================================================================
   Northmere Stays — market data for the earnings estimator
   ---------------------------------------------------------------------
   Every number the estimator uses lives in this file, so it can be
   re-calibrated (e.g. from your own portfolio results) without touching
   the page code.

   Calibrated Nov 2026 from public market data:
     STR  — AirDNA, Airbtics, AirROI market overviews (trailing 12 months
            to Sep–Nov 2026), WiseRooms bedroom splits, local blogs for
            neighbourhood premiums. USD figures converted at ~1.38.
     LTR  — Rentals.ca/Urbanation (Oct 2026), liv.rent (Oct 2026), Zumper,
            Door Insight, CMHC (Oct 2025), RentFaster-based reports,
            Rentals.ca Canmore, CBC (Banff, Nov 2026).

   Per market, indexed by bedrooms [studio, 1, 2, 3, 4, 5, 6+]:
     adr[] : median nightly rate (CAD), annual average, typical listing
     occ[] : median annual occupancy, typical listing
     ltr[] : typical unfurnished long-term asking rent (CAD / month)
   The bedroom index assumes studio–2BR = apartment/condo, 3BR = town-
   house, 4BR+ = detached; property-type multipliers adjust from there.

   Seasons mirror the Northmere P&L sheet:
     Peak = May–Sep (5 mo) · Mid = Mar/Apr/Oct (3 mo) · Off = Nov–Feb (4 mo)
   ===================================================================== */

window.NM_DATA = {
  updated: "November 2026",

  seasons: [
    { key: "peak", label: "Peak", months: "May–Sep", n: 5 },
    { key: "mid",  label: "Mid",  months: "Mar, Apr, Oct", n: 3 },
    { key: "off",  label: "Off",  months: "Nov–Feb", n: 4 }
  ],

  /* Seasonal multipliers on nightly rate (adr) and occupancy (occ). */
  profiles: {
    city:     { peak: { adr: 1.20, occ: 1.15 }, mid: { adr: 0.95, occ: 0.95 }, off: { adr: 0.85, occ: 0.85 } },
    mountain: { peak: { adr: 1.25, occ: 1.30 }, mid: { adr: 0.85, occ: 0.85 }, off: { adr: 0.85, occ: 0.78 } }
  },

  /* Scenarios, applied on top of the market median:
     conservative = what a typical listing in the area earns today
     likely       = a professionally managed, Superhost-level listing
     best         = top-quartile / Guest Favourite performance          */
  scenarios: {
    conservative: { adr: 1.00, occ: 0.00 },
    likely:       { adr: 1.08, occ: 0.08 },
    best:         { adr: 1.18, occ: 0.16 }
  },
  maxOcc: 0.93,
  daysPerMonth: 30.4,

  markets: {
    "yyc-core": {
      name: "Calgary — Downtown, Beltline, Mission & East Village", profile: "city",
      adr: [110, 140, 180, 235, 300, 380, 440],
      occ: [0.67, 0.67, 0.63, 0.56, 0.50, 0.45, 0.42],
      ltr: [1400, 1700, 2250, 3000, 3500, 3900, 4300]
    },
    "yyc-inner": {
      name: "Calgary — Inner city (Kensington, Bridgeland, Inglewood, Marda Loop…)", profile: "city",
      adr: [105, 130, 175, 225, 290, 365, 420],
      occ: [0.64, 0.64, 0.60, 0.54, 0.49, 0.44, 0.41],
      ltr: [1350, 1600, 2050, 2700, 3300, 3700, 4050]
    },
    "yyc-nw": {
      name: "Calgary — NW", profile: "city",
      adr: [95, 120, 155, 205, 260, 330, 380],
      occ: [0.60, 0.60, 0.56, 0.50, 0.45, 0.40, 0.38],
      ltr: [1300, 1500, 1850, 2350, 2850, 3200, 3500]
    },
    "yyc-sw": {
      name: "Calgary — SW", profile: "city",
      adr: [95, 120, 155, 205, 260, 330, 380],
      occ: [0.60, 0.60, 0.56, 0.50, 0.45, 0.40, 0.38],
      ltr: [1350, 1550, 1950, 2450, 3000, 3350, 3650]
    },
    "yyc-ne": {
      name: "Calgary — NE (incl. airport area)", profile: "city",
      adr: [85, 105, 140, 185, 235, 300, 345],
      occ: [0.62, 0.62, 0.58, 0.52, 0.47, 0.42, 0.39],
      ltr: [1200, 1350, 1650, 2100, 2500, 2800, 3050]
    },
    "yyc-se": {
      name: "Calgary — SE", profile: "city",
      adr: [95, 120, 155, 205, 260, 330, 380],
      occ: [0.60, 0.60, 0.56, 0.50, 0.45, 0.40, 0.38],
      ltr: [1250, 1450, 1800, 2250, 2700, 3000, 3300]
    },
    "airdrie": {
      name: "Airdrie", profile: "city",
      adr: [80, 95, 120, 150, 185, 230, 265],
      occ: [0.45, 0.45, 0.45, 0.43, 0.40, 0.38, 0.36],
      ltr: [1250, 1450, 1750, 2150, 2550, 2850, 3100]
    },
    "chestermere": {
      name: "Chestermere", profile: "city",
      adr: [105, 130, 165, 210, 270, 340, 390],
      occ: [0.42, 0.42, 0.42, 0.42, 0.40, 0.38, 0.36],
      ltr: [1350, 1550, 2000, 2500, 2900, 3250, 3550]
    },
    "okotoks": {
      name: "Okotoks & High River", profile: "city",
      adr: [90, 110, 135, 165, 205, 250, 290],
      occ: [0.48, 0.48, 0.48, 0.45, 0.42, 0.40, 0.38],
      ltr: [1200, 1350, 1600, 2050, 2500, 2800, 3050]
    },
    "cochrane": {
      name: "Cochrane", profile: "city",
      adr: [110, 135, 170, 215, 270, 340, 390],
      occ: [0.45, 0.45, 0.45, 0.44, 0.42, 0.40, 0.38],
      ltr: [1250, 1350, 1750, 2200, 2700, 3000, 3300]
    },
    "bragg": {
      name: "Bragg Creek, Springbank & Redwood Meadows", profile: "mountain",
      adr: [155, 190, 250, 320, 400, 500, 575],
      occ: [0.50, 0.50, 0.50, 0.50, 0.47, 0.45, 0.43],
      ltr: [1250, 1400, 2000, 3200, 3800, 4250, 4650]
    },
    "corridor": {
      name: "Harvie Heights, Dead Man's Flats & Exshaw", profile: "mountain",
      adr: [185, 230, 295, 380, 480, 600, 690],
      occ: [0.60, 0.60, 0.60, 0.58, 0.55, 0.50, 0.47],
      ltr: [1700, 2000, 2650, 3700, 4500, 5000, 5500],
      bylaw: "Short-term rental rules in the MD of Bighorn depend on your property's zoning. We'll confirm what's permitted before you commit."
    },
    "canmore": {
      name: "Canmore", profile: "mountain",
      adr: [210, 265, 345, 450, 570, 730, 840],
      occ: [0.68, 0.68, 0.68, 0.65, 0.60, 0.55, 0.52],
      ltr: [1900, 2300, 3000, 4300, 5200, 5800, 6300],
      bylaw: "Heads up: Canmore stopped approving new Tourist Homes in March 2025. Whole-home short-term rentals are only allowed in existing approved tourist homes and visitor-accommodation zoned properties. This estimate applies only if your property already qualifies. We'll verify that for you."
    },
    "banff": {
      name: "Banff", profile: "mountain",
      adr: [320, 400, 520, 680, 850, 1000, 1150],
      occ: [0.55, 0.55, 0.55, 0.52, 0.50, 0.48, 0.45],
      ltr: [1500, 1800, 2400, 3200, 4000, 4500, 4900],
      bylaw: "Heads up: in the Town of Banff, whole-home short-term rentals are generally not permitted. Federal residency rules apply and only limited, owner-occupied guest accommodation is allowed. This estimate applies only to legally permitted, commercially zoned units. Talk to us about the options for your property."
    }
  },

  /* Property type adjustments, indexed by bedrooms [studio..6+].
     STR nightly rate, STR occupancy points, and long-term rent. */
  types: {
    "condo":     { label: "Condo / apartment",
                   adr: [1.00, 1.00, 1.00, 0.94, 0.90, 0.90, 0.90], occ: 0.01,
                   ltr: [1.00, 1.00, 1.00, 0.92, 0.85, 0.85, 0.85] },
    "townhouse": { label: "Townhouse / row house",
                   adr: [1.00, 1.00, 1.02, 1.00, 0.96, 0.95, 0.95], occ: 0.00,
                   ltr: [1.05, 1.05, 1.05, 1.00, 0.90, 0.88, 0.88] },
    "detached":  { label: "Detached house",
                   adr: [1.08, 1.08, 1.07, 1.05, 1.00, 1.00, 1.00], occ: 0.00,
                   ltr: [1.15, 1.15, 1.15, 1.12, 1.00, 1.00, 1.00] },
    "duplex":    { label: "Duplex / semi-detached",
                   adr: [1.04, 1.04, 1.04, 1.02, 0.98, 0.97, 0.97], occ: 0.00,
                   ltr: [1.10, 1.10, 1.10, 1.06, 0.95, 0.93, 0.93] },
    "suite":     { label: "Legal basement / secondary suite",
                   adr: [0.82, 0.82, 0.82, 0.80, 0.78, 0.78, 0.78], occ: -0.02,
                   ltr: [0.75, 0.75, 0.70, 0.66, 0.62, 0.62, 0.62] },
    "laneway":   { label: "Laneway / garden suite",
                   adr: [0.97, 0.97, 0.97, 0.95, 0.95, 0.95, 0.95], occ: 0.01,
                   ltr: [0.95, 0.95, 0.95, 0.90, 0.85, 0.85, 0.85] },
    "cabin":     { label: "Cabin / chalet / acreage",
                   adr: [1.15, 1.15, 1.15, 1.12, 1.10, 1.10, 1.10], occ: -0.02,
                   ltr: [1.10, 1.10, 1.10, 1.10, 1.00, 1.00, 1.00] }
  },

  /* Condition from the most recent of year built / last renovated.
     [max effective age in years, STR nightly-rate multiplier, LTR multiplier] */
  condition: [
    [3,   1.10, 1.12],
    [10,  1.05, 1.06],
    [20,  1.00, 1.00],
    [35,  0.94, 0.94],
    [999, 0.88, 0.88]
  ],

  /* Postal-code prefixes (FSA) in our service zone, mapped to a market
     where the mapping is unambiguous. null = in zone, visitor picks area. */
  fsa: {
    T2P: "yyc-core", T2R: "yyc-core", T2G: "yyc-core", T2S: "yyc-core",
    T2N: "yyc-inner", T2M: "yyc-inner", T2T: "yyc-inner", T3C: "yyc-inner", T2E: "yyc-inner",
    T2K: "yyc-nw", T2L: "yyc-nw", T3A: "yyc-nw", T3B: "yyc-nw", T3G: "yyc-nw",
    T3L: "yyc-nw", T3P: "yyc-nw", T3R: "yyc-nw", T3K: "yyc-nw",
    T2V: "yyc-sw", T2W: "yyc-sw", T2Y: "yyc-sw", T3E: "yyc-sw", T3H: "yyc-sw",
    T1Y: "yyc-ne", T2A: "yyc-ne", T3J: "yyc-ne", T3N: "yyc-ne",
    T2B: "yyc-se", T2C: "yyc-se", T2H: "yyc-se", T2J: "yyc-se", T2X: "yyc-se",
    T2Z: "yyc-se", T3M: "yyc-se", T3S: "yyc-se",
    T4A: "airdrie", T4B: "airdrie",
    T1X: "chestermere",
    T1S: "okotoks", T1V: "okotoks",
    T4C: "cochrane",
    T3Z: "bragg",
    T1W: "canmore",
    T1L: "banff",
    T0L: null
  }
};
