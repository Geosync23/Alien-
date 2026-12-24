# Skyfall
Browser alien-invasion battle simulation. Three.js, no game engine.
- `npm install`, then `npm run build` writes `dist/index.html`, a single self-contained file.
- `CONTRACT.md` explains the architecture, data formats and which folder does what.
- `src/sim` runs in a Web Worker at 20 Hz; everything else draws. `src/shared/const.js` holds the shared formats and army sizes; `src/render/env.js` holds the quality levels; `src/sim/director.js` holds the auto-battle script.
- `node tools/shot.mjs src/main.js shots/x --q "test&quality=med&cmd=auto" --at 45` takes a screenshot (needs Playwright).
