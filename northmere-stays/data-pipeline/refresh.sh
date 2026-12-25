#!/usr/bin/env bash
# Refresh the estimator's data, then rebuild ../market-data.js.
# Run monthly (AirROI and liv.rent update monthly; CMHC once a year in January).
#   cd northmere-stays/data-pipeline && ./refresh.sh
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p raw
UA="Mozilla/5.0 (NorthmereStays data refresh)"

echo "1/4  AirROI market pages"
for m in calgary airdrie banff bragg-creek canmore chestermere "dead-man's-flats" harvie-heights okotoks town-of-cochrane; do
  f="raw/airroi_$(echo "$m" | tr -d "'").html"
  # AirROI has merged several small towns into larger regions and redirects them.
  # Those pages hold the region's numbers, not the town's: skip them and keep the
  # last good town data.
  url=$(curl -sfL -m 60 -A "$UA" "https://www.airroi.com/airbnb-data/canada/alberta/$m" -o "$f" -w '%{url_effective}')
  h1=$(grep -oE '<title>[^<]*' "$f" | head -1)
  want=$(echo "$m" | sed "s/town-of-//; s/-/ /g")
  if ! echo "$h1" | grep -qiF "$want"; then
    echo "     $m: AirROI now returns another market ($h1), keeping existing data"
    mv "$f" "$f.skipped"; mv "${f%.html}.txt" "${f%.html}.txt.skipped" 2>/dev/null || true
    continue
  fi
  python3 extract_text.py "$f" "${f%.html}.txt" >/dev/null
done
(cd raw && python3 ../parse_airroi.py >/dev/null)
for m in calgary canmore; do
  curl -sfL -m 60 -A "$UA" "https://www.airroi.com/airbnb-data/canada/alberta/$m/management-companies" -o "raw/mgmt_$m.html"
done
python3 parse_management.py raw/mgmt_calgary.html raw/mgmt_canmore.html >/dev/null

echo "2/4  City of Calgary open data (licences, communities, quadrants)"
curl -sf -m 120 "https://data.calgary.ca/resource/gzkz-5k9a.json?\$limit=50000" -o raw/str_licences.json
curl -sf -m 120 "https://data.calgary.ca/resource/surr-xmvs.geojson?\$limit=1000" -o raw/communities.geojson
curl -sf -m 120 "https://data.calgary.ca/resource/g2n2-qnvh.geojson?\$limit=10" -o raw/quadrants.geojson
python3 join_licences.py

echo "3/4  liv.rent quadrant rents"
# liv.rent publishes a new report each month with a Datawrapper table per city.
# Set LIVRENT_URL to the latest Calgary report, e.g.
#   LIVRENT_URL=https://liv.rent/blog/rent-reports/december-2026-calgary-and-edmonton-rent-report/ ./refresh.sh
if [ -n "${LIVRENT_URL:-}" ]; then
  curl -sfL -m 60 -A "$UA" "$LIVRENT_URL" -o raw/livrent.html
  for id in $(grep -oE 'datawrapper.dwcdn.net/[A-Za-z0-9]{5}/' raw/livrent.html | cut -d/ -f2 | sort -u); do
    curl -sfL -m 30 "https://datawrapper.dwcdn.net/$id/1/dataset.csv" -o "raw/dw_$id.csv" || continue
    if head -1 "raw/dw_$id.csv" | grep -q "Unf. 3 br" && grep -q "City Centre" "raw/dw_$id.csv"; then
      cp "raw/dw_$id.csv" inputs/livrent_quadrants.csv; echo "     updated from $id"
    fi
  done
else
  echo "     skipped (set LIVRENT_URL to update)"
fi

echo "4/4  Build"
echo "     By hand: inputs/rents_2026-12.json (rents by home type, monthly; CMHC October survey, each December). See README."
python3 build_market_data.py
