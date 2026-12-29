/**
 * Power supply and sag spec builder (`supply` on `PushPull` in snapshot-chain.js).
 * Runs once per spec (not per sample). Models reservoir C1 (fed by averaged
 * rectifier `ich(V)`), choke DC resistance `rChoke` into screen node C2 (plus
 * fixed `iPre`), and per-tube `rScreen`; the bias is fixed, or a bypassed
 * cathode resistor's (`PushPull`'s `cathode`):
 *   C1·dV1/dt = ich(V1) − Iplates − (V1 − V2)/Rch
 *   C2·dV2/dt = (V1 − V2)/Rch − Iscreens − iPre
 *
 * Amp parts: `rectifier` (`RECT_SILICON` | `RECT_GZ34` | `RECT_5Y3`), `bridge`, `mainsV`,
 * `mainsHz`, optional `hvAc` (else solved for idle B+), `rSec`, `rPri`, `c1`,
 * `rChoke`, `c2`, `rScreen`, `iPre`.
 */

import { fullPower, pentodeCurrent, plateLoss, screenCurrent, solveIncreasing } from "./tubes.js";

export const RECT_SILICON = Object.freeze({ kind: "silicon", vf: 0.8 });

/**
 * GZ34 (5AR4) Child's-law vacuum rectifier (i = k·v^1.5 per anode,
 * 17 V drop at 250 mA; winding sets B+).
 */
export const RECT_GZ34 = Object.freeze({ kind: "vacuum", k: 0.25 / 17 ** 1.5 });

/**
 * 5Y3GT, the same law: 50 V drop at 125 mA per plate (the ratings of GE
 * ET-T965 1955, Tung-Sol 1959 and RCA 1961). GE's plate characteristic gives
 * 49.8 V (Child's law within 3 % rms up to 115 V); RCA's 1951 chart draws
 * ≈ 20 % less current (57 V at 125 mA).
 */
export const RECT_5Y3 = Object.freeze({ kind: "vacuum", k: 0.125 / 50 ** 1.5 });

/** Integration steps per mains half-cycle. */
const STEPS = 64;

/**
 * C1's mean voltage at steady state with a constant load `iLoad` (A),
 * starting from `v0`. `r`: { vPk, rs, vf, k, mainsHz, c1 }: the winding's
 * peak volts and the path's resistance; a silicon path's drop `vf`, or a
 * vacuum diode's perveance `k`.
 */
export function meanVoltage(r, iLoad, v0 = r.vPk - (r.vf ?? 0)) {
  const dt = 1 / (2 * r.mainsHz * STEPS), kc = dt / r.c1;
  let v = v0, last = Infinity, vd = 0;
  for (let cycle = 0; cycle < 4000; cycle++) {
    let sum = 0;
    for (let j = 0; j < STEPS; j++) {
      const e = r.vPk * Math.sin((Math.PI * (j + 0.5)) / STEPS) - v;
      let i = 0;
      if (r.k) {
        // e = rs·i + vd with i = k·vd^1.5: Newton on vd (convex, increasing).
        if (e > 0) {
          const a = r.rs * r.k;
          vd = vd > 0 && vd < e ? vd : e;
          for (let it = 0; it < 40; it++) {
            const sq = Math.sqrt(vd), g = vd + a * vd * sq - e;
            const step = g / (1 + 1.5 * a * sq);
            vd = Math.min(e, Math.max(1e-12, vd - step));
            if (Math.abs(step) < 1e-10 * e) break;
          }
          i = r.k * vd * Math.sqrt(vd);
        }
      } else if (e > r.vf) {
        i = (e - r.vf) / r.rs;
      }
      v += kc * (i - iLoad);
      sum += v;
    }
    const mean = sum / STEPS;
    if (Math.abs(mean - last) < 1e-7 * r.vPk) return mean;
    last = mean;
  }
  return last;
}

/** The rectifier's parameters for `meanVoltage`, set so that C1 sits at `bPlus` with `iIdle` drawn. */
export function rectifierFor(s, iIdle, bPlus) {
  const rs = (vAc) => s.rSec + s.rPri * (vAc / s.mainsV) ** 2;
  const at = (vAc) => ({ vPk: vAc * Math.SQRT2, rs: rs(vAc), mainsHz: s.mainsHz, c1: s.c1 });
  if (s.rectifier.kind === "vacuum") {
    const k = s.rectifier.k;
    if (s.hvAc) return { ...at(s.hvAc), k, vf: 0 };
    const vAc = solveIncreasing((va) => meanVoltage({ ...at(va), k, vf: 0 }, iIdle) - bPlus, bPlus / Math.SQRT2 * 0.9, bPlus / Math.SQRT2 * 2);
    return { ...at(vAc), k, vf: 0 };
  }
  const vf = s.rectifier.vf * (s.bridge ? 2 : 1);
  if (s.hvAc) return { ...at(s.hvAc), vf };
  const vAc = solveIncreasing((va) => meanVoltage({ ...at(va), vf }, iIdle) - bPlus, bPlus / Math.SQRT2 * 0.9, bPlus / Math.SQRT2 * 2);
  return { ...at(vAc), vf };
}

const ICH_POINTS = 65;
const LOADS = 24;

/**
 * `ich(V)` as a table uniform in V: { vLo, vHi, table } (table[0] at vLo,
 * the last at vHi, where no current flows). The loads run up to `iMax`,
 * denser near none.
 */
export function chargeTable(rect, iMax) {
  const I = [], V = [];
  let v = rect.vPk - rect.vf;
  for (let k = 0; k <= LOADS; k++) {
    const i = iMax * (k / LOADS) ** 2;
    v = meanVoltage(rect, i, v);
    I.push(i); V.push(v);
  }
  const vLo = V[LOADS], vHi = V[0], table = [];
  for (let n = 0; n < ICH_POINTS; n++) {
    const vn = vLo + ((vHi - vLo) * n) / (ICH_POINTS - 1);
    let k = 1;
    while (k < LOADS && V[k] > vn) k++;
    // V falls as I rises: interpolate between the loads around vn.
    const t = (V[k - 1] - vn) / (V[k - 1] - V[k]);
    table.push(I[k - 1] + t * (I[k] - I[k - 1]));
  }
  table[ICH_POINTS - 1] = 0;
  return { vLo, vHi, table };
}

const KNEE_POINTS = 65;
const KNEE_SPAN = 4;

/**
 * What the plates leave as they near their knee, and what their screens then gain (`plateLoss`, on the
 * rated load), as shares of the side's plate current at B+, against the unclipped swing in units of the
 * full-power swing vFull: { wMax, lost, gained }.
 */
function kneeTables(side, vFull) {
  const wMax = (KNEE_SPAN * fullPower(side).uFull) / vFull, lost = [0], gained = [0];
  for (let n = 1; n < KNEE_POINTS; n++) {
    const p = plateLoss(side, (wMax * vFull * n) / (KNEE_POINTS - 1));
    lost.push(p.lost); gained.push(p.gained);
  }
  return { wMax, lost, gained };
}

const SPECS = new Map();

/**
 * A tube push-pull stage's `supply` (see `PushPull`): `parts` the amp's
 * supply, `side` the stage's `pentodeSide` curve (with the screen resistor
 * in it: its static drop is the curve's), `op` its point (`tubePoint`:
 * idle, full, vFull). The reservoir sits at the side's B+ at idle, each
 * screen at the side's screenV. A cathode-biased side's B+ and screenV are
 * to its cathode, `cathodeV` above ground at idle: the reservoir and the
 * screen node (`v1`, `v2`) are to ground. Cached by its inputs: every
 * level of an amp shares one.
 */
export function supplySpec(parts, side, op, cathodeV = 0) {
  const key = JSON.stringify([parts, side, op.idle, op.full, op.vFull, cathodeV]);
  let spec = SPECS.get(key);
  if (spec) return spec;
  const { tube, bias, screenV, bPlus } = side;
  const r = screenCurrent(tube, bias, screenV, bPlus) / pentodeCurrent(tube, bias, screenV, bPlus);   // the screens' share, at idle
  const i0 = op.idle;   // a side's idle plate current (all its tubes)
  const iIdle = 2 * i0 * (1 + r) + parts.iPre;
  const v1 = side.bPlus + cathodeV;
  const rect = rectifierFor(parts, iIdle, v1);
  // Both sides at full current, screens included: more than the stage can draw on average.
  const ich = chargeTable(rect, 2 * op.full * (1 + r) + parts.iPre);
  const v2 = v1 - parts.rChoke * (2 * r * i0 + parts.iPre);
  spec = {
    c1: parts.c1, c2: parts.c2, rChoke: parts.rChoke, rScreen: parts.rScreen, iPre: parts.iPre,
    screenRatio: r, count: side.count, ex: tube.ex,
    // The law's current goes by the grid and the plate's field together: the bias with B+'s share in it.
    bias: bias + (bPlus - tube.eref) / tube.mua,
    v1, v2, vg2: side.screenV,
    i0, q: side.raa / 4 / op.vFull,
    iMax: 1.5 * op.full,   // a side's current past this is far into grid conduction (bad input): held here
    ich, knee: kneeTables(side, op.vFull),
    rect: { vPk: rect.vPk, rs: rect.rs, ...(rect.k ? { k: rect.k } : { vf: rect.vf }) },
  };
  SPECS.set(key, spec);
  return spec;
}

/**
 * C1's mean voltage with a steady load (A), from a spec's `ich` table (as
 * the stage settles): for reports and tests.
 */
export function settledVoltage(spec, iLoad) {
  const { vLo, vHi, table } = spec.ich, n = table.length, dv = (vHi - vLo) / (n - 1);
  if (iLoad <= 0) return vHi;
  for (let k = n - 1; k > 0; k--) {
    if (table[k - 1] >= iLoad) return vLo + dv * (k - 1 + (table[k - 1] - iLoad) / (table[k - 1] - table[k]));
  }
  return vLo - (iLoad - table[0]) / ((table[0] - table[1]) / dv);
}
