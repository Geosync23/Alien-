// node test/f_geo.mjs : triangle counts and build times of the heavy models
import { colossusGeo } from '../src/heavy/colossus.js'; import * as N from '../src/heavy/navy.js'; import * as A from '../src/heavy/air.js';
const M = { colossus: colossusGeo, carrier: N.carrierGeo, cruiser: l => N.warshipGeo('cruiser', l), destroyer: l => N.warshipGeo('destroyer', l), bomber: A.bomberGeo, mlrs: A.mlrsGeo, howitzer: A.howitzerGeo };
for (const k in M) for (let l = 0; l < 3; l++) { const t = performance.now(), g = M[k](l); let bad = 0; for (const v of g.attributes.position.array) if (!Number.isFinite(v)) bad++; console.log(k, l, g.userData.tris, 'tris', g.attributes.position.count, 'verts', (performance.now() - t).toFixed(0) + 'ms', bad ? 'NaN ' + bad : ''); }
