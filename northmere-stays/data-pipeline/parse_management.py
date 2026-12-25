#!/usr/bin/env python3
"""Parse AirROI's public "management companies" pages into inputs/management_lead.json.

Usage: parse_management.py <calgary.html> <canmore.html>

Reads how much more professionally managed homes earn and book than similar
owner-run homes:
  size_matched    same bedrooms + room type, anywhere in the market (headline)
  nearby_matched  same bedrooms + room type in the same area. This is the one the
                  estimator uses, because managers cluster in the best locations and
                  the estimator already accounts for location through its zones.
"""
import html as H, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))


def text(fragment):
    return re.sub(r"\s+", " ", H.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def tables(doc):
    for t in re.findall(r"<table.*?</table>", doc, re.S):
        yield [[text(c) for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", r, re.S)]
               for r in re.findall(r"<tr.*?</tr>", t, re.S)]


def pct(s):
    m = re.search(r"([+\-−]?\d+)\s*%", s or "")
    return int(m.group(1).replace("−", "-")) if m else None


def weighted_median(pairs):
    pairs = sorted(pairs)
    half, run = sum(w for _, w in pairs) / 2, 0
    for v, w in pairs:
        run += w
        if run >= half:
            return v


def parse(path):
    doc = open(path, encoding="utf-8").read()
    body = text(re.sub(r"<script.*?</script>|<style.*?</style>", " ", doc, flags=re.S))
    out = {}
    m = re.search(r"(December|January|February|March|April|May|June|July|August|September|October|November) (20\d\d) to (\w+ 20\d\d)", body)
    out["period"] = m.group(0) if m else None
    m = re.search(r"company-run vs owner-run \+(\d+)%", body); out["size_matched_revenue_pct"] = int(m.group(1))
    m = re.search(r"nightly rates (\d+)% higher", body); out["size_matched_rate_pct"] = int(m.group(1)) if m else None
    m = re.search(r"occupancy (\d+)% higher", body); out["size_matched_occupancy_pct"] = int(m.group(1)) if m else None
    m = re.search(r"covers (\d+) homes run by companies.*?and (\d+) homes whose owner", body)
    out["homes_compared"] = {"company_run": int(m.group(1)), "owner_run": int(m.group(2))}
    m = re.search(r"median two-bedroom entire home in [\w ]+ earned CA\$([\d,]+).*?top quarter CA\$([\d,]+)", body)
    out["two_bed"] = {"median": int(m.group(1).replace(",", "")), "top_quarter": int(m.group(2).replace(",", ""))}
    companies = []
    for t in tables(doc):
        head = " | ".join(t[0]) if t else ""
        if "Nights booked vs similar homes" in head and "Revenue vs similar homes" in head and not companies:
            ix = {k: i for i, k in enumerate(t[0])}
            r_i = next(i for k, i in ix.items() if k.startswith("Revenue vs"))
            n_i = next(i for k, i in ix.items() if k.startswith("Nights booked vs"))
            h_i = next(i for k, i in ix.items() if "homes compared" in k)
            for row in t[1:]:
                if len(row) <= h_i or pct(row[r_i]) is None: continue
                homes = re.search(r"\d+", row[h_i])
                companies.append({"company": row[1].split(",")[0].strip(), "revenue_pct": pct(row[r_i]),
                                  "nights_pct": pct(row[n_i]), "homes": int(homes.group()) if homes else 0})
    # "Company-run homes that earn enough to cover each fee": the share of homes on
    # each side whose revenue beat the owner-run median by at least +18% ... +54%.
    # The bar's width is the company-run share, the marker's position the owner-run.
    seg = doc[doc.find("Company-run homes that earn enough"):][:16000]
    lifts = [int(x) for x in re.findall(r"\+(\d+)%", text(seg))[:5]]
    comp = [round(float(x)) for x in re.findall(r'style="width:([\d.]+)%', seg)[:5]]
    own = [round(float(x)) for x in re.findall(r'style="left:([\d.]+)%', seg)[:5]]
    out["share_clearing_lift"] = [{"lift_pct": l, "company_run": c, "owner_run": o} for l, c, o in zip(lifts, comp, own)]
    out["companies"] = companies
    out["nearby_matched"] = {
        "homes": sum(c["homes"] for c in companies),
        "revenue_pct": weighted_median([(c["revenue_pct"], c["homes"]) for c in companies]),
        "nights_pct": weighted_median([(c["nights_pct"], c["homes"]) for c in companies if c["nights_pct"] is not None]),
    }
    return out


if __name__ == "__main__":
    data = {"source": "AirROI, management-companies pages for Calgary and Canmore/Bow Valley (AirROI labels the latter page 'Bragg Creek')",
            "city": parse(sys.argv[1]), "mountain": parse(sys.argv[2])}
    json.dump(data, open(os.path.join(HERE, "inputs", "management_lead.json"), "w"), indent=1, ensure_ascii=False)
    for k in ("city", "mountain"):
        d = dict(data[k]); cs = d.pop("companies")
        print(k, json.dumps(d, ensure_ascii=False, indent=1)); print("  companies:", [(c["company"], c["revenue_pct"], c["nights_pct"], c["homes"]) for c in cs])
