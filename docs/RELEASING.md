# Building and releasing
## Build
`npm run build` bundles `src/main.js` with esbuild (worker inlined as a string) into `src/index.html` and writes `dist/index.html`; the frozen cities from `assets/` are copied beside it. `dist/` is not committed.

## Frozen cities
`assets/city-metro-7.bin`, `assets/city-capital-7.bin` and `assets/city-mega-7.bin` are gzip files made by `tools/bake.mjs` through `src/shared/pack.js` (JSON skeleton plus typed arrays, delta-coded; terrain rounded to 1/64 m, props to 1/16 m). Only seed 7 is shipped. After any change to a big-map generator:
```
SKY_MAP=mega node tools/bake.mjs 7        # 1 to 2 minutes; writes dist/city-mega-7.bin and verifies the round trip
cp dist/city-mega-7.bin assets/
SKY_MAP=mega node src/landmarks/bake.mjs  # stored landmark placement for that exact city
SKY_MAP=mega node test/a_bases.mjs        # base grounds clear, gate roads connected
SKY_MAP=mega node test/lead_pick.mjs      # motherships still find targets
SKY_MAP=mega node test/lead_big.mjs 120   # a battle still works
```
The same with `SKY_MAP=metro` and `SKY_MAP=capital`. The city object must stay plain JSON plus typed arrays, and new fields must be optional if old files should keep loading.

## Release checklist
1. `npm run check`; the fast checklist in `docs/TESTING.md`.
2. Boot the minified build on all maps: `MIN=1 node test/lead_boot.mjs "map=mega&quality=med" 95` (about a minute with software rendering).
3. Look at real frames: `node test/lead_views.mjs 75 rel "map=mega" troop,jet,mid`.
4. Update `docs/STATUS.md`, `docs/HISTORY.md`; commit; push.
5. Publish `dist/index.html` and both `.bin` files.

## Publishing as a Claude artifact
Four files are sent: `index.html`, `city-mega-7.bin`, `city-capital-7.bin`, `city-metro-7.bin` (names must not change; the page fetches them relatively). Updating an existing page needs its id (`docs/STATUS.md`) and current version, and the owner's account. The page runs in a sandbox: no alerts, downloads or outside requests; Google Fonts are allowed; workers from blob URLs work. `.bin` files are not delivered to visitors of a public link.

## Anywhere else
Any static host works, for example GitHub Pages with the contents of `dist/`. No special headers are needed (no SharedArrayBuffer).

## Going back
Check out the commit listed in `docs/HISTORY.md`, `npm install`, `npm run build`.

## Extra file
Publish `dist/disaster-sound.mp3` and `dist/disaster-sound2.mp3` next to `index.html` when they changed. Without it Disaster mode falls back to synthetic sound.
