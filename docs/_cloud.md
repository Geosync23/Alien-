## The cloud (`src/disaster/nuke/cloud*.js`)
| File | Role |
|---|---|
| `cloud.js` | class `Cloud`: when to draw, white-out, exposure, light and shadow on the city |
| `cloudshape.js` | `shapeAt(o, b, t, wind)`: all sizes from `physics.js` and the clock. `SHAPE_GLSL`: distance field, turning noise, density. No THREE |
| `cloudgpu.js` | noise volume, light volume, ray march, joining of frames, the quad in the scene |
| `clouddome.js` | condensation dome, then ring. `S.humid` 0..1, default .8 |

**How a picture is made.** A box that grows with the cloud holds two small 3D textures: density with heat, then light (sun, sky, inner glow, ground). A few slices are redrawn per frame, more while the cloud changes fast. The march draws a quarter of the picture's pixels per frame; `cloud-resolve` joins them with earlier frames, moved by camera and by the cloud's own rise, growth and drift. The picture lies on a rectangle in the world that stays put while the camera does. The quad writes its own depth per pixel, so towers stand in front of the cloud, and it ignores the near and far planes.

**Shape.** A tube bent to a ring joined with a dome; stem, skirt. The tube's noise turns as a solid body (up in the middle, down outside), so it never winds up and any clock time can be drawn directly. After an air burst the stem starts late and catches up; with `b.dirt` near 1 it is there at once and everything is browner. The foot of the stem thins out after some minutes.

| Preset | Picture | March per frame | Steps | Light volume |
|---|---|---|---|---|
| min | 256² | 128² | 30 | 32x40x32 |
| vlow | 320² | 160² | 34 | 32x40x32 |
| low | 384² | 192² | 40 | 40x48x40 |
| med | 512² | 256² | 48 | 48x56x48 |
| high | 640² | 320² | 60 | 48x56x48 |
| ultra | 768² | 384² | 60 | 48x56x48 |

Draws per frame, one burst: 2 passes, the quad, up to one dome, 2 per slice (8 at rest, at most 20 on med; 96 once in the first two frames of a burst). Two bursts take turns. Memory for both, computed: about 7 MB min, 23 MB med, 37 MB high.

**On the city.** Uniforms in `env.js`, used in `shade()` in `material.js`: `uBurst`, `uBurstC` = the burst as a lamp, its shadows marched through the city height raster; `uPlumeA/B/C[2]` = shade of stem and head along the sun, less sky under the head. All zero outside this mode.

**Knobs.** `cloudshape.js`: `rollTime`, `coolTime`, `driftTime` (lean: deliberately weaker than the true wind), `o.crust`, `o.clear`, `o.fade`. `cloudgpu.js`: `hot()` colours of heat, `dust`, `wet`, `nox`, `sg` (hardness of the edge). `cloud.js`: `far` (reach of the white-out), `_light` (strength of the lamp), `LIFE`.

**Tests.** `bash test/c_cloud.sh name "W=100&hob=air&cz=9000&ly=4000&noflash" 5,20,60 3` draws the cloud alone at any clock time (`light`, `ql`, `two`, `run=36&rate=30` for real frame joining). `node test/c_dis.mjs` = `dis_shot.mjs` without drawing the frames in between, much faster for late times. With `?test` in the address the cloud is only marched when `dt` is 0.
