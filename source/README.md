# Source of the AR page

- `web/`: the page's program. `model.js` draws the temple (wind, lamps, glass, gold), `tracker.js` follows the printed plan, `lock.js` keeps the model in place when the page is out of view, `motion.js` reads the phone's motion sensor, `main.js` joins camera, tracker and buttons. `build.sh` bundles them.
- `export/`: the steps from the Blender bake to the files in `model/` and `plan/`. The Blender scripts themselves are in the project folder under `AR\work`.
