// The two inner loops of water.js with SIMD, four cells at a time. The same formulas as Water._mom and Water._mass there: change both. Build: node tools/tsunami_flow.mjs -> flow_wasm.js
#include <wasm_simd128.h>
#define V v128_t
#define LD(p) wasm_v128_load(p)
#define ST(p, x) wasm_v128_store(p, x)
#define S(x) wasm_f32x4_splat(x)
#define ADD wasm_f32x4_add
#define SUB wasm_f32x4_sub
#define MUL wasm_f32x4_mul
#define DIV wasm_f32x4_div
#define MX wasm_f32x4_pmax
#define MN wasm_f32x4_pmin
#define SEL wasm_v128_bitselect
#define T 16
typedef float f;
static inline V face(V hw, V zw, V h0, V z0, V p, V phw, V ph0, V u0, V um1, V up1, V un, V us, V qm, V q0, V qp, V y0, V y1, V X, V gX, V dt, V LM, V *Q, V *mo) {
  const V O = S(0), E = S(.02f); V zf = MX(z0, zw), a = MX(SUB(ADD(hw, zw), zf), O), b = MX(SUB(ADD(h0, z0), zf), O), m = ADD(a, b);
  V ok = wasm_v128_and(wasm_f32x4_gt(p, O), wasm_f32x4_gt(m, E)), ih = DIV(S(1), ADD(MUL(m, S(.5f)), S(.04f))), c = DIV(MUL(MUL(S(.5f), X), ih), MX(p, S(.01f)));
  V k = S(.45f), ad = MUL(MN(MX(MUL(ADD(qm, q0), c), O), k), SUB(u0, um1)); ad = ADD(ad, MUL(MN(MX(MUL(ADD(q0, qp), wasm_f32x4_neg(c)), O), k), SUB(u0, up1))); ad = ADD(ad, MUL(MN(MX(MUL(y0, c), O), k), SUB(u0, un))); ad = ADD(ad, MUL(MN(MX(MUL(y1, wasm_f32x4_neg(c)), O), k), SUB(u0, us)));
  V w = SUB(SUB(u0, ad), MUL(gX, SUB(b, a))), s = wasm_f32x4_abs(w); w = DIV(w, ADD(S(1), MUL(MUL(MUL(dt, s), SUB(S(.027f), MUL(S(.02f), p))), MUL(ih, ADD(S(1), MUL(S(1.4f), ih)))))); ok = wasm_v128_and(ok, wasm_f32x4_ge(s, S(.004f))); w = wasm_v128_and(MN(MX(w, S(-27)), S(27)), ok);
  V pos = wasm_f32x4_gt(w, O), l = MUL(LM, SEL(MUL(hw, phw), MUL(h0, ph0), pos)), g = MUL(MUL(w, p), SEL(a, b, pos)); g = MN(MX(g, wasm_f32x4_neg(l)), l); *Q = g; *mo = MX(*mo, wasm_v128_and(wasm_f32x4_abs(w), wasm_f32x4_gt(m, S(.3f)))); return w; }
static inline f hmax(V v) { f a = wasm_f32x4_extract_lane(v, 0), b = wasm_f32x4_extract_lane(v, 1), c = wasm_f32x4_extract_lane(v, 2), d = wasm_f32x4_extract_lane(v, 3); a = a > b ? a : b; c = c > d ? c : d; return a > c ? a : c; }
__attribute__((export_name("mom"))) void mom(f *z, f *h, f *u, f *v, f *qx, f *qy, f *phi, f *px, f *py, const int *L, f *tv, int qa, int qb, int N, f X, f dt) { const int NT = N / T; const V x = S(X), gx = S(9.81f * X), d = S(dt), lm = S(.24f / X), E = S(.02f);
  for (int q = qa; q < qb; q++) { int t = L[q], tj = t / NT, ti = t % NT, j0 = tj ? tj * T : 1, j1 = tj * T + T < N - 1 ? tj * T + T : N - 1; V um = S(0);
    for (int j = j0; j < j1; j++) for (int i = 0; i < T; i += 4) { int k = j * N + ti * T + i; V h0 = LD(h + k), hw = LD(h + k - 1), hn = LD(h + k - N), z0 = LD(z + k), Q; if (!wasm_v128_any_true(wasm_f32x4_gt(MX(h0, MX(hw, hn)), E))) { ST(u + k, S(0)); ST(v + k, S(0)); ST(qx + k, S(0)); ST(qy + k, S(0)); continue; }
      V ph = LD(phi + k), a0 = LD(qy + k), a1 = LD(qy + k + N), b0 = LD(qx + k), b1 = LD(qx + k + 1);
      V U = face(hw, LD(z + k - 1), h0, z0, LD(px + k), LD(phi + k - 1), ph, LD(u + k), LD(u + k - 1), LD(u + k + 1), LD(u + k - N), LD(u + k + N), LD(qx + k - 1), b0, b1, ADD(LD(qy + k - 1), a0), ADD(LD(qy + k + N - 1), a1), x, gx, d, lm, &Q, &um); ST(u + k, U); ST(qx + k, Q);
      V W = face(hn, LD(z + k - N), h0, z0, LD(py + k), LD(phi + k - N), ph, LD(v + k), LD(v + k - N), LD(v + k + N), LD(v + k - 1), LD(v + k + 1), LD(qy + k - N), a0, a1, ADD(LD(qx + k - N), b0), ADD(LD(qx + k + 1 - N), b1), x, gx, d, lm, &Q, &um); ST(v + k, W); ST(qy + k, Q); }
    tv[t] = hmax(um); } }
__attribute__((export_name("mass"))) f mass(f *z, f *h, f *qx, f *qy, f *phi, const unsigned char *kind, const int *L, f *th, int qa, int qb, int N, f X, f sink) { const int NT = N / T; const V x = S(X), O = S(0), sk = S(sink); V made = O;
  for (int q = qa; q < qb; q++) { int t = L[q], tj = t / NT, ti = t % NT; V hm = O; for (int j = tj * T; j < tj * T + T; j++) for (int i = 0; i < T; i += 4) { int k = j * N + ti * T + i; V fx = wasm_i32x4_eq(wasm_u32x4_extend_low_u16x8(wasm_u16x8_extend_low_u8x16(wasm_v128_load32_zero(kind + k))), wasm_i32x4_splat(0)), h0 = LD(h + k), D = ADD(SUB(LD(qx + k), LD(qx + k + 1)), SUB(LD(qy + k), LD(qy + k + N))); V w = SUB(ADD(h0, DIV(MUL(x, D), LD(phi + k))), wasm_v128_and(sk, wasm_f32x4_gt(LD(z + k), S(.4f)))); made = ADD(made, wasm_v128_and(MX(wasm_f32x4_neg(w), O), wasm_v128_and(fx, wasm_f32x4_gt(h0, O)))); w = wasm_v128_and(w, wasm_f32x4_ge(w, S(1e-4f))); w = SEL(w, h0, fx); ST(h + k, w); hm = MX(hm, wasm_v128_and(w, fx)); } th[t] = hmax(hm); }
  return wasm_f32x4_extract_lane(made, 0) + wasm_f32x4_extract_lane(made, 1) + wasm_f32x4_extract_lane(made, 2) + wasm_f32x4_extract_lane(made, 3); }
