# Rendering, frame pacing and look

This subsystem turns simulation snapshots into the picture. It owns the WebGL2 renderer (three.js r188), the one lighting model every solid surface uses, shadows, sky, post-processing, the shared world maps (scorch marks, city height, light splats), the texture library, the order of work inside a frame, and the machinery that keeps frame times even on a phone. It exists so that every other part can say "here is my geometry and its base colour" and get consistent light, fog, damage and performance behaviour for free.

Statements marked *(unverified)* have not been confirmed on a real device. Almost everything here was tested only with software GL; see section 7.

## 1. Files

| File | Responsibility | Main exports |
|---|---|---|
| `src/core/engine.js` | Creates renderer, environment, camera rig, shadow pass, post; defines the frame order, draw order, warm-up and priming | `createEngine` |
| `src/core/pacing.js` | Frame scheduler, smoothed display clock, frame-time recorder | `Pacer`, `TAG` |
| `src/render/env.js` | Quality tiers, all shared uniforms, light/shock/scorch hooks, classic-map scorch texture | `QUALITY`, `createEnv`, `Scorch`, `NLIGHT`, `NSHIP`, `NSHOCK`, `NDET` |
| `src/render/material.js` | The world material, `Surface` struct, lighting, fog, noise | `makeWorldMaterial`, `castShadow`, `FOG_GLSL`, `NOISE_GLSL`, `NOISE_TEX_GLSL`, `ENV_PARS`, `LIGHT_GLSL`, `SHADOW_LAYER` |
| `src/render/textures.js` | 20 tiling detail layers generated on the GPU; also creates the city height field | `TextureLibrary`, `DETAIL_GLSL`, `LAYERS`, `TX`, `TILE`, `LAYER_TABLE` |
| `src/render/field.js` | Classic map: raster of how high the city stands. Turns big events into screen shocks and destruction into haze | `CityField` |
| `src/render/wide.js` | Big maps: windowed versions of the height field and the scorch map | `WideField`, `WideScorch` |
| `src/render/lights.js` | Splat map for transient lights that miss the per-pixel list | `LightMap` |
| `src/render/noise.js` | White-noise texture and baked cloud texture | `noiseTexture`, `bakeClouds` |
| `src/render/pipeline.js` | Shadow cascades, HDR target, bloom, light shafts, final pass and grade | `ShadowPass`, `Post` |
| `src/render/softfx.js` | Smoke, fire and dust at half or a third size in heavy moments, composite by depth | `SoftFX` |
| `src/render/sky.js` | Sky dome with clouds, sun, stars | `createSky` |
| `src/render/governor.js` | Automatic quality steps | `Governor` |
| `src/render/presets.js` | Time-of-day presets for test pages | `PRESETS`, `applyPreset` |
| `src/sim/host.js`, `src/sim/worker.js` | Snapshot queue, display-time advance, pooled buffers | `createSim` |
| `src/main.js` | Boot order, the animation loop, part labels, time-of-day button | none (page entry) |

## 2. How it works

### Conventions
Metres and seconds, Y up, map centred on the origin, x and z in `[-HALF, HALF]`. The map (`classic` 4096 m, `metro` 9216 m, `mega` 13312 m) is chosen once per page, so map constants are baked into GLSL. `METRO` is true for **both** big maps. Colours are linear HDR until the final pass.

### Threads and time
The simulation runs in a worker at 20 ticks per second. The host keeps a small queue of finished snapshots, and `sim.alpha` (0 to 1) says how far the display is between `prev` and `curr`. The same value is the uniform `uAlpha`, so moving things are interpolated in vertex shaders.

### One animation frame, in order
From `loop` and `frame` in `main.js`:
1. `gov.skip(now)`: returns true for frames to drop when the governor has settled on a steady 30.
2. `pace.dt(now)`: smoothed time step.
3. `cinema.update(dt)`, then `sim.advance(dt)`. This may fire `sim.onSnap`, which is `pace.onSnap`.
4. `pace.run()`: queued per-tick jobs, or `prepare` for the next snapshot. Also sets `ctx.slice`.
5. Write `uAlpha`, fade `E.flash`.
6. `E.frame(dt, [upd])`, detailed below. `upd` calls every part's `update(dt, alpha)` through `pace.update`.
7. `audio.update`, `pace.end()`, `gov.tick(raw, cpuMs)`.

Inside `E.frame`:
1. Camera rig, `uCam`, `uPix`. On big maps the far plane is forced to 30 km here, after the rig has set its own.
2. The updaters (all parts).
3. `env.tick()` (clouds, smoke), `env.updateLights()`, light splat map, scorch map.
4. Eye adaptation: brighter in street canyons, darker near strong lights.
5. Shadow pass.
6. The scene into the HDR target, then post into the canvas.

Opaque draw order is set by `RANK` and `sortOpaque` in `engine.js`: things that hide the most first, the expensive ground late, water and backdrop last, so hidden pixels are rejected before shading. The sky has `renderOrder` 50 and costs only visible pixels.

### Frame scheduler
Handling a whole snapshot in the frame it arrives makes every third frame slow at 60 Hz. `Pacer` spreads it:
- **Tick frame:** parts labelled `units`, `ships`, `heavy` and `fx`, or with `immediate = true`, get `onSnapshot` at once. `fx` and `heavy` also get `onEvents` at once.
- **Following frames:** all other `onSnapshot`/`onEvents` calls and the `pace.after` listeners (audio, cinema, ui) are queued as single jobs. `run()` aims to finish them by about 75 % of the tick. `onSnap` flushes leftovers first, so everything is done before the next tick is processed.
- **Between ticks:** each part's `prepare(nextSnapshot, ms)` may pack and upload in slices.
- **Display clock:** `dt()` detects the panel's refresh period (known rates 30, 60, 90, 120 and 144 Hz, otherwise the measured value), snaps the step to whole periods and bleeds the remainder off slowly. Timer wobble therefore does not show as motion wobble.

### Snapshot pooling and a late worker
Each tick uses four buffers: units `u`, events `ev`, `ships` and `heavy`. They travel to the worker and back and are reused, so battles do not create garbage every tick. `advance()` watches how many ticks of motion are in hand. When the worker falls behind, display time slows smoothly (`c.rate`, down to 0.4) and the queue target grows from 2 to 3. If it still runs dry, `sim.stall` is raised and the recorder tags the frame `STALL`.

### World material
`makeWorldMaterial` builds a `ShaderMaterial` from snippets. The fragment shader fills a `Surface`, runs the author's `surface` code, applies scorch marks, calls `shade()` and then fog. A matching depth-only material for shadows is created at the same time in `material.userData.depth`.

`shade()` adds, in order: sun with shadow, mothership shadow and cloud shadow; ambient sky dome with warm horizon and street bounce, reduced by the sky visibility from the height field; mirror reflection of sky, clouds and neighbouring skyline; up to `NLIGHTS` per-pixel lights; one read of the light splat map; mothership glow; blast-front glow; emissive.

### World maps
| Map | Classic | Metro and mega |
|---|---|---|
| Scorch (R soot, G ember heat, B dust) | one 2048² texture, 2 m per texel | array of 2 layers, 2048² (1024² on low). Layer 0 = whole map, layer 1 = 4096 m window at 2 m per texel (4 m on low) |
| City height (r mean ~14 m, g mean ~60 m, b local maximum, a ground) | one 512² texture, 8 m | array of 3 layers, 512². Layer 0 = whole map, layers 1 and 2 = double-buffered 4096 m window at 8 m |
| Light splats | 192² (128² on low) around the camera focus, up to 3600 m wide | same, up to 7200 m wide |

- **Scorch window:** addressed toroidally. When the camera focus moves, only the 512 m tiles that came into view are cleared and redrawn from a log of past stamps (at most 768 per tile, oldest overwritten). The valid radius `uScorchXf.z` shrinks and grows with refilling; outside it the shader reads the whole-map layer.
- **Height window:** rebuilt into the hidden layer over several frames when the focus is more than 560 m from its centre, then swapped. Damage updates one 32 x 32 cell tile per frame.
- Texture sizes do not depend on the big map chosen.

### Shadows
Two cascades, both snapped to texels so they do not shimmer.
- **Near:** half-extent 56 to 900 m depending on camera distance. Redrawn whole every `nearRate` frames (half as often on big maps beyond 1500 m), and one frame later if the frame is already busy.
- **Far:** half-extent 520 to 2300 m. Drawn in 6 slices into a back buffer, then swapped. A camera cut redraws both at once.
- **Beyond both (big maps):** `e_farSun` marches the height raster toward the sun, four reads.

### Sky, clouds and haze
The horizon colour equals the fog colour, so geometry dissolves into the sky. `env.tick()` derives cloud cover and smoke colour from the sun, sky and fog uniforms. A bright grey sky (`uSkyColor.r` from 0.32 to 0.46) blends to overcast. City smoke follows `env.smokeTarget`, which the height field sets from the destroyed share of the city. Big maps add a ground-hugging haze layer.

### Post
HDR target, then a brightness threshold, a downsample chain (5 levels, 6 on high and ultra), light shafts plus a faint blue streak, an additive upsample, and one final pass. The final pass does shock refraction, edge smoothing on tiers without MSAA, sharpening, chromatic fringe, bloom, exposure, vignette, flash, ACES tone curve, colour grade and dithering.

The HDR target is R11F_G11F_B10F where the driver supports it, except on ultra (RGBA16F). It is allocated at full size. `E.dprScale` only changes the viewport inside it, so changing resolution never reallocates.

### Smoke at reduced size (`softfx.js`)
`env.fill` (FX, every frame) estimates how many full-screen layers of smoke and fire are in view, including smoke hidden by buildings. Above `quality.soft` the frame is drawn in four steps: opaque world into `main` with its depth kept; nearest and farthest depth in a checkerboard plus all soft effects into a half-size RGBA16F target with ordinary depth testing; a composite that picks the small texels lying at the pixel's own depth; thin and bright effects at full size over it. Above twice the threshold (four times on `min` and `vlow` unless frames are late) (a nuke's dust blanket: 25 layers on average, over 100 at worst) the small target is a third of the size, but only on `min` and `vlow` or while the governor reports late frames (`env.late`), because it is visibly softer. Below 55 % of the threshold for two seconds it returns to the single pass.
- Which material goes where: the name lists `SOFT` and `FINE` at the top of the file. `fx-puffs` is in both; the uniform `uPart` splits it. A new smoke-like effect needs its name in `SOFT`, a thin one in `FINE`, otherwise it is drawn with the opaque pass and smoke covers it.
- Effects taking part must be direct children of the scene.
- MSAA tiers resolve colour and depth first; the effects are then drawn on the resolved picture.
- The composite may not have `main`'s depth attached while reading it (WebGL feedback rule), hence the extra framebuffers in `_views`, which use a three.js r188 internal (`__useDefaultFramebuffer`). Check them after a three.js upgrade.
- Test switch: `G.E.post.soft.force = 1` always half, `3` always a third, `-1` never, `0` automatic. `test/h_gpu.mjs` compares them in one page.

### Warm-up
`E.warmup()` compiles all materials and their shadow variants; `main.js` waits at most 15 s. `E.prime(progress)` then draws every object once, reduced to one instance and at most three indices or vertices, into a tiny target. This uploads buffers and makes the driver build its real pipelines, so the first explosion or turn does not hitch. It stops after 9 s and the app starts anyway.

## 3. Interfaces

### Engine object `E` and `ctx`
- `createEngine({ quality, canvas, post = true, dpr })` returns `E`. `quality` is a tier name or a tier object.
- `ctx` (also spread into `E`) = `{ THREE, scene, renderer, camera, env, quality, makeWorldMaterial, castShadow, rig }`. `main.js` adds `city`, `tex`, `fx`, `cityRenderer`; the pacer adds `slice`.
- `E.frame(dt, updaters)`, `E.resize()`, `E.warmup()`, `E.prime(progress)`.
- `E.flash`: white screen flash, faded by `main.js`. `E.dprScale`: render scale, call `E.resize()` afterwards.
- `E.did`: bit 1 = near shadow drawn, bit 2 = far slice drawn. `E.ms`: main-thread ms for `rig`, `maps`, `shadow`, `scene`.

### Renderer parts
A part is `new X(ctx, city, caps)`, or a class with a static async `create(ctx, city, caps, raf)`. All methods are optional.

| Member | Called | Rules |
|---|---|---|
| `prepare(snap, ms)` | between ticks, with the next snapshot | return `false` if unfinished |
| `onSnapshot(prev, curr)` | once per tick | tick frame or up to a few frames later, see section 2 |
| `onEvents(ev, n)` | once per tick when `n > 0` | full batch; loop to `n`, stride `EV_STRIDE` |
| `update(dt, alpha)` | every frame | `dt` is 0 while paused; spend at most `ctx.slice` ms on work that can wait |
| `immediate` | read by the pacer | `true` requests `onSnapshot` in the tick frame |

- Order between parts is **not** guaranteed.
- `ctx.slice` ranges from 0.4 ms (busy frame) to 3 ms (calm frame), and is 6 in sync mode.
- `new Pacer(E, sim, parts, labels)`: `labels` is a `Map` from class to string. `pace.after(name, fn(prev, curr))` adds a listener. `pace.sync = true` does everything at once and is used in test mode. `pace.mark(tag)` tags the current frame.

### Snapshots
`{ u, ev, n, ships, heavy, ops, stats, time }`. **Lifetime:** valid while the snapshot is `curr` and then while it is `prev`; overwritten afterwards. `ev` is larger than `n * EV_STRIDE`, so never use `ev.length`. Copy anything you need for longer.

`sim.command(obj)`, `sim.advance(dt)`, `sim.speed`, `sim.alpha`, `sim.prev`, `sim.curr`, `sim.queue`, `sim.pending`, `sim.mode` (`worker` or `inline`). Test pages rely on the last few names.

### `makeWorldMaterial(options)`
| Option | Meaning |
|---|---|
| `env` | required |
| `name` | used for draw order, shadow filtering and cost reports, so choose it deliberately |
| `attributes` | GLSL `in ...;` declarations for custom attributes |
| `varyings` | statements such as `vec3 vCol; flat float vId;` **without** `in`/`out`, each ending in `;` |
| `vertexPars`, `fragmentPars` | extra GLSL functions and uniform declarations |
| `vertex` | runs after defaults. Mutable: `p`, `n` (object), `wp`, `wn` (world), `kill` (true hides the vertex) |
| `surface` | edits `Surface s`; can read `wpos` and varyings |
| `uniforms`, `defines` | merged with the shared ones |
| `side`, `shadowSide` | default front side; shadows default to double-sided |
| `flat` | face normals from derivatives |
| `scorch` | `false` turns off automatic scorch marks |
| `depthDiscard` | GLSL run in the shadow shader, for cut-outs |

**Surface struct and defaults:** `albedo` 0.6 grey, `emissive` 0, `normal` interpolated, `rough` 0.8, `metal` 0, `ao` 1, `alpha` 1, `scorch` 1 (strength of scorch marks). Albedo is linear: asphalt is about 0.08, light concrete about 0.4.

**Helpers available in `surface` and `fragmentPars`:**
| Function | Result |
|---|---|
| `noiseL(p, f)`, `fbmL(p, f)` | same as `noise2`, `fbm2`, but octaves finer than the pixel (`f` = units of `p` per pixel) become their average. Use them for anything seen from afar: fewer reads and no flicker |
| `noise2(vec2)`, `fbm2(vec2)` | value noise; in fragment shaders one texture read per octave (fbm = 4) |
| `hash11`, `hash21`, `hash33` | arithmetic hashes |
| `detail`, `detailTri`, `detailUV`, `detailUV2`, `detailMap`, `detailMix`, `detailApply`, `detailBump` | texture library, see below |
| `scorchAt(vec2 xz)` | soot, heat, dust |
| `e_field(vec2 xz)` | city height raster |
| `skyVis(w, n)` | 0.26 to 1, how open the sky is |
| `sunShadow(w, n)`, `cloudSun(w)`, `shipShade(w)`, `shipSky(w)` | light factors |
| `skyMirror(R, w, rough, vis)` | reflected sky and skyline |
| `applyFog(colour, w)`, `fogAt(w)` | fog; `fogAt` returns colour and amount |

**Reserved names:** anything starting with `e_`; the functions above; `shade`, `Surface`, `Detail`; locals `s`, `c`, `wpos`; varyings `vWP`, `vWN`; output `outColor`; defines `METRO`, `CHEAP`, `NLIGHTS`, `TX_*`; every uniform in the table below. The scorch block uses its own scope, so `sc` and `k` are safe.

`castShadow(mesh, on = true, near = false)` makes a mesh cast. `near = true` limits it to the near cascade.

Transparent effects use a plain `ShaderMaterial` and include `FOG_GLSL`, which gives `fogAmount(w)` and `fogColor(w)`. It declares its own uniforms, so do not declare them twice.

### Texture library
`ctx.tex` is a `TextureLibrary`. Layers are 512² (256² on low). Without a library the helpers return neutral values. Natural size is what one repeat should span:

| Layer | m | Layer | m | Layer | m | Layer | m |
|---|---|---|---|---|---|---|---|
| `TX_ASPHALT` | 3 | `TX_STONE` | 3.2 | `TX_CORRUGATED` | 2 | `TX_RUBBLE` | 4 |
| `TX_ASPHALT_CRACK` | 6 | `TX_PAVING` | 2.4 | `TX_GRAVEL` | 1.6 | `TX_FOLIAGE` | 1.5 |
| `TX_CONCRETE` | 3 | `TX_PLASTER` | 3 | `TX_GRASS` | 2 | `TX_BARK` | 1 |
| `TX_CONCRETE_STAIN` | 7 | `TX_RUST` | 2 | `TX_DIRT` | 3 | `TX_GLASS` | 5 |
| `TX_BRICK` | 1.44 | `TX_PANEL` | 4 | `TX_SAND` | 3 | `TX_HULL` | 12 |

- `detail(s, TX_BRICK, uv, k)`: `uv` in tiles (metres / size), `k` 0 to 1.5.
- `detailTri(s, layer, p, n, metres, k)`: dominant-axis mapping; `metres = 0.` means natural size. Use object space for things that move.
- Set `s.albedo` to the average colour first. Use one or two calls per pixel. The full API is at the top of `textures.js`.

### Shared uniforms (`env.u`)
| Uniform | Meaning | Written by |
|---|---|---|
| `uTime`, `uAlpha`, `uTickDt` | display time, snapshot interpolation, 0.05 s | engine, main |
| `uSunDir`, `uSunColor`, `uSkyColor`, `uGroundColor`, `uFogColor`, `uFogSun`, `uNight` | time of day | `env.js` defaults, main, presets |
| `uFogDensity` | base haze per metre | default |
| `uCam`, `uPix` | camera position; world size of a pixel per metre of distance | engine |
| `uShadowTex`, `uShadowMat`, `uShadowOn`, `uShadowTexel`, `uShadowBias` | near cascade | `ShadowPass` |
| `uShadowTex2`, `uShadowMat2`, `uShadowOn2`, `uShadowInfo` | far cascade; info = texel near, far, bias near, far | `ShadowPass` |
| `uLightPos`, `uLightCol`, `uLightN` | per-pixel lights | `env.updateLights` |
| `uLightMap`, `uLightMapXf` | splat map; centre xz, 1/width, on | `LightMap` |
| `uShip`, `uShipGlow` | up to 3 motherships: x, underside y, z, radius; glow colour | ship renderer |
| `uWave` | blast front: x, z, radius (-1 = none), intensity | FX |
| `uScorch`, `uScorchXf` | scorch map; window centre, valid half size | `Scorch`, `WideScorch` |
| `uFieldTex`, `uFieldOn`, `uFieldXf` | height raster; centre, layer, half size | `CityField`, `WideField` |
| `uCloudTex`, `uCloud`, `uCloudCover`, `uSmoke`, `uNoiseTex` | clouds; offset, scale, shadow strength; smoke colour and density; noise | `env.tick`, baked |
| `uDetTex`, `uDetOn`, `uDetLo`, `uDetHi` | texture library | `TextureLibrary` |
| `uFx` | x glossy reflections, y soft shadows (0 or 1) | governor |

### Hooks on `env`
- `addLight(x, y, z, radius, r, g, b, life = .25)`: transient light; `life <= 0` means this frame only. The most important ones become per-pixel lights, the rest go to the splat map. The list is trimmed at about 420.
- `addShock(x, y, z, radius, strength, life, kind)`: screen refraction. `kind = 1` is a ground blast ring. At most `NSHOCK` (4) are drawn.
- `stamp(x, z, r, char, heat = 0, dust = 0)`: scorch mark, values 0 to 1. The queue holds about 667 stamps; more are ignored until it drains.
- `smokeTarget` (0 to 1) and `smokeAuto = false` to take manual control.
- `exposure`: extra exposure multiplier. `lod.particles`: governor hint, 1 down to 0.35. `field.heightAt(x, z)`: roof or ground height.

### Diagnostics on `window.G`
`G.perf`, `G.pace`, `G.E`, `G.sim`, `G.cinema`, `G.parts`, `G.ui`, `G.frame`, `G.city`, `G.THREE`.

## 4. Tuning knobs

### Quality tiers (`QUALITY` in `env.js`)
`min` and `vlow` share the low tier and add: `lite` 2 and 1 (define `LITE` in every world material: two noise octaves, reflections without clouds and skyline, one shadow tap, two instead of four steps for distant sun shadow, one detail read; 2 also drops detail bumps), `dpr` 0.75 and 0.95 with `out` 1.0 and 1.1 (canvas finer than the picture; the final pass upscales with clean edges; `env.pxK` is the ratio, use it when converting canvas pixels to picture pixels), shadow maps 768 and 1024 refreshed 2 and 1 frames later, lights 2 and 3, a coarser nuke cloud, light shafts in 10 steps instead of 18, one bloom level less on `min`, `lod` 0.5 and 0.72. `soft` and `dyn` exist on every tier.

| Field | low | med | high | ultra | Effect |
|---|---|---|---|---|---|
| `units` | 0.4 | 0.65 | 1 | 1.5 | army size multiplier passed to the simulation. Affects worker time too |
| `dpr` | 1.15 | 1.7 | 1.6 | 2 | upper limit of pixel ratio; the device's own ratio applies if lower. The strongest GPU knob |
| `shadow` | 1024 | 2048 | 2048 | 4096 | near cascade size; the far cascade is capped at 2048 |
| `lights` | 4 | 6 | 8 | 8 | per-pixel light loop length, compiled in. Must not exceed `NLIGHT` (8) |
| `particles` | 12000 | 24000 | 48000 | 90000 | FX particle budget |
| `debris` | 1500 | 3000 | 6000 | 12000 | flying and settled debris budget |
| `props` | 0.45 | 0.75 | 1 | 1 | density of trees, cars and street furniture |
| `bloom` | on | on | on | on | `false` also removes light shafts |
| `msaa` | 0 | 0 | 4 | 4 | samples; 0 switches on edge smoothing in the final pass |

Med has a higher `dpr` limit than high because it has no MSAA. Tier **names** are also compared in many places (`grep -rn "quality.name" src`): low uses cheaper shadow sampling (`CHEAP`), smaller textures, no chromatic fringe; high and ultra start bloom at half resolution. Phones default to `med`, other devices to `high`; `?quality=` or a saved choice overrides.

### Governor levels (`STEPS` in `governor.js`, cumulative)
| Level | Label | Change |
|---|---|---|
| 0 | full | near shadow every 2 frames, far every 10, 8 lights |
| 1 | shadow rate | near 3, far 18, 6 lights |
| 2 | fewer lights | 4 lights, particles 0.8 |
| 3 | scale .9 | render scale 0.9 |
| 4 | plain gloss | no cloud/skyline reflections, particles 0.65 |
| 5 | lazy shadows | near 4, far 30 |
| 6 | scale .8 | scale 0.8, no light shafts |
| 7 | hard shadows | one shadow sample, 3 lights, particles 0.5 |
| 8 | scale .7 | scale 0.7, no shocks, no fringe |
| 9 | scale .6 | scale 0.6, 2 lights, particles 0.4 |
| 10 | scale .5 | scale 0.5, particles 0.35 |

**Burst scale.** On top of the levels, `Governor.burst` reacts within about four frames to missed refreshes by lowering the render scale (`dyn`, down to `quality.dyn`, 0.7 by default) and gives it back in steps of 0.04 after about a second. A step up that fails sets a ceiling that lasts longer each time. If the scale stays below 0.9 for four seconds, the level goes down by one (up to level 5) so that sharpness can return. `E.dprScale` is level scale times burst scale. Nothing happens when the main thread is the bottleneck. Model test: `node test/h_gov.mjs`.

The slow part: it judges the 75th percentile of 40 frames (24 when targeting 30). Above 1.22 times the budget it steps down one level, above 1.9 times two levels. At 60 it never goes past level 8, and when the main thread is the bottleneck it stops at 5; from there it switches to a steady 30 and gives 4 levels back. It steps up after 6 good seconds, doubling that wait (up to 240 s) when a step up did not hold.

### Look
| Knob | Where | Now | Effect and range |
|---|---|---|---|
| Time-of-day colours | `env.js` defaults, `LIGHTS` in `main.js`, `presets.js` | golden, night, overcast | keep `uSunDir.y` above about 0.25, or shadows become very long and imprecise |
| `uFogDensity` | `env.js` | 0.00008 | 0.00004 clear to 0.0002 hazy |
| Big-map haze | `FOG_FN` in `material.js` | starts 1200 m, 0.00017/m, height falloff 0.0018/m | lower the density if distant districts look grey |
| Smoke density | `env.tick` | 0.00125/m at full destruction | above 0.002 hides the city from afar |
| Minimum sky visibility | `skyVis` | 0.26 | lower = darker canyons |
| Cloud shadow strength | `env.tick` | 0.55, overcast 0.22 | high values make the whole city look dark |
| `bloom`, `sat`, `ca`, `lift`, `gain` | uniforms of `Post.final` | 0.55, 1.06, 0.005 (0 on low), (.86,.99,1.13), (1.045,1,.95) | lift tints shadows, gain highlights; stay within about 0.8 to 1.2 |
| Contrast, vignette, white level | final shader | S-curve mix 0.22, vignette 0.36, pre-gain 1.6 | small steps |
| Bloom threshold | `Post.bright` | 0.9 to 2.8 | lower = everything glows |
| Sharpening | `Post.compose` | 0.45, 0.85 when upscaled | above 1 shows halos |
| Exposure adaptation | `E.frame` | canyon +0.5, lights 0.5 | limits glare beside the beam |

### Performance
| Knob | Where | Now | Effect |
|---|---|---|---|
| `slices` | `ShadowPass` | 6 | more = flatter cost, staler far shadows |
| Near/far extents | `ShadowPass.update` | 56 to 900, 520 to 2300 m | larger = blurrier shadows, more casters |
| `TINY` | `pipeline.js` | small units, debris | names skipped in the far cascade; wide cascades on big maps also skip `prop` |
| `ctx.slice` limits | `Pacer.run` | 0.4 to 3 ms | background work speed against smoothness |
| Queue depth | `advance` in `host.js` | 2, 3 when slow, 4 when sped up | more = safer against stalls, more delay on commands |
| `LOG`, `TM`, `WIN`, `COOL` | `wide.js` | 768, 512 m, 4096 m, 62 s | scorch memory, tile size, window, ember life |
| Coarse-pixel cut-offs | `shade` | 1.1 and 2.5 m per pixel | where big maps drop soft shadows and reflections |

## 5. How to extend

### Add a material
1. `makeWorldMaterial({ env, name: 'mything', surface: 's.albedo=vec3(.4); s.rough=.7; detailTri(s,TX_CONCRETE,wpos,s.normal,0.,1.);' })`.
2. Custom data goes in `attributes`, copied to `varyings` in `vertex`. Write `wp` and `wn` if you place instances yourself.
3. If it hides a lot or is expensive, add its name to `RANK` in `engine.js`.
4. Call `castShadow(mesh)`. For small objects pass `near = true` or add the name to `TINY`.
5. Create it at load so warm-up covers it. Hidden meshes are primed too, but they must already be in the scene.
6. Run `test/e_audit.mjs` (sampler count) and `test/e_samplers.mjs` (type mismatches) on classic and mega.

### Add a post effect
1. Prefer adding a term to the `final` shader; a new pass costs a full read and write of the target.
2. Read the scene only through `T(uv)`. It clamps to the active viewport and returns a compressed colour (`c/(1+max)`), undone later by the `c/=max(...)` line.
3. For blurs, reuse a level in `Post.levels`. For a new pass use `M(...)`, create its target in `setSize`, free it in `dispose`.
4. Scene depth exists only while smoke is drawn at reduced size (`SoftFX.on`); otherwise it is discarded. Do not rely on it.
5. Add a uniform the governor can switch, and set it in `Governor.set`.

### Change the time of day or the grade
1. Golden hour: change the defaults in `createEnv`, **and** `PRESETS.golden`.
2. Night and overcast: change `LIGHTS` in `main.js` **and** `PRESETS`. The data is duplicated.
3. New preset: add an entry to `LIGHTS`, raise the `% 3` in the `light()` handler, and mirror it in `PRESETS`.
4. Keep the fog colour close to the wanted horizon colour; the sky follows it. Check `uSkyColor.r`, since above 0.32 clouds turn overcast.
5. Grade: change `lift`, `gain` and `sat` first. Live test: `G.E.post.final.uniforms.sat.value = 1.2`.
6. Compare `?test&light=0`, `1` and `2` from far away and at street level.

### Diagnose stutter from a user's report
Ask for the text at the bottom of the settings panel during a heavy moment. An invented example:

`58 fps, 132 draws, 1.7M triangles, sim 9 ms (worker), L2 fewer lights, gpu 9.1 ms. frame 16.7 / 17.9 / 33.1 ms (p50/95/99), worst 50.2, cpu 7.1 / 15.2, last spike 33.4: structures 9.1, scene 4.2`

| Value | Meaning | If it is bad |
|---|---|---|
| fps | average over about a second | see frame values; an even 30 looks better than an uneven 45 |
| draws, triangles | the last frame including shadow passes, so it varies | above 260 draws or 1.8M (med): run `test/e_cost.mjs` for that view |
| sim ms | reported cost of a simulation tick | above about 40 the worker cannot keep 20 Hz: simulation problem, not rendering |
| `(worker)` or `(inline)` | where the simulation runs | `inline` means the worker failed; stutter is then expected, find the console warning |
| `L2 fewer lights` | governor level | high level with low cpu: GPU-bound. `@30`: it has chosen a steady 30 |
| gpu ms | GPU time; missing when the browser hides it | near 16: lower `dpr`, check overdraw and particles |
| frame p50 / p95 / p99 | frame intervals, last 600 frames | p50 good and p99 double: isolated missed frames. p50 itself high: constant load |
| worst | longest of those, capped at 250 | one large value after a tab switch or camera cut is harmless |
| cpu a / b | main-thread ms, median and p99 | b above 14 with gpu low: main-thread spikes |
| last spike | interval of the last spike and what ran longest | see below. `gpu or browser` = nothing of ours took long |

A spike is an interval above 1.6 times the median plus 3 ms, or more than 14 ms of main-thread time. A spike can therefore show a normal interval.

Names: a plain label (`structures`) is that part's `update`; `.snap`, `.ev`, `.prepare` are the snapshot steps; `rig`, `maps`, `shadow`, `scene` are engine stages. `scene` is time spent issuing draws, not GPU time.

With a console, `G.perf.report()` returns 1800 frames of statistics, spikes by tag, the last 12 spikes, and average and maximum per section. Call `G.perf.reset()` first to skip loading.

| Tag | Meaning | Action |
|---|---|---|
| `TICK` | snapshot arrived | a heavy part runs in the tick frame: use `prepare`, or stop forcing `immediate` |
| `JOBS` | queued event work | one part's `onEvents` is too long: queue it and work it off by `ctx.slice` |
| `PREP` | next snapshot prepared | `prepare` ignores its time limit |
| `NEAR`, `FAR` | shadow drawn | too many casters: `castShadow(..., near)`, `TINY`, or merge meshes |
| `COMPILE` | number of shader programs changed | a material was created after load: create it at boot |
| `GOV` | governor changed level | should be harmless; if not, something reallocates |
| `STALL` | no snapshot in time | worker too slow |

Then: spikes with tiny cpu and high gpu are GPU-bound; spikes with neither are usually the browser, garbage collection or heat.

### Add a quality tier
1. Add an entry to `QUALITY` with **every** field and a matching `name`. Keep `lights` at 8 or below.
2. Search for `quality.name`: several files use tables keyed by tier name with a fallback; add your tier there.
3. `main.js` has the order `['low','med','high','ultra']` twice (failed start, lost context). Add it to both.
4. Add the button in `src/ui.js`.
5. Run the cost test and `test/e_boot.mjs` with it.

## 6. Invariants and traps

**Must stay true**
- Shadow, scorch and height uniforms must hold a texture of the right **type** before the first draw. `ShadowPass` clears its cascades in the constructor for this reason. Without that, warm-up draws failed with "Mismatch between texture format and sampler type".
- On big maps `uScorch` and `uFieldTex` are `sampler2DArray`, on classic `sampler2D`. Never sample them directly; use `scorchAt` and `e_field`.
- Never identify parts by class name. The shipped build is minified and `constructor.name` changes. New parts need a label in `main.js`; unlabelled ones become `part0`, `part1` and are treated as deferrable.
- No texture or render target may be allocated during play. Never call `Post.setSize` for render-scale changes.
- Keep snapshot references no longer than `prev`.
- three.js caches GL state. Raw uploads must go through `renderer.state.bindTexture` and, where it exists, `state.pixelStorei`, and must restore row length and skips.
- Render-to-texture code must restore the render target and `autoClear`.
- Fog colour and sky horizon must match; both use `uFogColor`/`uFogSun`.

**Strict GLES rules** (desktop drivers may accept what phones reject)
- No implicit int/float mixing: `1.` not `1`, `float(i)`.
- Fragment shaders need `precision highp float;` and explicit precision for `sampler2DArray`, `sampler2DShadow` and integer samplers.
- Samplers may only be indexed with constants; use an array **texture** instead.
- Write every varying on every path. `flat` must match on both sides, and integers must be `flat`.
- `pow` needs a non-negative base; `normalize` of zero gives NaN, which bloom spreads over the screen. Clamp first.
- At most 16 fragment samplers and 16 varying vectors. At the last audit the mega `ground` material used **15** samplers, so only one can be added.
- Never read a texture that is attached to the current framebuffer.
- Mask sizes on big maps are not powers of two: use `%` and `/`, never `&` or `>>`.

**Bugs already hit**
- An early cloud-shadow threshold covered most of the city and made everything too dark; the exposure was not at fault.
- The city beam overexposed street views; light-driven exposure adaptation fixed it.
- Repeated blotches on plaster and concrete came from strong low-frequency marks in a tiling texture. Keep large features weak, or use `detailUV2`.
- Resizing shadow maps or HDR targets when quality changed caused visible hitches; both are fixed-size now.

**Tried and rejected**
- Screen-space ambient occlusion: needs stored scene depth, expensive on tile GPUs. The height raster gives city-scale occlusion for one read.
- One full-map scorch or height texture on big maps: too coarse up close or too large.
- MSAA on med: post-process edge smoothing allows a higher pixel ratio for the money.
- Letting the governor drop to half resolution to hold 60: a steady 30 with the picture intact looked better.

## 7. Performance

**Budgets:** med phone at most 260 draws and 1.8M triangles, high 3M, shadow passes included; GPU memory at most 300 MB on big maps.

**Measured triangles** (mega, med, 640 x 360, software GL, one second after start with no battle, average and peak over 12 frames, `test/e_cost.mjs`):

| View | Average | Peak | Peak draws | Largest shares in the main pass |
|---|---|---|---|---|
| 2.5 km over the centre | 0.49M | 0.60M | 130 | `structfar` 148k, `prop` 115k |
| Street | 1.05M | 1.35M | 138 | `prop` 305k, `structfar` 164k, `ground` 114k, `structures` 113k |

Battle views have not been recounted since the city layout, props and draw calls were last changed. Older counts reached 3.2M at 260 m from a battle, so measure them before spending the apparent headroom.

**Measured pacing** (median main-thread ms, software GL, synthetic 60 Hz clock, busy machine): on classic, tick frames cost 38.2 and 28.2 ms against 19 and 11.6 ms for other frames in two runs of the old loop. With the scheduler the same test gave 27.1 against 25.2 and 8.3 against 9.6. Only the ratio is meaningful, and the newer copy also contained unrelated changes.

**Not measured:** real phone GPU time, heat behaviour, GPU memory.

**Approximate texture memory on med** (calculated, big maps): scorch 34 MB, height field 10 MB with staging, shadow depth about 34 MB (one 32-bit and two 16-bit 2048² maps) plus their unused colour attachments, texture library about 28 MB with mipmaps. HDR and bloom targets depend on screen size.

**Ideas not tried:** depth-only pre-pass for the ground; half-rate particles into a smaller target; skipping the near cascade when nothing in it moved; removing the unused shadow colour attachments.

## 8. Testing

Playwright with Chromium is needed. Software GL is slow: use small sizes and one browser at a time.

| Command | Checks | Good result |
|---|---|---|
| `node tools/shot.mjs src/main.js shots/x --q "test&map=mega&quality=med&cmd=auto" --at 45` | screenshot after 45 simulated seconds | no `[error]` lines |
| `node tools/shot.mjs test/e_city.js shots/y --q "map=classic&v=iso,mid,st&t=2&info=1" --size 480x270 --at 1,2,3` | several views without UI. Views: `iso mid st st2 st3 low sun park wide` | images, `calls`/`tris` printed |
| `node test/e_boot.mjs "map=mega&quality=med&cmd=auto" 10` | live start and all console messages. `MIN=1` tests the minified build | only the expected noise listed below, `errs` 0, `glerr` 0 |
| `node test/e_samplers.mjs "map=metro&quality=med" 6` | sampler type of every failing draw | `bad draws 0` |
| `node test/e_audit.mjs "med&map=mega"` | samplers, varyings, uniforms per program | at most 16 samplers |
| `node test/e_cost.mjs "map=mega&quality=med" "far:0,0,2500,.785,.5" 1` | triangles and draws per material; `name:x,z,dist,yaw,pitch;...` | within budget |
| `node test/e_pace.mjs "map=mega&quality=med&cmd=auto" 25 5` | tick frames against other frames | similar medians, `errs` 0 |
| `node test/e_scar.mjs mega` | scorch and height survive camera moves. Big maps only | `nearBack` soot equals `near0`; heights fall after the collapse |
| `node test/e_gov.mjs` | governor logic with a fake GPU | fast stays at L0, slow settles at 30 |

**Expected noise:** "GPU stall due to ReadPixels" and "outsideRenderPass queueSerial" messages from the software driver, and "KHR_parallel_shader_compile not supported". In live runs under software GL frame intervals sit at the 250 ms cap; ignore them. In `e_scar`, the fourth `near0` value is 0 because that stamp lies at the window edge.

After any lighting change compare classic and mega, all three times of day, from far, mid and street distance, intact and in battle.

## 9. Known gaps

- No timing on real devices has been recorded in this document.
- `RANK` matches `structures` but not `structfar`, and `rural` but not the actual rural names (`r-...`). These draw with the default rank, so distant buildings are drawn after street props and hide less than they could.
- Unused leftovers: `shadow` in `STEPS`, `size0` in `Governor`, `TAG.UPLOAD`, `ShadowPass.setSize`, and the `env.field.frame` call in the engine, which nothing defines.
- Time-of-day values exist twice (`main.js`, `presets.js`).
- Far shadows are up to about a dozen frames old, or 30 at governor level 5 and above.
- On big maps, moving fast can briefly show the coarse scorch and height layers near the camera.
- `prime` stops after 9 s; on slow devices some first-use hitches can remain.
- Classic was compared by eye after the big-map work, not pixel by pixel.
