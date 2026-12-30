/**
 * Amp snapshot stages (spec §3.B): lightweight pre/post-stack stages tuned by ear
 * around the exact passive tone stack, running in one oversampled domain (176.4–192 kHz).
 * Signals are in volts (`DI_VOLTS_PER_FS` at input); all buffers allocate at build time.
 *
 * Stage types (plain data from `models/snapshots.js`):
 *   gain, hp, lp, shelf (low shelf), tilt (zero/pole pair), resonance (2nd-order peak)
 *   shape     static curve (`pos`/`neg`, knees, `bias`, or tube `curve`), optional `adaa`,
 *             `cathode` drift, or `supply` sag tracking (`label`/`led` for drive metering);
 *             or a curve `family` following its stack's load (`FamilyShaper`)
 *   pushPull  dual tube curves (`side`) with ADAA, optional grid `block`, power `supply`
 *             and, with the supply, a bypassed `cathode` resistor's drift
 *   block     coupling-cap grid-conduction bias shift (`chargeMs`/`releaseMs`)
 *   nfb       static closed-loop feedback error x − beta·Y(x) with ADAA
 *   split     parallel `branches` summed (must share polarity)
 *   network   an R/C network at fixed values, solved exactly (`networkStage`, models/snapshots/rc-networks.js)
 */

import { tubeCurve } from "./tubes.js";
import { Circuit } from "./mna.js";
import { StateSpaceModel } from "./statespace.js";

function besselI0(x) {
  let sum = 1, term = 1;
  const q = (x * x) / 4;
  for (let k = 1; k < 64; k++) {
    term *= q / (k * k);
    sum += term;
    if (term < sum * 1e-17) break;
  }
  return sum;
}

/**
 * Kaiser-windowed half-band low-pass, cut-off at a quarter of the sampling
 * rate it runs at. Length 4K − 1: every second tap away from the centre is
 * exactly zero, and the centre tap is 1/2. DC gain is exactly 1.
 * @param {number} K  taps per polyphase branch / 2
 * @param {number} attenuationDb  stop-band target (sets the Kaiser β)
 * @returns {Float64Array}
 */
export function designHalfband(K, attenuationDb) {
  const N = 4 * K - 1, c = (N - 1) / 2;
  const A = attenuationDb;
  const beta = A > 50 ? 0.1102 * (A - 8.7) : A >= 21 ? 0.5842 * (A - 21) ** 0.4 + 0.07886 * (A - 21) : 0;
  const h = new Float64Array(N);
  const i0b = besselI0(beta);
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const n = i - c;
    if (n === 0) { h[i] = 0.5; continue; }
    if (n % 2 === 0) continue;
    const r = n / c;
    const w = besselI0(beta * Math.sqrt(1 - r * r)) / i0b;
    h[i] = (Math.sin((Math.PI * n) / 2) / (Math.PI * n)) * w;
    sum += h[i];
  }
  // Side taps sum to 1/2 so the DC gain is exactly 1.
  for (let i = 0; i < N; i++) if (i !== c && h[i] !== 0) h[i] *= 0.5 / sum;
  return h;
}

/*
 * Context-rate oversampling to 176.4–192 kHz:
 *   44.1/48 kHz → 4× via HB_LONG (±0.001 dB to 0.41·fs, ≥99 dB stopband) then HB_SHORT;
 *   88.2/96 kHz → 2× via HB_SHORT alone (<1e-4 dB to 20 kHz, ≥100 dB image rejection).
 */
const HB_LONG = designHalfband(20, 100);   // 79 taps
const HB_SHORT = designHalfband(7, 100);   // 27 taps

export function oversamplingFactor(fs) {
  return fs >= 176400 ? 1 : fs >= 88200 ? 2 : 4;
}

/** 2× polyphase linear-phase interpolator. */
class Up2 {
  constructor(h) {
    const N = h.length, K = (N + 1) / 4;
    // The even-index taps form the computed branch; the odd branch is the
    // centre tap alone (×2 for the zero-stuffing → exactly 1: a delay).
    this.taps = new Float64Array(2 * K);
    for (let j = 0; j < 2 * K; j++) this.taps[j] = 2 * h[2 * j];
    this.len = 2 * K;
    this.ring = new Float64Array(4 * K);   // doubled: a contiguous window always exists
    this.pos = 0;
    this.centre = K - 1;                   // the odd branch's delay, in input samples
  }
  reset() { this.ring.fill(0); this.pos = 0; }
  process(input, out, n) {
    const taps = this.taps, ring = this.ring, L = this.len, d = this.centre;
    let pos = this.pos;
    for (let m = 0; m < n; m++) {
      pos = pos === 0 ? L - 1 : pos - 1;
      ring[pos] = ring[pos + L] = input[m];
      // ring[pos + j] = x[m − j]
      let acc = 0;
      for (let j = 0; j < L; j++) acc += taps[j] * ring[pos + j];
      out[2 * m] = acc;
      out[2 * m + 1] = ring[pos + d];
    }
    this.pos = pos;
  }
}

/** 2× polyphase linear-phase decimator. */
class Down2 {
  constructor(h) {
    const N = h.length, K = (N + 1) / 4;
    this.taps = new Float64Array(2 * K);
    for (let j = 0; j < 2 * K; j++) this.taps[j] = h[2 * j];
    this.len = 2 * K;
    this.even = new Float64Array(4 * K);   // doubled ring of v[2m]
    this.odd = new Float64Array(2 * K + 2); // plain ring of v[2m + 1]
    this.pos = 0;
    this.oddPos = 0;
    this.K = K;
  }
  reset() { this.even.fill(0); this.odd.fill(0); this.pos = 0; this.oddPos = 0; }
  process(input, out, n) {
    const taps = this.taps, even = this.even, odd = this.odd, L = this.len;
    const oddLen = odd.length, K = this.K;
    let pos = this.pos, op = this.oddPos;
    for (let m = 0; m < n; m++) {
      pos = pos === 0 ? L - 1 : pos - 1;
      even[pos] = even[pos + L] = input[2 * m];
      let acc = 0;
      for (let j = 0; j < L; j++) acc += taps[j] * even[pos + j];
      // Centre tap (1/2) on v[2(m − K) + 1]: the odd sample K pairs back.
      let r = op - K;
      if (r < 0) r += oddLen;
      out[m] = acc + 0.5 * odd[r];
      odd[op] = input[2 * m + 1];
      if (++op === oddLen) op = 0;
    }
    this.pos = pos;
    this.oddPos = op;
  }
}

export class Oversampler {
  constructor(fs) {
    this.factor = oversamplingFactor(fs);
    const stages = this.factor === 4 ? [HB_LONG, HB_SHORT] : this.factor === 2 ? [HB_SHORT] : [];
    this.ups = stages.map((h) => new Up2(h));
    this.downs = stages.map((h) => new Down2(h)).reverse();
    this.latency = stages.reduce((sum, h, i) => sum + (h.length - 1) / 2 / 2 ** i, 0);
    this._mid = new Float64Array(0);
  }
  alloc(n) { if (this.factor === 4 && this._mid.length < 2 * n) this._mid = new Float64Array(2 * n); }
  reset() { for (const f of [...this.ups, ...this.downs]) f.reset(); }
  up(input, out, n) {
    if (this.factor === 1) { for (let i = 0; i < n; i++) out[i] = input[i]; return; }
    if (this.factor === 2) { this.ups[0].process(input, out, n); return; }
    this.ups[0].process(input, this._mid, n);
    this.ups[1].process(this._mid, out, 2 * n);
  }
  down(input, out, n) {
    if (this.factor === 1) { for (let i = 0; i < n; i++) out[i] = input[i]; return; }
    if (this.factor === 2) { this.downs[0].process(input, out, n); return; }
    this.downs[0].process(input, this._mid, 2 * n);
    this.downs[1].process(this._mid, out, n);
  }
}

class Gain {
  constructor(g) { this.g = g; }
  reset() {}
  process(buf, n) { const g = this.g; for (let i = 0; i < n; i++) buf[i] *= g; }
}

/**
 * First-order section from H(s) = (b1·s + b0) / (s + a0), bilinear with the
 * frequency warped to match exactly at `hz` (transposed direct form II).
 * A corner above fs/4 (a network's far pole, e.g. a Miller cap against a
 * small resistance, possibly beyond Nyquist) is matched at fs/4 instead:
 * prewarping past Nyquist would flip the sign of tan().
 */
class FirstOrder {
  constructor(b1, b0, a0, hz, fs) {
    const w = 2 * Math.PI * Math.min(hz, fs / 4);
    const K = w / Math.tan(w / (2 * fs));   // prewarped 2·fs
    const d = K + a0;
    this.B0 = (b1 * K + b0) / d;
    this.B1 = (b0 - b1 * K) / d;
    this.A1 = (a0 - K) / d;
    this.s = 0;
  }
  reset() { this.s = 0; }
  process(buf, n) {
    const B0 = this.B0, B1 = this.B1, A1 = this.A1;
    let s = this.s;
    for (let i = 0; i < n; i++) {
      const x = buf[i];
      const y = B0 * x + s;
      s = B1 * x - A1 * y;
      buf[i] = y;
    }
    this.s = Math.abs(s) < 1e-30 ? 0 : s;
  }
}

const highPass = (hz, fs) => { const w = 2 * Math.PI * hz; return new FirstOrder(1, 0, w, hz, fs); };
const lowPass = (hz, fs) => { const w = 2 * Math.PI * hz; return new FirstOrder(0, w, w, hz, fs); };
/** 0 dB above `hz`, `dcDb` at DC: pole at `hz`, zero at hz·10^(dcDb/20). */
const lowShelf = (hz, dcDb, fs) => {
  const wp = 2 * Math.PI * hz, wz = wp * 10 ** (dcDb / 20);
  return new FirstOrder(1, wz, wp, hz, fs);
};
/** Unity at DC, a zero at `zeroHz` and a pole at `poleHz`: (1 + s/ωz) / (1 + s/ωp). */
const tilt = (zeroHz, poleHz, fs) => {
  const wz = 2 * Math.PI * zeroHz, wp = 2 * Math.PI * poleHz;
  return new FirstOrder(wp / wz, wp, wp, Math.sqrt(zeroHz * poleHz), fs);
};

/**
 * Second-order resonance from
 *   H(s) = (s² + s·ω0/qn + ω0²) / (s² + s·ω0/qd + ω0²),
 * unity far from ω0 and qd/qn at it (a boost when qd > qn). Bilinear,
 * prewarped at ω0 (transposed direct form II). `zeroHz` puts the numerator at
 * another frequency than `hz`, still unity at DC.
 */
class Resonance {
  constructor(hz, qn, qd, fs, zeroHz = hz) {
    const w0 = 2 * Math.PI * Math.min(hz, fs / 4), wn = 2 * Math.PI * Math.min(zeroHz, fs / 4);
    const K = w0 / Math.tan(w0 / (2 * fs)), K2 = K * K, w2 = w0 * w0, n2 = wn * wn, g = w2 / n2;
    const a0 = K2 + (K * w0) / qd + w2;
    this.b0 = (g * (K2 + (K * wn) / qn + n2)) / a0;
    this.b1 = (g * (2 * (n2 - K2))) / a0;
    this.b2 = (g * (K2 - (K * wn) / qn + n2)) / a0;
    this.a1 = (2 * (w2 - K2)) / a0;
    this.a2 = (K2 - (K * w0) / qd + w2) / a0;
    this.s1 = 0; this.s2 = 0;
  }
  reset() { this.s1 = 0; this.s2 = 0; }
  process(buf, n) {
    const { b0, b1, b2, a1, a2 } = this;
    let s1 = this.s1, s2 = this.s2;
    for (let i = 0; i < n; i++) {
      const x = buf[i];
      const y = b0 * x + s1;
      s1 = b1 * x - a1 * y + s2;
      s2 = b2 * x - a2 * y;
      buf[i] = y;
    }
    this.s1 = Math.abs(s1) < 1e-30 ? 0 : s1;
    this.s2 = Math.abs(s2) < 1e-30 ? 0 : s2;
  }
}

const SHAPE_EPS = 0.04;

/**
 * The static curve of a `shape` stage and its analytical derivative, slope 1 at rest:
 *   s(u, k) = u / (1 + u²·(u² + ε)^(k/2 − 1))^(1/k)  (exact u/√(1+u²) for k = 2)
 *   F(x) = +pos·s(x/pos, kPos) for x ≥ 0,  −neg·s(−x/neg, kNeg) for x < 0
 *   shape(x) = (F(x + b) − F(b)) / F′(b),  b = bias·min(pos, neg)
 * Regularizing with ε keeps each half C^∞ at u = 0 even when k < 2 (no F‴ → ∞
 * singularity at x = −b), while the offset b adds even harmonics at every level.
 */
function shapeCurveWithDeriv(def) {
  if (def.curve) {
    const { f, df, hi, lo } = tubeCurve(def.curve);
    return { f, df, hi, lo };
  }
  return genericCurve(def);
}

function genericCurve({ pos, neg, kPos = 2, kNeg = 2, bias = 0 }) {
  const sAndD = (u, k) => {
    const u2 = u * u;
    if (k === 2) {
      const inv = 1 / (1 + u2);
      const r = Math.sqrt(inv);
      return [u * r, inv * r];
    }
    const q = u2 + SHAPE_EPS;
    const p = k / 2 - 1;
    const qp = q ** p;
    const g = u2 * qp;
    const dg = 2 * u * qp * (1 + p * (u2 / q));
    const base = 1 + g;
    const denom = base ** (-1 / k);
    return [u * denom, denom * (1 - (u * dg) / (k * base))];
  };
  const F = (x) => (x >= 0 ? pos * sAndD(x / pos, kPos)[0] : -neg * sAndD(-x / neg, kNeg)[0]);
  const dF = (x) => (x >= 0 ? sAndD(x / pos, kPos)[1] : sAndD(-x / neg, kNeg)[1]);
  const b = bias * Math.min(pos, neg);
  const Fb = F(b);
  const slope = dF(b);
  return {
    f: (x) => (F(x + b) - Fb) / slope,
    df: (x) => dF(x + b) / slope,
    hi: (pos - Fb) / slope,
    lo: (-neg - Fb) / slope,
  };
}

export function shapeCurve(def) {
  return shapeCurveWithDeriv(def).f;
}

/** Compressed-domain cubic Hermite table segments: small-signal accuracy < -160 dB. */
const TABLE_SIZE = 512;

/** Shared read-only shape tables keyed by curve (built in `AmpEngine.prepare`). */
const TABLES = new Map();
const tableKey = (d) => (d.curve
  ? `tube|${d.pos}|${d.neg}|${JSON.stringify(d.curve)}`
  : `${d.pos}|${d.neg}|${d.kPos ?? 2}|${d.kNeg ?? 2}|${d.bias ?? 0}`);

/**
 * The key of the tube table a stage builds (a `shape` with a tube `curve`,
 * a `pushPull` from its `side`), or null: what the shipped tube data is
 * looked up by. Recurses into `split` branches.
 */
export function tubeTableKeys(defs, out = new Set()) {
  for (const d of defs) {
    if (d.type === "split") d.branches.forEach((b) => tubeTableKeys(b, out));
    const curve = d.curve ?? (d.type === "pushPull" ? d.side : null);
    if (curve) out.add(tableKey({ pos: d.pos, neg: d.neg, curve }));
    // A curve family: each member's, on the stage's axis.
    if (d.family) for (const c of d.family.curves) out.add(tableKey({ pos: d.pos, neg: d.neg, curve: c }));
    // A cathode-biased pushPull also reads its side's current unrounded.
    if (d.type === "pushPull" && d.cathode && d.side.round) out.add(tableKey({ pos: d.pos, neg: d.neg, curve: bareSide(d.side) }));
  }
  return out;
}

/** A `pentodeSide` curve without its rounding. */
function bareSide(side) {
  const { round, ...bare } = side;
  return bare;
}

function shapeTable(def) {
  const key = tableKey(def);
  let t = TABLES.get(key);
  if (!t) {
    const { f, df, hi, lo } = shapeCurveWithDeriv(def);
    const c = def.pos + def.neg;
    const dw = 2 / TABLE_SIZE;
    const y = new Float64Array(TABLE_SIZE + 1);
    const m = new Float64Array(TABLE_SIZE + 1);
    for (let i = 0; i <= TABLE_SIZE; i++) {
      if (i === 0) { y[i] = lo; m[i] = 0; }
      else if (i === TABLE_SIZE) { y[i] = hi; m[i] = 0; }
      else {
        const w = -1 + i * dw;
        const d = 1 - Math.abs(w);
        const x = (c * w) / d;
        y[i] = f(x);
        m[i] = df(x) * (c / (d * d)) * dw;
      }
    }
    t = { y, m };
    TABLES.set(key, t);
  }
  return t;
}

/** `shape` stage via compressed cubic Hermite table over w(x) = x / (c + |x|) ∈ (−1, 1), c = pos + neg. */
class Shaper {
  constructor(def) {
    const size = TABLE_SIZE;
    const { y, m } = shapeTable(def);
    this.c = def.pos + def.neg;
    this.size = size;
    this.half = size / 2;
    this.ty = y;
    this.tm = m;
    /** Peak |input| / smaller limit since the last read (voicing reports). */
    this.drive = 0;
    this.limit = Math.min(def.pos, def.neg);
  }
  reset() {}
  process(buf, n) {
    const ty = this.ty, tm = this.tm, size = this.size, half = this.half, c = this.c;
    let peak = this.drive * this.limit;
    for (let i = 0; i < n; i++) {
      const x = buf[i];
      const ax = x < 0 ? -x : x;
      if (ax > peak) peak = ax;
      const w = ax < 1e15 ? x / (c + ax) : (x > 0 ? 1 : x < 0 ? -1 : 0);
      const p = (w + 1) * half;
      const k = p >= size ? size - 1 : p | 0;
      const t = p - k;
      const y0 = ty[k], y1 = ty[k + 1], m0 = tm[k], m1 = tm[k + 1];
      const dy = y1 - y0;
      buf[i] = y0 + t * (m0 + t * (3 * dy - 2 * m0 - m1 + t * (m0 + m1 - 2 * dy)));
    }
    this.drive = peak / this.limit;
  }
}

/*
 * First-order ADAA: y[n] = (F(x[n]) − F(x[n−1])) / (x[n] − x[n−1]), F = ∫₀ˣ f.
 * F is split into asymptote A(x) = mid·x + half·(√(x² + c²) − c) (closed-form
 * divided difference mid + half·(x₀ + x₁) / (√(x₀² + c²) + √(x₁² + c²))) and
 * bounded remainder R = F − A tabulated on the compressed axis; tiny steps
 * fall back to the midpoint curve value.
 */
const ADAA_TABLE_SIZE = 4096;
/** Below this step (a fraction of pos + neg), the midpoint replaces the divided difference. */
const ADAA_MIN_STEP = 1e-6;
const ADAA_TABLES = new Map();
// 8-point Gauss–Legendre nodes and weights on [−1, 1].
const GL_X = [-0.9602898564975363, -0.7966664774136267, -0.5255324099163290, -0.1834346424956498,
  0.1834346424956498, 0.5255324099163290, 0.7966664774136267, 0.9602898564975363];
const GL_W = [0.1012285362903763, 0.2223810344533745, 0.3137066458778873, 0.3626837833783620,
  0.3626837833783620, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];

/** The remainder R = F − A over w = x / (c + |x|), as Hermite values and slopes. */
function adaaTable(def) {
  const key = tableKey(def);
  let t = ADAA_TABLES.get(key);
  if (!t) {
    const { f, hi, lo } = shapeCurveWithDeriv(def);
    const c = def.pos + def.neg, mid = (hi + lo) / 2, half = (hi - lo) / 2;
    // dR/dw = (f − A′)(x(w)) · dx/dw
    const g = (w) => {
      const d = 1 - Math.abs(w), x = (c * w) / d;
      return (f(x) - mid - (half * x) / Math.sqrt(x * x + c * c)) * (c / (d * d));
    };
    const N = ADAA_TABLE_SIZE, dw = 2 / N, h = N / 2;
    const seg = (w0) => {
      let s = 0;
      for (let j = 0; j < 8; j++) s += GL_W[j] * g(w0 + (dw / 2) * (1 + GL_X[j]));
      return (s * dw) / 2;
    };
    const r = new Float64Array(N + 1), m = new Float64Array(N + 1);
    for (let i = h; i < N; i++) r[i + 1] = r[i] + seg(-1 + i * dw);   // R(0) = 0
    for (let i = h; i > 0; i--) r[i - 1] = r[i] - seg(-1 + (i - 1) * dw);
    // End slopes stay 0: the last segment starts thousands of times past the clip limits.
    for (let i = 1; i < N; i++) m[i] = g(-1 + i * dw) * dw;
    t = { r, m, mid, half };
    ADAA_TABLES.set(key, t);
  }
  return t;
}

/*
 * Pre-solved tube tables (`npm run tube-tables`) are shipped per amp in
 * tone-stack/assets/tube-data/ and installed in the AudioWorklet ahead of specs;
 * missing keys fall back to on-demand solving.
 */

/** The tube tables built so far, sorted by key (the generator's input), as Float64Arrays. */
export function builtTubeTables() {
  const pick = (map) => Object.fromEntries([...map]
    .filter(([k]) => k.startsWith("tube|"))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return { plain: pick(TABLES), adaa: pick(ADAA_TABLES) };
}

/** A table installed or built under `key`, or undefined. */
export const installedTable = (key) => TABLES.get(key);

/**
 * Install tables in `builtTubeTables`' shape (`decodeTubeData`, dsp/tube-data.js):
 * stages built afterwards find them by key and solve nothing. A table already
 * there is kept. Returns how many were installed.
 */
export function installTubeTables({ plain, adaa }) {
  let n = 0;
  for (const [key, t] of Object.entries(plain)) {
    if (!TABLES.has(key)) { TABLES.set(key, { y: t.y, m: t.m }); n++; }
  }
  for (const [key, t] of Object.entries(adaa)) {
    if (!ADAA_TABLES.has(key)) { ADAA_TABLES.set(key, { r: t.r, m: t.m, mid: t.mid, half: t.half }); n++; }
  }
  return n;
}

/** Cubic Hermite lookup over w = x / (c + |x|) in a table of `size` segments (|x| < 1e15). */
function hermiteAt(ty, tm, size, c, x) {
  const p = (x / (c + (x < 0 ? -x : x)) + 1) * (size / 2);
  const k = p >= size ? size - 1 : p | 0;
  const t = p - k;
  const y0 = ty[k], y1 = ty[k + 1], m0 = tm[k], m1 = tm[k + 1];
  const dy = y1 - y0;
  return y0 + t * (m0 + t * (3 * dy - 2 * m0 - m1 + t * (m0 + m1 - 2 * dy)));
}

class AdaaShaper extends Shaper {
  constructor(def) {
    super(def);
    const { r, m, mid, half } = adaaTable(def);
    this.rr = r; this.rm = m; this.mid = mid; this.halfSpan = half;
    this.minStep = ADAA_MIN_STEP * this.c;
    this.reset();
  }
  reset() { this.x1 = 0; this.r1 = 0; this.s1 = this.c; }
  process(buf, n) {
    const ty = this.ty, tm = this.tm, size = this.size, c = this.c;
    const rr = this.rr, rm = this.rm, mid = this.mid, halfSpan = this.halfSpan, minStep = this.minStep;
    let x1 = this.x1, r1 = this.r1, s1 = this.s1, peak = this.drive * this.limit;
    for (let i = 0; i < n; i++) {
      let x = buf[i];
      const ax = x < 0 ? -x : x;
      if (!(ax < 1e15)) x = x > 0 ? 1e15 : x < 0 ? -1e15 : 0;
      else if (ax > peak) peak = ax;
      const r = hermiteAt(rr, rm, ADAA_TABLE_SIZE, c, x);
      const s = Math.sqrt(x * x + c * c);
      const d = x - x1;
      buf[i] = (d > minStep || d < -minStep)
        ? mid + (halfSpan * (x + x1)) / (s + s1) + (r - r1) / d
        : hermiteAt(ty, tm, size, c, 0.5 * (x + x1));
      x1 = x; r1 = r; s1 = s;
    }
    this.x1 = x1; this.r1 = r1; this.s1 = s1;
    this.drive = peak / this.limit;
  }
}

/**
 * `nfb` stage: ADAA closed-loop error x − beta·Y(x) using midpoint x and
 * `AdaaShaper` Y(x) (both half-sample delayed) to linearize and pre-distort the loop.
 */
class NfbShaper extends AdaaShaper {
  constructor(def) {
    super(def);
    this.beta = def.curve.beta;
  }
  process(buf, n) {
    const ty = this.ty, tm = this.tm, size = this.size, c = this.c, beta = this.beta;
    const rr = this.rr, rm = this.rm, mid = this.mid, halfSpan = this.halfSpan, minStep = this.minStep;
    let x1 = this.x1, r1 = this.r1, s1 = this.s1, peak = this.drive * this.limit;
    for (let i = 0; i < n; i++) {
      let x = buf[i];
      const ax = x < 0 ? -x : x;
      if (!(ax < 1e15)) x = x > 0 ? 1e15 : x < 0 ? -1e15 : 0;
      else if (ax > peak) peak = ax;
      const r = hermiteAt(rr, rm, ADAA_TABLE_SIZE, c, x);
      const s = Math.sqrt(x * x + c * c);
      const d = x - x1;
      const y = (d > minStep || d < -minStep)
        ? mid + (halfSpan * (x + x1)) / (s + s1) + (r - r1) / d
        : hermiteAt(ty, tm, size, c, 0.5 * (x + x1));
      buf[i] = 0.5 * (x + x1) - beta * y;
      x1 = x; r1 = r; s1 = s;
    }
    this.x1 = x1; this.r1 = r1; this.s1 = s1;
    this.drive = peak / this.limit;
  }
}

/**
 * `block` stage: coupling-cap grid-conduction bias shift v subtracted from input
 * (u = x − v), integrated as dv/dt = max(0, u − pos)/τc − v/τd.
 * Softens attacks and adds even harmonics until charge leaks away.
 */
class GridBlock {
  constructor(def, fs) {
    this.pos = def.pos;
    this.charge = 1 - Math.exp(-1 / (def.chargeMs * 1e-3 * fs));
    this.release = Math.exp(-1 / (def.releaseMs * 1e-3 * fs));
    this.va = 0;
    /** Largest shift since the last read, in volts (reports). */
    this.peak = 0;
  }
  reset() { this.va = 0; }
  process(buf, n) {
    const pos = this.pos, charge = this.charge, release = this.release;
    let va = this.va, peak = this.peak;
    for (let i = 0; i < n; i++) {
      let x = buf[i];
      if (!(x > -1e15 && x < 1e15)) x = x > 0 ? 1e15 : x < 0 ? -1e15 : 0;
      const u = x - va;
      buf[i] = u;
      const o = u - pos;
      if (o > 0) { va += charge * o; if (va > peak) peak = va; }
      va *= release;
    }
    this.va = va < 1e-30 ? 0 : va;
    this.peak = peak;
  }
}

/**
 * The screens' delay in a `PushPull` with `supply`, and the cathode's in a
 * drifting stage: 16 samples at the oversampled rate, ≈ 85 µs. A per-sample
 * feedback through the tables makes a stage wait on the sample before (it
 * made a sagging stage ≈ 4× slower); a chunk's delay lets the samples' work
 * overlap. A power of two (`SUPPLY_MASK`).
 */
const SUPPLY_CHUNK = 16;
const SUPPLY_MASK = SUPPLY_CHUNK - 1;
/**
 * Each sample, a side's screen moves this share of the way to where its
 * current puts it (≈ 3 kHz). Its current takes it `SUPPLY_CHUNK` samples
 * late: through what it gains at the plates' knee that loop's gain is up to
 * ≈ 0.85 on the EL34 amps (≈ 0.25 typical); this keeps it stable up to ≈ 1.7.
 */
const SCREEN_RELAX = 0.1;
/** A screen's floor, as a share of its idle voltage. */
const SCREEN_FLOOR = 0.2;


/**
 * `pushPull` stage: dual ADAA `pentodeSide` curves with per-side grid blocking
 * (side B at its own rates with `block.b`, as a cathodyne's plate side):
 *   uA = x − vA, uB = −x − vB, y = fA(uA) − (1 − mismatch)·fB(uB).
 * With `supply` (`supplySpec`), tracks reservoir C1, screen node C2, and screen
 * resistor drops (`screenRatio` + what they gain at the plates' knee), scaling pentode current as
 * I(eg1) at s·Eg2 = s^ex·I(eg1 / s) delayed by `SUPPLY_CHUNK` (`processSupply`),
 * and exporting normalized reservoir `sp` for a trailing plate-knee stage.
 *
 * With `cathode` ({ v0, rk, ms }: one bypassed resistor under every tube, its
 * idle volts and its rk·ck), the cathode rises by v above v0 as the tubes'
 * current Ik (plates and screens, both sides) leaves its idle Ik0:
 *   τ·dv/dt = rk·(Ik − Ik0) − v,  τ = rk·ck,
 * integrated once a chunk on the chunk's mean current; v comes off both grids
 * (a chunk late, as the screens' scales), the screens and the plates.
 * The sides' push-pull currents cancel in it; what remains is their sum's rise
 * under drive, which biases the stage colder. It needs the supply. The cathode
 * and the supply then read the sides' currents from their curve without its
 * rounding (`round`: a voicing of the knees, which rescales the current away
 * from rest); the output keeps it.
 */
class PushPull extends AdaaShaper {
  constructor(def, fs) {
    super({ pos: def.pos, neg: def.neg, curve: def.side });
    this.kB = 1 - (def.mismatch ?? 0);
    this.pos = def.pos;
    this.limit = def.pos;
    // Side B blocks at its own rates when the block gives them (`b`: a cathodyne's plate side).
    const b = def.block, bB = b?.b ?? b;
    this.charge = b ? 1 - Math.exp(-1 / (b.chargeMs * 1e-3 * fs)) : 0;
    this.release = b ? Math.exp(-1 / (b.releaseMs * 1e-3 * fs)) : 1;
    this.chargeB = bB ? 1 - Math.exp(-1 / (bB.chargeMs * 1e-3 * fs)) : 0;
    this.releaseB = bB ? Math.exp(-1 / (bB.releaseMs * 1e-3 * fs)) : 1;
    this.sa = new Float64Array(3);
    this.sb = new Float64Array(3);
    this.supplied = !!def.supply;
    if (def.cathode && !def.supply) throw new Error("a pushPull with `cathode` needs its `supply`");
    if (def.supply) this.initSupply(def, fs);
    this.reset();
  }
  initSupply(def, fs) {
    const s = def.supply, cathode = def.cathode;
    // s^ex = s·s^p, p = ex − 1: its cubic about s = 1 (0.5 % off at s = 0.5).
    const p = s.ex - 1;
    this.e1 = p; this.e2 = (p * (p - 1)) / 2; this.e3 = (p * (p - 1) * (p - 2)) / 6;
    this.biasV = s.bias;
    this.i0q = s.i0 * s.q;
    this.invQ = 1 / s.q;
    this.iMax = s.iMax;
    this.ratio = s.screenRatio;
    this.rg2 = s.rScreen / s.count;
    this.invVg2 = 1 / s.vg2;
    this.g2Off = s.vg2 - s.v2;   // a screen at idle, against the screen node
    this.k1 = 1 / (fs * s.c1);
    this.k2 = 1 / (fs * s.c2);
    this.gCh = 1 / s.rChoke;
    this.iPre = s.iPre;
    this.v1Idle = s.v1; this.v2Idle = s.v2;
    // The cathode, in one field (null at fixed bias): its idle volts `v0`, `rk`, rk·ck in
    // samples `tau`, a whole chunk's step `coef`, its idle current `ik0`, its rise `v`, and the
    // sides' currents (`curA`, `curB`) from the curve without its rounding (`ky`, `km`).
    // One field, because a stage holds 57 already: at 66, V8 (Node 26) keeps it as a
    // dictionary, and every amp ran ≈ 45 % slower.
    this.cath = null;
    if (cathode) {
      const tau = cathode.ms * 1e-3 * fs;
      const t = def.side.round ? shapeTable({ pos: def.pos, neg: def.neg, curve: bareSide(def.side) }) : { y: this.ty, m: this.tm };
      this.cath = {
        v0: cathode.v0, rk: cathode.rk, tau, coef: 1 - Math.exp(-SUPPLY_CHUNK / tau), ik0: 2 * s.i0 * (1 + s.screenRatio),
        v: 0, ky: t.y, km: t.m, curA: new Float64Array(0), curB: new Float64Array(0),
      };
    }
    this.invB = 1 / (s.v1 - (cathode ? cathode.v0 : 0));
    this.ich = Float64Array.from(s.ich.table);
    this.vLo = s.ich.vLo;
    this.invDv = (s.ich.table.length - 1) / (s.ich.vHi - s.ich.vLo);
    // Pairs: what a side's plates leave, and what its screens gain.
    this.kneeT = Float64Array.from({ length: 2 * s.knee.lost.length }, (_, k) => (k & 1 ? s.knee.gained : s.knee.lost)[k >> 1]);
    this.kneeScale = (s.knee.lost.length - 1) / s.knee.wMax;
    this.sp = new Float64Array(0); this.fA = this.sp; this.fB = this.sp;
    for (const k of ["hiA", "hiB", "hpA", "hpB"]) this[k] = new Float64Array(SUPPLY_CHUNK);
  }
  alloc(n) {
    if (this.supplied && this.sp.length < n) {
      this.sp = new Float64Array(n); this.fA = new Float64Array(n); this.fB = new Float64Array(n);
      if (this.cath) { this.cath.curA = new Float64Array(n); this.cath.curB = new Float64Array(n); }
    }
  }
  reset() {
    if (!this.sa) return;   // AdaaShaper's constructor calls reset first
    this.sa[0] = 0; this.sa[1] = 0; this.sa[2] = this.c;
    this.sb[0] = 0; this.sb[1] = 0; this.sb[2] = this.c;
    this.va = 0; this.vb = 0;
    if (this.supplied) {
      this.gA = this.gB = 1; this.v1 = this.v1Idle; this.v2 = this.v2Idle; this.t = 0;
      for (const h of [this.hiA, this.hiB, this.hpA, this.hpB]) h.fill(1);
      if (this.cath) this.cath.v = 0;
    }
  }
  /** The cathode's rise above its idle volts (0 at fixed bias): for reports and tests. */
  get vk() { return this.cath ? this.cath.v : 0; }
  /** One side's ADAA output for input u; st holds its previous [u, R(u), √(u² + c²)]. */
  side(u, st) {
    const c = this.c, r = hermiteAt(this.rr, this.rm, ADAA_TABLE_SIZE, c, u);
    const s = Math.sqrt(u * u + c * c), d = u - st[0];
    const y = (d > this.minStep || d < -this.minStep)
      ? this.mid + (this.halfSpan * (u + st[0])) / (s + st[2]) + (r - st[1]) / d
      : hermiteAt(this.ty, this.tm, this.size, c, 0.5 * (u + st[0]));
    st[0] = u; st[1] = r; st[2] = s;
    return y;
  }
  process(buf, n) {
    if (this.supplied) { this.processSupply(buf, n); return; }
    const pos = this.pos, charge = this.charge, release = this.release, chargeB = this.chargeB, releaseB = this.releaseB;
    const kB = this.kB, sa = this.sa, sb = this.sb;
    let va = this.va, vb = this.vb, peak = this.drive * this.limit;
    for (let i = 0; i < n; i++) {
      let x = buf[i];
      const ax = x < 0 ? -x : x;
      if (!(ax < 1e15)) x = x > 0 ? 1e15 : x < 0 ? -1e15 : 0;
      else if (ax > peak) peak = ax;
      const ua = x - va, ub = -x - vb;
      buf[i] = this.side(ua, sa) - kB * this.side(ub, sb);
      const oa = ua - pos;
      if (oa > 0) va += charge * oa;
      const ob = ub - pos;
      if (ob > 0) vb += chargeB * ob;
      va *= release; vb *= releaseB;
    }
    this.va = va < 1e-30 ? 0 : va;
    this.vb = vb < 1e-30 ? 0 : vb;
    this.drive = peak / this.limit;
  }
  /**
   * `process` with supply sag, in `SUPPLY_CHUNK` blocks: evaluate sides using
   * chunk-delayed screen scales (`hi`, `hp`), then update screens, C1/C2, and `sp`.
   */
  processSupply(buf, n) {
    if (this.sp.length < n) this.alloc(n);
    const pos = this.pos, charge = this.charge, release = this.release, chargeB = this.chargeB, releaseB = this.releaseB;
    const kB = this.kB, sa = this.sa, sb = this.sb;
    const e1 = this.e1, e2 = this.e2, e3 = this.e3, bias = this.biasV, i0q = this.i0q, invQ = this.invQ, q = 1 / invQ, iOff = i0q * (1 - kB);
    const ratio = this.ratio, rg2 = this.rg2, invVg2 = this.invVg2, g2Off = this.g2Off, k1 = this.k1, k2 = this.k2, gCh = this.gCh;
    const iPre = this.iPre, v1Idle = this.v1Idle, invB = this.invB, iMax = this.iMax, vMin = 0.1 * v1Idle;
    const ich = this.ich, nI = ich.length, vLo = this.vLo, invDv = this.invDv;
    const kneeT = this.kneeT, nK = kneeT.length >> 1, kneeScale = this.kneeScale, sp = this.sp, fA = this.fA, fB = this.fB;
    const hiA = this.hiA, hiB = this.hiB, hpA = this.hpA, hpB = this.hpB;
    const cath = this.cath, cathodic = cath !== null, vk0 = cathodic ? cath.v0 : 0, kRatio = 1 + ratio;
    const ky = cathodic ? cath.ky : null, km = cathodic ? cath.km : null, curA = cathodic ? cath.curA : null, curB = cathodic ? cath.curB : null;
    const size = this.size, c = this.c;
    let va = this.va, vb = this.vb, gA = this.gA, gB = this.gB, v1 = this.v1, v2 = this.v2, t = this.t, vk = cathodic ? cath.v : 0;
    let peak = this.drive * this.limit;
    for (let i0 = 0; i0 < n; i0 += SUPPLY_CHUNK) {
      const end = Math.min(n, i0 + SUPPLY_CHUNK);
      // Each side at its screen: I = s^ex·I(eg1 / s), in the curve's units
      // (grid volts from the bias; current from idle). The cathode's rise
      // (as the last chunk left it) comes off both grids.
      const vkc = vk;
      for (let i = i0, h = t; i < end; i++, h = (h + 1) & SUPPLY_MASK) {
        let x = buf[i];
        const ax = x < 0 ? -x : x;
        if (!(ax < 1e15)) x = x > 0 ? 1e15 : x < 0 ? -1e15 : 0;
        else if (ax > peak) peak = ax;
        const xa = x - va - vkc, xb = -x - vb - vkc, ia = hiA[h], ib = hiB[h];
        const ua = xa * ia + bias * (ia - 1), ub = xb * ib + bias * (ib - 1);
        const fa = hpA[h] * (this.side(ua, sa) + i0q) - i0q;
        const fb = hpB[h] * (this.side(ub, sb) + i0q) - i0q;
        buf[i] = fa - kB * fb;
        fA[i] = fa; fB[i] = fb;
        if (cathodic) {
          // Each side's plate current at B+ (A) from the unrounded curve: `cA` and `cB` below.
          const ka = hpA[h] * (hermiteAt(ky, km, size, c, ua) + i0q) * invQ;
          const kb = hpB[h] * (hermiteAt(ky, km, size, c, ub) + i0q) * invQ;
          curA[i] = ka > iMax ? iMax : ka > 0 ? ka : 0;
          curB[i] = kb > iMax ? iMax : kb > 0 ? kb : 0;
        }
        // Blocking: on the grids' own voltage.
        const oa = xa - pos;
        if (oa > 0) va += charge * oa;
        const ob = xb - pos;
        if (ob > 0) vb += chargeB * ob;
        va *= release; vb *= releaseB;
      }
      // The rectifier's charge and the knee's scale, once a chunk (the
      // reservoir moves a fraction of a volt in one).
      const p = (v1 - vLo) * invDv;
      let iCharge;
      if (p >= nI - 1) iCharge = 0;
      else if (p < 0) iCharge = ich[0] + p * (ich[1] - ich[0]);
      else { const k = p | 0; iCharge = ich[k] + (p - k) * (ich[k + 1] - ich[k]); }
      const kneeK = ((v1Idle - vk0) / (v1 - vk0 - vk)) * kneeScale;
      // The screens' and the plates' offsets from the cathode's rise.
      const g2c = g2Off - vk, spOff = vk0 + vk;
      let returned = 0;   // the cathodes' current lost with the plates in their knee, over the chunk
      for (let i = i0; i < end; i++, t = (t + 1) & SUPPLY_MASK) {
        // Each side's plate current with its plate at B+ (A), and its
        // screen current; the side swinging its plate down loses what the
        // plate cannot take near the knee (sooner as the reservoir sags),
        // and its screen gains part of it.
        let y = buf[i], cA, cB;
        if (cathodic) { cA = curA[i]; cB = curB[i]; y = q * (cA - kB * cB) - iOff; }   // the swing without the rounding, as the currents
        else {
          cA = (fA[i] + i0q) * invQ; cB = (fB[i] + i0q) * invQ;
          cA = cA > iMax ? iMax : cA > 0 ? cA : 0;
          cB = cB > iMax ? iMax : cB > 0 ? cB : 0;
        }
        const w = (y < 0 ? -y : y) * kneeK;
        const kw = w < nK - 1 ? w | 0 : nK - 1;
        const kk = 2 * kw, wf = w - kw, last = kw >= nK - 1;
        const lost = last ? kneeT[kk] : kneeT[kk] + wf * (kneeT[kk + 2] - kneeT[kk]);
        const gained = last ? kneeT[kk + 1] : kneeT[kk + 1] + wf * (kneeT[kk + 3] - kneeT[kk + 1]);
        const down = y > 0 ? cA : cB, left = lost * down, extra = gained * down;
        const dA = y > 0 ? extra : 0, dB = y > 0 ? 0 : extra;
        // The screens, as a share of their idle voltage (to the cathode): the
        // node's sag, the cathode's rise, the gained current's drop in their resistors.
        gA += SCREEN_RELAX * ((v2 + g2c - rg2 * dA) * invVg2 - gA);
        gB += SCREEN_RELAX * ((v2 + g2c - rg2 * dB) * invVg2 - gB);
        const sA = gA > SCREEN_FLOOR ? gA : SCREEN_FLOOR, sB = gB > SCREEN_FLOOR ? gB : SCREEN_FLOOR;
        const ta = sA - 1, tb = sB - 1;
        hiA[t] = 1 / sA; hpA[t] = sA * (1 + ta * (e1 + ta * (e2 + ta * e3)));
        hiB[t] = 1 / sB; hpB[t] = sB * (1 + tb * (e1 + tb * (e2 + tb * e3)));
        // The reservoir and the screen node.
        const iChoke = (v1 - v2) * gCh;
        v1 += k1 * (iCharge - (cA + cB - left) - iChoke);
        v2 += k2 * (iChoke - ratio * (cA + cB) - extra - iPre);
        returned += left - extra;
        if (v1 < vMin) v1 = vMin;
        if (v2 < vMin) v2 = vMin;
        // The plates' headroom to the cathode, against idle.
        sp[i] = (v1 - spOff) * invB;
      }
      if (cathodic) {
        // The cathode: both sides' plates and screens through its resistor and cap, on the
        // chunk's mean current (it moves over milliseconds; a chunk is ≈ 85 µs).
        let sum = 0;
        for (let i = i0; i < end; i++) sum += curA[i] + curB[i];
        const len = end - i0, a = len === SUPPLY_CHUNK ? cath.coef : 1 - Math.exp(-len / cath.tau);
        vk += a * (cath.rk * ((kRatio * sum - returned) / len - cath.ik0) - vk);
      }
    }
    this.va = va < 1e-30 ? 0 : va;
    this.vb = vb < 1e-30 ? 0 : vb;
    this.gA = gA; this.gB = gB; this.v1 = v1; this.v2 = v2; this.t = t;
    if (cathodic) cath.v = vk;
    this.drive = peak / this.limit;
  }
}

/** Plate-knee `shape` with ADAA scaled by the preceding `pushPull` reservoir `from.sp`: y = s·f(x / s). */
class AdaaSupplyShaper extends AdaaShaper {
  constructor(def, from) {
    super(def);
    this.from = from;
  }
  process(buf, n) {
    const ty = this.ty, tm = this.tm, size = this.size, c = this.c, sp = this.from.sp;
    const rr = this.rr, rm = this.rm, mid = this.mid, halfSpan = this.halfSpan, minStep = this.minStep;
    let x1 = this.x1, r1 = this.r1, s1 = this.s1, peak = this.drive * this.limit;
    for (let i = 0; i < n; i++) {
      const sup = sp[i];
      let x = buf[i] / sup;
      const ax = x < 0 ? -x : x;
      if (!(ax < 1e15)) x = x > 0 ? 1e15 : x < 0 ? -1e15 : 0;
      else if (ax > peak) peak = ax;
      const r = hermiteAt(rr, rm, ADAA_TABLE_SIZE, c, x);
      const s = Math.sqrt(x * x + c * c);
      const d = x - x1;
      buf[i] = sup * ((d > minStep || d < -minStep)
        ? mid + (halfSpan * (x + x1)) / (s + s1) + (r - r1) / d
        : hermiteAt(ty, tm, size, c, 0.5 * (x + x1)));
      x1 = x; r1 = r; s1 = s;
    }
    this.x1 = x1; this.r1 = r1; this.s1 = s1;
    this.drive = peak / this.limit;
  }
}

/** `split` stage: runs parallel `branches` on pre-allocated input copies and sums outputs. */
class Split {
  constructor(def, fs) {
    const signs = def.branches.map(polarity);
    if (signs.some((s) => s !== signs[0])) throw new Error("split branches must share polarity");
    this.branches = def.branches.map((b) => new StageChain(b, fs));
    this.src = new Float64Array(0);
    this.work = new Float64Array(0);
  }
  alloc(n) {
    if (this.src.length < n) { this.src = new Float64Array(n); this.work = new Float64Array(n); }
    for (const b of this.branches) b.alloc(n);
  }
  reset() { for (const b of this.branches) b.reset(); }
  process(buf, n) {
    if (this.src.length < n) this.alloc(n);
    const src = this.src, work = this.work;
    for (let i = 0; i < n; i++) src[i] = buf[i];
    this.branches[0].process(buf, n);
    for (let k = 1; k < this.branches.length; k++) {
      for (let i = 0; i < n; i++) work[i] = src[i];
      this.branches[k].process(work, n);
      for (let i = 0; i < n; i++) buf[i] += work[i];
    }
  }
}

/*
 * Bypassed-cathode bias drift (`shape` with `cathode: { ms, k }`):
 *   τ·dv/dt = k·(f(u) − u) − v,   u = x − v
 * Delayed by `SUPPLY_CHUNK` (`hist`) to avoid per-sample table feedback;
 * excess current clamped to ±`DRIFT_SPAN`·(pos + neg) against non-finite input.
 */
const DRIFT_SPAN = 100;

function initDrift(st, def, fs) {
  st.dCoef = 1 - Math.exp(-1 / (def.cathode.ms * 1e-3 * fs));
  st.dK = def.cathode.k;
  st.dMax = DRIFT_SPAN * (def.pos + def.neg);
  st.hist = new Float64Array(SUPPLY_CHUNK);
  st.dd = new Float64Array(0);
}

/** Integrate the chunk's f(u) − u (`st.dd`, i0 to end) into the cathode's shift and its history. */
function driftCathode(st, i0, end) {
  const dd = st.dd, hist = st.hist, coef = st.dCoef, k = st.dK, max = st.dMax;
  let v = st.v, t = st.t;
  for (let i = i0; i < end; i++, t = (t + 1) & SUPPLY_MASK) {
    const d = dd[i];
    v += coef * (k * (d > max ? max : d < -max ? -max : d) - v);
    hist[t] = v;
  }
  st.v = v; st.t = t;
}

class DriftShaper extends Shaper {
  constructor(def, fs) { super(def); initDrift(this, def, fs); this.reset(); }
  reset() { if (this.hist) { this.hist.fill(0); this.v = 0; this.t = 0; } }
  alloc(n) { if (this.dd.length < n) this.dd = new Float64Array(n); }
  process(buf, n) {
    if (this.dd.length < n) this.alloc(n);
    const ty = this.ty, tm = this.tm, size = this.size, half = this.half, c = this.c, hist = this.hist, dd = this.dd;
    let peak = this.drive * this.limit;
    for (let i0 = 0; i0 < n; i0 += SUPPLY_CHUNK) {
      const end = Math.min(n, i0 + SUPPLY_CHUNK);
      for (let i = i0, h = this.t; i < end; i++, h = (h + 1) & SUPPLY_MASK) {
        let x = buf[i];
        if (!(x > -1e15 && x < 1e15)) x = x > 0 ? 1e15 : x < 0 ? -1e15 : 0;
        x -= hist[h];
        const ax = x < 0 ? -x : x;
        if (ax > peak) peak = ax;
        const w = x / (c + ax);
        const p = (w + 1) * half;
        const k = p >= size ? size - 1 : p | 0;
        const t = p - k;
        const y0 = ty[k], y1 = ty[k + 1], m0 = tm[k], m1 = tm[k + 1];
        const dy = y1 - y0;
        const y = y0 + t * (m0 + t * (3 * dy - 2 * m0 - m1 + t * (m0 + m1 - 2 * dy)));
        buf[i] = y;
        dd[i] = y - x;
      }
      driftCathode(this, i0, end);
    }
    this.drive = peak / this.limit;
  }
}

/** `shape` with `cathode` and first-order ADAA. */
class AdaaDriftShaper extends AdaaShaper {
  constructor(def, fs) { super(def); initDrift(this, def, fs); this.reset(); }
  reset() { super.reset(); if (this.hist) { this.hist.fill(0); this.v = 0; this.t = 0; } }
  alloc(n) { if (this.dd.length < n) this.dd = new Float64Array(n); }
  process(buf, n) {
    if (this.dd.length < n) this.alloc(n);
    const ty = this.ty, tm = this.tm, size = this.size, c = this.c, hist = this.hist, dd = this.dd;
    const rr = this.rr, rm = this.rm, mid = this.mid, halfSpan = this.halfSpan, minStep = this.minStep;
    let x1 = this.x1, r1 = this.r1, s1 = this.s1, peak = this.drive * this.limit;
    for (let i0 = 0; i0 < n; i0 += SUPPLY_CHUNK) {
      const end = Math.min(n, i0 + SUPPLY_CHUNK);
      for (let i = i0, h = this.t; i < end; i++, h = (h + 1) & SUPPLY_MASK) {
        let x = buf[i];
        if (!(x > -1e15 && x < 1e15)) x = x > 0 ? 1e15 : x < 0 ? -1e15 : 0;
        x -= hist[h];
        const ax = x < 0 ? -x : x;
        if (ax > peak) peak = ax;
        const r = hermiteAt(rr, rm, ADAA_TABLE_SIZE, c, x);
        const s = Math.sqrt(x * x + c * c);
        const d = x - x1;
        const y = (d > minStep || d < -minStep)
          ? mid + (halfSpan * (x + x1)) / (s + s1) + (r - r1) / d
          : hermiteAt(ty, tm, size, c, 0.5 * (x + x1));
        buf[i] = y;
        dd[i] = y - 0.5 * (x + x1);
        x1 = x; r1 = r; s1 = s;
      }
      driftCathode(this, i0, end);
    }
    this.x1 = x1; this.r1 = r1; this.s1 = s1;
    this.drive = peak / this.limit;
  }
}

/** The grid's peak (V) at which a family member's DC per volt² is read: a Strat's DI peak. */
const DRIFT_REF_V = 0.8;

/** The mean of f(a·sin) − a·sin over a period, f a shaper's table (the cathode's DC drive). */
function meanResidue(ty, tm, size, c, a) {
  const N = 64;
  let s = 0;
  for (let j = 0; j < N; j++) {
    const x = a * Math.sin((2 * Math.PI * (j + 0.5)) / N);
    s += hermiteAt(ty, tm, size, c, x) - x;
  }
  return s / N;
}

/**
 * `shape` with a curve `family` (and a bypassed cathode's drift): its curves
 * (`curves[j]`, on the loads `loads[j]`, ascending; each with its drift
 * `cathodes[j]`) share the stage's axis (`pos`, `neg`) and slope 1 at rest. The
 * stage follows the load its stack reports (`setLoad`, once a block, the
 * Snapshot's `followLoad`): its position, the load's log place among the
 * members (the end ones outside), glides over `smoothMs` and is ramped per
 * sample; the two members either side of it are blended, and so are their
 * drifts' k and time constant (once a block). A family of one is that
 * curve's `DriftShaper`.
 *
 * When its stack drives two tubes from one curve (`setDrift`, the 5E3
 * jumpered), both their DC currents lift the shared cathode: the drift's k is
 * scaled by s = Σ kd(load)·level² over the two / kd(its own load), kd the
 * members' k times their DC per volt² (at DRIFT_REF_V, from their own tables),
 * blended as k is. s glides as the position does; without it, s is 1 exactly.
 */
class FamilyShaper extends Shaper {
  constructor(def, fs) {
    const f = def.family, m = f.curves.length;
    super({ pos: def.pos, neg: def.neg, curve: f.curves[0] });
    this.tys = []; this.tms = [];
    for (const curve of f.curves) {
      const t = shapeTable({ pos: def.pos, neg: def.neg, curve });
      this.tys.push(t.y); this.tms.push(t.m);
    }
    // The top member again: at the top the blend's weight is 0, so every member is reached exactly.
    this.tys.push(this.tys[m - 1]); this.tms.push(this.tms[m - 1]);
    const top = (arr) => Float64Array.from([...arr, arr[m - 1]]);
    this.lnLoads = Float64Array.from(f.loads, Math.log);
    this.cms = top(f.cathodes.map((c) => c.ms));
    this.cks = top(f.cathodes.map((c) => c.k));
    this.kds = top(f.cathodes.map((c, j) => (c.k * meanResidue(this.tys[j], this.tms[j], this.size, this.c, DRIFT_REF_V)) / (DRIFT_REF_V * DRIFT_REF_V)));
    /** The drift's scale (`setDrift`) and its target: 1 with one tube driven. */
    this.ds = 1;
    this.dsTarget = 1;
    this.top = m - 1;
    this.fs = fs;
    this.glide = 1 / (f.smoothMs * 1e-3 * fs);
    initDrift(this, { cathode: f.cathodes[0], pos: def.pos, neg: def.neg }, fs);
    // Its load until its stack reports one (`load`, the builder's), else the bottom member.
    const p = this.place(f.load);
    this.at = this.target = p === p ? p : 0;
    this.reset();
  }
  reset() { if (this.hist) { this.hist.fill(0); this.v = 0; this.t = 0; } }
  alloc(n) { if (this.dd.length < n) this.dd = new Float64Array(n); }
  /** A load's place among the members (0 … m − 1, log between neighbours), or NaN. */
  place(z) {
    if (!(z > 0 && z < Infinity)) return NaN;
    const ln = this.lnLoads, l = Math.log(z);
    if (l <= ln[0]) return 0;
    if (l >= ln[this.top]) return this.top;
    let j = 0;
    while (l > ln[j + 1]) j++;
    return j + (l - ln[j]) / (ln[j + 1] - ln[j]);
  }
  /** The load to follow (ohms); `snap`: at once. A NaN load is ignored. */
  setLoad(z, snap = false) {
    const p = this.place(z);
    if (p !== p) return;
    this.target = p;
    if (snap) this.at = p;
  }
  /**
   * The two tubes this curve stands for, [load0, level0, load1, level1] (their grids' levels re
   * this curve's input), or null for one tube (the scale 1); `snap`: at once. Call after
   * `setLoad`: its own kd is at the load it follows.
   */
  setDrift(d, snap = false) {
    let s = 1;
    if (d) {
      const r = (this.kdAt(this.place(d[0])) * d[1] * d[1] + this.kdAt(this.place(d[2])) * d[3] * d[3]) / this.kdAt(this.target);
      if (r > 0 && r < Infinity) s = r;
    }
    this.dsTarget = s;
    if (snap) this.ds = s;
  }
  /** kd at a place among the members. */
  kdAt(p) {
    const j = p < this.top ? (p > 0 ? p | 0 : 0) : this.top, u = p - j;
    return this.kds[j] + u * (this.kds[j + 1] - this.kds[j]);
  }
  process(buf, n) {
    if (this.dd.length < n) this.alloc(n);
    const size = this.size, half = this.half, c = this.c, hist = this.hist, dd = this.dd, tys = this.tys, tms = this.tms, top = this.top;
    // The position glides to its target over the block's length, ramped across it.
    const p0 = this.at, p1 = p0 + (this.target - p0) * (1 - Math.exp(-n * this.glide)), dp = (p1 - p0) / n;
    // The drift at the block's end position.
    const je = p1 < top ? p1 | 0 : top, ue = p1 - je;
    const ms = this.cms[je] + ue * (this.cms[je + 1] - this.cms[je]);
    if (this.ds !== this.dsTarget) {
      const ds = this.ds + (this.dsTarget - this.ds) * (1 - Math.exp(-n * this.glide));
      this.ds = Math.abs(this.dsTarget - ds) < 1e-9 * this.dsTarget ? this.dsTarget : ds;
    }
    this.dK = (this.cks[je] + ue * (this.cks[je + 1] - this.cks[je])) * this.ds;
    this.dCoef = 1 - Math.exp(-1 / (ms * 1e-3 * this.fs));
    let peak = this.drive * this.limit;
    for (let i0 = 0; i0 < n; i0 += SUPPLY_CHUNK) {
      const end = Math.min(n, i0 + SUPPLY_CHUNK);
      for (let i = i0, h = this.t; i < end; i++, h = (h + 1) & SUPPLY_MASK) {
        let x = buf[i];
        if (!(x > -1e15 && x < 1e15)) x = x > 0 ? 1e15 : x < 0 ? -1e15 : 0;
        x -= hist[h];
        const ax = x < 0 ? -x : x;
        if (ax > peak) peak = ax;
        const w = x / (c + ax);
        const p = (w + 1) * half;
        const k = p >= size ? size - 1 : p | 0;
        const t = p - k;
        const pi = p0 + (i + 1) * dp, j = pi < top ? (pi > 0 ? pi | 0 : 0) : top, u = pi - j;
        let ty = tys[j], tm = tms[j];
        let y0 = ty[k], y1 = ty[k + 1], m0 = tm[k], m1 = tm[k + 1], dy = y1 - y0;
        const ya = y0 + t * (m0 + t * (3 * dy - 2 * m0 - m1 + t * (m0 + m1 - 2 * dy)));
        let y = ya;
        if (u !== 0) {
          ty = tys[j + 1]; tm = tms[j + 1];
          y0 = ty[k]; y1 = ty[k + 1]; m0 = tm[k]; m1 = tm[k + 1]; dy = y1 - y0;
          y = ya + u * (y0 + t * (m0 + t * (3 * dy - 2 * m0 - m1 + t * (m0 + m1 - 2 * dy))) - ya);
        }
        buf[i] = y;
        dd[i] = y - x;
      }
      driftCathode(this, i0, end);
    }
    this.at = p1;
    this.drive = peak / this.limit;
  }
}

/** `network` stage: a `Circuit` rebuilt from its data (`networkStage`), discretized once. */
class NetworkStage {
  constructor({ nodes, input, output, rs, r, c }, fs) {
    const parts = (list, id) => list.map(([a, b], i) => ({ id: `${id}${i}`, a: String(a), b: String(b) }));
    const circuit = new Circuit({
      nodes: Array.from({ length: nodes }, (_, i) => String(i + 1)), input: String(input), output: String(output),
      resistors: parts(r, "R"), capacitors: parts(c, "C"),
    });
    circuit.resistance.set(r.map((e) => e[2]));
    circuit.capacitance.set(c.map((e) => e[2]));
    circuit.sourceResistance = rs;
    circuit.validate();
    this.model = new StateSpaceModel(circuit);
    if (!this.model.update() || !this.model.discretize(fs)) throw new Error("a network stage has no solution");
  }
  reset() { this.model.reset(); }
  process(buf, n) { this.model.process(buf, buf, 0, n); }
}

/**
 * Build one primitive stage from its data description, at rate fs.
 * `supplier`: the last `pushPull` with a supply before it in its chain (a
 * `shape` with `supply` reads its reservoir).
 */
function buildStage(def, fs, supplier) {
  switch (def.type) {
    case "gain": return new Gain(def.g);
    case "hp": return highPass(def.hz, fs);
    case "lp": return lowPass(def.hz, fs);
    case "shelf": return lowShelf(def.hz, def.dcDb, fs);
    case "tilt": return tilt(def.zeroHz, def.poleHz, fs);
    case "resonance": return new Resonance(def.hz, def.qn, def.qd, fs, def.zeroHz);
    case "shape":
      if (def.family) {
        if (def.adaa || def.supply || def.curve || !def.family.cathodes) throw new Error("a curve family is a plain shape with its drift");
        return new FamilyShaper(def, fs);
      }
      if (def.supply) {
        if (!supplier || !def.adaa) throw new Error("a shape with `supply` needs ADAA and a supplied pushPull before it");
        return new AdaaSupplyShaper(def, supplier);
      }
      if (def.cathode) return def.adaa ? new AdaaDriftShaper(def, fs) : new DriftShaper(def, fs);
      return def.adaa ? new AdaaShaper(def) : new Shaper(def);
    case "nfb": return new NfbShaper(def);
    case "block": return new GridBlock(def, fs);
    case "pushPull": return new PushPull(def, fs);
    case "split": return new Split(def, fs);
    case "network": return new NetworkStage(def, fs);
    default: throw new Error(`unknown snapshot stage "${def.type}"`);
  }
}

export function polarity(defs) {
  return defs.reduce((sgn, d) => {
    if (d.type === "split") return sgn * polarity(d.branches[0]);
    return d.type === "gain" && d.g < 0 ? -sgn : sgn;
  }, 1);
}

export class StageChain {
  /**
   * @param {Array<Object>} defs  stage descriptions (see the header)
   * @param {number} fs  the rate the chain runs at
   */
  constructor(defs, fs) {
    this.defs = defs;
    let supplier = null;
    this.stages = defs.map((d) => {
      const s = buildStage(d, fs, supplier);
      if (s instanceof PushPull && s.supplied) supplier = s;
      return s;
    });
  }
  alloc(n) { for (const s of this.stages) s.alloc?.(n); }
  reset() { for (const s of this.stages) s.reset(); }
  process(buf, n) { for (const s of this.stages) s.process(buf, n); }
  /**
   * Peak drive of each shape stage (|x| / smaller limit) since the last
   * read, including those inside split branches. `led` is the chain-strip
   * block the stage lights (its label unless the stage names another).
   */
  takeDrive() {
    const out = [];
    this.stages.forEach((s, i) => {
      if (s instanceof Split) { for (const b of s.branches) out.push(...b.takeDrive().map((d) => ({ ...d, index: i }))); return; }
      if (!(s instanceof Shaper)) return;
      const label = this.defs[i].label ?? "";
      out.push({ index: i, label, led: this.defs[i].led ?? label, drive: s.drive });
      s.drive = 0;
    });
    return out;
  }
}

/**
 * @typedef {Object} SnapshotSpec  (built by `snapshotSpec` in models/snapshots.js)
 * @property {string} id         family/level; a change crossfades
 * @property {Array<Object>} pre   stages before the stack (input: DI full scale)
 * @property {Array<Object>} post  stages after the stack (output: ±1 at full power)
 * @property {number} makeupDb   fixed playback gain at the end
 */

/**
 * Pre- and post-stack nonlinear halves at the oversampled rate, plus base-rate
 * DC blocker, polarity inversion (keeps snapshots in phase), and makeup gain.
 */
export class Snapshot {
  /**
   * @param {SnapshotSpec} spec
   * @param {number} fs  base (context) rate
   * @param {number} maxBlock
   */
  constructor(spec, fs, maxBlock) {
    this.spec = spec;
    this.id = spec.id;
    this.factor = oversamplingFactor(fs);
    this.pre = new StageChain(spec.pre, this.factor * fs);
    this.post = new StageChain(spec.post, this.factor * fs);
    this.dc = highPass(DC_BLOCK_HZ, fs);
    this.gain = polarity(spec.pre) * polarity(spec.post) * 10 ** (spec.makeupDb / 20);
    /** The stages before the stack that follow its load (a curve `family`). */
    this.followers = this.pre.stages.filter((s) => s instanceof FamilyShaper);
    this.follows = this.followers.length > 0;
    this.alloc(maxBlock);
  }
  /**
   * The stack's load (ohms) to the stages that follow it, and with two tubes driven at once its
   * `drift` figures (`StackEngine.probedDrift`, else null); `snap`: at once (a lane loading).
   */
  followLoad(z, snap = false, drift = null) {
    for (const s of this.followers) {
      s.setLoad(z, snap);
      s.setDrift(drift, snap);
    }
  }
  alloc(n) {
    this.pre.alloc(this.factor * n);
    this.post.alloc(this.factor * n);
  }
  reset() {
    this.pre.reset(); this.post.reset(); this.dc.reset();
  }
  processPre(buf, m) {
    this.pre.process(buf, m);
  }
  processPost(buf, m) {
    this.post.process(buf, m);
  }
  finish(out, n) {
    this.dc.process(out, n);
    const g = this.gain;
    for (let i = 0; i < n; i++) out[i] *= g;
  }
}

/** DC blocker after the post-stack half: asymmetric stages make level-dependent DC. */
export const DC_BLOCK_HZ = 8;
