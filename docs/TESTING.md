# Testing
There has never been a real GPU or phone in a build session. Everything here works in plain node or in headless Chromium with software rendering ("software GL"), which is 50 to 200 times slower than a phone GPU. Judge pictures and counts there, never frame rates.

## Ground rules
- Node commands default to the `mega` map. Always set `SKY_MAP=classic|metro|capital|mega`.
- One browser at a time per person; small windows (800x450). Loading a big map live takes about a minute because every shader is compiled on the CPU; test mode skips that.
- Shots generate the city live unless the query contains `usebin`, which serves `assets/`. Use `usebin` on big maps.
- While others edit, copy the tree first: `tools/snap.sh DIR`. It takes the working tree; extra arguments name folders to take from the last commit instead.
- An empty result is not a pass. Look at raw output when a filter prints nothing.

## Fast checklist (about 10 minutes, before every release)
| Step | Command | Good |
|---|---|---|
| Logic | `npm run check` (30 s) | only PASS |
| Classic unchanged | `SKY_MAP=classic node test/a_hash.mjs` | 5 x identical |
| Battle per map | `SKY_MAP=mega node test/lead_big.mjs 120` | no NaN, both sides alive, tick p95 below about 16 ms |
| Defense games | `tools/bots.sh "classic good normal" "metro good normal" "capital good easy"` (90 s) | see balance table below |
| Minified boot | `MIN=1 node test/lead_boot.mjs "map=mega&quality=med" 95` | `ready:true`, no PAGEERROR |
| Interface sizes | `node test/lead_overlap.mjs` (60 s) | PASS at 13 window sizes |
| Interface flows | `node test/lead_ui.mjs open`, `node test/lead_ui.mjs battle "map=metro"`, `node test/g_defense.mjs` | pictures in `shots/` |
| Look | `node test/lead_views.mjs 75 rel "map=mega" troop,jet,mid`, `node test/lead_nuke.mjs metro` | look at `shots/rel-*`, `shots/lnk-*` |

## Defense balance targets (scripted players, `test/defense_bot.mjs`)
| Player | Recruit | Commander | Last stand |
|---|---|---|---|
| passive (does nothing) | loses | loses: 8 min on classic, about 15 on the big maps | loses |
| spender (buys at random) | wins | usually loses late | loses |
| good (protects sites, saves for the laser) | wins easily | wins about half to two thirds, 10 to 13 min | loses around 9 min |
A human who reads the battle should beat "good". Knobs: `src/shared/defense.js`, then the numbers in `Defense.commander`.

## Tools
- `node tools/shot.mjs <entry> <prefix> --q "query" --at 5,20 --size 800x450 --timeout 110 --eval "js"`: bundle, open, step to those simulation seconds, screenshot. Page flags: `test` (deterministic stepping through `window.__step(t)`), `quality=`, `map=`, `usebin`, `cmd=auto,mothership`, `x z d yaw p` (camera), `light=0..2`, `dt=`, `inline` (no worker).
- `window.G` in the page: `E` engine, `sim`, `cinema`, `parts`, `city`, `perf`.

## Catalogue of the most useful tests
| File | Purpose |
|---|---|
| `lead_cmd, lead_clear, lead_plan_auto, lead_crater, lead_badbin, lead_pick, lead_sites, lead_move` | Quick rules: commands reach the snapshot, planning, crater floor, broken city file, ship targets, key sites, repositioning and nuke |
| `lead_big, lead_beam, lead_ramp, r2_stuck, r2_long` | Longer battles, beam timing, reserves that leak |
| `lead_boot, lead_guard, lead_live` | Real start-up, crash guard, live loop |
| `a_map, a_sprawl, a_bases, a_hash` | City validity, shape, base grounds, classic identity |
| `b_destruct, b_perf, b_same, b_reg` | Destruction logic, budgets, regression against a reference copy |
| `c_sim, c_ops, c_cpu, c_arrive, c_round, c_heavy` | Combat, battles and deployments, tick cost, arrival times, thrown bodies |
| `D_fx, D_units, D_live, fx_game` | Effects and unit models, alone and in the game |
| `e_cost, e_pace, e_samplers, e_boot, e_audit` | Triangles per view, frame pacing, shader and sampler checks |
| `f_sim, f_geo, f_model, f_heavy` | Set-piece units |
| `g_track, g_defense, g_audio, g_cam, g_film, g_load` | Interface, audio levels, camera, cinematics, loading screen |
| `h_land, i_plan, i_rural` | Landmarks, countryside |
| `q_*`, `h_gpu, h_gov, lead_soft` | Benchmark and picture comparison against a baseline copy, GPU A/B of a frozen moment, governor model, smoke switch |
| `g_settings, g_settings_live` | Settings screen |
| `lead_plaza`, `lead_title` (sizes as argument), `lead_title_live menu` and `pending` | Title screen: alone, in the page, and waking the live game |
| `lead_nuke_ship`, `lead_nuke_ship_view <map>` | Nuke against a mothership: energy, moving target, Defense hits; pictures |
| `lead_streets`, `lead_street_view <map>` | Pedestrians and cars round the viewer: numbers and pictures |
| `lead_controls` (1 s, no browser), `lead_controls_ui` | Both camera control schemes; the switch and its memory |
| `lead_coach` (real battle, 1 to 2 min), `lead_coach_static WxH` (fast) | Announcements, force counts, camera tour |
| `r_nan, r_powneg, r2_bin, r2_cost, r2_queue, r2_ui, r2_setup` | Shader NaN scans, memory by owner, cost during a battle, event queue, interface flows, planning abuse |
Not every older script was re-run after the latest changes. If one fails, first check whether it assumes the classic map or an old window size.

## Reproducing typical problems
- **Sim and picture disagree**: `r_long`-style comparison of cells, segments and terrain; suspect a city change made on one side only.
- **NaN**: `lead_big` prints the slot; `r_nan` for shaders. Software GL does not return NaN for `pow(-x, 2.)`, phones may: use `r_powneg`.
- **Stutter**: `e_pace`, and on a device the frame line in Settings (`docs/RENDERING.md`).
- **Memory**: `r2_bin` lists page buffers by owner.
- **Reload loops or crash at start**: `lead_guard`, `lead_boot`.

## Never tested
Real phones and GPUs (frame rate, heat, memory limits, Safari), touch feel, sound by ear, public-link visitors on a slow device, sessions longer than about 15 simulated minutes.
