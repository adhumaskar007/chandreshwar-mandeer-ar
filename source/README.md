# Source of the AR page

- `web/`: the page's program. `model.js` draws the temple (wind, lamps, glass, gold), `tracker.js` follows the printed plan, `main.js` joins camera, tracker and buttons. `build.sh` bundles them.
- `export/`: the steps from the Blender bake to the files in `model/` and `plan/`. The Blender scripts themselves are in the project folder under `AR\work`.
