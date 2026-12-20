#!/usr/bin/env bash
# Publish the Northmere Stays site to Netlify (https://northmerestays.netlify.app).
# Usage:  NETLIFY_AUTH_TOKEN=<your token> ./deploy-netlify.sh
# (In Claude Code cloud sessions on the calgary-school-zones environment the token
#  is injected automatically, so no variable is needed.)
set -euo pipefail
cd "$(dirname "$0")"
SITE_ID="d4941098-aa5d-4c4b-b5a1-b68209604bca"
TOKEN="${NETLIFY_AUTH_TOKEN:-proxy-injected}"
rm -rf dist && mkdir -p dist
cp index.html styles.css app.js config.js market-data.js reviews.js logo.png favicon.png dist/
python3 -c "import zipfile,os; z=zipfile.ZipFile('dist.zip','w',zipfile.ZIP_DEFLATED); [z.write(os.path.join('dist',f),f) for f in os.listdir('dist')]; z.close()"
DEPLOY=$(curl -sf -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/zip" --data-binary @dist.zip "https://api.netlify.com/api/v1/sites/$SITE_ID/deploys")
DID=$(echo "$DEPLOY" | python3 -c "import json,sys; print(json.load(sys.stdin)['id'])")
for i in $(seq 1 30); do
  STATE=$(curl -sf -H "Authorization: Bearer $TOKEN" "https://api.netlify.com/api/v1/deploys/$DID" | python3 -c "import json,sys; print(json.load(sys.stdin)['state'])")
  [ "$STATE" = "ready" ] && { echo "Live: https://northmerestays.netlify.app"; break; }
  [ "$STATE" = "error" ] && { echo "Deploy failed"; exit 1; }
  sleep 3
done
rm -rf dist dist.zip
