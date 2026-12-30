/**
 * Circuit presets: V1 and the gain control of each amp, with what is between
 * them, up to V2's grid. V1 is a 12AX7 in all of them.
 *
 * Preset shape:
 *  source: the label shown on the page
 *  topology: "gain", or "stack" for a gain control that is a tone stack and its volume (topologies.js)
 *  amp: its matching listening amp (amps.js)
 *  cab: its cab, where it isn't that amp's
 *  bPlus: V1's supply (V), from which its μ and rp are solved
 *  loadShare: V1's AC plate load at 1 kHz, RP included, as a share of RP (v1.js): at Gain 5, or in
 *    the middle of its range over the knob where Gain moves it more
 *  inputSource: what drives V1's grid (Ω), on an amp without the usual 68k at its input (v1.js)
 *  parts: value by part id (the topology's file); a pot, RGP the gain one, { value, taper }.
 *    Only the parts the amp has: the others start from `SPARE_PARTS` when added. A peaker
 *    part left out by its mode is the value it goes back in with
 *  nfb: false where the matching amp plays with its feedback open (`hasNfbSwitch` in amps.js)
 *  branches: the on/off branches the amp has (`BRANCHES` in config.js)
 *  peaker, bright: their modes. brightOn: the front panel's Bright switch
 *  switches: its other switches between V1 and V2, by id (`SHIFTS` in topology-stack.js)
 *  knobs: the 0..10 dial scale, { gain } and the tone stack's
 *  partNotes: a line of the amp's own on a part, by id, after the shared one in its editor (ui/part-editor.js)
 *  base: the preset this one is a mod of: it has that one's `partNotes`, and its editors say what was stock
 */

const SUPPLY_ESTIMATED = "Estimated, as no official value was found.";
const TAPER_ESTIMATED = "Its taper is an estimate: the drawing gives none.";
const RECTIFIER_PEAKERS = "The amp has two peakers in parallel, 680k ∥ 2nF and 2.2M ∥ 82pF. This is their exact sum.";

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
    partNotes: Object.freeze({
      BPLUS: SUPPLY_ESTIMATED,
      CM: "Low, because V2 is a cold clipper, with a gain of only about 8.",
    }),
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
    partNotes: Object.freeze({
      RB: "Stands for the idle channel's load.",
      CB: "Taking it out is known as the Warren Haynes mod.",
    }),
  }),
  // Original 5150, Lead channel. B+ and CM (V1B's gain ≈ 58) are estimates, the taper
  // ours (its drawing reads as 5 %). The idle Clean channel's load, 0.1 to 0.3 dB, is left out.
  peavey5150: Object.freeze({
    id: "peavey5150",
    name: "5150",
    maker: "Peavey",
    source: "Based on the Peavey 5150",
    topology: "gain",
    amp: "peavey5150",
    bPlus: 330,
    loadShare: 0.64,
    parts: Object.freeze({
      RP: 220e3, RK: 1.82e3, CK: 1e-6, CC: 22e-9, RPK: 470e3, CPK: 2.2e-9, RPAR: 1e6,
      RGP: Object.freeze({ value: 1e6, taper: "A" }), CB: 1e-9, RBP: 1e6, RG: 470e3, CM: 110e-12,
    }),
    branches: Object.freeze(["cathodeCap", "potLoad", "stopper", "miller"]),
    peaker: "rc", bright: "parallel", brightOn: true,
    knobs: Object.freeze({ gain: 5 }),
    partNotes: Object.freeze({
      BPLUS: SUPPLY_ESTIMATED,
    }),
  }),
  // The 5150 above with the 5150-II's 1M bleed and its peaker, a 470 pF cap alone. The rest of the
  // II's differences are left out, its small cap after the second triode among them. RPK is the 5150's.
  peavey5150ii: Object.freeze({
    id: "peavey5150ii",
    base: "peavey5150",
    name: "5150-II Inspired",
    maker: "Peavey",
    source: "Inspired by the Peavey 5150-II",
    topology: "gain",
    amp: "peavey5150",
    bPlus: 330,
    loadShare: 0.70,
    parts: Object.freeze({
      RP: 220e3, RK: 1.82e3, CK: 1e-6, CC: 22e-9, RB: 1e6, RPK: 470e3, CPK: 470e-12, RPAR: 1e6,
      RGP: Object.freeze({ value: 1e6, taper: "A" }), CB: 1e-9, RBP: 1e6, RG: 470e3, CM: 110e-12,
    }),
    branches: Object.freeze(["cathodeCap", "bleed", "potLoad", "stopper", "miller"]),
    peaker: "c", bright: "parallel", brightOn: true,
    knobs: Object.freeze({ gain: 5 }),
  }),
  // Red channel, 1993 drawing, but for the gain pot: 250k, as measured amps have, where it
  // draws 1M. Both its peakers are in circuit, 680k ∥ 2 nF and 2.2M ∥ 82 pF: one of
  // 519.4k ∥ 2.082 nF. CM is V2A's (gain ≈ 58) and the 20 pF drawn at its grid.
  dualrec: Object.freeze({
    id: "dualrec",
    name: "Dual Rectifier",
    maker: "Mesa/Boogie",
    source: "Based on the Mesa/Boogie Dual Rectifier",
    topology: "gain",
    amp: "slo100",
    cab: "v30-4x12",
    nfb: false,
    bPlus: 402,
    loadShare: 0.55,
    parts: Object.freeze({
      RP: 220e3, RK: 1.8e3, CK: 1e-6, CC: 20e-9, RB: 2.2e6, RPK: 519.4e3, CPK: 2.082e-9,
      RGP: Object.freeze({ value: 250e3, taper: "A" }), CB: 1e-9, RG: 470e3, CM: 127e-12,
    }),
    branches: Object.freeze(["cathodeCap", "bleed", "stopper", "miller"]),
    peaker: "rc", bright: "cap", brightOn: true,
    knobs: Object.freeze({ gain: 5 }),
    partNotes: Object.freeze({
      RPK: RECTIFIER_PEAKERS,
      CPK: RECTIFIER_PEAKERS,
      CM: "Includes the 20pF cap drawn at V2's grid.",
    }),
  }),
  // Our own mod of the Red channel above, for a tighter low end: a 470 pF coupling cap, no peaker, a
  // 2.2 nF bright cap through 100k, a 1M bleed and a 220k stopper. RPK and CPK are the stock amp's.
  "dualrec-tight": Object.freeze({
    id: "dualrec-tight",
    base: "dualrec",
    name: "Dual Rectifier Tight Mod",
    maker: "Snick's",
    source: "Modded Mesa/Boogie Dual Rectifier, voiced for a tighter low end",
    topology: "gain",
    amp: "slo100",
    cab: "v30-4x12",
    nfb: false,
    bPlus: 402,
    loadShare: 0.77,
    parts: Object.freeze({
      RP: 220e3, RK: 1.8e3, CK: 1e-6, CC: 470e-12, RB: 1e6, RPK: 519.4e3, CPK: 2.082e-9,
      RGP: Object.freeze({ value: 250e3, taper: "A" }), CB: 2.2e-9, RBS: 100e3, RG: 220e3, CM: 127e-12,
    }),
    branches: Object.freeze(["cathodeCap", "bleed", "stopper", "miller"]),
    peaker: "off", bright: "series", brightOn: true,
    knobs: Object.freeze({ gain: 5 }),
  }),
  // Typical of modded Plexis, from one such drawing. B+ (Tone Stack Lab's Super Lead's)
  // and CM (V1B's gain ≈ 52, less in the treble with its plate cap) are estimates.
  plexi: Object.freeze({
    id: "plexi",
    name: "Modded Plexi",
    maker: "Marshall",
    source: "Typical of modded Marshall Plexi amps",
    topology: "gain",
    amp: "plexi",
    bPlus: 260,
    loadShare: 0.64,
    parts: Object.freeze({
      RP: 220e3, CP: 470e-12, RK: 2.7e3, CK: 0.68e-6, CC: 22e-9, RPK: 1e6, CPK: 1e-9, CT: 220e-12,
      RGP: Object.freeze({ value: 1e6, taper: "A" }), CB: 470e-12, CM: 96e-12,
    }),
    branches: Object.freeze(["cathodeCap", "plateCap", "topCap", "miller"]),
    peaker: "rc", bright: "cap", brightOn: true,
    knobs: Object.freeze({ gain: 5 }),
    partNotes: Object.freeze({
      BPLUS: SUPPLY_ESTIMATED,
    }),
  }),
  // Lead mode, 100 W, from a drawing that covers its two boards: the later one's values where they differ,
  // and none of the "++" mods. V1's supply is calculated: the listening amp's 495 V, through its dropping
  // resistors (amps-mark.js). CM (V1B's gain ≈ 57) is an estimate. The tapers are replacement parts', all
  // audio, but for the Middle's, a linear 10k as on the Fender stack it comes from. RSV, on some amps, is out.
  mark2cplus: Object.freeze({
    id: "mark2cplus",
    name: "Mark IIC+",
    maker: "Mesa/Boogie",
    source: "Based on the Mesa/Boogie Mark IIC+, in Lead mode",
    topology: "stack",
    amp: "mark2c",
    bPlus: 467,
    loadShare: 0.40,
    inputSource: 10e3,
    parts: Object.freeze({
      RP: 150e3, RK: 1.5e3, CK: 0.47e-6, CK2: 22e-6, RK2: 15e3,
      C1: 250e-12, CTS: 750e-12, RTS: 10e6, R4: 100e3, C2: 100e-9, C3: 47e-9,
      R1: Object.freeze({ value: 250e3, taper: "A" }), R2: Object.freeze({ value: 250e3, taper: "A" }), R3: Object.freeze({ value: 10e3, taper: "B" }),
      RGP: Object.freeze({ value: 1e6, taper: "A" }), CB: 180e-12, CM: 110e-12,
    }),
    branches: Object.freeze(["cathodeCap", "miller"]),
    peaker: "off", bright: "cap", brightOn: true,
    switches: Object.freeze({ trebleShift: false, bassShift: false }),
    knobs: Object.freeze({ gain: 7, treble: 7, mid: 4, bass: 2 }),
    partNotes: Object.freeze({
      BPLUS: "Calculated from the power supply's dropping resistors. The same calculation comes within 3V of the voltages measured on a 1984 amp.",
      R3: TAPER_ESTIMATED,
      RSV: "Found on those upgraded from a Mark IIC.",
    }),
  }),
});

export const DEFAULT_PRESET = "jcm800";

/** Starting values for parts an amp doesn't have, once added. */
export const SPARE_PARTS = Object.freeze({
  CP: 470e-12, RB: 2.2e6, RPAR: 1e6, CT: 220e-12, RBS: 100e3, RBP: 1e6, RSH: 1e6, CD: 220e-12, RG: 470e3,
  RSV: 100e3,
});
