// The auto battle must wait while the player is still planning, then start
import { World } from '../src/sim/world.js'; const w = new World({ seed: 7, units: .12 }), run = s => { for (let i = 0; i < s * 20; i++) w.step(); return w.shipCtl.active(); };
w.command({ cmd: 'setup', on: true }); w.command({ cmd: 'auto', on: true }); const a = run(8); w.command({ cmd: 'setup', on: false }); const b = run(5); console.log('ships while planning', a, 'after begin', b, a === 0 && b === 1 ? 'PASS' : 'FAIL');
