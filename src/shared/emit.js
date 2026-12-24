import { EV_STRIDE, EV_MAX } from './const.js';
export class EventBuffer { constructor() { this.data = new Float32Array(EV_MAX * EV_STRIDE); this.n = 0; this.dropped = 0; }
  emit(type, x = 0, y = 0, z = 0, a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, delay = 0) { if (this.n >= EV_MAX) { this.dropped++; return; } const o = this.n++ * EV_STRIDE, D = this.data;
    D[o] = type; D[o + 1] = x; D[o + 2] = y; D[o + 3] = z; D[o + 4] = a; D[o + 5] = b; D[o + 6] = c; D[o + 7] = d; D[o + 8] = e; D[o + 9] = f; D[o + 10] = g; D[o + 11] = delay; }
  reset() { this.n = 0; } }
