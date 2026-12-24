# Status
_Update this file in every working session. Newest information wins over every other document._

**Last updated:** 24 December 2026 · **Release:** 3 (Defense mode, nuke, Capital map), live. `main` equals the live page

## In progress: release 4, optimisation (not on the live page yet)
Brief, rules, hot spots and the change log: `docs/OPTIMIZATION.md`. Six graphics presets, army size separate from graphics, a settings screen reachable from the menu and the game (done, `core/settings.js`), and an optimisation pass that must not lose effects or density.
| Part | State |
|---|---|
| Settings screen, presets, army size | Done. Check the wording in `PRESET_TEXT` once the presets are final |
| GPU work (`render/`, `fx/`, `engine.js`), presets `min` and `vlow` | In progress |
| CPU and geometry work (`sim/`, `city/`, `structures/`, `units/`...) | In progress |
| Review: before/after pictures and benchmark (`test/q_*.mjs`) | In progress |
Baseline for comparisons: commit `1cf6752`.

## What is live
| Page | Contents | Artifact id |
|---|---|---|
| Skyfall invasion simulator | Release 3: four maps, Defense mode, nuke, ground war, tracking, planning | `1c2e1f64-e027-4ef4-9bac-83ba752121a7` |
| Skyfall original | Release 1, frozen on purpose so the owner can always go back; do not update | `acb86440-b2c3-4bf6-81ac-2a28d81a1484` |

Both are private Claude artifacts of the owner's account. From another account they cannot be updated: publish a new page from `dist/` and record its id here (`docs/RELEASING.md`).

## Waiting on the owner
1. Frame-rate line from Settings during a large battle on their phone (what the values mean: `docs/RENDERING.md`).
2. Does Megacity load on the phone, or did it step down to Capital or Metro?
3. First impressions of the sound: nobody has ever listened to it.
4. Whether the mothership should be resized for the bigger maps. They said: not now.
5. Is Defense mode fun and fair for a human? It was balanced only with scripted players (`docs/TESTING.md`, balance table).

## Never verified
No real phone or GPU has been available to any build session: frame rate, heat, iOS memory limits, Safari behaviour, touch feel and audio are confirmed only by the owner's comments on release 1 ("running very well", some stutter in heavy moments, imperfect frame pacing). Release 2 contains fixes for exactly that, measured only with software rendering.

## Known issues
| Issue | Where | Notes |
|---|---|---|
| Convoys need 40 s or more | `sim/theatre.js`, `sim/ground.js` | Paratroops about 8 s, helicopters about 17 s, forward base 1.5 s |
| With no base in reach, transports and convoys start about 900 m out in the open | `sim/theatre.js`, `sim/lift.js` | Visible when zoomed far out |
| Landmarks do not avoid farms, golf or solar sites; the reservoir is larger than assumed | `landmarks/place.js`, `city/rural` | See `docs/COUNTRYSIDE.md` |
| Countryside blast damage not re-tested in a real battle since its memory change | `city/rural` | |
| Landed parachutes can vanish wrongly on high ground | `units/render.js` | Culled with an approximate height |
| Mothership size is spread over many constants | `sim/ships.js`, `units/ships.js`, `fx`, `render` | Suggested route in `docs/UNITS_AND_FX.md` |
| No civilian airport, office parks or rail yards | `city/metro.js` | Asked for, not built |
| Density on Megacity and Capital is flat around 2.5 km from downtown | `test/a_sprawl.mjs` prints FAIL for this | Accepted; the owner approved the layout |
| Low street views in a battle can approach the draw and triangle budgets | props, structures, units | See `docs/TESTING.md`, `r2_cost` |
| Visitors on a public link do not receive the `.bin` city files | artifact host | Their device generates the city: slow. Share the original instead, or host elsewhere |
| 8 to 29 mask squares can differ between sim and page after bridges fall | crater order | Affects camera height and tap picking only |
| Sim tick at full army size (high quality) has a p95 of about 22 ms on a shared machine | `sim/*` | Budget was 16 ms; the hard limit is 50 ms |
| Flung vehicles spin but never flip | snapshot has no pitch or roll for ground units | |
| Orbital hit through a hull burns the ground below only visually | `fx`, `sim/ships.js` | |
| The jet take-off camera shot may show an empty runway | `core/cinema.js` | Seen once |

## Ideas and requests on the table
- On-foot play at street level (the city is detailed for it; interiors are not planned).
- More interactivity: directing armies, choosing targets, victory conditions.
- Mothership proportions on the big maps.
- An option between Metro and Megacity if phones struggle; quality presets tuned from real measurements.
- Hosting outside Claude (GitHub Pages would work: static files only).
