# Status
_Update this file in every working session. Newest information wins over every other document._

**Last updated:** 24 December 2026 · **Release:** v2 (commit `72f06c9`). `main` is slightly ahead: small interface fixes and documentation, not yet on the live page

## In progress: round 3 (started 24 December 2026)
Requested by the owner: heavier blast impact on ground troops; a human nuke; motherships that reposition and fire again; aircraft that take off from air bases and carriers or arrive from far away, quickly; a **Defense mode** with three resources, morale and an alien commander (`docs/DEFENSE_MODE.md`); a fourth map, Capital (11 km, Megacity's shape), with map choice in every mode; a more polished title, loading screen and taglines.
| Part | State |
|---|---|
| Mothership repositioning, nuke logic (`sim/ships.js`) | Done; `test/lead_move.mjs` |
| Defense rules and logic (`shared/defense.js`, `sim/defense.js`) | Written; being balanced with `test/defense_bot.mjs` |
| Aircraft arrivals, flung soldiers, base health, battle outcomes (`sim/air.js`, `ground.js`, `theatre.js`) | Worker in progress |
| Nuke, impact and mothership damage visuals (`fx`, `units`) | Worker in progress |
| Menus, defense interface, loading screen, sound (`ui.js`, `core/defend.js`) | Worker in progress |
| Base-road fix, `keySites`, Capital map, re-bakes (`city`, `landmarks`, `assets`) | Worker in progress; `keySites` done |
| `main.js` wiring: `defense`, `beginDefense`, `menu`, `launch`, `pending` handlers | To do |
| `docs/TESTING.md` | Not written yet |

## What is live
| Page | Contents | Artifact id |
|---|---|---|
| Skyfall invasion simulator | Release 2: three maps, ground war, tracking, planning | `1c2e1f64-e027-4ef4-9bac-83ba752121a7` |
| Skyfall original | Release 1, frozen on purpose so the owner can always go back; do not update | `acb86440-b2c3-4bf6-81ac-2a28d81a1484` |

Both are private Claude artifacts of the owner's account. From another account they cannot be updated: publish a new page from `dist/` and record its id here (`docs/RELEASING.md`).

## Waiting on the owner
1. Frame-rate line from Settings during a large battle on their phone (what the values mean: `docs/RENDERING.md`).
2. Does Megacity load on the phone, or did it step down to Metro?
3. First impressions of the sound: nobody has ever listened to it.
4. Whether the mothership should be resized for the bigger maps. They said: not now.

## Never verified
No real phone or GPU has been available to any build session: frame rate, heat, iOS memory limits, Safari behaviour, touch feel and audio are confirmed only by the owner's comments on release 1 ("running very well", some stutter in heavy moments, imperfect frame pacing). Release 2 contains fixes for exactly that, measured only with software rendering.

## Known issues
| Issue | Where | Notes |
|---|---|---|
| Destroyed landmarks still block units | `landmarks/bases.js` `landmarkBlocks`, `sim/nav.js` | Recipe in `docs/LANDMARKS_AND_BASES.md` |
| Convoys need 40 s or more | `sim/theatre.js`, `sim/ground.js` | Paratroops about 8 s, helicopters about 17 s, forward base 1.5 s |
| With no base in reach, transports and convoys start about 900 m out in the open | `sim/theatre.js`, `sim/lift.js` | Visible when zoomed far out |
| Streets run through some base grounds (Metro air base; both Megacity air bases and one army base) | big-map generators | Causes and fix in `docs/CITY.md`; needs a re-bake of city and landmarks |
| Megacity has no refinery or raceway | `landmarks/place.js` | No free site was found |
| Landmarks do not avoid farms, golf or solar sites; the reservoir is larger than assumed | `landmarks/place.js`, `city/rural` | See `docs/COUNTRYSIDE.md` |
| Countryside blast damage not re-tested in a real battle since its memory change | `city/rural` | |
| Landed parachutes can vanish wrongly on high ground | `units/render.js` | Culled with an approximate height |
| Mothership size is spread over many constants | `sim/ships.js`, `units/ships.js`, `fx`, `render` | Suggested route in `docs/UNITS_AND_FX.md` |
| No civilian airport, office parks or rail yards | `city/metro.js` | Asked for, not built |
| Density on Megacity is flat between 2.25 and 3 km from downtown | `test/a_sprawl.mjs` prints FAIL for this | Accepted; the owner approved the layout |
| Low street views in a battle can approach the draw and triangle budgets | props, structures, units | See `docs/TESTING.md`, `r2_cost` |
| Visitors on a public link do not receive the `.bin` city files | artifact host | Their device generates the city: slow. Share the original instead, or host elsewhere |
| 8 to 29 mask squares can differ between sim and page after bridges fall | crater order | Affects camera height and tap picking only |

## Ideas and requests on the table
- On-foot play at street level (the city is detailed for it; interiors are not planned).
- More interactivity: directing armies, choosing targets, victory conditions.
- Mothership proportions on the big maps.
- An option between Metro and Megacity if phones struggle; quality presets tuned from real measurements.
- Hosting outside Claude (GitHub Pages would work: static files only).
