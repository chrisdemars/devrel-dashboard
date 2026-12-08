#!/bin/sh
# Builds and deploys the last commit to Netlify, from a clean copy of the
# repository: .env, data/ and anything else that is not committed stay on this
# machine. The site's own environment variables (DATA_MODE) apply.
#
#   sh scripts/deploy-netlify.sh
#
# Needs the Netlify CLI login (npx netlify-cli login) and NETLIFY_SITE_ID, in
# .env or the environment.
set -e
cd "$(dirname "$0")/.."
if [ -z "$NETLIFY_SITE_ID" ] && [ -f .env ]; then
  NETLIFY_SITE_ID=$(sed -n 's/^NETLIFY_SITE_ID=//p' .env | tr -d '"'"'"' \r')
fi
if [ -z "$NETLIFY_SITE_ID" ]; then
  echo 'deploy-netlify: set NETLIFY_SITE_ID in .env or the environment.' >&2
  exit 1
fi
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo 'deploy-netlify: note: uncommitted changes are not deployed, only the last commit.'
fi
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
git archive HEAD | tar -x -C "$dir"
cd "$dir"
npm ci --no-audit --no-fund
env -u DATA_MODE NETLIFY_SITE_ID="$NETLIFY_SITE_ID" npx -y netlify-cli@27 deploy --build --prod --site "$NETLIFY_SITE_ID"
