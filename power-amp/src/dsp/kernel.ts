// The power stage's real-time kernel, in AssemblyScript: the solution of stage-system.js, on memory laid out by
// stage-kernel.js from a stage-program.js. A stage is a header of 4-byte numbers (counts, then addresses) at `s`.
// Matrix loops use 2 × f64 vectors. Build: node tools/power-amp/wasm/build.mjs, which writes kernel-bytes.js.
//   maps    four rows by four columns at a time, values in the order they are read
//   start   the last sample's factored matrix says how the tubes answer the new input (`again`)
//   Newton  exact matrix, on the currents that flow; it ends once a correction is under DONE, what is left being its square
//   guard   a sample that will not settle starts over from the last one's solution and walks to its input in eighths

const EDGE: f64 = 0.25, EDGE2: f64 = 1, MAX_STEPS: i32 = 24, DONE: f64 = 0.02, PLATE: f64 = 0.05, NEAR: f64 = 0.5, KNEE: f64 = 15, CONDUCTS: f64 = -0.6;
/** Bytes in a tube's row of parameters (37 numbers). */
const ROW: usize = 296;

/** The first free byte: the stages go from here. */
export function base(): usize { return (__heap_base + 15) & ~15; }

@inline function F(p: usize, i: i32): f64 { return load<f64>(p + (<usize>i << 3)); }
@inline function I(p: usize, i: i32): i32 { return load<i32>(p + (<usize>i << 2)); }
@inline function put(p: usize, i: i32, x: f64): void { store<f64>(p + (<usize>i << 3), x); }

/** Where a table is read: its row entry at `t` holds [first, low end, steps per unit, last index]. Sets `at` (address) and `part`. */
let at: usize = 0, part: f64 = 0;
@inline function find(tb: usize, t: usize, x: f64): void {
  const top = load<f64>(t, 24), k = <i32>min(x, top);
  at = tb + (<usize>(<i32>load<f64>(t)) << 3) + (<usize>k << 4); part = x - <f64>k;
}

/** The same in a table of two functions side by side: [value, step, value, step]. */
@inline function find4(tb: usize, t: usize, x: f64): void {
  const top = load<f64>(t, 24), k = <i32>min(x, top);
  at = tb + (<usize>(<i32>load<f64>(t)) << 3) + (<usize>k << 5); part = x - <f64>k;
}

/** Three functions side by side, a pair of zeros after them. */
@inline function find8(tb: usize, t: usize, x: f64): void {
  const top = load<f64>(t, 24), k = <i32>min(x, top);
  at = tb + (<usize>(<i32>load<f64>(t)) << 3) + (<usize>k << 6); part = x - <f64>k;
}

@inline function limit(kind: i32, old: f64, x: f64): f64 {
  if (kind == 2) {
    if (old > 0 && x < 0) { const y = 0.25 * old; return y < 12 ? (y > 0.5 ? y : x) : 12; }
    if (old < 0 && x > 12) return 12;
    return x;
  }
  if (kind == 0) return old < 0.5 && x > 1 ? 1 : x;
  return x < old / 3 && old > 3 ? old / 3 : x;
}

/** out = c + a · y, four rows at a time, four columns in flight. */
function map4(a: usize, c: usize, y: usize, cols: i32, g: i32, out: usize): void {
  const end = y + (<usize>cols << 3);
  for (let q = 0; q < g; q++) {
    let s0 = v128.load(c), t0 = v128.load(c, 16), s1 = f64x2.splat(0), t1 = s1, s2 = s1, t2 = s1, s3 = s1, t3 = s1;
    for (let k = y; k < end; k += 32, a += 128) {
      const x0 = v128.load64_splat(k), x1 = v128.load64_splat(k, 8), x2 = v128.load64_splat(k, 16), x3 = v128.load64_splat(k, 24);
      s0 = f64x2.add(s0, f64x2.mul(v128.load(a), x0)); t0 = f64x2.add(t0, f64x2.mul(v128.load(a, 16), x0));
      s1 = f64x2.add(s1, f64x2.mul(v128.load(a, 32), x1)); t1 = f64x2.add(t1, f64x2.mul(v128.load(a, 48), x1));
      s2 = f64x2.add(s2, f64x2.mul(v128.load(a, 64), x2)); t2 = f64x2.add(t2, f64x2.mul(v128.load(a, 80), x2));
      s3 = f64x2.add(s3, f64x2.mul(v128.load(a, 96), x3)); t3 = f64x2.add(t3, f64x2.mul(v128.load(a, 112), x3));
    }
    v128.store(out, f64x2.add(f64x2.add(s0, s1), f64x2.add(s2, s3))); v128.store(out, f64x2.add(f64x2.add(t0, t1), f64x2.add(t2, t3)), 16);
    c += 32; out += 32;
  }
}
/** r += Ka · x. */
function shift(a: usize, g: i32, n: i32, x: usize, r: usize): void {
  const end = x + (<usize>n << 3);
  for (let q = 0; q < g; q++) {
    let s = v128.load(r), t = v128.load(r, 16);
    for (let k = x; k < end; k += 8, a += 32) { const z = v128.load64_splat(k); s = f64x2.add(s, f64x2.mul(v128.load(a), z)); t = f64x2.add(t, f64x2.mul(v128.load(a, 16), z)); }
    v128.store(r, s); v128.store(r, t, 16); r += 32;
  }
}
function gather(Kd: usize, N: i32, g: i32, act: usize, n: i32, Ka: usize, Kr: usize): void {
  for (let q = 0; q < g; q++) for (let k = 0; k < n; k++) for (let l = 0; l < 4; l++) { const a = 4 * q + l; put(Ka, 4 * (q * n + k) + l, a < N ? F(Kd, a * N + I(act, k)) : 0); }
  for (let a = 0; a < N; a++) for (let k = 0; k < n; k++) put(Kr, a * n + k, F(Kd, a * N + I(act, k)));
}
/** I − D·K, D·r beside it. Rows are n + 2 wide, so a pair may run one past the end. */
function build(J: usize, D: usize, r: usize, Kr: usize, act: usize, first: usize, wide: usize, n: i32): void {
  const w = <usize>(n + 2) << 3, line = <usize>n << 3;
  for (let q = 0, o = J; q < n; q++, o += w) {
    const c = I(act, q), f = I(first, c), d = D + 24 * <usize>c, rf = r + (<usize>f << 3), k0 = Kr + <usize>f * line, d0 = load<f64>(d), v0 = f64x2.splat(-d0);
    if (c == f) { for (let k: usize = 0; k < line; k += 16) v128.store(o + k, f64x2.mul(v0, v128.load(k0 + k))); store<f64>(o + line, d0 * load<f64>(rf)); }
    else {
      const d1 = load<f64>(d, 8), v1 = f64x2.splat(-d1), k1 = k0 + line;
      if (I(wide, c)) {
        const d2 = load<f64>(d, 16), v2 = f64x2.splat(-d2), k2 = k1 + line;
        for (let k: usize = 0; k < line; k += 16) v128.store(o + k, f64x2.add(f64x2.add(f64x2.mul(v0, v128.load(k0 + k)), f64x2.mul(v1, v128.load(k1 + k))), f64x2.mul(v2, v128.load(k2 + k))));
        store<f64>(o + line, d0 * load<f64>(rf) + d1 * load<f64>(rf, 8) + d2 * load<f64>(rf, 16));
      } else {
        for (let k: usize = 0; k < line; k += 16) v128.store(o + k, f64x2.add(f64x2.mul(v0, v128.load(k0 + k)), f64x2.mul(v1, v128.load(k1 + k))));
        store<f64>(o + line, d0 * load<f64>(rf) + d1 * load<f64>(rf, 8));
      }
    }
    const e = o + (<usize>q << 3); store<f64>(e, load<f64>(e) + 1);
  }
}
@inline function back(J: usize, n: i32, x: usize): void {
  const w = <usize>(n + 2) << 3, line = <usize>n << 3;
  for (let a = n - 1; a >= 0; a--) { const o = J + <usize>a * w, i = <usize>a << 3; let s = load<f64>(o + line); for (let c = i + 8; c < line; c += 8) s -= load<f64>(o + c) * load<f64>(x + c); store<f64>(x + i, s * load<f64>(o + i)); }
}
function solve(J: usize, n: i32, x: usize): void {
  const w = <usize>(n + 2) << 3, line = <usize>n << 3;
  for (let a = 0, o = J, i: usize = 0; a < n; a++, o += w, i += 8) {
    const d = 1 / load<f64>(o + i); store<f64>(o + i, d);
    for (let k = a + 1, q = o + w; k < n; k++, q += w) { const f = load<f64>(q + i) * d, v = f64x2.splat(f); store<f64>(q + i, f); for (let c = i + 8; c <= line; c += 16) v128.store(q + c, f64x2.sub(v128.load(q + c), f64x2.mul(v, v128.load(o + c)))); }
  }
  back(J, n, x);
}
function again(J: usize, n: i32, x: usize): void {
  const w = <usize>(n + 2) << 3, line = <usize>n << 3;
  for (let a = 1, o = J + w; a < n; a++, o += w) { let s = load<f64>(o + line); for (let c = 0, q = J + line; c < a; c++, q += w) s -= load<f64>(o + (<usize>c << 3)) * load<f64>(q); store<f64>(o + line, s); }
  back(J, n, x);
}

/** `n` samples from `input` (V) to `output`: the first probe's volts times `scale`. They may be the same place. */
export function run(s: usize, input: usize, output: usize, n: i32, scale: f64): void {
  const N = I(s, 0), K = I(s, 1), NG = I(s, 2), RG = I(s, 3), nt = I(s, 4), T = I(s, 5), AW = I(s, 6), YW = I(s, 7), A = I(s, 8);
  let n0 = I(s, 9), set = I(s, 10), late = I(s, 11), walks = I(s, 40);
  // The trace: a port's volts and current, one sample in `every`, two numbers at a time from `trace`.
  let trace = <usize>I(s, 41), wait = I(s, 44); const every = I(s, 42), watched = I(s, 43);
  const y = <usize>I(s, 12), P = <usize>I(s, 13), Pc = <usize>I(s, 14), Kd = <usize>I(s, 15), S = <usize>I(s, 16), Sc = <usize>I(s, 17), z = <usize>I(s, 18), v = <usize>I(s, 19), p = <usize>I(s, 20), p0 = <usize>I(s, 21), r = <usize>I(s, 22), j = <usize>I(s, 23),
    D = <usize>I(s, 24), J = <usize>I(s, 25), act = <usize>I(s, 26), kind = <usize>I(s, 27), port = <usize>I(s, 28), kinds = <usize>I(s, 29), first = <usize>I(s, 30), wide = <usize>I(s, 31), pr = <usize>I(s, 32), tb = <usize>I(s, 33), Ka = <usize>I(s, 34), Kr = <usize>I(s, 35), rc = <usize>I(s, 36), steps = <usize>I(s, 37), dp = <usize>I(s, 38), v0 = <usize>I(s, 39), i0 = y + (<usize>A << 3);
  for (let t = 0; t < n; t++) {
    const drive = F(input, t); put(y, K, abs(drive) < 1e4 ? drive : 0);
    map4(P, Pc, y, AW, NG, p);
    for (let a = 0; a < 4 * NG; a += 2) { const o = <usize>a << 3, e = f64x2.sub(v128.load(p + o), v128.load(p0 + o)); v128.store(r + o, e); v128.store(dp + o, e); v128.store(v0 + o, v128.load(v + o)); }
    if (n0 > 0) {
      const w = n0 + 2;
      for (let q = 0; q < n0; q++) { const c = I(act, q), f = I(first, c), b = 3 * c; let x = F(D, b) * F(r, f); if (c != f) { x += F(D, b + 1) * F(r, f + 1); if (I(wide, c)) x += F(D, b + 2) * F(r, f + 2); } put(J, q * w + n0, x); }
      again(J, n0, j);
      shift(Ka, NG, n0, j, r);
      for (let a = 0; a < N; a++) { const old = F(v, a); put(v, a, limit(I(kinds, a), old, old + F(r, a))); }
    }
    for (let a = 0; a < 4 * NG; a += 2) { const o = <usize>a << 3; v128.store(p0 + o, v128.load(p + o)); }
    let it = 0, m = 0, worst: f64 = 0, left = 0;
    while (true) {
      it++; m = 0; let now = 0;
      for (let q = 0; q < nt; q++) {
        const o = pr + <usize>q * ROW, a = I(port, q), g = F(v, a), n1 = load<f64>(o), d = D + 24 * <usize>a, i = i0 + (<usize>a << 3);
        if (g > CONDUCTS) {
          const k = load<f64>(o, 32), mg = load<f64>(o, 8); find(tb, o + 16, (g - load<f64>(o, 24)) * k); const e = load<f64>(at, 8);
          store<f64>(i, mg * (load<f64>(at) + part * e)); store<f64>(d, mg * e * k); store<i32>(act + (<usize>m << 2), a); m++; now |= 1 << a;
        } else store<f64>(i, 0);
        if (I(kind, q) == 0) {
          const vp = F(v, a + 1), h = Math.sqrt(vp * vp + EDGE), on = (vp > 0 ? 0.5 * (vp + h) : (0.5 * EDGE) / (h - vp)) / h, e = on * h, c = 1 / Math.sqrt(load<f64>(o, 128) + e * e), kp = load<f64>(o, 112), u = kp * (load<f64>(o, 120) + g * c);
          if (u < -29) { store<f64>(i, 0, 8); continue; }
          const kF = load<f64>(o, 64); find(tb, o + 48, (u - load<f64>(o, 56)) * kF); let x = load<f64>(at, 8); const f = load<f64>(at) + part * x, df = x * kF;
          const kE = load<f64>(o, 96); find(tb, o + 80, e * kE); x = load<f64>(at, 8); const E = load<f64>(at) + part * x, dE = x * kE, gm = n1 * E * df * kp * c;
          store<f64>(i, n1 * E * f, 8); store<f64>(d, gm, 24); store<f64>(d, on * (n1 * dE * f - gm * g * e * c * c), 32); store<i32>(act + (<usize>m << 2), a + 1); m++; now |= 2 << a;
        } else {
          let vs = F(v, a + 1); const vp = F(v, a + 2), hs = Math.sqrt(vs * vs + EDGE2); vs = vs > 0 ? 0.5 * (vs + hs) : (0.5 * EDGE2) / (hs - vs); const free = vs / hs;
          const h = Math.sqrt(vp * vp + EDGE), e = vp > 0 ? 0.5 * (vp + h) : (0.5 * EDGE) / (h - vp), on = e / h, iv = 1 / vs, ia = load<f64>(o, 240), u = (g + (e - load<f64>(o, 248)) * ia) * iv, rd = load<f64>(o, 256), st = load<f64>(o, 264);
          const ku = load<f64>(o, 64); find8(tb, o + 48, max((u - load<f64>(o, 56)) * ku, 0)); let x = load<f64>(at, 8), q1 = load<f64>(at, 24); const G = load<f64>(at) + part * x, dG = x * ku, zG = load<f64>(at, 16) + part * q1, dzG = q1 * ku; q1 = load<f64>(at, 40); const fade = load<f64>(at, 32) + part * q1, dfade = q1 * ku * iv;
          const kv = load<f64>(o, 96); find4(tb, o + 80, vs * kv); x = load<f64>(at, 8); q1 = load<f64>(at, 24); const Q = load<f64>(at) + part * x, dQ = x * kv, zS = load<f64>(at, 16) + part * q1, dzS = q1 * kv;
          const f = G * Q, fg = dG * Q * iv, fs = free * (G * dQ - fg * u), fp = on * ia * fg, Z = zG * zS, zg = dzG * zS * iv, X = e * Z, xg = e * zg, xs = free * e * (zG * dzS - zg * u), xp = on * (Z + e * ia * zg);
          // The knee: two exponentials off one table.
          const kE = load<f64>(o, 128), nE = load<f64>(o, 136), ka = load<f64>(o, 272), ib = load<f64>(o, 280); let W: f64 = 0, dW: f64 = 0;
          let b = X * kE; if (b < nE) { find(tb, o + 112, b); x = load<f64>(at, 8); W = ka * (load<f64>(at) + part * x); dW = ka * x * kE; }
          b = X * ib * kE; if (b < nE) { find(tb, o + 112, b); x = load<f64>(at, 8); const c = 1 - ka; W += c * (load<f64>(at) + part * x); dW += c * x * kE * ib; }
          const kI = load<f64>(o, 160); find4(tb, o + 144, f * kI); x = load<f64>(at, 8); q1 = load<f64>(at, 24); const II = load<f64>(at) + part * x, dI = x * kI, away = load<f64>(at, 16) + part * q1, dip = away * fade, ddip = q1 * kI * fade, zz = 1 / (1 + e * iv);
          const kR = load<f64>(o, 192); find(tb, o + 176, zz * kR); x = load<f64>(at, 8); const R = load<f64>(at) + part * x, yy = II * x * kR * zz * zz * iv;
          const kB = load<f64>(o, 224); find(tb, o + 208, e * kB); x = load<f64>(at, 8); const bump = load<f64>(at) + part * x, tp = on * dip * x * kB, tf = ddip * bump, tu = away * dfade * bump, TT = dip * bump * (1 - load<f64>(o, 288) * W);
          const wg = dW * xg, ws = dW * xs, wp = dW * xp, bm = load<f64>(o, 288), re = 1 - bm * W, bk = bm * (dip * bump), ug = (tf * fg + tu) * re - bk * wg, us = (tf * fs - free * u * tu) * re - bk * ws, up = (tf * fp + on * ia * tu + tp) * re - bk * wp, kn = 1 - W - TT, sh = dI * R + rd * W + st * TT;
          store<f64>(i, n1 * (II * R + f * (rd * W + st * TT)), 8); store<f64>(d, n1 * (fg * sh + f * (rd * wg + st * ug)), 24); store<f64>(d, n1 * (fs * sh + f * (rd * ws + st * us) + free * yy * e * iv), 32); store<f64>(d, n1 * (fp * sh + f * (rd * wp + st * up) - on * yy), 40);
          store<f64>(i, n1 * f * kn, 16); store<f64>(d, n1 * (fg * kn - f * (wg + ug)), 48); store<f64>(d, n1 * (fs * kn - f * (ws + us)), 56); store<f64>(d, n1 * (fp * kn - f * (wp + up)), 64);
          store<i32>(act + (<usize>m << 2), a + 1); store<i32>(act + (<usize>m << 2), a + 2, 4); m += 2; now |= 6 << a;
        }
      }
      if (now != set) { set = now; gather(Kd, N, NG, act, m, Ka, Kr); }
      for (let a = 0; a < 4 * NG; a += 2) { const o = <usize>a << 3; v128.store(r + o, f64x2.sub(v128.load(p + o), v128.load(v + o))); }
      for (let q = 0; q < m; q++) put(j, q, F(i0, I(act, q)));
      shift(Ka, NG, m, j, r);
      build(J, D, r, Kr, act, first, wide, m);
      solve(J, m, j);
      shift(Ka, NG, m, j, r);
      const share: f64 = it < 10 ? 1 : 0.5; worst = 0;
      for (let a = 0; a < N; a++) { const d = F(r, a), old = F(v, a), k = I(kinds, a); put(v, a, limit(k, old, old + share * d)); const e = k ? abs(d) * (F(v, a) < KNEE ? NEAR : PLATE) : abs(d); if (e > worst || e != e) worst = e; }
      if (worst < DONE || it >= MAX_STEPS) {
        for (let q = 0; q < m; q++) { const a = I(act, q); put(i0, a, F(i0, a) + share * F(j, q)); }
        // One that will not settle starts over from the last sample's solution and walks to its input in eighths.
        if (left == 0) { if (worst < DONE || n0 == 0) break; left = 8; walks++; memory.copy(v, v0, <usize>N << 3); } else if (--left == 0) break;
        for (let a = 0; a < N; a++) put(p, a, F(p0, a) - 0.125 * <f64>(left - 1) * F(dp, a));
        it = 0;
      }
    }
    n0 = m; const c = steps + (<usize>it << 2); store<i32>(c, load<i32>(c) + 1); if (!(worst < DONE)) late++;
    map4(S, Sc, y, YW, RG, z);
    memory.copy(y, z, <usize>K << 3);
    // The rectifiers: [low end, per volt, last index, address of the values].
    for (let k = 0; k < T; k++) { const c = rc + (<usize>k << 5), x = (F(z, K + k) - load<f64>(c)) * load<f64>(c, 8); let i: f64 = 0; if (x < load<f64>(c, 16)) { const q = <i32>max(x, 0), e = <usize>(<i32>load<f64>(c, 24)) + (<usize>q << 3); i = load<f64>(e) + (x - <f64>q) * (load<f64>(e, 8) - load<f64>(e)); } put(y, K + 1 + k, min(max(i, 0), 2)); }
    put(output, t, F(z, K + T) * scale);
    if (trace != 0 && --wait <= 0) { wait = every; store<f64>(trace, F(v, watched)); store<f64>(trace, F(y, A + watched), 8); trace += 16; }
  }
  store<i32>(s, n0, 36); store<i32>(s, set, 40); store<i32>(s, late, 44); store<i32>(s, walks, 160); store<i32>(s, <i32>trace, 164); store<i32>(s, wait, 176);
}
