#!/bin/sh
# Assemble the full-site prototype and its two interactive studios.
# Only allow-listed files are copied. The deck is published separately on GitHub Pages.
set -eu
# AD-073: catalog.js and library.json are generated from the furniture catalogue before anything copies them: the test
# catalogue, or CATALOG_GENERATE_DB when set (e.g. a preview server's copy).
node --no-warnings scripts/catalog-generate.mjs --no-dist ${CATALOG_GENERATE_DB:+--db "$CATALOG_GENERATE_DB"}
rm -rf dist
mkdir -p dist
cp prototype/fast-route/index.html prototype/fast-route/app.js dist/
cp -R prototype/fast-route/lib dist/lib
cp -R prototype/fast-route/vendor dist/vendor
cp -R prototype/fast-route/assets dist/assets
node scripts/bundle-room.mjs
mkdir -p dist/fast-route dist/style-studio
mv dist/index.html dist/app.js dist/lib dist/vendor dist/assets dist/fast-route/
cp prototype/wireframe/index.html prototype/wireframe/oak.css prototype/wireframe/oak.js prototype/wireframe/room-scenes.js dist/
# AD-113: the modules split out of oak.js (AD-047 §1.2).
cp -R prototype/wireframe/ui dist/ui
cp -R prototype/wireframe/app dist/app
if [ "${V120_PUBLIC_DEFAULT:-}" = '1' ]; then
  sed 's/data-default-flow="classic"/data-default-flow="generative"/' prototype/wireframe/index.html > dist/index.html
fi
mkdir -p dist/capture
cp prototype/wireframe/room-capture.html dist/capture/index.html
cp prototype/wireframe/room-capture.js dist/capture/
cp -R prototype/wireframe/imagery dist/imagery
# AD-004: a shared API on another server. Set it for this build only (API_BASE=https://api.example sh scripts/build-site.sh);
# it goes into dist/index.html, never into the repo. Unset: the page calls this site's own /api.
if [ -n "${API_BASE:-}" ]; then
  node -e '
    const fs = require("fs");
    const url = new URL(process.env.API_BASE);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("API_BASE must be an http(s) origin");
    const file = "dist/index.html";
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("<head>", "<head>\n<meta name=\"api-base\" content=\"" + url.origin + "\">"));
  '
fi
cp -R docs/proposal/product-design/. dist/style-studio/
echo "built dist/: $(find dist -type f | wc -l) files"
