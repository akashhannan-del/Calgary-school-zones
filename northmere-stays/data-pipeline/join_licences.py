#!/usr/bin/env python3
"""Join City of Calgary short-term rental licences to community boundaries.

Reads  raw/str_licences.json, raw/communities.geojson, raw/quadrants.geojson
Writes inputs/calgary_communities.json, inputs/calgary_str_licences_by_community.json
Needs: pip install shapely
"""
import json, collections, datetime, os
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

HERE = os.path.dirname(os.path.abspath(__file__))
R = lambda f: os.path.join(HERE, "raw", f)
W = lambda f: os.path.join(HERE, "inputs", f)

quads = [(f["properties"]["quadrant"], shape(f["geometry"])) for f in json.load(open(R("quadrants.geojson")))["features"]]
comms, geoms = [], []
for f in json.load(open(R("communities.geojson")))["features"]:
    p, g = f["properties"], shape(f["geometry"])
    c = g.representative_point()
    comms.append({"name": p["name"], "code": p["comm_code"], "class": p["class"], "structure": p["comm_structure"],
                  "srg": p["srg"], "sector": p["sector"], "lat": round(c.y, 5), "lng": round(c.x, 5),
                  "quadrant": next((n for n, qg in quads if qg.contains(c)), None)})
    geoms.append(g)
tree = STRtree(geoms)

lic = json.load(open(R("str_licences.json")))
agg = collections.defaultdict(lambda: {"licences": 0, "non_primary": 0, "types": collections.Counter()})
for l in lic:
    if "point" in l: lng, lat = l["point"]["coordinates"]
    elif "longitude" in l: lng, lat = float(l["longitude"]), float(l["latitude"])
    else: continue
    pt = Point(lng, lat)
    hit = [i for i in tree.query(pt) if geoms[i].contains(pt)]
    if not hit: continue
    a = agg[comms[hit[0]]["name"]]
    a["licences"] += 1; a["types"][l.get("type_of_residence")] += 1
    if "NON-PRIMARY" in l.get("business_licence_type", ""): a["non_primary"] += 1

json.dump(comms, open(W("calgary_communities.json"), "w"), indent=0)
json.dump({"source": "City of Calgary Open Data, Short Term Rentals (gzkz-5k9a), licensed STRs joined to Community District Boundaries (surr-xmvs)",
           "retrieved": datetime.date.today().isoformat(), "total_licences": len(lic),
           "by_community": {k: {"licences": v["licences"], "non_primary": v["non_primary"], "types": dict(v["types"])} for k, v in agg.items()}},
          open(W("calgary_str_licences_by_community.json"), "w"), indent=0)
print(len(lic), "licences;", len(agg), "communities with at least one")
