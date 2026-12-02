#!/bin/sh
# Assemble the full-site prototype and its two interactive studios.
# Only allow-listed files are copied. The deck is published separately on GitHub Pages.
set -eu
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
if [ "${V120_PUBLIC_DEFAULT:-}" = '1' ]; then
  sed 's/data-default-flow="classic"/data-default-flow="generative"/' prototype/wireframe/index.html > dist/index.html
fi
mkdir -p dist/capture
cp prototype/wireframe/room-capture.html dist/capture/index.html
cp prototype/wireframe/room-capture.js dist/capture/
cp -R prototype/wireframe/imagery dist/imagery
cp -R docs/proposal/product-design/. dist/style-studio/
echo "built dist/: $(find dist -type f | wc -l) files"
