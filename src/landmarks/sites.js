// Key sites of defense mode (kinds and values: SITE in src/shared/defense.js). Pure: no THREE, no DOM, no random numbers, so worker and page agree.
// keySites(city) -> [{kind, name, x, z, y, r, b, lm}]   b = building index or -1; lm = indices into placeLandmarks(city) (landmark sites and bases; [] for buildings). Cached per city object: read-only.
import { STYLE } from '../shared/const.js'; import { placeLandmarks } from './place.js'; import { militaryBases } from './bases.js';
const MAX = 14, cache = new WeakMap(), HINTERLAND = 28;
// landmark kinds that can serve as a site, and the building styles that stand in where too few of them exist
const LAND = { power: ['power', 'coolers'], port: ['refinery', 'shipyard'], uplink: ['tvtower', 'dish', 'mast'], hospital: [] };
const HOUSE = { power: [STYLE.WAREHOUSE], port: [STYLE.WAREHOUSE], uplink: [STYLE.CIVIC], hospital: [STYLE.HOSPITAL] };
const TITLE = { power: ' Power Station', coolers: ' Cooling Towers', refinery: ' Refinery', shipyard: ' Shipyard', tvtower: ' Broadcast Tower', dish: ' Deep Space Array', mast: ' Relay Mast' }, STAND = { power: [' Power House', ' Substation'], port: [' Freight Depot', ' Goods Terminal'], uplink: [' Relay Station'], hospital: [' General Hospital', ' Infirmary', ' Medical Center'] };

export function keySites(city) { let o = cache.get(city); if (!o) cache.set(city, o = find(city)); return o; }

function find(city) {
  const B = city.buildings, L = placeLandmarks(city), out = [], names = new Set();
  const add = (kind, name, x, z, y, r, b, lm) => { let n = name, k = 2; while (names.has(n)) n = name + ' ' + k++; names.add(n); out.push({ kind, name: n, x, z, y, r, b, lm }); };
  const building = (kind, name, b) => add(kind, name, B.x[b], B.z[b], B.y[b], Math.hypot(B.nx[b], B.nz[b]) * 3.5, b, []);
  // district name of a place = that of the closest building in a named district
  const step = 1 + (B.count / 12000 | 0), area = (x, z) => { let m = 1e18, d = 0; for (let i = 0; i < B.count; i += step) { if (B.district[i] === HINTERLAND) continue; const a = B.x[i] - x, c = B.z[i] - z, q = a * a + c * c; if (q < m) { m = q; d = B.district[i]; } } return city.districts[d]; };
  // the first building of a set piece style is the real one
  for (const [kind, st, name] of [['capitol', STYLE.LM_CAPITOL, 'The Capitol'], ['spire', STYLE.LM_SPIRE, 'Zenith Spire'], ['station', STYLE.LM_STATION, 'Grand Union Station']]) { const b = B.style.indexOf(st); if (b >= 0) building(kind, name, b); }
  // permanent bases. The field camps of the Megacity are staging areas, not key sites: they carry no `w` there
  const bases = militaryBases(city), big = bases.some(b => b.w); for (const s of bases) { if (big && !s.w) continue; const lm = []; L.forEach((l, i) => { if (s.w ? l.base && Math.hypot(l.x - s.x, l.z - s.z) < s.r : l.x === s.x && l.z === s.z) lm.push(i); }); add('base', s.name, s.x, s.z, s.y, s.r, -1, lm); }
  // how far a candidate lies from everything chosen so far; beyond 2.2 km more distance is no gain
  const room = (x, z) => { let m = 2200; for (const s of out) m = Math.min(m, Math.hypot(s.x - x, s.z - z)); return m; };
  const pick = kind => {
    let best = null, bs = -1e9; L.forEach((l, i) => { const p = LAND[kind].indexOf(l.kind); if (p < 0 || out.some(s => s.lm.includes(i))) return; const q = room(l.x, l.z) - (kind === 'uplink' ? p * 5000 + Math.hypot(l.x, l.z) : 0); if (q > bs) { bs = q; best = i; } });
    if (best !== null) { const l = L[best]; add(kind, area(l.x, l.z) + TITLE[l.kind], l.x, l.z, l.y, l.r, -1, [best]); return; }
    let b = -1; const scan = (ok, bonus) => { for (let i = 0; i < B.count; i++) if (B.district[i] !== HINTERLAND && ok(i) && !out.some(s => s.b === i)) { const q = room(B.x[i], B.z[i]) + bonus(i) - Math.hypot(B.x[i], B.z[i]) * .15; if (q > bs) { bs = q; b = i; } } };
    const vol = i => Math.min(400, B.nx[i] * B.nz[i] * B.ny[i]); scan(i => HOUSE[kind].includes(B.style[i]) && B.nx[i] * B.nz[i] >= (kind === 'uplink' ? 6 : 20), vol);
    if (b < 0 && kind === 'hospital') scan(i => i > 5 && (B.style[i] === STYLE.CIVIC || B.style[i] === STYLE.BRUTALIST) && B.nx[i] * B.nz[i] >= 8 && B.ny[i] >= 3, i => vol(i) + (B.style[i] === STYLE.CIVIC ? 600 : 0)); // classic has no hospital style
    if (b >= 0) building(kind, city.districts[B.district[b]] + (STAND[kind].find(t => !names.has(city.districts[B.district[b]] + t)) || STAND[kind][0]), b); };
  // one of each, then second ones while the total stays readable on the map
  for (const k of ['uplink', 'port', 'power', 'hospital', 'power', 'hospital', 'port']) if (out.length < MAX) pick(k);
  return out;
}
