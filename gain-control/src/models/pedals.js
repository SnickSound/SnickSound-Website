/**
 * The pedal in front of V1: boosts and overdrives, for how hard and with what
 * voicing they push it. Each is its circuit's filters and gains from published
 * part values, around one static clipping curve fitted to its diodes, op-amp or
 * transistor. Left out: buffers, op-amp bandwidth, noise, and corners
 * outside the audio band. For listening only, never plotted.
 *
 * Volts in, volts out, from an output impedance too low to matter at V1's grid stopper.
 * No DOM access (AudioWorklet-safe).
 */

import { taper } from "../../../src/lab/models/tapers.js";
import { attenuate, par } from "../../../src/lab/models/snapshots/stages.js";

/** The clipping stage's name in the engine's drive readings (the chain strip's light). */
export const PEDAL_LED = "PEDAL";

const hzOf = (tau) => 1 / (2 * Math.PI * tau);
const clip = (o) => ({ type: "shape", label: PEDAL_LED, ...o });
/** A pot's leg in a network, which takes no 0 Ω. */
const leg = (r) => Math.max(10, r);

/** The time constants of 1 + p·s + q·s², both real. */
function taus(p, q) {
  const slow = (p + Math.sqrt(p * p - 4 * q)) / 2;
  return q > 0 ? [slow, q / slow] : [p];
}

/** g·Π(1 + s·zero) / Π(1 + s·pole), by time constants, no more zeros than poles. */
function rational(g, zeros, poles) {
  const z = [...zeros].sort((a, b) => b - a), p = [...poles].sort((a, b) => b - a);
  return [attenuate(g), ...p.map((tau, i) => (i < z.length ? { type: "tilt", zeroHz: hzOf(z[i]), poleHz: hzOf(tau) } : { type: "lp", hz: hzOf(tau) }))];
}

/** A volume pot, `rs` ahead of it and `load` on its wiper: its loss with `x` of the track under the wiper. */
const volume = ({ rs, pot, load }, x) => { const low = par(leg(pot * x), load); return attenuate(low / (rs + pot * (1 - x) + low)); };

// --- Tube Screamer and SD-1: one circuit, other values -------------------------------------

/**
 * 1N914s across the feedback resistor `rf`, `n` in series: within about 1 dB of the
 * diodes' own law. A larger `rf` starts them sooner under the same limit: a softer knee,
 * in steps of 0.1, so that near Drive settings share a curve.
 */
const siliconKnee = (rf, n) => ({ limit: 0.44 * n, k: Math.max(1, Math.round(19 - 8.7 * Math.log10(rf / n / 51e3)) / 10) });

/**
 * A non-inverting op-amp with diodes in its feedback: the input itself, clean, plus
 * what the feedback adds, cut below 720 Hz and clipped.
 * @param {{ rf: number, cf: number, up: number, down: number }} o  `up`, `down`: diodes in series each way
 */
function feedbackClipper({ rf, cf, up, down }) {
  const r = 4.7e3, c = 47e-9, pos = siliconKnee(rf, up), neg = siliconKnee(rf, down);
  return {
    type: "split",
    branches: [[], [
      { type: "hp", hz: hzOf(r * c) }, attenuate(rf / r), { type: "lp", hz: hzOf(rf * cf) },
      clip({ pos: pos.limit, neg: neg.limit, kPos: pos.k, kNeg: neg.k }),
    ]],
  };
}

/**
 * The tone control: `rs` and `c`, a low-pass, into an op-amp, and the pot between the
 * op-amp's inputs with `rw` and `cw` from its wiper to ground: more treble cut at the one
 * end, treble gain at the other. `rf`, `cf`: the feedback. `rb`: the op-amp's bias. Exact.
 */
function toneControl({ rs, c, rb = Infinity, pot, rw, cw, rf, cf = 0 }, tone) {
  const wiper = cw * (rw + pot * tone * (1 - tone)), lift = cw * rf * tone, cut = cw * rs * (1 - tone), fb = rf * cf, dc = 1 + rs / rb;
  return rational(1 / dc, taus(wiper + fb + lift, wiper * fb), [
    ...taus((dc * wiper + rs * c + cut) / dc, (rs * c * wiper) / dc), ...(fb ? [fb] : []),
  ]);
}

// TS808. Its W-taper Tone pot is taken as linear: the same at both ends and in the middle.
function tubeScreamer({ gain, tone, level }) {
  return [
    { type: "hp", hz: hzOf(20e-9 * 446e3) }, { type: "hp", hz: hzOf(1e-6 * 10e3) },
    feedbackClipper({ rf: 51e3 + 500e3 * taper("A", gain), cf: 51e-12, up: 1, down: 1 }),
    ...toneControl({ rs: 1e3, c: 220e-9, rb: 10e3, pot: 20e3, rw: 220, cw: 220e-9, rf: 1e3 }, tone),
    volume({ rs: 1e3, pot: 100e3, load: 510e3 }, taper("A", level)),
  ];
}

// Three diodes, two one way and one the other. Which half gets the two is our guess.
function sd1({ gain, tone, level }) {
  return [
    { type: "hp", hz: hzOf(18e-9 * 100e3) },
    feedbackClipper({ rf: 33e3 + 1e6 * gain, cf: 47e-12, up: 2, down: 1 }),
    ...toneControl({ rs: 10e3, c: 18e-9, pot: 20e3, rw: 470, cw: 27e-9, rf: 10e3, cf: 10e-9 }, tone),
    volume({ rs: 10e3, pot: 10e3, load: 100e3 }, level),
  ];
}

// --- Klon Centaur ---------------------------------------------------------------------------

/** The summing op-amp's input, a virtual ground, as the ohms its currents are read over. */
const SUM = 1;

/** What the input feeds: the gain op-amp (node 3) and, by way of the Gain pot's second gang, the clean paths' sum (node 5). */
function centaurInput(gain, output) {
  const pot = 100e3;
  return {
    type: "network", nodes: 10, input: 1, output, rs: 1,
    r: [
      [2, 3, 10e3], [3, 0, leg(pot * gain)],                                     // to the gain op-amp
      [2, 4, 1.5e3], [4, 5, 15e3],                                               // the bass, always clean
      [1, 6, 5.1e3], [6, 0, 1.5e3], [7, 0, 1e3], [6, 8, leg(pot * gain)], [8, 0, leg(pot * (1 - gain))],   // the clean signal, less of it as Gain goes up
      [8, 5, 27e3], [8, 9, 22e3], [8, 10, 12e3], [5, 0, SUM],
    ],
    c: [[1, 2, 100e-9], [2, 3, 68e-9], [4, 0, 1e-6], [1, 6, 68e-9], [6, 7, 390e-9], [9, 5, 2.2e-9], [10, 5, 27e-9]],
  };
}

function centaur({ gain, tone, level }) {
  // The gain op-amp: 422k ∥ 390 pF over 15k ∥ 82 nF, the rest of the pot and 2k.
  const rest = 2e3 + 100e3 * (1 - gain), k = 422e3 / (15e3 + rest), slow = 15e3 * 82e-9, high = 422e3 * 390e-12, low = (rest * slow) / (15e3 + rest);
  const amp = rational(1 + k, taus((high + low + k * slow) / (1 + k), (high * low) / (1 + k)), [high, low]);
  // The treble shelf: 100k in and back, 3.9 nF to the pot between 1.8k (in) and 4.7k (back).
  const g = 1 / 100e3, gIn = 1 / (1.8e3 + 10e3 * (1 - tone)), gBack = 1 / (4.7e3 + 10e3 * tone), shelf = (to) => (3.9e-9 * (g + to)) / (g * (gIn + gBack));
  const sum = 392e3;
  return [
    {
      type: "split",
      branches: [
        // Its 1N34As to ground, after 1k: a soft knee under a low limit.
        [centaurInput(gain, 3), ...amp, attenuate(0.92), clip({ pos: 0.32, neg: 0.32, kPos: 1.15, kNeg: 1.15 }), attenuate(sum / 47e3)],
        [centaurInput(gain, 5), attenuate(sum / SUM)],
      ],
    },
    { type: "lp", hz: hzOf(sum * 820e-12) },
    ...rational(1, [shelf(gIn)], [shelf(gBack)]),
    volume({ rs: 560, pot: 10e3, load: 100e3 }, level),
  ];
}

// --- Micro Amp --------------------------------------------------------------------------------

/** How near its rails a TL061 swings on 9 V: ±3 V around the middle. */
const MICRO_AMP_SWING = 3;

/** The reverse-log pot, as a 05A track from its other end. */
const microAmpGain = (gain) => 1 + 56e3 / (2.7e3 + 500e3 * taper("A05", 1 - gain));

const microAmp = ({ gain }) => [
  attenuate(microAmpGain(gain)),
  clip({ pos: MICRO_AMP_SWING, neg: MICRO_AMP_SWING, kPos: 8, kNeg: 8 }),
  attenuate(10e3 / 10.47e3),
];

// --- Treble booster -----------------------------------------------------------------------------

/**
 * A Rangemaster: one germanium transistor, whose 9.6k input loads the pickup. The pickup's
 * inductance and the input cap then make a peak, not a plain high-pass: that is its
 * mid push. The transistor idles near one end of its swing: it clips at 2.2 V one way
 * and 5.8 V the other (a simulated OC44 stage at 0.22 mA).
 */
const RANGEMASTER = Object.freeze({ zIn: 9.6e3, gain: 87, up: 5.8, down: 2.2, outCap: 10e-9 });
/** A middling humbucker. A clip's own pickup isn't known this closely. */
const PICKUP = Object.freeze({ r: 7e3, l: 3.5 });

/** The input cap: the stock 5 nF at 8, larger below it (80 nF at 0). */
const inputCap = (tone) => 5e-9 * 2 ** ((8 - 10 * tone) / 2);

/** The band the pickup and the input cap leave: its middle (Hz), Q, and gain there. */
function boosterBand(tone) {
  const c = inputCap(tone), r = PICKUP.r + RANGEMASTER.zIn;
  return { hz: hzOf(Math.sqrt(PICKUP.l * c)), q: Math.sqrt(PICKUP.l / c) / r, g: RANGEMASTER.zIn / r };
}

/** Where its bass cut starts: 3 dB down on the peak's low side (Hz). */
function hiPassHz(tone) {
  const { hz, q } = boosterBand(tone), h = 1 / (2 * q);
  return hz * (Math.sqrt(1 + h * h) - h);
}

function trebleBooster({ gain, tone }) {
  const { hz, q, g } = boosterBand(tone);
  return [
    // A band-pass of that Q: the pair is one of Q 1/2, which the resonance trades for its own.
    { type: "hp", hz }, { type: "lp", hz }, { type: "resonance", hz, qn: 0.5, qd: q },
    attenuate(-(g / q) * RANGEMASTER.gain),
    clip({ pos: RANGEMASTER.up, neg: RANGEMASTER.down, kPos: 3, kNeg: 2.7 }),
    attenuate(taper("A", gain)),
  ];
}

// ---------------------------------------------------------------------------------------------------

const knob = (id, label, stock, hint) => Object.freeze({ id, label, stock, hint });
const pedal = (o) => Object.freeze({ ...o, knobs: Object.freeze(o.knobs) });

/**
 * `name`: on the chain strip and the schematic. `knobs`: the ones it has, by the three every
 * pedal shares ("gain", "tone", "level"), with a starting point in front of a high-gain amp.
 * `hint`: under the knob, a line or its reading as it turns. `outCap`: an output cap small enough for V1's grid current to charge.
 */
export const PEDALS = Object.freeze({
  ts: pedal({
    label: "Tube Screamer", name: "TS", stages: tubeScreamer,
    about: "Cuts the lows before it clips and rolls off the highs after: a tight mid push. For high gain, Drive low and Level high.",
    knobs: [knob("gain", "DRIVE", 1), knob("tone", "TONE", 5), knob("level", "LEVEL", 10)],
  }),
  sd1: pedal({
    label: "SD-1 Super Overdrive", name: "SD-1", stages: sd1,
    about: "The Tube Screamer's circuit with a third diode: one side of the wave clips later than the other. A little less bass gets in.",
    knobs: [knob("gain", "DRIVE", 1), knob("tone", "TONE", 5), knob("level", "LEVEL", 10)],
  }),
  klon: pedal({
    label: "Klon Centaur", name: "KLON", stages: centaur,
    about: "Germanium clipping blended with the clean signal, which gives way as Gain goes up. Plenty of output to push V1 with.",
    knobs: [knob("gain", "GAIN", 2), knob("tone", "TREBLE", 5), knob("level", "OUTPUT", 5)],
  }),
  microamp: pedal({
    label: "Micro Amp", name: "MICRO AMP", stages: microAmp,
    about: "The same signal, only louder. It clips when its 9V supply runs out, around 3V: past where V1 does.",
    knobs: [knob("gain", "GAIN", 7, ({ gain }) => `+${(20 * Math.log10(microAmpGain(gain / 10) * (10 / 10.47))).toFixed(1)}dB`)],
  }),
  treble: pedal({
    label: "Treble Booster", name: "BOOSTER", stages: trebleBooster, outCap: RANGEMASTER.outCap,
    about: "A Rangemaster-style germanium stage. It loads the pickup, so it lifts the upper mids. Hi-pass sets how much bass is left: 8 is the original's 5nF cap.",
    knobs: [knob("gain", "BOOST", 6), knob("tone", "HI-PASS", 8, ({ tone }) => { const hz = hiPassHz(tone / 10); return `Cuts below ${hz >= 1000 ? `${(hz / 1000).toFixed(1)}kHz` : `${Math.round(hz / 10) * 10}Hz`}`; })],
  }),
});

export const PEDAL_IDS = Object.freeze(Object.keys(PEDALS));
export const DEFAULT_PEDAL = "ts";
/** The knobs' step: a change of one is another version of the amp (`audioSpec`), faded to. */
export const PEDAL_STEP = 0.5;

export const stockKnobs = (id) => Object.fromEntries(PEDALS[id].knobs.map((k) => [k.id, k.stock]));

/**
 * A pedal's stages, volts to volts.
 * @param {string} id
 * @param {Object<string, number>} knobs  0..10, by the ids in its `knobs`
 */
export function pedalStages(id, knobs) {
  return PEDALS[id].stages(Object.fromEntries(PEDALS[id].knobs.map((k) => [k.id, knobs[k.id] / 10])));
}
