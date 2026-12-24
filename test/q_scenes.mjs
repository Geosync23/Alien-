// The fixed scenes of the optimisation round. One page runs a whole set in order; t = simulation time of the picture.
import { CAM } from './q_lib.mjs'; const cmd = c => `G.sim.command(${JSON.stringify(c)})`;
const views = t => [{ name: 'street', t, cam: CAM.busy(26, .16) }, { name: 'battle', t, cam: CAM.busy(260, .42) }, { name: 'wide2500', t, cam: CAM.busy(2500, .55) }, { name: 'wide6000', t, cam: CAM.busy(6000, .7) }];
export const SETS = {
  mega: { q: 'map=mega&usebin&cmd=auto', scenes: views(75) },
  metro: { q: 'map=metro&usebin&cmd=auto', scenes: views(75) },
  late: { q: 'map=metro&usebin&cmd=auto', scenes: [{ name: 'beam', t: 60, cmd: cmd({ cmd: 'laser' }), cam: CAM.ship(1500, .4) }, { name: 'late-mid', t: 190, cam: CAM.busy(420, .3) }, { name: 'late-street', t: 190, cam: CAM.busy(26, .12) }, { name: 'late-wide', t: 190, cam: CAM.busy(2500, .5) }] },
  nuke: { q: 'map=metro&usebin&x=500&z=-300', scenes: [{ name: 'nuke5', t: 5.6, cmd: `G.sim.command({cmd:'troops',x:500,z:-300});G.sim.command({cmd:'nuke',x:500,z:-300})`, cam: CAM.set({ x: 500, z: -300, y: 40, dist: 2600, pitch: .42, yaw: .78 }) }, { name: 'nuke9', t: 9, cam: CAM.set({ x: 500, z: -300, y: 40, dist: 1200, pitch: .3, yaw: .78 }) }] },
  defense: { q: 'map=metro&usebin', scenes: [{ name: 'defense', t: 150, cmd: `G.sim.command({cmd:'defense',difficulty:'normal'});G.sim.command({cmd:'setup',on:false})`, cam: CAM.busy(260, .42) }, { name: 'defense-wide', t: 150, cam: CAM.busy(1500, .5) }] } };
