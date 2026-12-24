// Time-of-day presets for env.u (same field layout main.js uses). applyPreset(env, name).
export const PRESETS = {
  golden: { sun: [3.7, 2.3, 1.3], dir: [-.6, .47, .46], sky: [.27, .38, .6], gnd: [.19, .16, .14], fog: [.31, .34, .42], fs: [1.2, .66, .34], night: .35 },
  night: { sun: [.22, .3, .55], dir: [-.4, .6, .45], sky: [.05, .075, .16], gnd: [.03, .03, .045], fog: [.035, .045, .085], fs: [.12, .14, .22], night: 1 },
  overcast: { sun: [2.1, 2.05, 1.95], dir: [-.35, .85, .3], sky: [.5, .56, .64], gnd: [.2, .19, .18], fog: [.52, .55, .59], fs: [.66, .66, .66], night: .08 } };
export function applyPreset(env, name) { const l = PRESETS[name], u = env.u; if (!l) return; u.uSunColor.value.fromArray(l.sun); u.uSunDir.value.fromArray(l.dir).normalize(); u.uSkyColor.value.fromArray(l.sky); u.uGroundColor.value.fromArray(l.gnd); u.uFogColor.value.fromArray(l.fog); u.uFogSun.value.fromArray(l.fs); u.uNight.value = l.night; }
