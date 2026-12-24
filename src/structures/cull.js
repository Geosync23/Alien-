// Frustum tests on boxes and drawing runs of one buffer with raw GL calls, for meshes that hold many buildings (pages.js, caster.js). A run costs a few GL calls instead of a whole three.js draw.
let m4 = null; export const planes = new Float32Array(24);
// the six planes of a camera (perspective or orthographic), not normalised: enough for inside / outside
export function setPlanes(cam) { const M = (m4 ||= cam.projectionMatrix.clone()).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements; for (let i = 0; i < 6; i++) { const a = i >> 1, s = i & 1 ? -1 : 1; for (let k = 0; k < 4; k++) planes[i * 4 + k] = M[k * 4 + 3] + s * M[k * 4 + a]; } }
// box = D[o..o+5] = min, max. True when it is completely outside one plane
export function outside(D, o) { const P = planes; for (let i = 0; i < 24; i += 4) { const a = P[i], b = P[i + 1], c = P[i + 2]; if (a * D[a > 0 ? o + 3 : o] + b * D[b > 0 ? o + 4 : o + 1] + c * D[c > 0 ? o + 5 : o + 2] + P[i + 3] < 0) return true; } return false; }
// box around building b including awnings, spires and what hangs over (same margins as the sector boxes)
export function boxOf(R, b, q) { const B = R.B, r = Math.hypot(B.nx[b], B.nz[b]) * 3.5 + 16; q[0] = B.x[b] - r; q[1] = Math.min(B.y[b], R.by[b]) - 8; q[2] = B.z[b] - r; q[3] = B.x[b] + r; q[4] = Math.max(B.y[b], R.by[b]) + B.ny[b] * 7 + 30; q[5] = B.z[b] + r; return q; }
export const grow = (c, q) => { for (let k = 0; k < 3; k++) { if (q[k] < c[k]) c[k] = q[k]; if (q[k + 3] > c[k + 3]) c[k + 3] = q[k + 3]; } };
// Instanced runs: `run(first, instances, index offset, indices, no index buffer)` draws instances first.. of the mesh that three has just set up (its instance count is 0, so three itself draws nothing).
// lay = [[attribute name, components, float offset]], per vertex buffer; stride in bytes
export class Runs {
  constructor(mat, lay) { this.mat = mat; this.lay = lay; this.pr = null; }
  begin(r, mat = this.mat) { const gl = this.gl = r.getContext(), p = r.properties.get(mat).currentProgram; if (this.pr !== p) { this.pr = p; const A = p.getAttributes(); this.L = this.lay.filter(l => A[l[0]]).map(([n, k, o, st]) => { const loc = A[n].location; return { loc, k, o, st, b: null }; }); } for (const l of this.L) l.b = gl.getVertexAttrib(l.loc, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING); this.I = r.info.render; }
  run(from, n, first, count, plain) { const gl = this.gl; let b = null; for (const l of this.L) { if (l.b !== b) gl.bindBuffer(gl.ARRAY_BUFFER, b = l.b); gl.vertexAttribPointer(l.loc, l.k, gl.FLOAT, false, l.st, from * l.st + l.o); } if (plain) gl.drawArraysInstanced(gl.TRIANGLES, first, count, n); else gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, first * 2, n); this.I.calls++; this.I.triangles += count / 3 * n; }
}
