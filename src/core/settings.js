/* The settings screen: one dialog over the menu or the battle, plus the single "running slowly" offer. ui.js creates it and passes what it needs as H:
   {h: handlers from main.js, T, ico, MAPS, mem, keep(o), say(t, big), track(), mapOn(v), bare(), leave(fn), mode(): {mode, difficulty} | null, modes: names, closeMenus()}
   Anything that needs a reload (preset, army, map) is collected in `draft` and applied once. The rest acts at once. */
import { CONTROLS } from './camera.js';
import { QUALITY, PRESETS_ORDER, ARMY } from '../render/env.js'; import { scaledCaps, TEAM } from '../shared/const.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], body = document.body;
export const PRESET_TEXT = {
  min: ['Lowest', 'Softest picture, simplest shadows and models'], vlow: ['Very low', 'A little sharper, with detail a little further out'], low: ['Low', 'A clear picture with simple light and shadows'],
  med: ['Medium', 'Crisp, with finer shadows and more particles'], high: ['High', 'Smooth edges, full street detail, thicker smoke'], ultra: ['Ultra', 'Sharpest of all, for strong graphics cards'] };
const ARMY_TEXT = { small: 'Small', standard: 'Standard', large: 'Large', huge: 'Huge', extreme: 'Extreme' }, SIZES = Object.keys(ARMY).sort((a, b) => ARMY[a] - ARMY[b]);
const LIGHT = [['golden hour', 'Golden hour'], ['night', 'Night'], ['overcast noon', 'Overcast']], SPEEDS = [[.25, 'Slow'], [1, 'Normal'], [2, 'Double']];
const TABS = [['gfx', 'Graphics'], ['snd', 'Sound'], ['game', 'Game'], ['perf', 'Performance']];
/** soldiers, vehicles and aircraft of both sides together, without civilians and missiles */
export const armyTotal = k => { const c = scaledCaps(k); let n = 0; for (let i = 0; i < c.length; i++) if (TEAM[i] === 0 || TEAM[i] === 1) n += c[i]; return n; };
const about = n => (Math.round(n / 1000) * 1000).toLocaleString('en-US'), sizeOf = u => SIZES.reduce((a, b) => Math.abs(ARMY[b] - u) < Math.abs(ARMY[a] - u) ? b : a), units = d => ARMY[d.army] || QUALITY[d.q].units;
/** a first guess from what the browser tells; ui memory lowers it once a battle has really run slowly */
/** how the camera is moved in the chosen scheme, for the settings page */
export function controlsText(c = CONTROLS.scheme) {
  const t = matchMedia('(pointer:coarse)').matches, end = t ? ' Double-tap to dive in. Tap the city to call a strike there.' : ' WASD and QE fly the camera. Click the city to call a strike there.';
  if (t) return (c === 'new' ? 'One finger turns and tilts the view. Two fingers together move across the city, and pinching zooms.' : 'One finger moves across the city. Two fingers pinch to zoom, twist to turn, and slide up or down together to tilt.') + end;
  return (c === 'new' ? 'Drag to turn and tilt, right-drag to move across the city, scroll to zoom to the pointer.' : 'Drag to move across the city, right-drag to turn and tilt, scroll to zoom to the pointer.') + end;
}
export function recommended(mem = {}) { const phone = matchMedia('(pointer:coarse)').matches, gb = navigator.deviceMemory || 8, cores = navigator.deviceMemory ? navigator.hardwareConcurrency || 8 : 8; /* Safari rounds the cores and hides the memory: no guess there */ let i = PRESETS_ORDER.indexOf(phone ? 'med' : 'high'); if (cores <= 4 || gb <= 3) i--; if (cores <= 2 || gb <= 2) i--; const m = PRESETS_ORDER.indexOf(mem.best); return PRESETS_ORDER[Math.max(0, m >= 0 ? Math.min(i, m) : i)]; }

export class Settings {
  constructor(H) {
    this.H = H; const h = H.h; this.on = false; this.tab = 'gfx'; this.paused = false; this.held = false; this.sound = false; this.speed = 1; this.lit = Math.min(2, +(new URLSearchParams(location.search).get('light') || 0) | 0); this.line = ''; this.battle = null; this.live = 0; this.slow = 0;
    this.cur = { q: h.quality, army: ARMY[h.army] ? h.army : '', map: h.map }; this.draft = { ...this.cur };
    const el = this.el = $('#set'), sw = (id, t, s) => `<button class="row" id="${id}" role="switch"><span>${t}${s ? `<small>${s}</small>` : ''}</span><i class="tg"></i></button>`, seg = (k, l, t) => `<div class="seg" role="radiogroup" aria-label="${t}">${l.map(([v, n]) => `<button role="radio" data-${k}="${v}">${n}</button>`).join('')}</div>`, vol = (id, t) => `<label class="row vol"><span>${t}</span><input type="range" min="0" max="100" step="5" id="${id}" aria-label="${t}"><b></b></label>`;
    const bars = n => `<svg viewBox="0 0 24 20" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map(i => `<rect x="${i * 4}" y="${15 - i * 3}" width="2.600" height="${5 + i * 3}" rx=".8" fill="currentColor" opacity="${i <= n ? 1 : .25}"/>`).join('')}</svg>`;
    const touch = matchMedia('(pointer:coarse)').matches;
    el.innerHTML = `<div class="sheet"><header><h2>Settings</h2><button id="s-close">Done</button></header><nav role="tablist">${TABS.map(([k, t]) => `<button role="tab" data-tab="${k}" aria-controls="s-${k}">${t}</button>`).join('')}</nav><div class="scroll">
<section id="s-gfx" role="tabpanel"><h3>Picture</h3><div class="pre" role="radiogroup" aria-label="Graphics">${PRESETS_ORDER.map((q, i) => `<button role="radio" data-q="${q}">${bars(i)}<span>${PRESET_TEXT[q][0]}<em></em><small>${PRESET_TEXT[q][1]}</small></span></button>`).join('')}</div><p class="note">Lowest runs fastest, Ultra looks best. Every level shows the same buildings and the same effects, drawn more or less finely.</p>
<h3>Army size</h3><p class="note">More units on both sides, and more work for the processor.</p><div class="arm" role="radiogroup" aria-label="Army size"><button role="radio" data-army="">Automatic<small></small></button>${SIZES.map(k => `<button role="radio" data-army="${k}">${ARMY_TEXT[k]}<small>${about(armyTotal(ARMY[k]))}</small></button>`).join('')}</div><p class="note">Numbers are the most soldiers, vehicles and aircraft that can fight at once.</p></section>
<section id="s-snd" role="tabpanel">${sw('s-snd1', 'Sound')}${vol('s-sfx', 'Effects')}${h.music ? sw('s-mus', 'Music') + vol('s-vol', 'Music volume') : ''}</section>
<section id="s-game" role="tabpanel"><div class="ing"><h3>Battle speed</h3>${seg('speed', SPEEDS, 'Battle speed')}<div class="two"><button class="act" id="s-iso">City overview</button><button class="act" id="s-bare">Hide interface</button></div></div>
<h3>Light</h3>${seg('light', LIGHT.map((l, i) => [i, l[1]]), 'Light')}<h3>Interface</h3>${sw('s-auto', 'Follow new ground forces', 'The camera rides along when they set out')}${sw('s-map', 'Small map')}
<div class="city"><h3>City</h3><div class="seg" role="radiogroup" aria-label="City">${H.MAPS.map(([m, t, d]) => `<button role="radio" data-m="${m}">${t}<small>${d}</small></button>`).join('')}</div></div>
<div class="ing"><h3>This battle</h3><div class="two"><button class="act" id="s-new"></button><button class="act" id="s-menu"></button></div></div>
<h3>Controls</h3>${seg('ctl', [['classic', 'Classic'], ['new', 'New']], 'Controls')}<p class="note" id="s-ctl"></p></section>
<section id="s-perf" role="tabpanel"><div class="num"></div><p class="ver"></p><h3>Adjusted automatically</h3><p class="adj"></p><h3>For the developers</h3><p class="note">Copies the exact measurements of this device, ready to paste into a message.</p><button class="act" id="s-copy">Copy details</button><details><summary>Show the details</summary><textarea id="fps" readonly rows="7" spellcheck="false" aria-label="Technical details"></textarea></details></section></div>
<footer><p></p><div><button class="act" id="s-later"></button><button class="act main" id="s-apply"></button></div></footer></div>`;
    el.addEventListener('click', e => this._click(e)); for (const [id, k] of [['s-sfx', 'sfx'], ['s-vol', 'mus']]) { const r = $('#' + id); if (!r) continue; r.oninput = () => { H.keep({ [k]: r.value / 100 }); this.mix(); this._draw(); }; if (k === 'sfx') r.onchange = () => dispatchEvent(new CustomEvent('skyfall-cue', { detail: 'ready' })); }
    // while the screen is up nothing below it may react: not the commands, not the camera keys
    addEventListener('keydown', e => { if (!this.on) return; e.stopImmediatePropagation(); if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Escape' || e.code === 'Comma') { e.preventDefault(); this.close(); } else if (e.code === 'KeyM') this.toggleSound(); else if (e.code === 'Tab') this._trap(e); else if (/^Arrow/.test(e.code) && e.target.getAttribute?.('role') === 'radio') { const L = $$('[role=radio]', e.target.parentElement), n = L[L.indexOf(e.target) + (/Down|Right/.test(e.code) ? 1 : -1)]; if (n) { e.preventDefault(); n.focus(); } } }, { capture: true });
  }
  get dirty() { return ['q', 'army', 'map'].some(k => this.draft[k] !== this.cur[k]); }
  get _playing() { const c = body.classList; return !['intro', 'setup', 'over', 'briefing'].some(k => c.contains(k)); }
  _trap(e) { const L = $$('button,input,summary,textarea', this.el).filter(b => b.offsetWidth), a = L[0], z = L[L.length - 1], f = document.activeElement; if (e.shiftKey ? f === a || f === this.el : f === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); } }
  toggle(v = !this.on) { v ? this.open() : this.close(); }
  open(tab) {
    if (this.on) return; const H = this.H, menu = body.classList.contains('intro'); if (body.classList.contains('over') || body.classList.contains('briefing')) return; H.closeMenus(); this._tip(false); this.on = true; this.menu = menu; const G = window.G;
    if (!menu && G?.perf?.n > 20) this.battle = { ...G.perf.stats(600), line: this.line, low: this._low(), sc: G.E.dprScale ?? 1 }; // before the pause makes everything look fast
    this.held = this._playing && !this.paused; if (this.held) H.h.pause();
    this.draft = { ...this.cur, ...(H.mem.next || {}) }; this.sure = null; this.el.classList.add('on'); body.classList.add('opts'); for (const s of ['#ui', '#open']) $(s).inert = true;
    this.el.classList.toggle('menu', menu); this.el.classList.toggle('nocity', menu || body.classList.contains('defend')); $('#s-close').textContent = menu ? 'Done' : this.held ? 'Resume battle' : 'Back'; this.show(tab || (menu ? 'gfx' : 'game')); this.el.tabIndex = -1; this.el.focus({ preventScroll: true });
  }
  close() { if (!this.on) return; this.on = false; this.el.classList.remove('on'); body.classList.remove('opts'); for (const s of ['#ui', '#open']) $(s).inert = false; document.activeElement?.blur?.(); if (this.held && this.paused) this.H.h.pause(); this.held = false; if (!this.menu) { window.G?.perf?.reset(); this.live = Math.min(this.live, 5); } }
  show(tab) { this.tab = tab; for (const b of $$('[data-tab]', this.el)) b.setAttribute('aria-selected', b.dataset.tab === tab); for (const s of $$('section', this.el)) s.classList.toggle('on', s.id === 's-' + tab); $('.scroll', this.el).scrollTop = 0; this._draw(); }
  /** volumes and mutes for audio.js. Also sent once when everything is loaded */
  mix(first) { const m = this.H.mem; dispatchEvent(new CustomEvent('skyfall-mix', { detail: { sfx: m.sfx ?? 1, mus: m.mus ?? 1, ...(first ? { music: m.music !== false, mute: m.sound === false } : {}) } })); }
  ready() { const m = this.H.mem; this.mix(true); if (m.light && !new URLSearchParams(location.search).has('light')) this.light(m.light); }
  light(i) { for (let k = 0; k < 3 && this.lit !== i; k++) { const n = this.H.h.light(); this.lit = Math.max(0, LIGHT.findIndex(l => l[0] === n)); } }
  toggleSound() { this.H.h.sound(); this.H.keep({ sound: this.sound }); this._draw(); }
  // state that main.js reports through the ui object
  setPaused(p) { this.paused = p; } setSpeed(s) { this.speed = s; this._draw(); } setSound(v) { this.sound = v; this._draw(); }

  _click(e) {
    const H = this.H, h = H.h, d = this.draft, b = e.target.closest('button'); if (!b) { if (e.target === this.el) this.close(); return; } const s = b.dataset, id = b.id; if (this.sure && this.sure !== id) this.sure = null;
    if (s.tab) return this.show(s.tab); if (s.ctl) { CONTROLS.scheme = s.ctl; H.keep({ ctl: s.ctl }); this._draw(); return; } if (s.q) d.q = s.q; else if ('army' in s) d.army = s.army; else if (s.m) d.map = s.m; else if (s.light) { this.light(+s.light); H.keep({ light: this.lit }); } else if (s.speed) { for (let k = 0; k < 3 && this.speed !== +s.speed; k++) h.speed(); }
    else if (id === 's-close') return this.close(); else if (id === 's-snd1') return this.toggleSound(); else if (id === 's-mus') H.keep({ music: !!h.music() });
    else if (id === 's-iso') { this.close(); return h.iso(); } else if (id === 's-bare') { this.close(); return H.bare(); } else if (id === 's-auto') { const t = H.track(); if (t) { t.auto = !t.auto; H.keep({ follow: t.auto }); } } else if (id === 's-map') H.mapOn(H.mem.map === false);
    else if (id === 's-new' || id === 's-menu') { if (this.sure !== id && this._playing) this.sure = id; else return id === 's-menu' ? H.leave(() => h.menu ? h.menu() : location.reload()) : H.leave(() => { const m = H.mode(); if (m) h.launch?.({ map: h.map, ...m, fresh: true }); h.restart(); }); }
    else if (id === 's-copy') return this._copy(); else if (id === 's-apply') return this.commit(d); else if (id === 's-later') { const n = H.mem.next; if (this._waiting(n)) { H.keep({ next: null }); this.draft = { ...this.cur }; } else { H.keep({ next: this._diff(d) }); this.close(); H.say('Saved for after this battle', true); return; } }
    if ((s.q || 'army' in s || s.m) && H.mem.next && !this.dirty) H.keep({ next: null }); this._draw();
  }
  _diff(d) { const o = {}; for (const k of ['q', 'army', 'map']) if (d[k] !== this.cur[k]) o[k] = d[k]; return o; }
  _waiting(n) { return !!n && JSON.stringify(this._diff({ ...this.cur, ...n })) === JSON.stringify(this._diff(this.draft)); }
  /** save and reload. A running battle starts again in the same mode; from the menu the reload ends at the menu */
  commit(d) { const { h, keep, mode } = this.H, m = mode(); keep({ next: null }); try { const q = new URLSearchParams(location.search); for (const k of ['map', 'quality', 'army']) q.delete(k); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '') + location.hash); } catch { } const all = { ...this.cur, ...d }; if (m && !body.classList.contains('intro')) h.launch?.({ map: all.map, ...m, fresh: true }); h.apply({ q: all.q, army: all.army, map: all.map }); }

  _draw() { { const c = CONTROLS.scheme, n = $('#s-ctl'); for (const b of $$('[data-ctl]', this.el)) b.setAttribute('aria-checked', b.dataset.ctl === c); if (n) n.textContent = controlsText(c); }
    if (!this.on) return; const H = this.H, d = this.draft, m = H.mem, el = this.el, on = (s, f) => { for (const b of $$(s, el)) b.setAttribute('aria-checked', !!f(b)); }, best = recommended(m);
    on('[data-q]', b => b.dataset.q === d.q); on('[data-army]', b => b.dataset.army === d.army); on('[data-m]', b => b.dataset.m === d.map); on('[data-light]', b => +b.dataset.light === this.lit); on('[data-speed]', b => +b.dataset.speed === this.speed); on('#s-snd1', () => this.sound || !H.started?.() && m.sound !== false); on('#s-mus', () => m.music !== false); on('#s-auto', () => m.follow); on('#s-map', () => m.map !== false);
    for (const b of $$('[data-q]', el)) $('em', b).textContent = [b.dataset.q === best && 'Recommended', b.dataset.q === this.cur.q && d.q !== this.cur.q && 'in use'].filter(Boolean).join(', ').replace(/^i/, 'I'); $('[data-army=""] small', el).textContent = `Now ${ARMY_TEXT[sizeOf(QUALITY[d.q].units)].toLowerCase()}`;
    for (const [i, k] of [['#s-sfx', 'sfx'], ['#s-vol', 'mus']]) { const r = $(i, el); if (!r) continue; const v = Math.round((m[k] ?? 1) * 100); if (+r.value !== v) r.value = v; r.style.setProperty('--v', v + '%'); r.nextElementSibling.textContent = v; } el.classList.toggle('mute', $('#s-snd1').getAttribute('aria-checked') !== 'true'); $('#s-vol')?.closest('.row').classList.toggle('off', m.music === false);
    $('#s-new').textContent = this.sure === 's-new' ? 'Tap again to restart' : H.h.map === 'classic' ? 'Restart with a new city' : 'Restart'; $('#s-menu').textContent = this.sure === 's-menu' ? 'Tap again to leave' : 'Back to the menu'; for (const i of ['s-new', 's-menu']) $('#' + i).classList.toggle('sure', this.sure === i);
    const D = this.dirty, w = this._waiting(m.next), setup = body.classList.contains('setup'); el.classList.toggle('dirty', D); if (D) { $('footer p', el).textContent = `${this.name(this._diff(d))}. ` + (this.menu ? 'The city loads again, then you are back at the menu.' : w ? 'Waiting for the end of this battle.' : setup ? 'Applying now loads the city again. What you placed is lost.' : 'Applying now restarts this battle from the beginning.'); $('#s-apply').textContent = this.menu ? 'Apply' : setup ? 'Apply now' : 'Restart now'; $('#s-later').textContent = w ? 'Cancel the change' : 'After this battle'; }
    if (this.tab === 'perf') this._perf();
  }
  name(o) { const L = []; if (o.q) L.push(PRESET_TEXT[o.q][0] + ' graphics'); if ('army' in o) L.push(o.army ? ARMY_TEXT[o.army] + ' army' : 'automatic army size'); if (o.map) L.push(this.H.MAPS.find(m => m[0] === o.map)?.[1]); return L.join(', '); }

  // ---- performance
  /** average rate of the slowest hundredth of the last frames */
  _low() { const p = window.G?.perf; if (!p?.n) return 0; const n = Math.min(1800, p.n), a = p.raw.slice(0, n).sort(), k = Math.max(1, n / 100 | 0); let s = 0; for (let i = n - k; i < n; i++) s += a[i]; return s ? 1000 * k / s : 0; }
  fps(t) { this.line = t; if (this.on) { if (this.tab === 'perf') this._perf(); return; } this._watch(parseFloat(t)); }
  _perf() {
    const G = window.G, b = this.menu ? null : this.battle, now = parseFloat(this.line) || 0, avg = b?.p50 ? 1000 / b.p50 : now, low = b ? b.low : this._low(), f = v => v ? Math.round(v) : '–', el = this.el, cell = (n, t) => `<div><b>${f(n)}</b><span>${t}</span></div>`;
    $('.num', el).innerHTML = b ? cell(avg, 'frames a second in the battle') + cell(low, 'in its slowest moments (1% low)') + cell(now, 'right now, paused') : cell(now, 'frames a second right now') + cell(low, 'in the slowest moments (1% low)');
    const cpu = b && b.cpu50 > b.p50 * .7; $('.ver', el).textContent = !now && !b ? 'Measuring.' : (avg >= 50 ? low && low < 25 ? 'Smooth, with short stutters.' : 'Running smoothly.' : avg >= 28 ? 'Playable. A lighter level would feel smoother.' : `Running slowly. ${cpu ? 'The processor is the limit, so a smaller army helps most.' : 'A lighter graphics level helps most.'}`) + (this.menu ? ' A battle asks far more than this quiet view.' : '');
    const T = b?.line || this.line, L = +(/\bL(\d+) /.exec(T)?.[1] ?? -1), sc = b?.sc ?? G?.E?.dprScale ?? 1, half = /@30/.test(T); $('.adj', el).textContent = (L < 0 && sc >= 1 ? 'Not measured yet.' : sc < 1 ? `The picture is drawn at ${Math.round(sc * 100)}% sharpness${L > 0 ? ', with simpler shadows and lights,' : ''} to keep up.` : L === 0 ? 'Nothing. The picture is at the full strength of this level.' : 'Shadows refresh less often and fewer explosions cast light. The picture keeps its full sharpness.') + (half ? ' It holds an even 30 frames a second instead of jumping between speeds.' : '');
    const d = this.details(); const x = $('#fps'); if (x.value !== d && document.activeElement !== x) x.value = d;
  }
  details() { const c = this.cur, G = window.G, m = this.H.mode(), pr = G?.E?.renderer?.getPixelRatio?.(); let gpu = ''; try { const gl = G.E.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER); } catch { }
    return [`Skyfall: ${c.map}, ${c.q}, army ${c.army || 'auto'} (${units(c)}), ${this.menu ? 'menu' : m?.mode || 'battle'}`, this.battle && !this.menu ? `Battle: ${this.battle.line || JSON.stringify(this.battle)}. 1% low ${Math.round(this.battle.low)} fps` : '', `Now: ${this.line || 'no reading'}`, (q => q ? `Title: ${q.sweepLate} late of ${q.sweep} frames in the sweep, worst ${q.worst} ms; ${q.loadLate} of ${q.load} while loading; waited ${window.G?.E.drainMs} + ${q.wait} ms for a calm start` : '')(window.PLAZA_UI?.perf), `Screen: ${innerWidth}x${innerHeight} at ${devicePixelRatio}${pr ? `, canvas ${+pr.toFixed(2)}` : ''}${G?.E?.dprScale ? `, scale ${+G.E.dprScale.toFixed(2)}` : ''}`, `Device: ${navigator.hardwareConcurrency || '?'} cores${navigator.deviceMemory ? `, ${navigator.deviceMemory} GB` : ''}, ${gpu}`, navigator.userAgent].filter(Boolean).join('\n'); }
  async _copy() { const b = $('#s-copy'), t = this.details(), x = $('#fps'), back = s => { b.textContent = s; clearTimeout(this.ct); this.ct = setTimeout(() => { b.textContent = 'Copy details'; }, 3200); }; x.value = t; try { await navigator.clipboard.writeText(t); back('Copied'); } catch { $('details', this.el).open = true; x.focus(); x.select(); x.scrollTop = 0; x.scrollIntoView({ block: 'end' }); let ok = false; try { ok = document.execCommand('copy'); } catch { } back(ok ? 'Copied' : 'Select the text below and copy it'); } }

  // ---- one offer, ever, per combination of preset and army
  _watch(fps) { const H = this.H, c = body.classList, k = this.cur.q + '/' + this.cur.army; if (!(fps > 0) || document.hidden || this.paused || !this._playing) return; if (++this.live < 15) return; this.slow = fps < 26 ? this.slow + 1 : Math.max(0, this.slow - 1); if (this.slow < 25 || H.mem.next || H.mem.nag?.[k] || ['bare', 'arming', 'aiming', 'bigmap', 'dmore'].some(s => c.contains(s))) return;
    const s = window.G?.perf?.stats?.(600), i = PRESETS_ORDER.indexOf(this.cur.q), a = SIZES.indexOf(sizeOf(units(this.cur))); let o = null; if (i > 0 && !(s?.cpu50 > s?.p50 * .7 && a > 0)) { o = { q: PRESETS_ORDER[i - 1] }; H.keep({ best: o.q }); } else if (a > 0) o = { army: SIZES[a - 1] }; H.keep({ nag: { ...H.mem.nag, [k]: 1 } }); if (o) this._offer(o); }
  _offer(o) { let t = $('#tip'); if (!t) { t = document.createElement('div'); t.id = 'tip'; t.className = 'pane'; t.setAttribute('role', 'status'); $('#ui').append(t); } const n = o.q ? `${PRESET_TEXT[o.q][0]} graphics` : `a ${ARMY_TEXT[o.army]} army`; t.innerHTML = `<span>This battle runs slowly. Use ${n} next time?</span><button>No thanks</button><button class="yes">Yes</button>`; const [no, yes] = $$('button', t); no.onclick = () => this._tip(false); yes.onclick = () => { this._tip(false); this.H.keep({ next: o }); this.H.say(`From the next battle: ${n}`, true); };
    this._place(); clearInterval(this.pi); this.pi = setInterval(() => this._place(), 300); this._tip(true); clearTimeout(this.tt); this.tt = setTimeout(() => this._tip(false), 25000); }
  /** below whatever panel is at the top now: film mode hides them and a touch brings them back */
  _place() { const t = $('#tip'), film = body.classList.contains('film') && !body.classList.contains('peek'); let y = film ? innerHeight * .065 : 0; if (!film) for (const s of ['#force', '#def', '#feed', '#tools']) { const r = $(s)?.getBoundingClientRect(); if (r?.height && r.top < innerHeight * .35) y = Math.max(y, r.bottom); } y = Math.round(y + 10) + 'px'; if (t.style.top !== y) t.style.top = y; }
  _tip(v) { if (!v) clearInterval(this.pi);  $('#tip')?.classList.toggle('on', v); body.classList.toggle('tipped', v); }
}
