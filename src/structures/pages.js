import { setPlanes, outside, boxOf, grow } from './cull.js';
// Quad memory. Static pages hold one map sector each (exact size); dynamic pages are pooled, take any building near them and reuse freed space.
// Every GPU upload goes through a FIFO of small operations with a byte cap per frame:
//   WRITE new quads (hidden: their generation bit does not match yet) -> FLIP the building's generation in uDyn -> ZERO and free the old quads.
// So the old mesh stays up until the new one is completely on the GPU, and the swap is one texel.
export const QB = 64; // bytes per quad (4 vertices of 16 bytes)
const WRITE = 0, FLIP = 1, ZERO = 2, SLICE = 1024;
// Chunks: a static page knows the box of every few hundred quads (buildings are stored in Z-order, so these boxes are compact). In every pass, colour and shadow, only the runs of chunks inside that
// camera's frustum are drawn: the first run as the mesh's draw range, the others right after it with the same GL state (one multi-draw where the browser has it).
const CHQ = 320, RUNS = 24, rs = new Int32Array(RUNS), rc = new Int32Array(RUNS); let rn = 0, md; // runs of the draw in progress

export class Page {
  constructor(R, cap, sphere) {
    const T = R.THREE; this.cap = cap; this.free = [[0, cap]]; this.used = 0; this.hi = 0; this.dead = false; this.fresh = true; this.sphere = sphere; this.warm = false; this.near = null;
    this.ch = null; this.p = new Int16Array(cap * 16); this.a = new Uint8Array(cap * 32); this.pb = new T.InterleavedBuffer(this.p, 4); this.ab = new T.InterleavedBuffer(this.a, 8);
    for (const b of [this.pb, this.ab]) { b.setUsage(T.DynamicDrawUsage); b.onUpload(() => { this.fresh = false; b.updateRanges.length = 0; }); }
    const g = this.geo = new T.BufferGeometry(); g.setAttribute('aP', new T.InterleavedBufferAttribute(this.pb, 4, 0)); g.setAttribute('aN', new T.InterleavedBufferAttribute(this.ab, 4, 0)); g.setAttribute('aD', new T.InterleavedBufferAttribute(this.ab, 4, 4)); g.setIndex(cap < 16384 ? R.index16 : R.index); g.setDrawRange(0, 0); g.boundingSphere = sphere;
    const m = this.mesh = new T.Mesh(g, R.mat); m.matrixAutoUpdate = false; m.visible = false; R.group.add(m);
    // a page that is off screen still has to receive its uploads: it is submitted with an empty draw range
    m.onBeforeRender = (r, s, cam) => { if (this.ch) { this.runs(cam); if (rn) g.setDrawRange(rs[0] * 6, rc[0] * 6); else g.setDrawRange(0, 0); return; } if (!this.warm) return; R.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); g.drawRange.count = R.fr.setFromProjectionMatrix(R.pv).intersectsSphere(sphere) ? this.hi * 6 : 0; };
    m.onAfterRender = r => { if (!this.ch) return; if (rn > 1) { const gl = r.getContext(), I = r.info.render, T = g.index.array.BYTES_PER_ELEMENT, ty = T === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT; if (md === undefined) md = gl.getExtension('WEBGL_multi_draw') || null; for (let i = 1; i < rn; i++) { I.triangles += rc[i] * 2; rs[i] *= 6 * T; rc[i] *= 6; } if (md) md.multiDrawElementsWEBGL(gl.TRIANGLES, rc, 1, ty, rs, 1, rn - 1); else for (let i = 1; i < rn; i++) gl.drawElements(gl.TRIANGLES, rc[i], ty, rs[i]); } rn = 0; g.setDrawRange(0, this.hi * 6); };
  }
  // boxes from the page's building list [b, first quad, quads]; also gives the page its own bounding sphere
  chunks(R) { const L = this.list, C = [], N = () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], A = N(), q = N(); let c = null; for (let i = 0; i < L.length; i += 3) { boxOf(R, L[i], q); if (!c || c[7] >= CHQ) C.push(c = [...N(), L[i + 1], 0]); c[7] = L[i + 1] + L[i + 2] - c[6]; grow(c, q); grow(A, q); }
    if (!C.length) return; const sp = this.sphere = this.geo.boundingSphere = new R.THREE.Sphere(); sp.center.set((A[0] + A[3]) / 2, (A[1] + A[4]) / 2, (A[2] + A[5]) / 2); sp.radius = Math.hypot(A[3] - A[0], A[4] - A[1], A[5] - A[2]) / 2; this.ch = Float32Array.from(C.flat()); }
  runs(cam) { setPlanes(cam); const D = this.ch; rn = 0; let end = -1; for (let o = 0; o < D.length; o += 8) { if (outside(D, o)) continue; const s = D[o + 6], n = D[o + 7]; if (rn && (s - end < 96 || rn === RUNS)) rc[rn - 1] = s + n - rs[rn - 1]; else { rs[rn] = s; rc[rn++] = n; } end = s + n; } }
  fit(n) { for (const f of this.free) if (f[1] >= n) return true; return false; }
  alloc(n) { const f = this.free; for (let i = 0; i < f.length; i++) if (f[i][1] >= n) { const s = f[i][0]; f[i][0] += n; f[i][1] -= n; if (!f[i][1]) f.splice(i, 1); this.used += n; if (s + n > this.hi) this.setHi(s + n); return s; } return -1; }
  setHi(h) { this.hi = h; this.geo.setDrawRange(0, h * 6); }
  release(s, n) { this.used -= n; const f = this.free; let i = 0; while (i < f.length && f[i][0] < s) i++; f.splice(i, 0, [s, n]); if (i + 1 < f.length && f[i][0] + f[i][1] === f[i + 1][0]) { f[i][1] += f[i + 1][1]; f.splice(i + 1, 1); } if (i > 0 && f[i - 1][0] + f[i - 1][1] === f[i][0]) { f[i - 1][1] += f[i][1]; f.splice(i, 1); i--; } if (f[i][0] + f[i][1] >= this.hi) this.setHi(f[i][0]); }
  push(s, n, both) { this.pb.addUpdateRange(s * 16, n * 16); this.pb.needsUpdate = true; if (both) { this.ab.addUpdateRange(s * 32, n * 32); this.ab.needsUpdate = true; } this.warm = true; }
  dispose() { this.dead = true; this.mesh.removeFromParent(); this.geo.setIndex(null); this.geo.dispose(); }
}
export class Pool { // dynamic pages
  constructor(R, pageQuads, maxBytes, frameBytes) { this.R = R; this.PQ = pageQuads; this.max = maxBytes; this.frameBytes = frameBytes; this.pages = []; this.bytes = 0; this.ops = []; this.head = 0; this.backlog = 0; this.over = 0; this.sent = 0; }
  capacity() { return Math.max(1, Math.floor((this.max - this.bytes) / QB / this.PQ) + this.pages.length) * this.PQ; }
  pressure() { let u = 0; for (const p of this.pages) u += p.used; return u / this.capacity(); }
  grow(force) { const n = this.PQ * QB; if (this.bytes + n > this.max) { if (!force) return null; this.over++; } const S = new this.R.THREE.Sphere(); S.radius = -1; const p = new Page(this.R, this.PQ, S); this.pages.push(p); this.bytes += n; return p; }
  // best page for a mesh of n quads around (x,z): near ones first, so that culling keeps working
  pick(n, x, z) { let best = null, bd = 1e9; for (const p of this.pages) { if (p.cap - p.used < n || !p.fit(n)) continue; const S = p.sphere, d = p.used ? Math.hypot(S.center.x - x, S.center.z - z) : 700; if (d < bd) { bd = d; best = p; } } return best && (bd < 900 || this.bytes + this.PQ * QB > this.max) ? best : null; }
  // all or nothing; out receives [page, start, count] triples
  store(W, x, y, z, r, out, force) {
    const o0 = out.length; let from = 0; while (from < W.n) { let n = Math.min(W.n - from, this.PQ), pg = this.pick(n, x, z); if (!pg) pg = this.grow(false); if (!pg && n > 512) { n = 512; pg = this.pick(n, x, z); } if (!pg && force) { n = Math.min(W.n - from, this.PQ); pg = this.grow(true); }
      if (!pg) { for (let i = o0; i < out.length; i += 3) out[i].release(out[i + 1], out[i + 2]); out.length = o0; return false; }
      const S = pg.sphere, C = S.center; if (!pg.used || S.radius < 0) { C.set(x, y, z); S.radius = r; } else { const d = Math.hypot(C.x - x, C.y - y, C.z - z); if (d + S.radius <= r) { C.set(x, y, z); S.radius = r; } else if (d + r > S.radius) { const nr = (d + r + S.radius) / 2, k = (nr - S.radius) / d; C.x += (x - C.x) * k; C.y += (y - C.y) * k; C.z += (z - C.z) * k; S.radius = nr; } }
      out.push(pg, pg.alloc(n), n); from += n; }
    from = 0; for (let i = o0; i < out.length; i += 3) { const pg = out[i], s = out[i + 1], n = out[i + 2]; pg.p.set(W.p.subarray(from * 16, (from + n) * 16), s * 16); pg.a.set(W.a.subarray(from * 32, (from + n) * 32), s * 32); from += n; this.ops.push(WRITE, pg, s, n); this.backlog += n * QB; } return true; }
  // keep a few empty pages on the GPU, so that the first hits of a battle do not have to allocate one mid-frame
  spare(n) { let k = 0; for (const p of this.pages) if (!p.used) k++; while (k++ < n) { const p = this.grow(false); if (!p) return; this.ops.push(WRITE, p, 0, 0); } }
  flip(fn) { this.ops.push(FLIP, fn, 0, 0); }
  zero(list) { for (let i = 0; i < list.length; i += 3) { this.ops.push(ZERO, list[i], list[i + 1], list[i + 2]); this.backlog += list[i + 2] * QB / 2; } list.length = 0; }
  // queue at most frameBytes of uploads for this frame
  run(deadline) {
    const O = this.ops; let left = this.frameBytes; while (this.head < O.length && left > 0) { const h = this.head, t = O[h], pg = O[h + 1];
      if (t === FLIP) { pg(); this.head += 4; }
      else { const s = O[h + 2], w = t === WRITE ? QB : QB / 2, n = Math.min(O[h + 3], SLICE);
        if (!pg.dead) { if (t === ZERO) pg.p.fill(0, s * 16, (s + n) * 16);
          if (pg.fresh) { if (!pg.warm) left -= pg.cap * QB; pg.warm = true; pg.pb.needsUpdate = pg.ab.needsUpdate = true; } else { pg.push(s, n, t === WRITE); left -= n * w; } // the first upload always sends the whole page
          if (t === ZERO) pg.release(s, n); }
        this.backlog -= n * w; if (n === O[h + 3]) this.head += 4; else { O[h + 2] += n; O[h + 3] -= n; } }
      if (performance.now() > deadline) break; }
    if (this.head === O.length) { O.length = this.head = 0; this.backlog = 0; } else if (this.head > 8192) { O.splice(0, this.head); this.head = 0; } this.sent = this.frameBytes - left; }
}
