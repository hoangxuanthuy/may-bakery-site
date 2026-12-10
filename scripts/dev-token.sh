#!/usr/bin/env bash
# Print a 1-hour test admin token from the local Keycloak (realm training), via site-check.
# Usage:  export DEV_ACCESS_TOKEN=$(scripts/dev-token.sh)            # quanly (allowed)
#         export DEV_ACCESS_TOKEN=$(scripts/dev-token.sh nhanvien)   # staff (expect 403)
# Then `npm run dev:frontend`: Vite's /api proxy sends it as Cf-Access-Jwt-Assertion.
# Needs Keycloak on :58080 and `npm run setup:keycloak` done once in site-check.
set -euo pipefail
SITE_CHECK_DIR="${SITE_CHECK_DIR:?set SITE_CHECK_DIR to the team's site-check folder}"
if [[ ! -f "$SITE_CHECK_DIR/package.json" ]]; then
  echo "site-check not found at $SITE_CHECK_DIR (set SITE_CHECK_DIR)" >&2
  exit 1
fi
cd "$SITE_CHECK_DIR"
npm run --silent token -- "${1:-quanly}"
