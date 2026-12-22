/**
 * Circuit presets: V1, the coupling cap and the gain control of each amp, up
 * to V2's grid. V1 is a 12AX7 in all of them.
 *
 * Preset shape:
 *  source: the label shown on the page
 *  topology: "gain" (topologies.js)
 *  amp: its matching listening amp (amps.js)
 *  bPlus: V1's supply (V), from which its μ and rp are solved
 *  loadShare: V1's AC plate load at 1 kHz and Gain 5, RP included, as a share of RP (v1.js)
 *  parts: value by part id (topology-gain.js); RGP, the gain pot, { value, taper }.
 *    Only the parts the amp has: the others start from `SPARE_PARTS` when added
 *  branches: the on/off branches the amp has (`BRANCHES` in topology-gain.js)
 *  peaker, bright: their modes. brightOn: the front panel's Bright switch
 *  knobs: { gain } on the 0..10 dial scale
 */
export const PRESETS = Object.freeze({
  // Issue 4 drawing (1988). B+ and CM (V1B's gain ≈ 8, cathode unbypassed) are
  // estimates. The drawing's 100 pF from V1's plate to its cathode is left out:
  // at most 0.4 dB at 10 kHz.
  jcm800: Object.freeze({
    id: "jcm800",
    name: "JCM800 2203",
    maker: "Marshall",
    source: "Based on the Marshall JCM800 2203",
    topology: "gain",
    amp: "jcm800",
    bPlus: 280,
    loadShare: 0.88,
    parts: Object.freeze({
      RP: 100e3, RK: 2.7e3, CK: 0.68e-6, CC: 22e-9, RPK: 470e3, CPK: 470e-12,
      RGP: Object.freeze({ value: 1e6, taper: "A" }), CB: 1e-9, CM: 20e-12,
    }),
    branches: Object.freeze(["cathodeCap", "miller"]),
    peaker: "rc", bright: "cap", brightOn: true,
    knobs: Object.freeze({ gain: 5 }),
  }),
  // Overdrive channel, revised drawing. RB stands for the idle Normal channel's
  // load: within 0.25 dB of it from 40 Hz to 12 kHz. CM is an estimate (V2A's
  // gain ≈ 60, cathode bypassed).
  slo100: Object.freeze({
    id: "slo100",
    name: "SLO-100",
    maker: "Soldano",
    source: "Based on the Soldano SLO-100",
    topology: "gain",
    amp: "slo100",
    bPlus: 359,
    loadShare: 0.55,
    parts: Object.freeze({
      RP: 220e3, RK: 1.8e3, CK: 1e-6, CC: 20e-9, RB: 820e3, RPK: 470e3, CPK: 2e-9,
      RGP: Object.freeze({ value: 500e3, taper: "A" }), CB: 1e-9, RG: 470e3, CM: 110e-12,
    }),
    branches: Object.freeze(["cathodeCap", "bleed", "stopper", "miller"]),
    peaker: "rc", bright: "cap", brightOn: true,
    knobs: Object.freeze({ gain: 5 }),
  }),
});

export const DEFAULT_PRESET = "jcm800";

/** Starting values for parts an amp doesn't have, once added. */
export const SPARE_PARTS = Object.freeze({
  CP: 470e-12, RB: 2.2e6, RPAR: 1e6, CT: 220e-12, RBS: 100e3, RBP: 1e6, RSH: 1e6, CD: 220e-12, RG: 470e3,
});
