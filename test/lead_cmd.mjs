// Verifies events emitted by commands reach the same step's snapshot buffer, and auto retoggle resets the resupply timer.
import { World } from '../src/sim/world.js';
const w = new World({ seed: 7, units: .12 }); for (let i = 0; i < 5; i++) w.step(); const got = () => { const s = {}; for (let i = 0; i < w.events.n; i++) { const o = i * 12, t = w.events.data[o]; if ([8, 9, 15, 16].includes(t)) s[t === 16 ? 'callout' + w.events.data[o + 1] : t] = 1; } return Object.keys(s).join(); };
let bad = 0; for (const c of ['orbital', 'mothership', 'fighters', 'jets', 'armor', 'troops', 'helis', 'alienGround']) { w.command({ cmd: c }); w.step(); const g = got(); if (!g) bad++; console.log(c.padEnd(12), g || 'NOTHING'); }
w.director.t = 100; w.director.next = 105; w.command({ cmd: 'auto', on: true }); w.step(); console.log('retoggle t', w.director.t.toFixed(2), 'next', w.director.next); console.log(bad || w.director.next > 6 ? 'FAIL' : 'PASS');
