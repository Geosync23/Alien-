// What the player can set for each disaster, in words and gestures. The only place that knows labels, ranges and what is drawn on the map before it starts. At most two sliders and two or three choices per kind: that is a rule (docs/DISASTER.md).
import { YIELD } from './nuke/burst.js'; import { rangeOf, bestHeight, heatRange, ignition } from './nuke/physics.js';
export const km = m => m < 950 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(m < 9950 ? 1 : 0) + ' km', pick = (T, v) => T.find(t => v < t[0])[1];
const kt = W => W < 1 ? Math.round(W * 1000) + ' tons' : W < 1000 ? (W < 10 ? +W.toFixed(1) : Math.round(W)) + ' kilotons' : +(W / 1000).toFixed(1) + ' megatons', two = v => { const m = Math.pow(10, Math.floor(Math.log10(v)) - 1); return Math.round(v / m) * m; };
export const EFW = [[29, 38], [38, 49], [49, 60], [60, 74], [74, 89], [89, 115]]; // m/s, enhanced Fujita scale
export const LEAD = { none: 0, short: 18, full: 55 };
/** ground motion in g by distance, only for the rings before the start; the simulation has its own, finer law */ export const shakeRange = (mag, g) => { const a = Math.pow(10, .5 * (mag - 6)) * .62, r = a / g; return Math.max(0, Math.min(40000, (r * 5200) - 1500)); };
const box = (d, o = {}) => ({ d, ...o });
export const KINDS = {
  nuke: { name: 'Nuke', go: 'Launch', hint: 'Tap the city to choose the target', def: { W: YIELD.def, air: 1 },
    sliders: [{ k: 'W', min: YIELD.min, max: YIELD.max, log: 1, round: two, fmt: kt, label: 'Energy', like: W => pick([[.3, 'Among the smallest ever built'], [2, 'Very small. Still a disaster for a downtown'], [6, 'A third of Hiroshima or less'], [12, 'A little less than Hiroshima'], [26, 'About the size of Hiroshima and Nagasaki'], [80, 'Several times Hiroshima'], [250, 'A common size in today’s arsenals'], [700, 'Dozens of times Hiroshima'], [2000, 'Built in the Cold War to erase cities'], [1e9, 'Among the largest ever deployed']], W) }],
    segs: [{ k: 'air', o: [[0, 'On the ground'], [1, 'In the air']] }], cmd: p => ({ W: p.W, hob: p.air ? 'air' : 0 }),
    rings(p) { const h = p.air ? bestHeight(p.W) : 0; return [['#ff5a36', 'Nothing left', rangeOf(20, p.W, h)], ['#ffb45e', 'Homes flattened', rangeOf(5, p.W, h)], ['#ffe7b0', 'Fires started', heatRange(ignition(p.W) * 1.6, p.W, h), 1], ['#f6ede4', 'Windows broken', rangeOf(1, p.W, h)]]; } },
  tsunami: { name: 'Tsunami', go: 'Send the wave', hint: 'Tap where it should hit the coast', def: { height: 15, waves: 3, wide: .5 },
    sliders: [{ k: 'height', min: 3, max: 60, log: 1, round: v => Math.round(v), fmt: v => v + ' m high', label: 'Height at the shore', like: v => pick([[6, 'Floods the waterfront'], [12, 'Rolls over houses, runs up the river'], [20, 'As high as a six-storey building'], [35, 'Runs deep into downtown'], [1e9, 'A wall. Few places are high enough']], v) }],
    segs: [{ k: 'waves', o: [[1, 'One wave'], [3, 'Three'], [5, 'Five']] }, { k: 'wide', o: [[0, 'Focused'], [.5, 'Broad'], [1, 'Whole coast']] }], cmd: p => ({ height: p.height, waves: p.waves, wide: p.wide }), coast: 1, rings: () => [] },
  tornado: { name: 'Tornado', go: 'Let it form', hint: 'Drag both ends of its path', def: { ef: 3, speed: 16, twins: 1 }, path: 1,
    sliders: [{ k: 'ef', min: 0, max: 5, round: v => Math.round(v), step: 1, fmt: v => 'EF' + v, label: 'Strength', like: v => `Winds of ${Math.round(EFW[v][0] * 3.6 / 10) * 10} to ${Math.round(EFW[v][1] * 3.6 / 10) * 10} km/h. ` + ['Branches and roof tiles', 'Peels roofs, tips trailers', 'Tears roofs off, throws cars', 'Takes whole floors off houses', 'Levels solid houses', 'Sweeps foundations clean'][v] }],
    segs: [{ k: 'speed', o: [[8, 'Lingers'], [16, 'Walks'], [28, 'Races']] }, { k: 'twins', o: [[1, 'One funnel'], [2, 'Two'], [3, 'Three']] }], cmd: p => ({ ef: p.ef, speed: p.speed, twins: p.twins }), wide: p => [40, 70, 130, 220, 340, 480][p.ef], rings: () => [] },
  quake: { name: 'Quake', go: 'Shake the city', hint: 'Tap the city to choose the epicenter', def: { mag: 7, freq: 1, dur: 35, after: 1 },
    sliders: [{ k: 'mag', min: 5, max: 9.5, round: v => Math.round(v * 10) / 10, fmt: v => 'Magnitude ' + v.toFixed(1), label: 'Magnitude', like: v => pick([[5.8, 'Cracks and fallen chimneys'], [6.6, 'Weak buildings fail'], [7.4, 'Whole streets come down'], [8.4, 'A great quake. Felt in every district'], [1e9, 'As strong as any ever measured']], v) }, { k: 'freq', min: .3, max: 5, log: 1, round: v => Math.round(v * 10) / 10, fmt: v => v < .7 ? 'Slow roll' : v < 2 ? 'Heavy shaking' : 'Fast rattle', label: 'Vibration', like: v => pick([[.7, 'Towers sway hardest, houses are spared'], [2, 'Blocks of five to fifteen floors suffer most'], [9, 'Low brick houses break, towers stand']], v) }],
    segs: [{ k: 'dur', o: [[15, 'Short'], [35, 'Long'], [80, 'Endless']] }, { k: 'after', o: [[1, 'Aftershocks'], [0, 'One shock']] }], cmd: p => ({ mag: p.mag, freq: p.freq, dur: p.dur, after: p.after }),
    rings: p => [['#ff5a36', 'Severe shaking', shakeRange(p.mag, .5)], ['#ffb45e', 'Strong shaking', shakeRange(p.mag, .25)], ['#f6ede4', 'Everyone feels it', shakeRange(p.mag, .08)]].filter(r => r[2] > 0) },
};
/** ready-made scenarios: places as shares of half the map; lead per item in LEAD keys */
export const SCENARIOS = [
  ['The ground gives way', 'A great quake, then the sea', [['quake', .1, 0, { mag: 8.6, freq: .6, dur: 80 }, 0], ['tsunami', 0, 0, { height: 26, waves: 3, wide: 1 }, 45]]],
  ['Storm season', 'Three tornadoes and a rising sea', [['tornado', -.4, -.35, { ef: 4, speed: 16, twins: 2 }, 0], ['tornado', .35, .1, { ef: 2, speed: 28, twins: 1 }, 25], ['tsunami', 0, 0, { height: 9, waves: 5, wide: 1 }, 30]]],
  ['Bad luck', 'A quake, a fire, and a fast tornado to spread it', [['quake', 0, .1, { mag: 7.2, freq: 3, dur: 35 }, 0], ['tornado', -.3, 0, { ef: 3, speed: 28, twins: 1 }, 40]]],
  ['The last day', 'Everything', [['quake', .1, 0, { mag: 8, freq: 1, dur: 35 }, 0], ['tsunami', 0, 0, { height: 35, waves: 3, wide: 1 }, 30], ['tornado', -.3, -.3, { ef: 5, speed: 16, twins: 3 }, 50], ['nuke', .1, .1, { W: 300, air: 1 }, 130]]],
];
/** what the readout says: stage key of the module -> title, text(item) */
const kmh = v => Math.round(v * 3.6 / 10) * 10 + ' km/h';
export const STAGES = {
  tornado: { gather: ['The sky turns green', 'Warm air rises into a storm that has begun to turn.'], wall: ['A wall cloud lowers', 'It rotates slowly. Hail falls.'], dust: ['Dust on the ground', 'The wind is already there, the funnel is not.'], touch: ['Touchdown', i => `Wind ${kmh(i.wind || 0)}.`], mature: ['On the ground', i => `Wind ${kmh(i.wind || 0)}, ${km(i.width || 0)} wide.`], multi: ['Several funnels in one', i => `Wind ${kmh(i.wind || 0)}, ${km(i.width || 0)} wide.`], rope: ['It ropes out', 'Thinner, bent, and still dangerous.'], calm: ['Calm', 'Paper and shingles fall out of the sky.'], over: ['It is over', ''] },
};
export const stageText = it => { const s = STAGES[it.kind]?.[it.stage]; if (!s) return null; const f = v => typeof v === 'function' ? v(it) : v; let t = f(s[1]); if (it.kind === 'tornado' && it.water && /touch|mature|multi/.test(it.stage)) return ['Waterspout', t]; return [f(s[0]), t]; };
/** run-up of the nuke by the name of the shot */
export const LAUNCH = { field: ['Launch order received', 'A missile base beyond the hills wakes up.'], door: ['The silo opens', 'A lid of a hundred tons, slowly.'], shaft: ['Ready to fire', 'The engine lights in the shaft.'], launch: ['Launch', 'It rises out of its own fire.'], chase: ['Climbing', 'The city is still an ordinary city.'], stage: ['Stage separation', 'Above the weather, out of sight.'], fall: ['Coming down', 'The warhead falls faster than its own sound.'], street: ['Any second', 'Hardly anyone looks up.'] };
