# Sound of all disasters, sirens
Part of Disaster mode. Contract and hub: `docs/DISASTER.md`.
**Nobody has listened to any of this.** It was built and checked with rendered files, levels and spectrograms, and in the real game without errors.

| File | Role |
|---|---|
| `src/disaster/sound.js` | `DisasterAudio`, loaded in every disaster: silo run-up, tsunami, tornado, earthquake, meteor shower, ember wind, crowd, fires, car alarms; decides what is heard where |
| `src/disaster/sound_siren.js` | `Sirens`: seven horns in the city, up to four loudspeaker masts on the coast |
| `src/disaster/sound_mix.js` | `Mix`: the shared desk. Recordings, one-shots, loops, gates, hearing, ducking, pause and slow motion. `D.mix`, one per mode |
| `src/disaster/sound_synth2.js` | synthesised sounds (horn of the silo, rocket, earth, jolt, falling water), stand-ins (`ALT`), how loops are played (`BEDS`) |
| `src/disaster/sound_map2.js`, `assets/disaster-sound2.mp3` | second set, 30 pieces, 195 s, 1.31 MB, loaded when the first item other than a burst without run-up appears; about 24 MB decoded (calculated) |
| `src/disaster/nuke/sound.js` | `NukeAudio`, the burst itself, now playing through `Mix` |

**How it works.** Two sources of truth. The items (`S.items`: clock `t`, place, state) say what happens somewhere; `D.sample` at the listener, and on 40 points up to 1300 m around, says what wind, water and shaking there is here. Ten times a second each kind states wishes for loops with `up(name, level, cutoff)`; one-shots go off once when their moment plus distance / 340 m/s has come (`due`, or the queue `a.q`). Laws are read from the modules themselves (`vortex.js` lightning list, `wave.js` crest period, `motion.js` shaking, `launchpath.js` script); every key has a fallback.

| Kind | Heard |
|---|---|
| sirens | by hand and from `lead` >= 10 s: nuke up and down, tornado steady until halfway, tsunami rising from the coast until 2 min after the front, ember steady for the first 70 s, meteor up and down in the last 45 s before the great one and never for a shower alone. Changes reach the ear with the speed of sound. A horn dies for good with water over 1 m, wind over 46 m/s, 0.55 g, fire, or a nuclear flash (all of them) |
| nuke run-up | klaxon, seal, door motor with metal groans, steam, ignition, engine at the retarded place of the missile (`D.part.Launch.track(t, out, it)`, else a place beyond the map edge), stage, silence, falling warhead in the last 3 s |
| tsunami | shingle dragged out while the city hum falls to 15 %, growl from the moving crest (`px`, `pz`) that rises late and steeply, the crash (five layers over 13 s, loops ducked), bore and flood from the flow field with cars, wood, glass, metal, backwash, dripping. Each crest again, by its size |
| tornado | wind, rain and hail from `sky`, `rain`, `hail`; the storm's own lightning, heard by distance; roar and freight train by wind, class and distance; whistle and flapping sheet metal from the wind at the listener; hits near the funnel |
| quake | rattle with the first tremor, low roar beating at the item's `freq`, creaks, grinding, glass, masonry, a jolt whenever shaking sets in (also aftershocks), then dust silence with single alarms |
| meteor | every rock from the list of `meteor/fall.js`, each heard when its sound arrives: shooting stars whisper at the moment they are seen; larger ones send a double boom from the point of their path that reaches the ear first, then the blow by size, with debris, dust and falling pieces; near ones rush in; splash in water. The great one: a roar that grows for 34 s, silence, then the front by a second `NukeAudio` (`who = 'meteor'`), and thrown earth pattering for up to a minute. In the sea it is a water blow instead. While stones fall, the effects of `audio.js` are held at 35 %, since they would sound too early |
| ember | dry gusts; the roar of the front from the burning cells the simulation reports (`bulk`, up to 8192 remembered) by distance and flame height; bush crackle and trees flaring up near, gas bottles, roofs; fire engines far off; a turned wind arrives as a gust when it reaches the listener; water planes on their true path with delay and Doppler, then the falling water |
| crowd | from the people in the snapshot within 400 m: a murmur while they stand or walk, afterwards running feet and wordless calls from some way off. Never single voices, no screams |
| all | fires by the grid; up to three car alarms, ended by water; below the water level everything is cut above 380 Hz; outside the map the city hum fades |

**Several at once.** For every loop the loudest wish counts. When the sum of all loops gets too large it is scaled back, lesser ones more than the leading one (`Mix._beds`); at most nine loops sound. One-shots: 13 of this mode, 24 with those of `audio.js` (two more for the most important). `pri` 2 (crash of a wave, jolt) pushes out lesser ones and ducks the loops. The flash of a bomb silences the world only when nothing else is loose.

**Side effects on `audio.js`.** Its city bed and effects run through two gates; its battle bed is held at zero (`act`, `war`); music is held silent while an item runs; while a film camera drives (`rig.cine`) the ear sits at the lens.

**Interface.** `D.part.DisasterAudio`: `siren(on)`, `jolt(g)` for a shock at the listener, `dark(burst)` (called by NukeAudio), `ready`, `dispose()`. `Mix`: `at(name, x, z, level, ref, o)`, `shot(name, o)`, `bed(who, name, level, cutoff, k)`, `beat(name, hz, depth)`, `duck(k, s)`, `mover(key, name, level, cutoff, pan, speed)` for a loop that travels, `gate`, `muffle(who, hz)`.

**A new disaster.** Write `_<kind>(it, a, tick, L, S)` in `sound.js`: loops inside `if (tick)`, moments through `due`. New loop names go into `BED` (`sound.js`) and `BEDS` (`sound_synth2.js`), new recordings into `SHOTS2` / `LOOPS2` of `tools/disaster_sound.py`.

**Checks**
```
node tools/disaster_sound_test.mjs <dir> a '{"sec":80,"d":900,"h":25,"pre":1e9,"beds":1,"items":[{"kind":"quake","mag":7.4,"freq":1.2,"dur":25,"x":0,"z":-1500,"lead":4}]}'
python3 -I tools/disaster_sound_look.py <dir> a
node tools/disaster_sound_game2.mjs classic '{"kind":"tornado","ef":4,"x":-200,"z":0,"x2":900,"z2":100,"speed":16,"lead":3}' "-1 12" "0,30,200"    # real modules; must end with PASS
```
In the offline test the water is a plain bore, not the simulation. Highest peak of all renders -1.0 dB.

**Known gaps.** Not judged by ear, not tried on a phone. Launch heard from the city is faint and late, as the silo lies kilometres away. A quake sounds from the whole ground around the listener, not from single buildings. The crowd does not know whether people are indoors. The meteor's great blow and a nuclear burst at the same time share the hearing and the gates. `drip` and `shallow` do not know whether the listener is under a roof or a bridge.

**Release.** `disaster-sound2.mp3` must be published next to `index.html`; `tools/build.mjs` copies it.
