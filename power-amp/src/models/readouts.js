/**
 * What the bench reads off a solved stage (dsp/static-stage.js): idle, full power, what of it is
 * class A, the tubes' dissipation from idle to full power, and the ratings passed.
 */

/**
 * Full power, as the datasheets rate their stages: a pair's with the grids' peaks at 0 V, a single
 * tube's there or at this distortion if it comes first. The distortion goes with it on the page.
 */
export const SINGLE_DISTORTION = 0.1;
/** A side is cut off once a tube's plate current falls under this (A). */
export const CUTOFF_A = 1e-3;
/** Drives between idle and full power where dissipation is looked at: in class AB it peaks part way up. */
const DRIVES = [0.2, 0.4, 0.6, 0.8];
/** Shares of the full drive tried for the distortion's limit, from the top. */
const SEARCH = [0.95, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.05];

/** Where the increasing `f` crosses 0 between `lo` (under) and `hi` (over), to `tol`, by false position (Illinois). */
function crossing(f, lo, hi, flo, fhi, tol) {
  for (let k = 0; k < 40 && hi - lo > tol; k++) {
    const x = (lo * fhi - hi * flo) / (fhi - flo), y = f(x);
    if (Math.abs(x - lo) < 0.5 * tol || Math.abs(hi - x) < 0.5 * tol) return x;
    if (y > 0) { hi = x; fhi = y; flo *= 0.5; } else { lo = x; flo = y; fhi *= 0.5; }
  }
  return 0.5 * (lo + hi);
}

const tubesOf = (r) => (r.b ? [r.a, r.b] : [r.a]);
const most = (r, key) => Math.max(...tubesOf(r).map((t) => t[key]));

/**
 * @param {import("../dsp/static-stage.js").StaticStage} stage
 * @param {number} share  the speaker's share of the output (`delivered` in circuit.js)
 */
export function readouts(stage, share) {
  const { idle } = stage, watts = (r) => share * r.primaryW;
  let full = stage.drive("grid"), limit = "grid";
  if (!stage.pair && full.distortion > SINGLE_DISTORTION) {
    const over = (r) => r.distortion - SINGLE_DISTORTION, most = full.amp;
    limit = "distortion";
    let top = full;
    for (const d of SEARCH) {
      const r = stage.drive(d * most);
      if (over(r) <= 0) {
        full = stage.drive(crossing((amp) => over(stage.drive(amp)), r.amp, top.amp, over(r), over(top), 1e-3 * most));
        break;
      }
      full = top = r;
    }
  }

  const trough = (r) => Math.min(...tubesOf(r).map((t) => t.troughA));
  let classA = full;
  if (trough(full) < CUTOFF_A) {
    const cut = (amp) => CUTOFF_A - trough(stage.drive(amp)), rest = CUTOFF_A - Math.min(...tubesOf(idle).map((t) => t.plateA));
    classA = rest >= 0 ? null : stage.drive(crossing(cut, 0, full.amp, rest, CUTOFF_A - trough(full), 1e-3 * full.amp));
  }

  let hottest = { plateW: most(idle, "plateW"), watts: 0 };
  for (const r of [...DRIVES.map((d) => stage.drive(d * full.amp)), full]) {
    const plateW = most(r, "plateW");
    if (plateW > hottest.plateW) hottest = { plateW, watts: watts(r) };
  }

  return {
    idle, full, limit,
    fullW: watts(full),
    classAW: classA ? watts(classA) : 0, allClassA: classA === full,
    hottest,
    screenW: most(full, "screenW"),
  };
}

/**
 * The maximum ratings passed, a flag each: { what, at, value, max }. `at`: "idle", or "signal"
 * between idle and full power. Volts are to the cathode, at idle: the supply only falls from there.
 */
export function ratingFlags({ idle, full, hottest, screenW }, ratings) {
  const flags = [], signal = { ...ratings, ...ratings.signal };
  const check = (what, at, value, max) => { if (max && value > max) flags.push({ what, at, value, max }); };
  for (const what of ["plateV", "screenV", "plateW", "screenW"]) check(what, "idle", most(idle, what), ratings[what]);
  check("plateW", "signal", hottest.plateW > most(idle, "plateW") ? hottest.plateW : 0, signal.plateW);
  check("screenW", "signal", screenW, signal.screenW);
  const cathode = (r) => Math.max(...tubesOf(r).map((t) => t.plateA + t.screenA));
  check("cathodeA", "idle", cathode(idle), ratings.cathodeA);
  check("cathodeA", "signal", cathode(full), ratings.cathodeA);
  return flags;
}
