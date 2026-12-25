// A three-step tour of the camera controls, once per player, in a calm moment of the first battle. Progress is remembered per step, so "Try it" can interrupt it and it goes on later.
import { CONTROLS } from './camera.js';
const $ = s => document.querySelector(s), FIRST = 40, AGAIN = 9; // seconds of undisturbed battle before the first step, and before the next one after an interruption
const touch = () => matchMedia('(pointer:coarse)').matches;
export const STEPS = [
  { at: '#t-film', go: 'Try it', title: 'Film camera', text: 'A director finds the best shots of the battle for you. Move the camera yourself to take it back.' },
  { at: '#t-chase', go: 'Try it', title: 'Follow a unit', text: 'Ride along with a jet, a tank or a soldier. Press it again for the next one.' },
  { at: '#map', title: 'Go anywhere', text: () => (touch()
    ? CONTROLS.scheme === 'new' ? 'One finger turns the view, two fingers move it, pinch to zoom.' : 'Drag to move, pinch to zoom, use two fingers to turn and tilt.'
    : CONTROLS.scheme === 'new' ? 'Drag to turn, right-drag to move, scroll to zoom.' : 'Drag to move, scroll to zoom, right-drag to turn and tilt.') + ' Open the small map to jump across the city. Settings has a second control scheme.' }];
export class Coach {
  /** H: {step() -> steps already seen, save(n), blocked() -> true while something else needs the player} */
  constructor(H) { this.H = H; this.t = 0; this.need = FIRST; this.on = false; const e = this.e = document.createElement('div'); e.id = 'coach'; e.className = 'pane'; e.setAttribute('role', 'status'); e.innerHTML = '<b></b><p></p><div><button class="no">Skip</button><span></span><button class="yes"></button><button class="nx">Next</button></div>'; $('#ui').append(e);
    e.querySelector('.no').onclick = () => { this.H.save(STEPS.length); this.hide(); }; e.querySelector('.nx').onclick = () => this.next(); e.querySelector('.yes').onclick = () => { const s = STEPS[this.i]; this.H.save(this.i + 1); this.hide(); this.need = AGAIN; this.t = 0; $(s.at)?.click(); };
    this.timer = setInterval(() => this.tick(), 500); addEventListener('resize', () => this.on && this.place()); }
  target(i) { const e = $(STEPS[i].at), r = e?.getBoundingClientRect(); return r && r.width && getComputedStyle(e).visibility !== 'hidden' ? e : null; }
  tick() { const i = this.H.step(); if (i >= STEPS.length) { if (this.on) this.hide(); clearInterval(this.timer); return; } const b = this.H.blocked(); if (this.on) { if (b || !this.target(this.i)) { this.hide(); this.t = 0; this.need = AGAIN; } else this.place(); return; } if (b) { this.t = Math.max(0, this.t - .25); return; } if ((this.t += .5) >= this.need) this.show(i); }
  show(i) { while (i < STEPS.length && !this.target(i)) i++; if (i >= STEPS.length) return; this.i = i; this.on = true; const s = STEPS[i], e = this.e; e.querySelector('b').textContent = s.title; e.querySelector('p').textContent = typeof s.text === 'function' ? s.text() : s.text; e.querySelector('span').textContent = `${i + 1} of ${STEPS.length}`; const y = e.querySelector('.yes'); y.textContent = s.go || ''; y.hidden = !s.go; const last = i === STEPS.length - 1; e.querySelector('.nx').textContent = last ? 'Got it' : 'Next'; e.querySelector('.no').hidden = last; this.mark(this.target(i)); e.classList.add('on'); this.place(); }
  next() { this.H.save(this.i + 1); if (this.i + 1 < STEPS.length) this.show(this.i + 1); if (this.i + 1 > STEPS.length - 1 && this.H.step() >= STEPS.length) this.hide(); }
  mark(e) { this.m?.classList.remove('spot'); this.m = e; e?.classList.add('spot'); }
  hide() { this.on = false; this.mark(null); this.e.classList.remove('on'); }
  // beside its target, always fully on screen; --ax, --ay put the arrow on the side that faces the target
  place() { const t = this.target(this.i); if (!t) return; const r = t.getBoundingClientRect(), e = this.e, w = e.offsetWidth, h = e.offsetHeight, W = innerWidth, H = innerHeight, c = (v, a, b) => Math.max(a, Math.min(b, v)), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let x, y, side; if (r.left - w - 14 >= 8 && r.top > 90) { side = 'r'; x = r.left - w - 14; y = c(cy - h / 2, 8, H - h - 8); } else if (r.right + w + 14 <= W - 8 && r.top > 90) { side = 'l'; x = r.right + 14; y = c(cy - h / 2, 8, H - h - 8); } else if (r.top - h - 14 >= 8) { side = 'b'; x = c(cx - w / 2, 8, W - w - 8); y = r.top - h - 14; } else { side = 't'; x = c(cx - w / 2, 8, W - w - 8); y = r.bottom + 14; }
    e.dataset.side = side; e.style.left = Math.round(x) + 'px'; e.style.top = Math.round(y) + 'px'; e.style.setProperty('--ax', c(cx - x, 16, w - 16) + 'px'); e.style.setProperty('--ay', c(cy - y, 16, h - 16) + 'px'); }
}
