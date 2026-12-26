# Status
_Update this file in every working session. Newest information wins over every other document._

**Last updated:** 25 December 2026 · **Release:** 6.1 (buildings fall in the picture when they fall in the simulation; open dust), live. `main` equals the live page

## What is live
| Page | Contents | Artifact id |
|---|---|---|
| Skyfall invasion simulator | Release 4: settings, six graphics presets, optimised; four maps, Defense mode, nuke, ground war, tracking, planning | `1c2e1f64-e027-4ef4-9bac-83ba752121a7` |
| Skyfall original | Release 1, frozen on purpose so the owner can always go back; do not update | `acb86440-b2c3-4bf6-81ac-2a28d81a1484` |

Both are private Claude artifacts of the owner's account. From another account they cannot be updated: publish a new page from `dist/` and record its id here (`docs/RELEASING.md`).

## Waiting on the owner
0. In work: meteor shower, ember wind (wildfire), three to four times as many people in Disaster mode.
0. Disaster mode: frame rate on the phone for each disaster and for combinations (Copy details during the worst moment), the sound (nobody has listened), whether setting up feels right. The owner chooses from the pitches what comes next; the first three suggested are meteor shower, gas main, solar storm.
0. Does the title still hitch on the phone? The line "Title:" in Copy details shows late frames and how long it waited.
1. The text from Settings > Performance > Copy details, once after a nuke and once in a large battle (what the values mean: `docs/RENDERING.md`). It decides the smoke threshold (`soft` in `QUALITY`) and what to optimise next.
2. Does Megacity load on the phone, or did it step down to Capital or Metro?
3. First impressions of the sound: nobody has ever listened to it.
4. Whether the mothership should be resized for the bigger maps. They said: not now.
5. Balance details of Defense mode. First verdict: "really works well".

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
| Flung vehicles spin but never flip | snapshot has no pitch or roll for ground units | |
| Orbital hit through a hull burns the ground below only visually | `fx`, `sim/ships.js` | |
| The jet take-off camera shot may show an empty runway | `core/cinema.js` | Seen once |
| `min` and `vlow` cost about 60 % and 75 % of `low` per frame (final review: min 36 to 45 % and vlow 21 to 31 % faster) | `render/env.js` | Software-rendering estimate; tune with phone data |
| Largest remaining costs | `docs/OPTIMIZATION.md` | Tall and damaged distant buildings (400 to 876k triangles), leaf cut-outs in the prop batch, near shadow late in a battle |

## Ideas and requests on the table
- On-foot play at street level (the city is detailed for it; interiors are not planned).
- More interactivity: directing armies, choosing targets, victory conditions.
- Mothership proportions on the big maps.
- An option between Metro and Megacity if phones struggle; quality presets tuned from real measurements.
- Hosting outside Claude (GitHub Pages would work: static files only).
