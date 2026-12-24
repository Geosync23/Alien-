// Generative score: D minor, 84 bpm. Layers enter with intensity: drone strings -> pulse -> drums -> tremolo tension -> brass hits. Only schedules a handful of notes per beat.
const BPM = 84, STEP = 60 / BPM / 4; const PROG = [[0, 7, 15], [0, 7, 14], [-4, 3, 12], [-2, 5, 14], [0, 7, 15], [3, 10, 15], [-7, 5, 8], [-5, 2, 11]]; // semitones from D
// the same bars without hope, and with it: the choice follows morale in the defense mode
const DARK = [[0, 1, 12], [0, 7, 13], [-4, 3, 8], [-4, 2, 8], [0, 6, 12], [-1, 6, 11], [-7, 1, 5], [-5, 1, 8]], BRIGHT = [[0, 7, 16], [5, 9, 12], [-5, 7, 14], [0, 7, 16], [-3, 4, 12], [5, 9, 17], [-5, 7, 11], [0, 7, 16]];
const st = n => Math.pow(2, n / 12);
export class Score {
  constructor(play) { this.play = play; this.level = 0; this.goal = 0; this.next = 0; this.step = 0; this.hold = 0; this.on = true; this.mood = 0; /* 0 neutral, 1 morale nearly gone, -1 victory */ }
  /** a big moment: brass hit now, then silence for `gap` seconds */
  hit(t, gap = 3) { this.play('braam', t, 1, 1); this.play('taiko', t, 1, .8); this.hold = t + gap; }
  silence(t, gap) { this.hold = Math.max(this.hold, t + gap); }
  tick(now) { if (!this.on) return; this.level += (this.goal - this.level) * (this.goal > this.level ? .05 : .015); if (this.next < now) { this.next = now + .08; } while (this.next < now + .35) { this._step(this.next, this.step); this.next += STEP; this.step++; } }
  _step(t, s) { const I = this.level, q = s % 16, bar = (s / 16) | 0, ch = (this.mood > .55 ? DARK : this.mood < 0 ? BRIGHT : PROG)[bar >> 1 & 7], P = this.play, quiet = t < this.hold;
    if (q === 0 && (bar & 1) === 0) { const v = .4 + I * .35; for (let i = 0; i < 3; i++) P('string', t, st(ch[i] - (i === 0 ? 12 : 0)), v * (i === 0 ? 1 : .55), (i - 1) * .5); if ((I > .62 || this.mood > .55) && !quiet) P('trem', t, st(ch[0] % 12), Math.max(I - .5, this.mood * .35) * .55, .3); }
    if (quiet) return; if (I > .3) { const k = Math.min(1, (I - .3) * 2.4), pat = I > .65 ? 0xFFFF : 0xB6DB; if (pat >> q & 1) P('pluck', t, st(ch[0] + (q % 8 === 6 && I > .5 ? 12 : 0)), k * (q % 4 === 0 ? .62 : .38), q & 1 ? .25 : -.25); }
    if (I > .45) { const k = Math.min(1, (I - .45) * 2.2); if (q === 0 || q === 6 || q === 11 && bar & 1) P('taiko', t, q ? 1.12 : .94, k * (q ? .6 : .95)); if (I > .6 && (q === 3 || q === 8 || q === 14 || q === 15)) P('taiko', t, 1.5, k * .4, q & 1 ? .4 : -.4); if (I > .5 && q % 2 === 0) P('tick', t, q % 4 ? 1.1 : .9, k * .2 * (q % 4 ? .6 : 1), .3); }
    if (I > .78 && q === 0 && bar % 8 === 0) P('braam', t, st(ch[0] % 12 > 3 ? 0 : ch[0]), .55); }
}
