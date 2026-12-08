#!/usr/bin/env bash
# Rebuilds squish/lib/three.custom.min.js: three.js r170 with only the parts the games use.
# Run it again after using a new THREE.* class in any page, or that class will be undefined.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
names=$( (grep -oh "THREE\.[A-Za-z0-9_]*" squish/*.html squish/*.js | sed 's/THREE\.//'
          sed -n "/^import {/,/} from 'three'/p" squish/lib/RoomEnvironment.js | grep -o '[A-Z][A-Za-z]*') | sort -u | paste -sd, )
echo "export { $names } from 'three';" > "$work/entry.js"
(cd "$work" && npm init -y >/dev/null && npm i -s three@0.170.0 esbuild@0.24 >/dev/null &&
 npx esbuild entry.js --bundle --format=esm --minify --target=es2019 --outfile=out.js --log-level=warning)
cp "$work/out.js" squish/lib/three.custom.min.js
# stamp the pages with the build's hash, so a phone never runs a new page against an old cached build
v=$(sha1sum squish/lib/three.custom.min.js | cut -c1-8)
sed -i -E "s#\./lib/three\.custom\.min\.js(\?v=[0-9a-f]+)?#./lib/three.custom.min.js?v=$v#g" squish/*.html
echo "built squish/lib/three.custom.min.js ($(wc -c < squish/lib/three.custom.min.js) bytes)"
