## Sound of the burst
`src/disaster/nuke/sound.js` (`NukeAudio`) plays what the camera would hear, timed by the clock of the burst. **Nobody has listened to it**: it was built and checked with rendered files, levels and spectrograms only.

**Files.** `sound.js` logic and mix. `sound_synth.js` sounds that are always synthesised (the front by energy, the trembling, the spark) and stand-ins for every recording. `sound_map.js` table of contents, written by the tool. `assets/disaster-sound.mp3` 19 pieces from 17 CC0 recordings, 181 s, mono, 24 kHz, 56 kbit/s, 1.21 MB (credits in `SOUND_CREDITS.md`); loaded when the mode starts, about 22 MB of memory once decoded. `tools/disaster_sound.py` cuts it from the originals.

**What is heard**
| When | What |
|---|---|
| before | the game's city bed; `siren(true)` adds three distant motor sirens, synthesised, each with its own pitch and pace |
| flash | city, sirens and all game effects are cut within some 30 ms; only a faint spark. Then digital silence until the front arrives |
| `b.arrival(d)` | crack, push and a real demolition shot. `d` is the ground distance with the same slant way as the listener (`audio._listen()`), so height counts. For a burst in the air the reflection from the ground follows after (way via the ground minus straight way) / 340 m/s when that is over 60 ms; otherwise only a weaker second shock |
| after it | thunder, then echoes: burst to reflector at front speed, reflector to listener at 340 m/s, for nine assumed ridges 2.6 to 11 km from the centre and the five tallest towers that stand outside 5 psi |
| above 0.3 psi | glass. Above 1.2 psi metal, masonry, rubble. Wind outwards for `pushTime`, then the pull back. Above 2 psi ringing ears and a low-pass, gone after 15 s |
| later | trembling under the cloud, collapses near and far, crackle and roar from the fire grid around the listener, howl with `S.storm`, rain in `PHASE.RAIN`, wind over ruins, about -40 dB in `PHASE.ASHES` |

**Energy and distance.** `v` (level) and `br` (brightness) follow the logarithm of the overpressure at the listener; pitch falls and length grows with energy (`pr`, `h.tail`, `hold`, `tau`).

**Time.** Arrival, long rumble, fire and rain follow the clock. The thunder that is already in the air runs in shown seconds times at most 2, so time-lapse does not chop it. Loops never change speed with the clock, slow motion lowers single sounds a little, pause holds them. Above rate 3 late echoes are thinned at random; late collapses come at most every 3.2 shown seconds.

**Mix.** Two gates and one low-pass are inserted into the chain of `audio.js`: `slowF -> sfxG`, `bedD -> cityG`, both and the burst's own buses `-> earF -> fxv`. Volume, mute, limiter and clip are therefore the game's own. The game's collapse sounds are shut off from the flash until the front arrives, then play at 85 %, lower in time-lapse. The score is kept silent after the flash (`score.silence`). At most 12 one-shots of its own and 24 together with the game (`audio.voices`); at most 6 loops on top, which exist only while heard.

**Interface.** `siren(on)`, `ready` (promise), `onArrival = (psi, burst) => {}` for shaking the camera, `dispose()`. View parts are filed under their class name, which the minified build changes, hence `static name = 'NukeAudio'`; any other part reached as `dis.d.<name>` needs the same line.

**Tuning.** Levels at the hit: `_hit`. Levels of the beds: `_mix`. Echo strength: `_echoes`. Hearing: `this.ear` in `_hit`, 15 s in `_ears`. Pieces and cut points: `SHOTS` and `LOOPS` in `tools/disaster_sound.py`; keep new sources CC0 or public domain and list them.

**Traps.** Decoders shift mp3 by up to 50 ms: the file starts with a click at 0.2 s that the loader measures. A continuous tone in a looped recording is easy to miss in numbers and plain in a spectrogram: look at one before shipping. A missing file or an HTML answer in its place switches to the stand-ins without an error.

**Checks**
```
node tools/disaster_sound_test.mjs <dir> a '{"W":100,"d":3000,"sec":50}' b '{"W":1,"d":800,"sec":30,"noFile":1}'   # offline render of the real classes
python3 -I tools/disaster_sound_look.py <dir> a b        # levels, bands, spectrogram look.png
node tools/disaster_sound_game.mjs classic 20 [muted]    # in the real game: two bursts, time-lapse, mute; must end with PASS
```
Measured for 1, 100, 1000 kt at 0.8, 3, 9 km, burst at best height, listener 60 m up: heard within 0.03 s of the calculated arrival, highest peak of all renders -1.1 dB (5 Mt), silence before the front complete. First three seconds some 13 dB quieter for 1 kt at 9 km than for 1 Mt at 0.8 km.

**Release.** `tools/build.mjs` copies `disaster-sound.mp3` next to `index.html`; publish it with the page.

**Known gaps.** Not judged by ear, not tried on a phone. No genuine recording of a nuclear test is used. The ridges behind the echoes are assumed, not read from the terrain. Rain is heard everywhere, not only under the cloud.
