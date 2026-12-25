#!/usr/bin/env python3
"""
Build ../market-data.js for the Northmere Stays earnings estimator.

Inputs (see README.md for where each comes from and how to refresh):
  inputs/airroi_markets.json                  AirROI public market pages, parsed
  inputs/management_lead.json                 AirROI management-company pages, parsed
  inputs/cmhc.json                            CMHC Rental Market Survey, Oct 2025
  inputs/livrent_quadrants.csv                liv.rent asking rents by quadrant (Dec 2026)
  inputs/rents_2026-12.json                   median rents by home type and quadrant, CMHC Oct 2026, Bow Valley
  inputs/calgary_communities.json             City of Calgary community boundaries
  inputs/calgary_str_licences_by_community.json  City of Calgary STR licences

Method (summary; the full write-up is in README.md):
  STR  nightly rate & occupancy by market x bedrooms   (AirROI, trailing 12 mo)
       x Calgary zone index (Airbtics neighbourhood ADRs for the core, licence-
         weighted so the citywide average still equals the AirROI citywide data)
       x property type, condition, bathrooms
       x month-by-month seasonality                     (AirROI monthly actuals)
       tiers = typical (median) listing, self-managed, professionally managed,
         top quarter of managed homes                   (AirROI management pages)
  LTR  median asking rent by home type x bedrooms x quadrant  (RentFaster data,
         AM PM Properties, Dec 2026), towns scaled by CMHC 2-bed rents (Oct 2026)
       less a small allowance for rent cuts, x condition, bathrooms
       vacancy: CMHC, homes rented out by individual owners (Oct 2026)
  NET  both sides after typical operating costs, so the comparison is fair.
"""
import csv, json, os, re, collections, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
IN = os.path.join(HERE, "inputs")
OUT = os.path.join(HERE, "..", "market-data.js")
load = lambda f: json.load(open(os.path.join(IN, f)))

airroi = load("airroi_markets.json")
cmhc = load("cmhc.json")
comms = load("calgary_communities.json")
lic = load("calgary_str_licences_by_community.json")
quad_rent = {r["Quadrant"]: r for r in csv.DictReader(open(os.path.join(IN, "livrent_quadrants.csv")), delimiter="\t")}

BEDS = ["Studio", "1 bedroom", "2 bedrooms", "3 bedrooms", "4 bedrooms", "5+ bedrooms"]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
r0 = lambda x, n=0: round(x, n) if n else int(round(x))

# ---------------------------------------------------------------- STR: bedroom curves
def bedroom_curve(mkey, ref=None, min_n=15):
    """ADR and occupancy for [studio,1,2,3,4,5,6+]. Uses the market's own
    bedroom table where a bedroom class has >= min_n listings; otherwise the
    reference market's curve scaled to this market's headline ADR/occupancy."""
    m = airroi[mkey]; b = m["bedrooms"]
    src = []
    if ref:
        R = airroi[ref]
        ka, ko = m["adr"] / R["adr"], m["occupancy"] / R["occupancy"]
    adr, occ = [], []
    for lab in BEDS:
        if lab in b and b[lab]["listings"] >= min_n:
            adr.append(b[lab]["adr"]); occ.append(b[lab]["occ"]); src.append("own")
        else:
            rb = airroi[ref]["bedrooms"][lab]
            adr.append(rb["adr"] * ka); occ.append(min(0.85, rb["occ"] * ko)); src.append("scaled")
    # occupancy varies little with size: where a class had to be scaled,
    # use the average of the classes the market does report
    own_occ = [o for o, sr in zip(occ, src) if sr == "own"]
    if own_occ:
        occ = [o if sr == "own" else sum(own_occ) / len(own_occ) for o, sr in zip(occ, src)]
    # 5+ is an average of 5, 6, 7+ bedroom homes: split it into 5 and 6+
    a5 = adr[5]
    adr = adr[:5] + [a5 * 0.90, a5 * 1.15]
    occ = occ[:5] + [occ[5], occ[5]]
    # nightly rate must rise with size
    for i in range(1, len(adr)):
        adr[i] = max(adr[i], adr[i - 1] * 1.08)
    return [r0(a) for a in adr], [r0(o, 3) for o in occ], src

def merge_curves(curves, weights):
    W = sum(weights)
    adr = [sum(c[0][i] * w for c, w in zip(curves, weights)) / W for i in range(7)]
    occ = [sum(c[1][i] * w for c, w in zip(curves, weights)) / W for i in range(7)]
    return [r0(a) for a in adr], [r0(o, 3) for o in occ], ["merged"] * 6

# ---------------------------------------------------------------- STR: seasonality
def seasonality(mkeys):
    """Monthly factors for nightly rate and occupancy from AirROI's last 12
    months of actuals (each relative to its own 12-month average)."""
    fa = collections.defaultdict(list); fo = collections.defaultdict(list)
    for k in mkeys:
        rows = airroi[k]["monthly"]
        ma = sum(r["adr"] for r in rows) / len(rows); mo = sum(r["occ"] for r in rows) / len(rows)
        for r in rows:
            mon = r["month"][:3]
            fa[mon].append(r["adr"] / ma); fo[mon].append(r["occ"] / mo)
    return {m: [r0(sum(fa[m]) / len(fa[m]), 3), r0(sum(fo[m]) / len(fo[m]), 3)] for m in MONTHS}

def trend(k):
    m = airroi[k]
    return {"revenue_yoy": m.get("yoy_revenue_pct"), "supply_yoy": m.get("listings_growth_pct"),
            "listings": m.get("active_listings"), "adr": m.get("adr"), "occ": m.get("occupancy"),
            "p50_month": m["pct"]["rev_month"]["p50"], "p75_month": m["pct"]["rev_month"]["p75"],
            "occ_p50": m["pct"]["occ"]["p50"], "occ_p75": m["pct"]["occ"]["p75"]}

# ---------------------------------------------------------------- Calgary zones
STR_TYPE = {  # nightly-rate factor by licensed residence type (vs an apartment)
    "Apartment/condo unit": 1.00, "Single/detached house": 1.08, "Legally registered suite": 0.83,
    "Suite in a house": 0.83, "Duplex/triplex": 1.03, "Townhouse": 1.00, "Coach/lane house": 0.97}

def era(c):
    """Centre/inner from the City's community structure; otherwise the City's
    suburban growth status (ESTABLISHED vs DEVELOPING / COMPLETE)."""
    s = c["structure"]
    if s == "CENTRE CITY": return "centre"
    if s == "INNER CITY": return "inner"
    if c.get("srg") == "ESTABLISHED": return "established"
    if c.get("srg") in ("DEVELOPING", "COMPLETE"): return "newer"
    return "established" if s in ("1950s", "1960s/1970s", "1980s/1990s") else "newer"

ZONES = {
    "centre": "Centre City (Downtown, Beltline, East Village, Eau Claire, Chinatown)",
    "inner": "Inner city (Inglewood, Bridgeland, Hillhurst, Crescent Heights, Bankview…)",
    "nw-est": "NW established (Bowness, Montgomery, Varsity, Tuscany, Arbour Lake…)",
    "nw-new": "NW newer (Sage Hill, Evanston, Carrington, Glacier Ridge, Kincora…)",
    "ne": "NE (Livingston, Cornerstone, Saddle Ridge, Cityscape, Skyview Ranch…)",
    "se-est": "SE established (McKenzie Towne, Copperfield, Douglasdale, Forest Lawn…)",
    "se-new": "SE newer (Seton, Mahogany, Cranston, Legacy, Auburn Bay…)",
    "sw-est": "SW established (Killarney, Richmond, Currie Barracks, Bridlewood…)",
    "sw-new": "SW newer (Aspen Woods, West Springs, Springbank Hill, Belmont, Pine Creek…)",
}
QUAD = {"centre": "City Centre", "inner": "City Centre", "nw-est": "Northwest", "nw-new": "Northwest",
        "ne": "Northeast", "se-est": "Southeast", "se-new": "Southeast", "sw-est": "Southwest", "sw-new": "Southwest"}
def zone_of(c):
    e = era(c)
    if e in ("centre", "inner"): return e
    q = (c["quadrant"] or "NW").lower()
    if q == "ne": return "ne"
    return f"{q}-{'est' if e == 'established' else 'new'}"

community_zone, zone_lic = {}, collections.defaultdict(lambda: {"licences": 0, "non_primary": 0, "types": collections.Counter()})
for c in comms:
    if c["class"] != "Residential": continue
    z = zone_of(c); community_zone[c["name"]] = z
for name, a in lic["by_community"].items():
    z = community_zone.get(name)
    if not z: continue
    zl = zone_lic[z]; zl["licences"] += a["licences"]; zl["non_primary"] += a["non_primary"]; zl["types"].update(a["types"])

# Observed nightly-rate premiums for the core, from Airbtics neighbourhood
# pages (Calgary average ADR CA$157): Beltline 165 (539 listings), Eau Claire 250
# (63), East Village 156 (54); Inglewood 172 (54), Bridgeland 169 (27).
# Converted to a per-bedroom index by removing the bedroom-mix effect (the core
# is mostly 1–2 bedroom condos), see README.
OBSERVED = {"centre": 1.31, "inner": 1.06}
OCC_DELTA = {"centre": 0.03, "inner": 0.02}        # pts of occupancy vs city average (conservative; see README)
RENT_ELASTICITY = 0.6                              # STR rate response to local rent level

def type_mix_factor(types):
    n = sum(v for k, v in types.items() if k in STR_TYPE)
    return sum(STR_TYPE[k] * v for k, v in types.items() if k in STR_TYPE) / n

def quad_level(q):
    r = quad_rent[q]; v = lambda s: float(re.sub(r"[^\d.]", "", s))
    return (v(r["Unf. 1 br."]) + v(r["Unf. 2 br."]) + v(r["Unf. 3 br."])) / 3

sub = [z for z in ZONES if z not in OBSERVED]
lvl = {z: quad_level(QUAD[z]) for z in sub}
mean_lvl = sum(lvl.values()) / len(lvl)
rel = {z: (lvl[z] / mean_lvl) ** RENT_ELASTICITY for z in sub}
W = {z: sum(v for k, v in zone_lic[z]["types"].items() if k in STR_TYPE) for z in ZONES}   # entire-home licences
TF = {z: type_mix_factor(zone_lic[z]["types"]) for z in ZONES}
TF_city = sum(TF[z] * W[z] for z in ZONES) / sum(W.values())
# Solve the suburban scale s so the licence-weighted citywide average = 1.0
obs_part = sum(OBSERVED[z] * W[z] for z in OBSERVED)
s = (sum(W.values()) - obs_part) / sum(rel[z] * W[z] for z in sub)
observed_mix = {**OBSERVED, **{z: s * rel[z] for z in sub}}           # index for the zone's own type mix
pure = {z: observed_mix[z] * TF_city / TF[z] for z in ZONES}          # index for a city-average type
occ_obs = sum(OCC_DELTA[z] * W[z] for z in OCC_DELTA)
occ_sub = -occ_obs / sum(W[z] for z in sub)
check = sum(pure[z] * TF[z] / TF_city * W[z] for z in ZONES) / sum(W.values())

# ---------------------------------------------------------------- long-term rents
rents = load("rents_2026-12.json")
AT, C26 = rents["asking_by_type"], rents["cmhc_2026"]
# Asking vs signed: over half of the managed listings that sat through November cut
# their rent, usually by ~5%, so the typical signed rent sits ~2.5% under asking.
SIGNED = 0.975
QKEY = {"Northeast": "NE", "Northwest": "NW", "Southeast": "SE", "Southwest": "SW"}
TYPES = ("condo", "townhouse", "detached", "duplex", "suite", "laneway", "cabin")

def rent_table(q=None):
    """Median asking rent for each form property type, [studio,1,2,3,4,5,6+].
    q = NE/NW/SE/SW, or None for citywide. Measured cells are used as they are;
    the rest are filled from the nearest measured size or type (marked ~)."""
    c, d = AT["city"], AT["quadrant"]
    def g(t, b):
        v = d.get(t, {}).get(str(b), {}).get(q) if q else None
        return v or c[t][str(b)]
    th3, h3, h4 = g("townhouse", 3), g("house", 3), g("house", 4)
    up4 = c["house"]["4"] / c["house"]["3"]                                  # 4-bed over 3-bed, measured
    th2 = c["townhouse"]["2"] * (th3 / (sum(d["townhouse"]["3"].values()) / 4) if q else 1)   # ~
    th2 = min(th2, th3 * 0.95)
    c1, c2, b1, b2 = g("condo", 1), g("condo", 2), g("basement", 1), g("basement", 2)
    h2 = h3 * 0.84                                                          # ~ between townhouse and main-floor 2:3 ratios
    house = [h2 * 0.75, h2 * 0.83, h2, h3, h4, h4 * 1.10, h4 * 1.18]          # ~ except 3 and 4
    town = [c["townhouse"]["1"] * 0.95, c["townhouse"]["1"], th2, th3, th3 * up4, th3 * up4 * 1.08, th3 * up4 * 1.15]
    return {
        "condo": [c1 * c["condo"]["0"] / c["condo"]["1"], c1, c2, max(th3, c2 * 1.1), max(th3, c2 * 1.1) * 1.1, max(th3, c2 * 1.1) * 1.18, max(th3, c2 * 1.1) * 1.25],
        "townhouse": town,
        "duplex": town,                                                     # citywide 3-bed medians are identical ($2,100)
        "detached": house, "cabin": house,
        "suite": [b1 * 0.9, b1, b2, b2 * 1.25, b2 * 1.4, b2 * 1.5, b2 * 1.6],   # ~ 3+
        "laneway": [c1 * 0.95, c1 * 0.95, c2 * 0.95, th3 * 0.95, th3 * up4 * 0.95, th3 * up4, th3 * up4],   # ~
    }

def signed(tab, k=1.0):
    return {t: [r0(x * k * SIGNED, -1) for x in v] for t, v in tab.items()}

# Centre City: like-for-like premium, the average of what liv.rent (City Centre vs
# the four quadrants) and CMHC (Downtown + Beltline vs city) each show.
def lv(q, b): return float(re.sub(r"[^\d.]", "", quad_rent[q][f"Unf. {b} br."]))
def centre_premium(b):
    a = lv("City Centre", b) / (sum(lv(q, b) for q in QKEY) / 4)
    m = (C26["downtown_rent"][str(b)] + C26["beltline_rent"][str(b)]) / 2 / C26["city_rent"][str(b)]
    return (a + m) / 2
CENTRE = {b: centre_premium(b) for b in (1, 2)}
city_tab = rent_table()
centre_tab = {t: [x * CENTRE[1 if i < 2 else 2] for i, x in enumerate(v)] for t, v in city_tab.items()}
LTR = {**{q: signed(rent_table(k)) for q, k in QKEY.items()}, "City Centre": signed(centre_tab)}
RENT_YOY = {q: float(re.sub(r"[^\d.]", "", r["YoY"])) * (-1 if "▼" in r["YoY"] else 1) for q, r in quad_rent.items()}
QNAME = {v: k for k, v in QKEY.items()}

def town_rents(key):       # Calgary's type table scaled by the town's CMHC 2-bed rent
    return signed(city_tab, C26["towns"][key]["2br"] / C26["city_rent"]["2"])

def valley_rents(base):    # Bow Valley: too few listings per type, so scale the bedroom curve
    f = {"condo": [1, 1, 1, .95, .95, .95, .95], "townhouse": [1, 1, 1, 1, 1, 1, 1], "duplex": [1.03] * 7,
         "detached": [1.1] * 7, "cabin": [1.1] * 7, "suite": [.78, .78, .72, .70, .68, .68, .68], "laneway": [.95] * 7}
    return {t: [r0(b * x, -1) for b, x in zip(base, v)] for t, v in f.items()}

cal_curve = bedroom_curve("calgary")
cal_season = seasonality(["calgary"])
zones_out = {}
for z, label in ZONES.items():
    zl = zone_lic[z]; n = zl["licences"]
    top = [k for k, _ in zl["types"].most_common(3)]
    zones_out[z] = {
        "name": label, "adrIndex": r0(pure[z], 3), "occDelta": r0(OCC_DELTA.get(z, occ_sub), 3),
        "licences": n, "investorShare": r0(zl["non_primary"] / n, 2) if n else None,
        "topTypes": [[k, r0(zl["types"][k] / n, 2)] for k in top],
    }

community_out = {}
for c in comms:
    if c["class"] != "Residential": continue
    a = lic["by_community"].get(c["name"], {"licences": 0, "types": {}})
    community_out[c["name"].title().replace("'S", "'s")] = [community_zone[c["name"]], a["licences"],
        "City Centre" if community_zone[c["name"]] == "centre" else QNAME[c["quadrant"] or "NW"]]

# ---------------------------------------------------------------- other markets
def cm(name):  # CMHC other-centre helper
    return cmhc["other_centres"].get(name, {})

markets = {}
AIRROI_TYPE = {"House": 1.08, "Apartment/Condo": 1.00, "Cabin/Outdoor": 1.12, "Others": 0.83, "Hotel/Boutique": 1.00, "Unique stay": 1.00}
def market_type_mix(keys):
    tot = num = 0
    for k in keys:
        for t, v in airroi[k]["property_types"].items():
            num += AIRROI_TYPE.get(t, 1.0) * v["share"]; tot += v["share"]
    return r0(num / tot, 3)
MKEYS = {"calgary": ["calgary"], "airdrie": ["airdrie"], "chestermere": ["chestermere"], "okotoks": ["okotoks"],
         "cochrane": ["town-of-cochrane"], "bragg": ["bragg-creek"], "corridor": ["harvie-heights", "dead-mans-flats"],
         "canmore": ["canmore"], "banff": ["banff"]}
def add_market(key, name, curve, season, tr, ltr, vac, profile, **extra):
    extra.setdefault("typeMix", r0(TF_city, 3) if key == "calgary" else market_type_mix(MKEYS[key]))
    markets[key] = {"name": name, "adr": curve[0], "occ": curve[1], "curveSource": curve[2],
                    "season": season, "trend": tr, "ltr": ltr, "vacancy": vac, "profile": profile, **extra}

add_market("calgary", "Calgary", cal_curve, cal_season, trend("calgary"), None, C26["calgary_condo_vacancy_pct"] / 100, "city",
           zoned=True, licenceCost=52)
add_market("airdrie", "Airdrie", bedroom_curve("airdrie", "calgary"), seasonality(["airdrie"]), trend("airdrie"),
           town_rents("airdrie"), C26["towns"]["airdrie"]["vacancy_pct"] / 100, "city", licenceCost=15)
add_market("chestermere", "Chestermere", bedroom_curve("chestermere", "calgary"), seasonality(["chestermere"]), trend("chestermere"),
           town_rents("chestermere"), cm("Chestermere")["vacancy"]["total"] / 100, "city", licenceCost=15)
add_market("okotoks", "Okotoks & High River", bedroom_curve("okotoks", "calgary"), seasonality(["okotoks"]), trend("okotoks"),
           town_rents("okotoks"), C26["towns"]["okotoks"]["vacancy_pct"] / 100, "city", licenceCost=15)
add_market("cochrane", "Cochrane", bedroom_curve("town-of-cochrane", "calgary"), seasonality(["town-of-cochrane"]), trend("town-of-cochrane"),
           town_rents("cochrane"), cm("Cochrane")["row_and_apartment_vacancy"]["total"] / 100, "city", licenceCost=15)
add_market("bragg", "Bragg Creek, Springbank & Redwood Meadows", bedroom_curve("bragg-creek", "calgary"), seasonality(["bragg-creek"]), trend("bragg-creek"),
           LTR["Southwest"], C26["calgary_condo_vacancy_pct"] / 100, "mountain", licenceCost=15)
hh, dmf = airroi["harvie-heights"], airroi["dead-mans-flats"]
corr_tr = {k: None for k in trend("harvie-heights")}
corr_tr.update({"occ_p50": r0((hh["pct"]["occ"]["p50"] + dmf["pct"]["occ"]["p50"]) / 2, 3), "occ_p75": r0((hh["pct"]["occ"]["p75"] + dmf["pct"]["occ"]["p75"]) / 2, 3), "revenue_yoy": r0((hh["yoy_revenue_pct"] + dmf["yoy_revenue_pct"]) / 2, 1),
                "supply_yoy": r0((hh["listings_growth_pct"] + dmf["listings_growth_pct"]) / 2, 1),
                "listings": None, "adr": r0((hh["adr"] + dmf["adr"]) / 2), "occ": r0((hh["occupancy"] + dmf["occupancy"]) / 2, 3)})
add_market("corridor", "Harvie Heights, Dead Man's Flats & Exshaw",
           merge_curves([bedroom_curve("harvie-heights", "canmore", 10), bedroom_curve("dead-mans-flats", "canmore", 10)], [1, 1]),
           seasonality(["harvie-heights", "dead-mans-flats"]), corr_tr,
           valley_rents([x * 0.92 for x in rents["bow_valley_asking"]["canmore"]]), 0.01, "mountain", licenceCost=15,
           bylaw="Short-term rental rules in the MD of Bighorn depend on your property's zoning. We'll confirm what's permitted before you commit.")
add_market("canmore", "Canmore", bedroom_curve("canmore"), seasonality(["canmore"]), trend("canmore"),
           valley_rents(rents["bow_valley_asking"]["canmore"]), C26["towns"]["canmore"]["vacancy_pct"] / 100, "mountain", licenceCost=25,
           bylaw="Heads up: Canmore stopped approving new Tourist Homes in March 2025, and tourist homes are taxed at roughly three times the residential rate. Whole-home short-term rentals are only allowed in existing approved tourist homes and visitor-accommodation zoned properties. This estimate applies only if your property already qualifies. We'll verify that for you.")
add_market("banff", "Banff", bedroom_curve("banff", "canmore"), seasonality(["banff"]), trend("banff"),
           valley_rents(rents["bow_valley_asking"]["banff"]), 0.01, "mountain", licenceCost=25,
           bylaw="Heads up: in the Town of Banff, whole-home short-term rentals are generally not permitted. Federal residency rules apply and only limited, owner-occupied guest accommodation is allowed. This estimate applies only to legally permitted, commercially zoned units. Talk to us about the options for your property.")

# ---------------------------------------------------------------- performance tiers
# How self-managed and professionally managed homes compare with the TYPICAL
# (median) listing, from AirROI's management pages (inputs/management_lead.json).
mgmt = load("management_lead.json")
TYPICAL = {"adr": 0.94, "occ": 0.925}      # median listing vs the segment average (average runs ~1.15x the median)

# Lead of managed homes over similar owner-run homes NEARBY (same size, type and
# area). Measured: city +35% revenue / +34% nights, Bow Valley +23% / +25%.
# In the city we use 30%, not 35%: AirROI's revenue includes cleaning fees, which
# managers there set higher ($124 vs $76) and which this model leaves out.
LEAD = {"city": 0.30, "mountain": 0.23}
for k in LEAD:
    assert LEAD[k] <= mgmt[k]["nearby_matched"]["revenue_pct"] / 100 + 1e-9, "lead used exceeds the measured lead"

def share_above(curve, x, side):
    """Share of homes earning at least x times the owner-run median."""
    pts = ([(1.0, 50.0)] if side == "owner_run" else []) + [(1 + c["lift_pct"] / 100, c[side]) for c in curve]
    if side == "company_run": pts = [(1 + LEAD["mountain"], 50.0)] + pts
    pts.sort()
    if x <= pts[0][0]: return pts[0][1]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if x <= x1: return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return pts[-1][1]

# Where does the self-managed (owner-run) median sit against the median of ALL homes?
# Bow Valley: most homes are managed, so the overall median already contains much of
# the lead. Solve for the median of the two groups combined.
mt = mgmt["mountain"]; no, nc = mt["homes_compared"]["owner_run"], mt["homes_compared"]["company_run"]
x = 1.0
while (share_above(mt["share_clearing_lift"], x, "owner_run") * no +
       share_above(mt["share_clearing_lift"], x, "company_run") * nc) / (no + nc) > 50: x += 0.005
SELF = {"mountain": round(1 / x, 3),
        # City: managers run ~31% of Beltline but ~6% of suburban listings, so the
        # typical listing sits only slightly above the owner-run median.
        "city": 0.95}
# Top quarter of managed homes vs the managed median, read off the Bow Valley curve
# (the city curve isn't location-matched, so it would overstate the spread).
p75 = next(c["lift_pct"] for c in mt["share_clearing_lift"] if c["company_run"] <= 25)
TOP = round((1 + p75 / 100) / (1 + LEAD["mountain"]), 3)

def tiers(k):
    o = TYPICAL["occ"] * SELF[k]
    return {"typical": dict(TYPICAL),
            "self":    {"adr": TYPICAL["adr"], "occ": round(o, 3)},
            # the measured lead is almost entirely more booked nights, not higher rates
            "managed": {"adr": TYPICAL["adr"], "occ": round(o * (1 + LEAD[k]), 3)},
            "top":     {"adr": round(TYPICAL["adr"] * TOP ** 0.5, 3), "occ": round(o * (1 + LEAD[k]) * TOP ** 0.5, 3)}}

hist = cmhc["cma_history"]; vh = cmhc["cma_vacancy_history"]
data = {
    "updated": "December 2026",
    "built": datetime.date.today().isoformat(),
    "sources": {
        "str": "AirROI market data, 12 months to Oct 2026 (Calgary, Airdrie, Banff, Bragg Creek, Canmore, Chestermere, Cochrane, Dead Man's Flats, Harvie Heights, Okotoks)",
        "zones": "City of Calgary Open Data: licensed short-term rentals (3,915, Nov 2026) and community boundaries; Airbtics neighbourhood nightly rates",
        "ltr": "Median asking rents by home type and quadrant, December 2026 (RentFaster data, AM PM Properties); CMHC Rental Market Survey, October 2026; liv.rent, December 2026",
    },
    "conditions": {
        "calgaryRentHistory": {y: hist[y]["total"] for y in sorted(hist)},
        "calgaryVacancyHistory": {**{y: vh[y] for y in sorted(vh)}, "2026": C26["calgary_apartment_vacancy_pct"]},
        "oneBedAskingYoY": RENT_YOY,
    },
    # Multipliers on the segment average, by market profile (see "performance tiers")
    "scenarios": {k: tiers(k) for k in ("city", "mountain")},
    "management": {k: {"period": mgmt[k]["period"], "revenueLead": mgmt[k]["nearby_matched"]["revenue_pct"],
                       "nightsLead": mgmt[k]["nearby_matched"]["nights_pct"], "homes": mgmt[k]["nearby_matched"]["homes"],
                       "leadUsed": round(LEAD[k] * 100),
                       "covers15": {q: next(c[q] for c in mgmt[k]["share_clearing_lift"] if c["lift_pct"] == 18) for q in ("company_run", "owner_run")}}
                   for k in ("city", "mountain")},
    "maxOcc": 0.92,
    # Property types offered in the form. str = nightly-rate factor (same scale
    # as STR_TYPE above, which the zone indices are normalised against);
    # occ = occupancy points.
    "types": {
        "condo":     {"label": "Condo / apartment", "str": STR_TYPE["Apartment/condo unit"], "occ": 0.01},
        "townhouse": {"label": "Townhouse / row house", "str": STR_TYPE["Townhouse"], "occ": 0.0},
        "detached":  {"label": "Detached house", "str": STR_TYPE["Single/detached house"], "occ": 0.0},
        "duplex":    {"label": "Duplex / semi-detached", "str": STR_TYPE["Duplex/triplex"], "occ": 0.0},
        "suite":     {"label": "Legal basement / secondary suite", "str": STR_TYPE["Legally registered suite"], "occ": -0.02},
        "laneway":   {"label": "Laneway / garden suite", "str": STR_TYPE["Coach/lane house"], "occ": 0.01},
        "cabin":     {"label": "Cabin / chalet / acreage", "str": 1.12, "occ": -0.02},
    },
    # Condition from the newer of year built / last renovated:
    # [max effective age, STR nightly-rate factor, LTR rent factor]
    "condition": [[3, 1.08, 1.10], [10, 1.04, 1.05], [20, 1.0, 1.0], [35, 0.95, 0.95], [999, 0.90, 0.90]],
    "ltr": LTR,          # expected signed rent: quadrant -> property type -> bedrooms
    "zones": zones_out,
    "communities": dict(sorted(community_out.items())),
    "markets": markets,
}
calib = {"suburban_scale": r0(s, 3), "type_mix_city": r0(TF_city, 3), "check_city_avg": r0(check, 4),
         "suburb_occ_delta": r0(occ_sub, 4), "zone_type_mix": {z: r0(TF[z], 3) for z in ZONES}}

header = f"""/* =====================================================================
   Northmere Stays — estimator data. GENERATED by data-pipeline/
   build_market_data.py on {data['built']}. Do not hand-edit: change the
   inputs or the script and re-run it.  Calibration check: {json.dumps(calib)}
   ===================================================================== */
"""
open(OUT, "w").write(header + "window.NM_DATA = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n")
print("wrote", OUT, os.path.getsize(OUT), "bytes")
print(json.dumps(calib, indent=1))
for z, v in zones_out.items():
    print(f"{z:7s} adrIdx={v['adrIndex']:.3f} occΔ={v['occDelta']:+.3f} lic={v['licences']:4d} top={v['topTypes'][:2]}")
for k, m in markets.items():
    print(f"{k:12s} adr={m['adr']} occ={m['occ']} src={m['curveSource']}")
for k in ("city", "mountain"):
    t = data["scenarios"][k]; m0 = t["typical"]["adr"] * t["typical"]["occ"]
    print(k, "tiers vs typical listing:", {q: round(v["adr"] * v["occ"] / m0, 3) for q, v in t.items()})
print("centre premium", {k: r0(v, 3) for k, v in CENTRE.items()})
for q, t in LTR.items(): print(f"{q:12s}", {k: v[1:5] for k, v in t.items() if k in ("condo", "suite", "townhouse", "detached")})
for k, m in markets.items():
    if m["ltr"]: print(f"{k:12s}", {t: v[1:5] for t, v in m["ltr"].items() if t in ("condo", "suite", "townhouse", "detached")}, "vac", m["vacancy"])
