set -e
npx esbuild src/main.js --bundle --format=esm --minify --target=es2020 --alias:util=./src/util-shim.js --outfile=site/app.js --legal-comments=none --log-level=warning
mkdir -p site/basis site/plan site/model
cp node_modules/three/examples/jsm/libs/basis/basis_transcoder.{js,wasm} site/basis/
for f in plan.json plan.png plan.mind; do if [ -f site/$f ]; then mv site/$f site/plan/$f; fi; done; ls -la site site/plan
