# Chandreshwar Mandeer in AR

Point a phone at the printed ground plan and the temple stands on it in 3D, by day or by night. It runs in the phone's browser; there is nothing to install.

**Open it:** https://adhumaskar007.github.io/chandreshwar-mandeer-ar/

## How to use it

1. Print `Chandreshwar_Mandeer_AR_plan_A4.pdf` at 100% on A4. A3 also works; the temple grows with the paper.
2. Open the link on a phone (or scan the code on the sheet) and tap **Start camera**.
3. Lay the sheet flat in even light and keep the whole compound wall in view.
4. After about a second the model **locks in place**. You can walk around it, and the page may leave the view or be taken away.
5. Zoom with two fingers or with **+** and **−**. Drag with one finger to turn the model. Double-tap puts the size back.
6. Switch between **Day** and **Night** at the bottom of the screen. **Scan again** starts over.

The lock works by remembering marks and objects around the page. On an empty, plain table, leave the page or a few things in view.

## What is here

| Path | What it is |
|---|---|
| `model/temple.glb` | The model with its daytime textures, exported from `Temple_v10_Night.blend` |
| `model/*-night.ktx2` | The night-time textures, with all the lamps baked in |
| `plan/` | What the camera looks for: the printed plan and its tracking points |
| `app.js` | The page's program (three.js, MindAR and a patch tracker, bundled) |

Textures are CC0 (Poly Haven, ambientCG). Licences of the bundled libraries are in `licenses.txt`.
