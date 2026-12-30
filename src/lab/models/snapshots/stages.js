/**
 * Stage builders shared by every amp snapshot (models/snapshots.js): a
 * triode and a cathode follower from tube models, the phase inverter (long-tail
 * pair or cathodyne) and power stage, presence, the decimator guard; and
 * stages computed from parts: a cathode's gain and bypass shelf, a volume pot with an optional
 * bright cap, a two-channel mixing network, the blocking at a grid fed
 * through a volume pot and a mixing resistor. Units: volts throughout.
 */

import { taper } from "../tapers.js";
import { tubePoint, triodeBias, triodeSmallSignal, pentodeBiasFor, pentodeCathodeBias, sideCurrent, solveIncreasing, TUBE_EL34, TUBE_6L6GC, TUBE_EL84, TUBE_6V6GT } from "../../dsp/tubes.js";
import { supplySpec } from "../../dsp/supply.js";
import { multiply, rootsOf } from "../../dsp/polynomial.js";


/** Pickup volts per digital full scale (DIs sit at −26 dBFS gated RMS, ~63 mV RMS). */
export const DI_VOLTS_PER_FS = 1.25;

/**
 * Common-cathode triode stage from a tube model on its load line (`tube`, `bPlus`,
 * `rPlate`, `rLoad`, `rk`, optional `ck`, `rSource`). Computes cathode-bypass shelf
 * (plus bias drift `cathode` when bypassed), optional `block` (`gridBlock`), curve
 * clipping (`adaa`), inverting gain, and optional `lpHz`/`hpHz`.
 * `rLoad` is `null` for a DC-coupled cathode follower. Output is the plate's
 * open-circuit (Thevenin) voltage, scaled up by `1 + Zs / rLoad`.
 */
export function tubeTriode({ label, led, tube, bPlus, rPlate, rLoad, rk, ck, rSource, lpHz, hpHz, adaa, block }) {
  const curve = triodeCurve({ tube, bPlus, rPlate, rLoad, rk, ck, rSource });
  const op = tubePoint(curve);
  const thevenin = Number.isFinite(rLoad) ? 1 + plateImpedance({ tube, bPlus, rPlate, rk, ck }) / rLoad : 1;
  const st = [];
  let cathode;
  if (ck) {
    const rl = acLoad(rPlate, rLoad);
    const { shelfHz, shelfDb, rkEff } = cathodeStage({ mu: op.mu, rp: op.rp, rl, rk, ck });
    st.push({ type: "shelf", hz: shelfHz, dcDb: shelfDb });
    // The curve's units (slope 1 at rest) to plate current: gain / rl; that
    // current into rk ∥ the tube's cathode impedance, at the shelf's corner.
    cathode = { ms: ck * rkEff * 1e3, k: (op.gain * rkEff) / rl };
  }
  if (block) st.push(gridBlock({ pos: op.pos, ...block }));
  st.push({ type: "shape", label, ...(led && { led }), pos: op.pos, neg: op.neg, curve, ...(adaa && { adaa }), ...(cathode && { cathode }) });
  st.push({ type: "gain", g: -op.gain * thevenin });
  if (lpHz) st.push({ type: "lp", hz: lpHz });
  if (hpHz) st.push({ type: "hp", hz: hpHz });
  return st;
}

/**
 * A triode whose curve follows its plate's AC load (a curve `family`, as its stack
 * probes the load): the tube on each load in `loads` (ascending; each the plate
 * resistor ∥ the network, so each above nothing and under `rPlate`), its cathode
 * bypassed, every curve normalised to slope 1 at rest, then the open-circuit gain
 * once. So a load change moves only the harmonics, never the level: the loaded
 * gain is the stack's, and so is the cathode's shelf. Each member's drift as
 * `tubeTriode`'s, on the cathode node's own resistance `rkNode` (the bias
 * resistance `rk` sets the operating point; a node shared with an idle triode is
 * lower). `load`: where it starts until the stack reports one; `smoothMs`: the
 * glide. Output: the plate's open-circuit voltage.
 */
export function triodeFamily({ label, led, tube, bPlus, rPlate, rk, ck, rkNode = rk, rSource, loads, load, smoothMs, lpHz }) {
  const curves = loads.map((rac) => triodeCurve({ tube, bPlus, rPlate, rLoad: 1 / (1 / rac - 1 / rPlate), rk, ck, rSource }));
  const ops = curves.map(tubePoint);
  const cathodes = ops.map((op, j) => {
    const rkEff = par(rkNode, (op.rp + loads[j]) / (op.mu + 1));
    return { ms: ck * rkEff * 1e3, k: (op.gain * rkEff) / loads[j] };
  });
  // One axis for all: the middle member's.
  const axis = ops[ops.length >> 1];
  const { mu, rp } = triodeSmallSignal({ tube, bPlus, rPlate, rk });
  return [
    {
      type: "shape", label, ...(led && { led }), pos: axis.pos, neg: axis.neg,
      family: { loads: [...loads], curves, cathodes, load, smoothMs },
    },
    { type: "gain", g: -(mu * rPlate) / (rp + rPlate) },
    ...(lpHz ? [{ type: "lp", hz: lpHz }] : []),
  ];
}

/**
 * Cathode follower DC-coupled to triode `from` (`bPlus`, `rk`, `rLoad`).
 * Outputs the cathode's open-circuit (Thevenin) voltage scaled by `1 + Zout / rLoad`.
 */
export function tubeFollower({ label = "CF", tube, bPlus, rk, rLoad, from }) {
  const curve = {
    kind: "follower", tube, bPlus, rk, rLoad,
    gridV: triodeBias(triodeCurve(from)).vp0, rSource: plateImpedance(from),
  };
  const cf = tubePoint(curve);
  const thevenin = Number.isFinite(rLoad) ? 1 + cf.zout / rLoad : 1;
  return [
    { type: "shape", label, pos: cf.pos, neg: cf.neg, curve },
    { type: "gain", g: cf.gain * thevenin },
  ];
}

function triodeCurve({ tube, bPlus, rPlate, rLoad, rk, ck, rSource }) {
  return { kind: "triode", tube, bPlus, rPlate, rLoad, rk, bypassed: !!ck, rSource };
}

const acLoad = (rPlate, rLoad) => (Number.isFinite(rLoad) ? par(rPlate, rLoad) : rPlate);

/** Supply volts that put a triode's plate at `plateV` at idle. */
export function bPlusForPlate({ tube, rPlate, rk, plateV }) {
  const vp = (bPlus) => triodeBias({ tube, bPlus, rPlate, rk }).vp0;
  return solveIncreasing((b) => vp(b) - plateV, plateV, 4 * plateV);
}

/**
 * A `tubeTriode`'s plate output impedance at its operating point: the
 * plate resistor ∥ the tube's rp, plus (μ + 1)·rk for an unbypassed
 * cathode (for a bypassed one, above its bypass corner).
 */
export function plateImpedance(tri) {
  const op = triodeSmallSignal(triodeCurve(tri));
  return par(tri.rPlate, op.rp + (tri.ck ? 0 : (op.mu + 1) * tri.rk));
}

/*
 * Grid conduction resistance: a grid driven past its cathode conducts like a
 * diode with roughly this much series resistance (estimates, from typical
 * grid-current curves). Small beside the source impedances that feed a grid.
 */
export const GRID_R_12AX7 = 2e3;
const GRID_R_POWER = 1e3;

/** Grid-current coupling-cap bias shift (`chargeMs`/`releaseMs` from cap DC paths). */
function gridBlock({ pos, c, rCharge, rRelease }) {
  return { type: "block", pos, chargeMs: c * rCharge * 1e3, releaseMs: c * rRelease * 1e3 };
}

/**
 * Output impedance of one plate of a long-tail-pair PI (large tail): the
 * other triode, seen through the shared cathode, adds its rp and plate
 * load, so one side is rl1 ∥ (2·rp + rl2). The mean of the two sides.
 */
export function ltpOutputImpedance({ rp, rl1, rl2 }) {
  return (par(rl1, 2 * rp + rl2) + par(rl2, 2 * rp + rl1)) / 2;
}

/**
 * The resistance at a master volume's wiper (what drives the PI's grid on
 * the JCM800 and SLO-100): a track `masterTrack` of taper `masterTaper` at
 * `masterAt` (0–1), fed from the stack's output impedance `stackOut`.
 */
export function masterSource({ stackOut, masterTrack, masterTaper, masterAt }) {
  const lower = taper(masterTaper, masterAt) * masterTrack;
  return par(lower, masterTrack - lower + stackOut);
}

/**
 * Input impedance of a long-tail-pair PI whose grid leak `rg` returns to the
 * top of the tail (below the shared cathode resistor `rk`), the other grid
 * at AC ground. The cathode follows the grid at about a half, the tail's
 * top a little less, and the grid leak sees only the difference:
 * Z = rg / (1 − v_tail / v_grid).
 */
export function ltpInputImpedance({ mu, rp, rl1, rl2, rk, rTail, rg }) {
  const a1 = 1 / (rp + rl1), a2 = 1 / (rp + rl2);
  const vK = (mu * a1) / ((mu + 1) * (a1 + a2) + 1 / (rk + rTail));
  return rg / (1 - (vK * rTail) / (rk + rTail));
}

export function ltpCurve({ tube, bPlus, rl1, rl2, rk, rTail, rSource }, rLoad) {
  return { kind: "ltp", tube, bPlus, rl1, rl2, rk, rTail, rLoad, rSource };
}

/**
 * A cathodyne (split-load) PI: `rPlate` from B+ to its plate, `rBias` and
 * `rTail` in series from its cathode to ground, its grid leak returned to their
 * junction. The cathode is its in-phase output, the plate its inverted one.
 */
export function cathodyneCurve({ tube, bPlus, rPlate, rBias, rTail, rSource }, rLoad) {
  return { kind: "cathodyne", tube, bPlus, rPlate, rBias, rTail, rLoad, rSource };
}

/**
 * A cathodyne's source impedances at its outputs, each output's own grid leak
 * (`rLeak`, through its cap) left out and the other's in:
 *   plate    rPlate ∥ (rp + (μ + 1)·RK),          RK = (rBias + rTail) ∥ rLeak
 *   cathode  (rBias + rTail) ∥ ((rp + RP) / (μ + 1)),  RP = rPlate ∥ rLeak
 * What a power grid that conducts alone sees. Loaded alike (the power grids'
 * capacitances), the outputs share one current and stay equal, each seeing
 * R ∥ rp / (μ + 2), R the mean of its two loads (`balanced`).
 */
export function cathodyneOutputImpedance({ mu, rp, rPlate, rBias, rTail }, rLeak) {
  const rk = rBias + rTail;
  return {
    plate: par(rPlate, rp + (mu + 1) * par(rk, rLeak)),
    cathode: par(rk, (rp + par(rPlate, rLeak)) / (mu + 1)),
    balanced: par((rPlate + rk) / 2, rp / (mu + 2)),
  };
}

/**
 * A long-tail-pair PI's whole tail: its tail resistor (`pi.rTail`) does not
 * go to ground but to the feedback node, where the second grid's bypass cap
 * and the feedback resistor meet, and the node goes to ground
 * through its shunt (a resistor, or the presence pot's whole track) and
 * through the feedback resistor and the output transformer's secondary
 * (≈ 0 Ω at DC). So the PI's operating point is solved on the tail plus
 * rShunt ∥ rSeries (`feedback`, `powerSection`'s). The presence cap is open
 * at DC; above its corner the node's impedance falls further, which the
 * curve (solved at mid-band) leaves out.
 */
export function wholeTail(pi, { rSeries, rShunt }) {
  return { ...pi, rTail: pi.rTail + par(rShunt, rSeries) };
}

export const attenuate = (g) => ({ type: "gain", g });

/** A pot's end stops, as shares of its track: 0 and 10 leave a trace of it, so no network divides by zero. */
const END_STOP = 1e-6;
/** A share of a pot's track, kept off its end stops. */
export const offStops = (share) => Math.min(1 - END_STOP, Math.max(END_STOP, share));

export const par = (a, b) => (a * b) / (a + b);

/**
 * Small-signal gain and cathode-bypass shelf for a triode (`ck` optional).
 * Shelf is 0 dB above its corner; below, feedback drops gain to unbypassed.
 */
function cathodeStage({ mu, rp, rl, rk, ck }) {
  const bypassed = (mu * rl) / (rl + rp);
  const unbypassed = (mu * rl) / (rl + rp + (mu + 1) * rk);
  if (!ck) return { gain: unbypassed };
  const rkEff = par(rk, (rp + rl) / (mu + 1));
  return { gain: bypassed, shelfHz: 1 / (2 * Math.PI * rkEff * ck), shelfDb: 20 * Math.log10(unbypassed / bypassed), rkEff };
}

/** 12AX7 interelectrode capacitances, one section (datasheet): grid–cathode, grid–plate. */
export const CAPS_12AX7 = Object.freeze({ cgk: 1.6e-12, cgp: 1.7e-12 });

/**
 * A triode's grid load from a resistor `rFeedback` between its plate and
 * its grid, and its Miller capacitance, by the Miller theorem:
 * rFeedback / (1 + A) and Cgk + (1 + A)·Cgp, A its gain from grid to plate
 * (`mu`, `rp`, AC plate load `rl`). With a bypassed cathode (`rk`, `ck`),
 * A rises from aLow to aHigh across the bypass:
 *   A(s) = aLow + (aHigh − aLow)·s·τ / (1 + s·τ),  τ = rk·ck·aLow / aHigh
 * so the feedback load is exactly r0 = rFeedback / (1 + aLow) in parallel
 * with rx and cx in series: rx = rFeedback / (aHigh − aLow), cx = τ / rx.
 * `cm` takes aHigh: the capacitance matters only far above the bypass.
 */
export function feedbackGridLoad({ mu, rp, rl, rk, ck, rFeedback, cgk, cgp }) {
  const aHigh = (mu * rl) / (rl + rp);
  const aLow = (mu * rl) / (rl + rp + (mu + 1) * rk);
  const tau = (rk * ck * aLow) / aHigh;
  const rx = rFeedback / (aHigh - aLow);
  return { aLow, aHigh, r0: rFeedback / (1 + aLow), rx, cx: tau / rx, cm: cgk + (1 + aHigh) * cgp };
}

/**
 * Fixed volume pot at share `a` of `track` from source `rs`, with optional
 * `bright` cap across the upper track (exact first-order unloaded).
 */
export function volumePot({ a, track, rs, bright }) {
  const lower = a * track, upper = (1 - a) * track;
  const low = lower / (rs + track);
  if (!bright) return [attenuate(low)];
  const high = lower / (rs + lower);
  return [
    { type: "shelf", hz: 1 / (2 * Math.PI * bright * par(upper, rs + lower)), dcDb: 20 * Math.log10(low / high) },
    attenuate(high),
  ];
}

/**
 * Two channels mixed into one grid through equal `r` and caps `caps[k]`
 * (with `miller` to ground). First-order exact assuming ideal wiper sources.
 */
export function mixingNetwork({ r, caps, miller }) {
  const total = caps[0] + caps[1] + miller;
  const cornerHz = 1 / (2 * Math.PI * (r / 2) * total);
  return caps.map((c) => (c === 0
    ? [{ type: "lp", hz: cornerHz }, attenuate(0.5)]
    : [{ type: "shelf", hz: cornerHz, dcDb: 20 * Math.log10((0.5 * total) / c) }, attenuate(c / total)]));
}

/**
 * Long-tail-pair (or cathodyne) PI + push-pull power stage, inside global NFB or not:
 *   pi, piLpHz, couplingHz, otLpHz, load ({ speaker, zOpen }), supply, adaa,
 *   blocking ({ rLeak, rStopper }), tubes, feedback ({ rSeries, rShunt, tapOhm, presence? }),
 *   cut ({ r, c }, optional).
 *
 * `wholeTail` includes the feedback node in the PI tail; `solvedFeedback` returns
 * the static `nfb` stage, `loopGain` (for `speakerLoad` damping), and optional
 * presence `lift`. Without `feedback` the tail returns to ground, there is no
 * `nfb` stage, and the speaker sees the open-loop output impedance. Power grid
 * clipping precedes `speakerLoad`, followed by the open-loop `plateKnee` so
 * impedance peaks compress sooner. Output is ±1 at full power into a resistive load.
 *
 * A `pi` of kind "cathodyne" (`cathodyneCurve`'s parts; no feedback or cut) drives
 * side A from its cathode and side B from its plate. Each side's grid blocks
 * through its own output's impedance; the side curve (one for both) takes their
 * mean for its grid current's drop, and the grids' capacitances the balanced one.
 */
export function powerSection({ pi, piLpHz, couplingHz, otLpHz, load, supply, adaa, blocking: grids, tubes, feedback, cut }) {
  const split = pi.kind === "cathodyne";
  if (split && (feedback || cut)) throw new Error("a cathodyne PI takes no feedback or cut here");
  const curve = split ? cathodyneCurve(pi, grids.rLeak) : ltpCurve(feedback ? wholeTail(pi, feedback) : pi, grids.rLeak);
  const op = tubePoint(curve);
  const blocking = split
    ? cathodyneBlocking(pi, op, grids)
    : { ...grids, rSource: ltpOutputImpedance({ rp: op.rp, rl1: pi.rl1, rl2: pi.rl2 }) };
  const pp = tubePushPull({ ...tubes, couplingHz, blocking, supply });
  const { nfb, loopGain, lift } = feedback ? solvedFeedback({ pi: curve, pp, load, tubes, feedback }) : { loopGain: 0 };
  const knee = plateKnee(pp.side, { ...load, loopGain: 0 });
  return [
    ...(piLpHz ? [{ type: "lp", hz: piLpHz }] : []),
    ...(lift ? [lift] : []),
    ...(nfb ? [nfb] : []),
    { type: "shape", label: "PI", pos: op.pos, neg: op.neg, curve, ...(adaa && { adaa: true }) },
    { type: "gain", g: op.gain },
    { type: "hp", hz: couplingHz },
    ...(cut ? [cutTilt(cut, pi, op.rp, grids.rLeak)] : []),
    powerGridLowPass(pp.side, blocking), pp, ...speakerLoad({ ...load, loopGain }), pp.supply ? { ...knee, supply: true } : knee,
    { type: "lp", hz: otLpHz },
  ];
}

/**
 * A cathodyne's `blocking`: `sides` [A, B] the cathode's and the plate's
 * impedances (each grid's own coupling cap charges through its side's), `rSource`
 * their mean, `rGrid` the balanced one (`cathodyneOutputImpedance`).
 */
function cathodyneBlocking(pi, op, grids) {
  const z = cathodyneOutputImpedance({ mu: op.mu, rp: op.rp, rPlate: pi.rPlate, rBias: pi.rBias, rTail: pi.rTail }, grids.rLeak);
  return { ...grids, rSource: (z.cathode + z.plate) / 2, sides: [z.cathode, z.plate], rGrid: z.balanced };
}

/**
 * A tone cut across the power grids (the AC30's Cut): `r` (its rheostat)
 * in series with `c`, from one grid line to the other, after the coupling
 * caps. In the differential half-circuit each side drives r/2 and 2c from
 * Rs, its plate (rl ∥ rp) in parallel with its grid leak, so
 *   H(s) = (1 + s·r·c) / (1 + s·(r + 2·Rs)·c),
 * r / (r + 2·Rs) above both corners. Rs is the mean of the two sides'.
 * The PI's curve is solved on its grid leaks alone: the cut loads its
 * plates only above its corners, and that loading is taken as linear.
 */
export function cutTilt({ r, c }, { rl1, rl2 }, rp, rLeak) {
  const rs = (par(par(rl1, rp), rLeak) + par(par(rl2, rp), rLeak)) / 2;
  return { type: "tilt", zeroHz: 1 / (2 * Math.PI * r * c), poleHz: 1 / (2 * Math.PI * (r + 2 * rs) * c) };
}

/**
 * Static global NFB (`nfb` stage) + open-tap `loopGain` for `speakerLoad`.
 * Rounds `beta` (12 digits) for shipped tube-table keys. With `presence`, β falls
 * as β₀·(1 + s·τn)/(1 + s·τd) via a pre-NFB `tilt` (1 + s·τd)/(1 + s·τp),
 * τp = (τd + (F − 1)·τn) / F, F = 1 + β₀A (Rf = rSeries, Rs = rShunt):
 *   { r, c }      shunt branch across Rs: τn = c·r, τd = c·(Rf·(Rs + r) + Rs·r) / (Rf + Rs)
 *   { lower, c }  pot as Rs, wiper to ground via c (u = Rs − lower):
 *                 τn = c·u·lower / Rs, τd = c·lower·(Rf + u) / (Rf + Rs)
 */
function solvedFeedback({ pi, pp, load, tubes, feedback }) {
  const { rSeries, rShunt, tapOhm, presence } = feedback;
  const kneeLoad = plateKnee(pp.side, { ...load, loopGain: 0 }).curve.load;
  const beta = Number(((rShunt / (rSeries + rShunt)) * 2 * kneeLoad * tubePoint(pp.side).vFull * Math.sqrt(tapOhm / tubes.raa)).toPrecision(12));
  const curve = { kind: "nfb", pi, side: pp.side, mismatch: tubes.mismatch, load: kneeLoad, beta };
  const op = tubePoint(curve), F = op.feedback;
  const { reOhm: re, nominalOhm } = load.speaker, zo = nominalOhm * load.zOpen;
  let lift = null;
  if (presence) {
    const { r, lower, c } = presence, rf = rSeries, rs = rShunt;
    let tauN, tauD;
    if (lower !== undefined) {
      const u = rs - lower;
      tauN = (c * u * lower) / rs;
      tauD = (c * lower * (rf + u)) / (rf + rs);
    } else {
      tauN = c * r;
      tauD = (c * (rf * (rs + r) + rs * r)) / (rf + rs);
    }
    const tauP = (tauD + (F - 1) * tauN) / F;
    lift = { type: "tilt", zeroHz: 1 / (2 * Math.PI * tauD), poleHz: 1 / (2 * Math.PI * tauP) };
  }
  return {
    nfb: { type: "nfb", label: "NFB", led: "POWER", pos: op.pos, neg: op.neg, curve },
    loopGain: (F - 1) * ((re + zo) / re),
    lift,
  };
}

/** Push-pull pair current imbalance (`1 − mismatch` on side B) to model realistic 2nd-order harmonics. */
export const PUSH_PULL_MISMATCH = 0.04;

/**
 * Push-pull curve rounding factor (`pentodeSide` `round`, tuned by ear) to smooth
 * crossover and prevent high-frequency fizz on sustained notes.
 */
export const PUSH_PULL_ROUND = 1;

/**
 * Push-pull power stage grid side (`pushPull` with `pentodeSide` curves, `supplySpec`,
 * and coupling-cap grid blocking), normalized to ±1 at full power into rated load.
 * Biased for `idleMa` (a fixed bias), or by `cathode` ({ rk, ck }): one bypassed
 * resistor under every tube, the idle point solved on it (`pentodeCathodeBias`),
 * and its drift under drive in `PushPull` (it needs the `supply`). `bPlus` and
 * `screenV` are to ground; the side's are to its cathode. With `blocking.sides`
 * ([A, B] source impedances), side B's grid blocks on its own (`block.b`).
 */
function tubePushPull({ tube, count, bPlus, screenV, raa, idleMa, cathode, mismatch, round, couplingHz, blocking, supply }) {
  if (cathode && !supply) throw new Error("a cathode-biased power stage needs its supply");
  // Rounded to 1 µV: the bias is part of the curve's key in the shipped tube
  // data, and the solve's last bits differ between JS engines (the tube
  // laws' Math.exp): unrounded, a browser missed the shipped power-stage
  // tables and solved them at startup. The plate and screen voltages below
  // follow from it by subtraction alone.
  const round6 = (v) => Math.round(v * 1e6) / 1e6;
  const vk = cathode
    ? round6(pentodeCathodeBias(tube, { bPlus, screenV, rk: cathode.rk, tubes: 2 * count }))
    : 0;
  const bias = cathode ? -vk : round6(pentodeBiasFor(tube, { bPlus, screenV }, idleMa * 1e-3));
  const side = {
    kind: "pentodeSide", tube, count, bPlus: bPlus - vk, screenV: screenV - vk, raa, bias,
    rSource: blocking.rSource + blocking.rStopper / count,
    ...(supply && { rScreen: supply.rScreen }),
    ...(round && { round }),
  };
  const op = tubePoint(side);
  const c = 1 / (2 * Math.PI * couplingHz * blocking.rLeak);
  const blockOn = (rs) => ({
    chargeMs: c * (rs + blocking.rStopper + GRID_R_POWER) * 1e3,
    releaseMs: c * (rs + blocking.rLeak) * 1e3,
  });
  return {
    type: "pushPull", label: "POWER", pos: op.pos, neg: op.neg, side, mismatch, adaa: true,
    ...(supply && { supply: supplySpec(supply, side, op, vk) }),
    ...(cathode && { cathode: { v0: vk, rk: cathode.rk, ms: cathode.rk * cathode.ck * 1e3 } }),
    block: blocking.sides ? { ...blockOn(blocking.sides[0]), b: blockOn(blocking.sides[1]) } : blockOn(blocking.rSource),
  };
}

/**
 * Power tubes' grid capacitances (datasheets): g1 to everything else, and
 * g1 to the plate (multiplied by the stage's gain: the Miller part).
 */
const POWER_GRID_C = new Map([
  [TUBE_EL34, { cin: 15.2e-12, cga: 1.1e-12 }],
  [TUBE_6L6GC, { cin: 10e-12, cga: 0.6e-12 }],
  [TUBE_EL84, { cin: 10.8e-12, cga: 0.5e-12 }],
  [TUBE_6V6GT, { cin: 9.0e-12, cga: 0.7e-12 }],
]);
/** Wiring at each side's grids (an estimate). */
const POWER_GRID_WIRING = 10e-12;

/**
 * Power-grid input capacitance low-pass (`cin + cga·(1 + A)` + wiring) driven by
 * PI plates + grid stoppers, preventing HF aliasing above the audio band. A
 * cathodyne drives it from its balanced impedance (`rGrid`): a corner far above
 * the band, which the chain places at fs/4.
 */
function powerGridLowPass(side, blocking) {
  const { cin, cga } = POWER_GRID_C.get(side.tube);
  const h = 1e-3, cur = (eg1) => sideCurrent(side, eg1);
  const gain = ((cur(side.bias + h) - cur(side.bias - h)) / (2 * h)) * (side.raa / 4);
  const c = side.count * (cin + cga * (1 + gain)) + POWER_GRID_WIRING;
  const r = (blocking.rGrid ?? blocking.rSource) + blocking.rStopper / side.count;
  return { type: "lp", hz: 1 / (2 * Math.PI * r * c) };
}

/** Power-tube plate knee (`pentodePlate`) after `speakerLoad`, scaled by `(Re ∥ Zout) / (R ∥ Zout)`. */
function plateKnee(side, { speaker, zOpen, loopGain }) {
  const zout = outputImpedance({ speaker, zOpen, loopGain });
  const load = par(speaker.reOhm, zout) / par(speaker.nominalOhm, zout);
  const curve = { kind: "pentodePlate", side, load };
  const { pos, neg } = tubePoint(curve);
  return { type: "shape", label: "PLATE", led: "POWER", pos, neg, curve, adaa: true };
}

/**
 * Speaker-load interaction from closed-loop Zout = Zo / (1 + βA) against Re, exactly:
 *   H(s) = Zspk / (Zspk + Zout) · (Re + Zout) / Re,
 * a second-order stage for each resonance and a first-order one for each coil section (models/speakers.js).
 * 1 at DC; sits between grid clipping and `plateKnee`.
 */
export function speakerLoad({ speaker, zOpen, loopGain }) {
  const zeros = loadSections(speaker, 0), poles = loadSections(speaker, outputImpedance({ speaker, zOpen, loopGain }));
  return [
    ...poles.cones.map(({ hz, q }, i) => ({ type: "resonance", hz, zeroHz: zeros.cones[i].hz, qn: zeros.cones[i].q, qd: q })),
    ...poles.coils.map((poleHz, i) => ({ type: "tilt", zeroHz: zeros.coils[i], poleHz })),
  ];
}

/**
 * Where Zspk + `ohms` is zero: `cones`, a frequency and a Q for each resonance, and `coils`, a
 * frequency for each coil section, both rising. The coils' are the highest real roots.
 */
function loadSections({ reOhm, coils, resonances }, ohms) {
  // In units of 1 kHz, to keep the coefficients near each other. Each section over its own denominator.
  const w0 = 2 * Math.PI * 1000;
  const parts = [
    ...coils.map(({ l, r }) => ({ over: [1, r / (l * w0)], top: [r, 0] })),
    ...resonances.map(({ r, l, c }) => ({ over: [1, 1 / (r * c * w0), 1 / (l * c * w0 * w0)], top: [1 / (c * w0), 0] })),
  ];
  const product = (skip) => parts.reduce((p, { over }, i) => (i === skip ? p : multiply(p, over)), [1]);
  const sum = product(-1).map((v) => (reOhm + ohms) * v);
  parts.forEach(({ top }, i) => { const p = multiply(product(i), top); p.forEach((v, j) => { sum[sum.length - p.length + j] += v; }); });
  const roots = rootsOf(sum.map((v) => v / sum[0])), flat = ([x, y]) => Math.abs(y) < 1e-9 * Math.hypot(x, y);
  const real = roots.filter(flat).map(([x]) => -x).sort((p, q) => p - q), coil = real.splice(real.length - coils.length);
  const cones = roots.filter((z) => !flat(z) && z[1] > 0).map(([x, y]) => [-2 * x, x * x + y * y]);
  for (let i = 0; i < real.length; i += 2) cones.push([real[i] + real[i + 1], real[i] * real[i + 1]]);
  if (coil.length !== coils.length || cones.length !== resonances.length) throw new Error("a speaker's impedance has no such sections");
  return {
    coils: coil.map((x) => 1000 * x),
    cones: cones.map(([s, p]) => ({ hz: 1000 * Math.sqrt(p), q: Math.sqrt(p) / s })).sort((p, q) => p.hz - q.hz),
  };
}

function outputImpedance({ speaker, zOpen, loopGain }) {
  return (speaker.nominalOhm * zOpen) / (1 + loopGain);
}

/** Open-loop output impedance of a pentode/beam-tetrode push-pull stage relative to rated load. */
export const PENTODE_Z_OPEN = 6;

/**
 * Two first-order low-passes at `hz` on saturated pre-stack halves to suppress
 * ultrasonic aliasing before PI/power clipping (omitted in amp bypass).
 */
export function decimatorGuard(hz) {
  return [{ type: "lp", hz }, { type: "lp", hz }];
}

/**
 * Coupling-cap grid blocking fed through a volume pot (`a`, `track`, `rs`) and
 * mixing resistor `rMix` (`rShunt` is the grid's other DC path to ground).
 */
export function potMixerBlock({ a, track, rs, rMix, rShunt, c }) {
  const lower = a * track, upper = (1 - a) * track;
  return {
    c,
    rCharge: rs + upper + par(lower, rMix + GRID_R_12AX7),
    rRelease: rs + upper + par(lower, rMix + rShunt),
  };
}

/** The Depth pot added to a feedback amp: at 0 it is out of the circuit. */
const DEPTH = Object.freeze({ pot: 1e6, taper: "A" });

/**
 * A `powerSection` with a Depth control (0–10) in its feedback, or as it is without
 * feedback or at 0. Z = R ∥ C in series with the feedback divider scales β by
 * (1 + sτ) / (1 + xsτ)·x, x = Rt / (Rt + R), τ = R·C, so the closed loop, with F
 * its feedback factor, rises below the corner by F / (1 + (F − 1)·x): a shelf.
 * `series`: the feedback resistor and its shunt, in series as the network sees them.
 */
export function withDepth(power, { series, cap }, depth) {
  const nfb = power.find((d) => d.type === "nfb"), r = taper(DEPTH.taper, depth / 10) * DEPTH.pot;
  if (!nfb || !(r > 0)) return power;
  const rt = series, x = rt / (rt + r), tau = r * cap, f = tubePoint(nfb.curve).feedback, closed = 1 + (f - 1) * x;
  return [{ type: "shelf", hz: closed / (f * x * tau) / (2 * Math.PI), dcDb: 20 * Math.log10(f / closed) }, ...power];
}
