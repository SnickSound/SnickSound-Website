/**
 * Procedural cabinet IR catalog and plain-data voicing specs.
 */

/*
 * `diffuseTail` is a dense velvet-noise tail whose treble decays faster than
 * its bass (see `applyDiffuseTail` in dsp/cab-ir.js; optional `density`,
 * `hfDecayMs`, `hfDecayHz`). Its `db` is its energy against the direct sound,
 * sitting near −13 dB since a close-miked cab carries little room.
 */

/**
 * Closed-box low-end high-pass (Small): fc = Fs·√(1 + Vas/Vb), Q = Qts·√(1 + Vas/Vb),
 * driven from a low-Z source (`boxL / count` per driver; amp Zout belongs in the amp model).
 * @returns {{ hpHz: number, hpQ: number }}
 */
export function sealedBox({ fsHz, qts, vasL, boxL, count }) {
  const k = Math.sqrt(1 + vasL / (boxL / count));
  return { hpHz: fsHz * k, hpQ: qts * k };
}

/**
 * Helmholtz tuning of a ported box: `boxL` net through a port of `portM2` cut in
 * a panel `panelM` thick; end corrections 0.85·r outside (flanged), 0.61·r inside.
 */
export function portTuning({ boxL, portM2, panelM }) {
  const r = Math.sqrt(portM2 / Math.PI), len = panelM + (0.85 + 0.61) * r;
  return (343 / (2 * Math.PI)) * Math.sqrt(portM2 / (boxL * 1e-3 * len));
}

/**
 * Speaker impedance seen by the amp (`speakerLoad`): voice coil `reOhm` + `leH` ∥ `rlOhm`
 * and motional resonance at `fHz` (scaled by √(1 + Vas/Vb) for sealed boxes).
 */
export function speakerImpedance({ reOhm, nominalOhm, fsHz, qts, qms, leH, rlOhm }, box) {
  const k = box ? Math.sqrt(1 + box.vasL / (box.boxL / box.count)) : 1;
  const qes = 1 / (1 / qts - 1 / qms);
  return Object.freeze({ reOhm, nominalOhm, fHz: fsHz * k, qms: qms * k, qes: qes * k, leH, rlOhm });
}

/*
 * Drivers. Celestion publishes only Fs (75 Hz for both of its) and Re for its
 * guitar speakers, so Qts, Vas, Qms and the inductance are estimates:
 *   Vintage 30  from measured V30-type drivers (Fane Vintage 30: Qts 0.74,
 *               Vas 42 L; Ascension A30: Qts 0.69, Vas 37 L); Re 7.3 Ω
 *               (Celestion)
 *   G12M-25     the same cone and suspension with a lighter magnet (35 oz
 *               vs 50 oz): less Bl, so a higher Qes and Qts; Re 6.7 Ω
 *               (Celestion)
 *   P10R, C12N, P12N  vintage Jensens: Fs at their cab's low corner, Qts from
 *               their magnets (alnico P10R / P12N high, ceramic C12N lower)
 *   all         Qms 4–6, as paper-cone guitar speakers measure; 0.5–0.7 mH
 *               shunted by 25–30 Ω, so the impedance is ≈ 2.5–3× nominal at
 *               5 kHz, as guitar speakers' curves show
 * Box: a 1960-size 4x12 (≈ 770 x 755 x 365 mm, 18 mm ply) is ≈ 174 L inside;
 * less the drivers, baffle cleats and centre brace, ≈ 160 L net.
 */
const BOX_4X12_L = 160;
const V30_DRIVER = { fsHz: 75, qts: 0.72, vasL: 40, qms: 6, reOhm: 7.3, nominalOhm: 8, leH: 0.7e-3, rlOhm: 30 };
const G12M_DRIVER = { fsHz: 75, qts: 1.0, vasL: 40, qms: 5, reOhm: 6.7, nominalOhm: 8, leH: 0.7e-3, rlOhm: 30 };
const P10R_DRIVER = { fsHz: 75, qts: 1.2, qms: 4, reOhm: 6.2, nominalOhm: 8, leH: 0.5e-3, rlOhm: 25 };
const C12N_DRIVER = { fsHz: 80, qts: 0.9, qms: 5, reOhm: 6.5, nominalOhm: 8, leH: 0.7e-3, rlOhm: 30 };
const P12N_DRIVER = { fsHz: 89, qts: 1.1, qms: 5, reOhm: 6.4, nominalOhm: 8, leH: 0.6e-3, rlOhm: 30 };
const GREENBACK_BOX = { ...G12M_DRIVER, boxL: BOX_4X12_L, count: 4 };   // fc ≈ 106 Hz, Q ≈ 1.41
const V30_BOX = { ...V30_DRIVER, boxL: BOX_4X12_L, count: 4 };          // fc ≈ 106 Hz, Q ≈ 1.02

/*
 * EVM12L: Electro-Voice publishes the full Thiele-Small set (fs 55 Hz, Qes 0.245,
 * Qms 4.37, Qts 0.232, Vas 82.9 L), unchanged from the 1980s EVM-12L; Re and Le
 * are estimates. Its response above 300 Hz (the cab's bands) is fitted to EV's
 * own 1 W / 1 m curve (0.6 dB rms over 450 Hz–10 kHz), its 3.2 kHz presence
 * peak then set to half its fitted height, by ear.
 *
 * G12-65: Celestion publishes Fs 85 Hz, Re 6.9 Ω, 97 dB, a 35 oz ceramic magnet
 * and a 1.75" copper coil (the G12M-25's), not its Qts or Vas. Qts 0.75 from
 * Celestion's own curve: its low end fits a closed box's high-pass, corner
 * 124–129 Hz, Q 0.85–1.17, so Qts = Q·Fs / fc, 0.74–0.77 over the best-fitting
 * bands. Qms and Vas from the G12M-25 estimates, its moving mass kept: Qms with
 * Fs, Vas with 1 / Fs² (≈ 31 L). Its response above 450 Hz is fitted to
 * Celestion's curve (0.7 dB rms to 10 kHz, worst 2.4; above 10 kHz it falls
 * faster than the curve), taken as on axis at 1 m.
 */
const EVM12L_DRIVER = { fsHz: 55, qts: 0.232, vasL: 82.9, qms: 4.37, reOhm: 5.4, nominalOhm: 8, leH: 1.27e-3, rlOhm: 30 };
const G1265_FS_RATIO = 85 / G12M_DRIVER.fsHz;
const G1265_DRIVER = {
  fsHz: 85, qts: 0.75, vasL: G12M_DRIVER.vasL / G1265_FS_RATIO ** 2, qms: G12M_DRIVER.qms * G1265_FS_RATIO,
  reOhm: 6.9, nominalOhm: 8, leH: G12M_DRIVER.leH, rlOhm: G12M_DRIVER.rlOhm,
};

/*
 * Alnico Blue (the AC30's T530; from 1964 the same speaker sprayed grey, the T1088):
 * Celestion publishes Fs 75 Hz, Re 6.4 Ω (8 Ω), 100 dB and a 1.75" copper coil, not
 * its Qts or Vas. Qts 0.53 from Celestion's two published curves, read as the
 * G12-65's (a closed box's high-pass over the low end): 0.51–0.62 and 0.47–0.55.
 * Qms 5 as the lab's other paper cones; the inductance and its shunt the G12M-25's
 * (the same coil). The AC30 has no feedback, so the impedance peak (60 Ω) reaches the
 * plates, but over Qts 0.45–0.6 and Qms 4–6 its levels' peak drive moves under 0.6 dB.
 */
const BLUE_DRIVER = { fsHz: 75, qts: 0.53, qms: 5, reOhm: 6.4, nominalOhm: 8, leH: G12M_DRIVER.leH, rlOhm: G12M_DRIVER.rlOhm };

/*
 * D-style ported cabs: ¾" shell, ⅝" baffle set 1" in, ½" back cut with a
 * centred oval port (two half-circles joined by a rectangle). Net volume:
 * inside, less the baffle's and back's cleat frames (1 × ¾") and the drivers
 * (≈ 3.5 L each). Tuning ±20 % (the port's end corrections are estimates).
 *   1x12  20 x 20 x 12¾" outside, port 12⅜ x 9" (94 in², 1.2 × the cone):
 *         57.9 L (58), tuned near 120 Hz.
 *   2x12  28 x 21 x 12¾" outside, port 16¼ x 9" (129 in²), the drivers side
 *         by side: 86 L, 43 per driver, tuned near 107 Hz.
 */
function dStyleBox({ wIn, hIn, dIn, portWIn, portHIn, count }) {
  const IN = 0.0254, iw = wIn - 1.5, ih = hIn - 1.5, id = dIn - 1 - 0.5;
  const cleatsIn3 = 2 * (2 * iw + 2 * ih - 4) * 0.75;
  return {
    boxL: (iw * ih * id - cleatsIn3) * IN ** 3 * 1e3 - 3.5 * count,
    portM2: (Math.PI * (portHIn / 2) ** 2 + (portWIn - portHIn) * portHIn) * IN ** 2,
    panelM: 0.5 * IN,
    count,
  };
}
const PORTED_1X12 = { boxL: 58, portM2: 94 * 0.0254 ** 2, panelM: 0.5 * 0.0254 };
const PORTED_2X12 = dStyleBox({ wIn: 28, hIn: 21, dIn: 12.75, portWIn: 16.25, portHIn: 9, count: 2 });

/*
 * Ported cabs are heard from 1 m on axis, the vantage of the makers' curves
 * their bands are fitted to: the cones, plus the back port ≈ 1.5 m away round
 * the cab (the port's edge to the nearest edge, along the 324 mm side, to the
 * mic), so 3.5 dB down by distance and 1.46 ms late. The low end is the vented
 * box's: a bump just above the tuning, a 4th-order fall below it.
 */
const PORT_PATH_M = 1.5;
const PORT_AT_1M = { leakDb: 20 * Math.log10(1 / PORT_PATH_M), leakMs: ((PORT_PATH_M - 1) / 343) * 1e3 };
const D_STYLE_REFLECTIONS = Object.freeze([
  Object.freeze({ ms: 0.90, db: -22, lpHz: 3200 }),
  Object.freeze({ ms: 1.50, db: -24, lpHz: 2800, invert: true }),
]);
const D_STYLE_TAIL = Object.freeze({
  seed: 1307,     // of 200 seeds, the texture that departs least from EV's curve
  onsetMs: 2.0,
  endMs: 36,
  decayMs: 11,
  db: -13.5,
  hpHz: 300,
  lpHz: 4400,
});

export const USER_IR_ID = "user-ir";

export const CAB_SPECS = Object.freeze({
  "bassman-4x10": Object.freeze({
    // 4x Jensen P10R/P10N (10" Alnico) in an open-back narrow-panel
    // tweed cabinet (597 x 572 x 250 mm), close-mic'd with diffuse cab/room tail.
    hpHz: 75,
    hpQ: 1.85,
    subHpHz: 36,
    speaker: speakerImpedance(P10R_DRIVER),
    enclosure: Object.freeze({
      type: "open",
      dimsMm: Object.freeze([597, 572, 250]),
      dipoleHz: 185,
      dipoleDepthDb: -2.2,
      dipoleQ: 1.5,
      boxDb: 0.6,
    }),
    bands: Object.freeze([
      Object.freeze({ hz: 92, db: 1.8, q: 1.3 }),    // warm 80-100 Hz 4x10 low-E bloom
      Object.freeze({ hz: 315, db: 1.6, q: 1.3 }),   // open-back woody body
      Object.freeze({ hz: 700, db: -1.4, q: 1.5 }),  // clean midrange relaxation
      Object.freeze({ hz: 1000, db: 2.2, q: 2.6 }),  // 1 kHz pick-attack punch
      Object.freeze({ hz: 1280, db: -3.8, q: 2.8 }), // 10" paper-cone midrange notch
      Object.freeze({ hz: 3200, db: 3.6, q: 1.4 }),  // signature Jensen Alnico chime
      Object.freeze({ hz: 4950, db: 3.2, q: 1.8 }),  // 5 kHz bite & presence air
    ]),
    lp1Hz: 5650,
    lp1Q: 0.80,
    lp2Hz: 6250,
    lp2Q: 0.65,
    coneRipple: Object.freeze({
      seed: 1959,
      count: 16,
      minHz: 550,
      maxHz: 4800,
      maxDb: 2.2,
    }),
    reflections: Object.freeze([
      Object.freeze({ ms: 0.85, db: -22, lpHz: 3600 }),
      Object.freeze({ ms: 1.35, db: -24, lpHz: 3100, invert: true }),
    ]),
    diffuseTail: Object.freeze({
      seed: 5910,
      onsetMs: 2.0,
      endMs: 36,
      decayMs: 12,
      db: -13.0,
      hpHz: 240,
      lpHz: 3800,
    }),
    lengthMs: 42,
    fadeMs: 8,
  }),
  "greenback-4x12": Object.freeze({
    // 4x Celestion G12M-25 (12" ceramic, fs = 75 Hz) in a sealed 1960
    // Baltic birch 4x12 cabinet (770 x 755 x 365 mm), close-mic'd with diffuse cab/room tail.
    // Low end from the sealed box (Q ≈ 1.4: a distinct bump near 120 Hz).
    sealed: GREENBACK_BOX,
    ...sealedBox(GREENBACK_BOX),
    speaker: speakerImpedance(G12M_DRIVER, GREENBACK_BOX),
    subHpHz: 42,
    enclosure: Object.freeze({
      type: "closed",
      dimsMm: Object.freeze([770, 755, 365]),
      boxDb: 0.7,
    }),
    bands: Object.freeze([
      Object.freeze({ hz: 485, db: -5.2, q: 1.9 }),  // classic 4x12 dip near 500 Hz
      Object.freeze({ hz: 680, db: 4.0, q: 2.5 }),   // woody lower-mid bark (630-800 Hz)
      Object.freeze({ hz: 1040, db: -5.4, q: 2.1 }), // anti-bloat 1 kHz midrange scoop
      Object.freeze({ hz: 1750, db: -6.8, q: 1.35 }), // vintage Greenback 1.6-2 kHz hollow
      Object.freeze({ hz: 2550, db: 2.6, q: 2.4 }),  // upper-mid crunch focus
      Object.freeze({ hz: 3200, db: -3.6, q: 3.0 }), // smooth anti-harshness notch
      Object.freeze({ hz: 4050, db: 5.4, q: 1.9 }),  // vintage 4 kHz bite before roll-off
    ]),
    lp1Hz: 4250,
    lp1Q: 0.78,
    lp2Hz: 4800,
    lp2Q: 0.65,
    coneRipple: Object.freeze({
      seed: 1966,
      count: 16,
      minHz: 500,
      maxHz: 4400,
      maxDb: 2.1,
    }),
    reflections: Object.freeze([
      Object.freeze({ ms: 0.98, db: -22, lpHz: 3000 }),
      Object.freeze({ ms: 1.42, db: -24, lpHz: 2600, invert: true }),
    ]),
    diffuseTail: Object.freeze({
      seed: 6712,
      onsetMs: 2.0,
      endMs: 38,
      decayMs: 14,
      db: -12.5,
      hpHz: 320,
      lpHz: 4000,
    }),
    lengthMs: 44,
    fadeMs: 8,
  }),
  "deluxe-1x12": Object.freeze({
    // 1x12 Alnico (Jensen P12N / '64 Deluxe Reverb combo lineage, 612 x 445 x 241 mm),
    // open-back with warm 100 Hz bloom, Blackface mid scoop, and 2.5 kHz Alnico chime.
    hpHz: 89,
    hpQ: 1.98,
    subHpHz: 42,
    speaker: speakerImpedance(P12N_DRIVER),
    enclosure: Object.freeze({
      type: "open",
      dimsMm: Object.freeze([612, 445, 241]),
      dipoleHz: 250,
      dipoleDepthDb: -1.6,
      dipoleQ: 1.2,
      boxDb: 0.4,
    }),
    bands: Object.freeze([
      Object.freeze({ hz: 108, db: 3.6, q: 1.2 }),   // juicy 100 Hz Fender Deluxe open-back resonance
      Object.freeze({ hz: 460, db: -1.6, q: 0.9 }),  // clean lower-mid scoop
      Object.freeze({ hz: 800, db: 1.4, q: 2.4 }),   // subtle woody midrange anchor
      Object.freeze({ hz: 1480, db: -5.8, q: 1.3 }), // glassy Blackface/P12N 1-1.6 kHz scoop
      Object.freeze({ hz: 2550, db: 4.8, q: 1.9 }),  // signature 2.5 kHz Alnico bell chime
      Object.freeze({ hz: 3450, db: -3.2, q: 2.2 }), // smooth upper-presence dip
      Object.freeze({ hz: 4950, db: 4.8, q: 2.2 }),  // 5 kHz articulation shoulder before steep roll-off
    ]),
    lp1Hz: 4200,
    lp1Q: 0.90,
    lp2Hz: 4600,
    lp2Q: 0.72,
    coneRipple: Object.freeze({
      seed: 1964,
      count: 16,
      minHz: 520,
      maxHz: 4600,
      maxDb: 1.8,
    }),
    reflections: Object.freeze([
      Object.freeze({ ms: 1.65, db: -22, lpHz: 3000, invert: true }),
    ]),
    diffuseTail: Object.freeze({
      seed: 6412,
      onsetMs: 2.2,
      endMs: 32,
      decayMs: 9,
      db: -15.0,
      hpHz: 260,
      lpHz: 3600,
    }),
    lengthMs: 42,
    fadeMs: 8,
  }),
  "v30-4x12": Object.freeze({
    // 4x Celestion Vintage 30 (12" heavy ceramic, fs = 75 Hz) in a sealed
    // 4x12 cabinet (760 x 760 x 365 mm), tight sub-100 Hz, 630 Hz growl, and 3-5 kHz bite.
    // Low end from the sealed box (Q ≈ 1.0: a broad plateau from ≈ 130 Hz, no distinct bump).
    sealed: V30_BOX,
    ...sealedBox(V30_BOX),
    speaker: speakerImpedance(V30_DRIVER, V30_BOX),
    subHpHz: 42,
    enclosure: Object.freeze({
      type: "closed",
      dimsMm: Object.freeze([760, 760, 365]),
      boxDb: 0.5,
    }),
    bands: Object.freeze([
      Object.freeze({ hz: 420, db: -3.8, q: 1.5 }),  // clean lower-mid scoop
      Object.freeze({ hz: 635, db: 4.8, q: 2.5 }),   // closed-back 4x12 630 Hz growl
      Object.freeze({ hz: 1080, db: -4.8, q: 1.2 }), // anti-honk 1 kHz scoop
      Object.freeze({ hz: 3150, db: 1.0, q: 1.7 }),  // V30 3-4 kHz presence focus
      Object.freeze({ hz: 4950, db: 5.4, q: 2.5 }),  // 5 kHz bite before cliff roll-off
      Object.freeze({ hz: 7000, db: -8.5, q: 1.5 }), // steep 6.3-8 kHz anti-fizz drop
    ]),
    lp1Hz: 4700,
    lp1Q: 1.05,
    lp2Hz: 5050,
    lp2Q: 0.80,
    coneRipple: Object.freeze({
      seed: 1991,
      count: 16,
      minHz: 520,
      maxHz: 4600,
      maxDb: 1.5,
    }),
    reflections: Object.freeze([
      Object.freeze({ ms: 0.96, db: -22, lpHz: 3200 }),
      Object.freeze({ ms: 1.40, db: -24, lpHz: 2800, invert: true }),
    ]),
    diffuseTail: Object.freeze({
      seed: 3090,
      onsetMs: 2.0,
      endMs: 38,
      decayMs: 13.5,
      db: -12.9,
      hpHz: 300,
      lpHz: 4400,
    }),
    lengthMs: 43,
    fadeMs: 8,
  }),
  "twin-2x12": Object.freeze({
    // 2x12 heavy ceramic (Jensen C12N / '65 Twin Reverb combo, 673 x 505 x 267 mm),
    // extrapolated from deluxe-1x12: deeper 2x12 open-back extension, punchier mids,
    // and extended Blackface glassy sparkle.
    hpHz: 80,
    hpQ: 1.58,
    subHpHz: 35,
    speaker: speakerImpedance(C12N_DRIVER),
    enclosure: Object.freeze({
      type: "open",
      dimsMm: Object.freeze([673, 505, 267]),
      dipoleHz: 215,
      dipoleDepthDb: -1.8,
      dipoleQ: 1.2,
      boxDb: 0.5,
    }),
    bands: Object.freeze([
      Object.freeze({ hz: 112, db: 2.0, q: 1.1 }),   // firm 2x12 open-back bass foundation
      Object.freeze({ hz: 440, db: -2.0, q: 0.95 }), // cleaner lower-mids than 1x12
      Object.freeze({ hz: 820, db: 1.2, q: 2.2 }),   // lower-mid anchor
      Object.freeze({ hz: 1450, db: -4.4, q: 1.25 }), // Blackface mid scoop (forward vs 1x12)
      Object.freeze({ hz: 2600, db: 3.6, q: 1.6 }),  // ceramic C12N punch & cut
      Object.freeze({ hz: 3650, db: -2.4, q: 2.2 }), // smooth upper-mid transition
      Object.freeze({ hz: 5050, db: 2.8, q: 2.1 }),  // gentle Twin clean clarity
    ]),
    lp1Hz: 4600,
    lp1Q: 0.85,
    lp2Hz: 5100,
    lp2Q: 0.70,
    coneRipple: Object.freeze({
      seed: 1965,
      count: 16,
      minHz: 520,
      maxHz: 5000,
      maxDb: 1.9,
    }),
    reflections: Object.freeze([
      Object.freeze({ ms: 0.98, db: -21, lpHz: 3400 }),
      Object.freeze({ ms: 1.80, db: -22, lpHz: 3000, invert: true }),
    ]),
    diffuseTail: Object.freeze({
      seed: 6512,
      onsetMs: 2.1,
      endMs: 36,
      decayMs: 11,
      db: -14.0,
      hpHz: 240,
      lpHz: 4000,
    }),
    lengthMs: 42,
    fadeMs: 8,
  }),
  "evm12l-1x12": Object.freeze({
    // 1x EV EVM12L (12" ceramic, 300 W, fs = 55 Hz) in the ported-back D-style
    // 1x12 cube (508 x 508 x 324 mm), at 1 m: a tight low end with a bump near
    // 140 Hz (the port), forward upper mids, a 3.2 kHz presence peak and a cliff
    // above 5.5 kHz.
    ported: Object.freeze({
      fsHz: EVM12L_DRIVER.fsHz, qts: EVM12L_DRIVER.qts, vasL: EVM12L_DRIVER.vasL,
      ...PORTED_1X12, fbHz: portTuning(PORTED_1X12),
      ql: 7,          // box losses, typical
      ...PORT_AT_1M,
    }),
    // Free-air resonance: within ≈ 2 dB of the box's two-peak load (47 and 142 Hz)
    // over 70–250 Hz at a 100 W 6L6 amp's output impedance.
    speaker: speakerImpedance(EVM12L_DRIVER),
    enclosure: Object.freeze({
      type: "closed",
      dimsMm: Object.freeze([508, 508, 324]),
      boxDb: 0.4,
    }),
    bands: Object.freeze([
      Object.freeze({ hz: 1240, db: 6.6, q: 0.5 }),   // broad 0.6–2 kHz forward upper mids
      Object.freeze({ hz: 1430, db: -5.7, q: 2.0 }),  // 1.4–1.5 kHz dip
      Object.freeze({ hz: 3220, db: 10.3 / 2, q: 2.26 }), // 3.2 kHz presence peak, half its fitted +10.3 (by ear)
      Object.freeze({ hz: 5100, db: 7.8, q: 4.5 }),   // cone breakup at the cliff's edge
      Object.freeze({ hz: 6950, db: -4.1, q: 4.5 }),  // the cliff, 5.5–10 kHz
      Object.freeze({ hz: 9350, db: -7.5, q: 4.5 }),
    ]),
    lp1Hz: 5800,
    lp1Q: 0.52,
    lp2Hz: 5700,
    lp2Q: 0.58,
    coneRipple: Object.freeze({
      seed: 1988,
      count: 16,
      minHz: 600,
      maxHz: 5000,
      maxDb: 1.0,     // smaller than the others': the fit already holds the measured detail
    }),
    reflections: D_STYLE_REFLECTIONS,
    diffuseTail: D_STYLE_TAIL,
    lengthMs: 42,
    fadeMs: 8,
  }),
  "g1265-2x12": Object.freeze({
    // 2x Celestion G12-65 (12" ceramic, 65 W, fs = 85 Hz) in a ported-back
    // D-style 2x12 (711 x 533 x 324 mm), at 1 m: a fuller bump near 140 Hz
    // than the EV's, 2–4 kHz presence with a 1.4 kHz dip, a cliff above 5.7 kHz.
    ported: Object.freeze({
      fsHz: G1265_DRIVER.fsHz, qts: G1265_DRIVER.qts, vasL: G1265_DRIVER.vasL,
      ...PORTED_2X12, fbHz: portTuning(PORTED_2X12),
      ql: 7,          // box losses, typical
      ...PORT_AT_1M,
    }),
    speaker: speakerImpedance(G1265_DRIVER),   // free air, as the EV's
    enclosure: Object.freeze({
      type: "closed",
      dimsMm: Object.freeze([711, 533, 324]),
      boxDb: 0.4,
    }),
    bands: Object.freeze([
      Object.freeze({ hz: 764, db: 2.2, q: 0.83 }),   // broad 0.5–1 kHz lift
      Object.freeze({ hz: 1374, db: -6.3, q: 4.91 }), // 1.4 kHz dip
      Object.freeze({ hz: 2410, db: 6.1, q: 6 }),     // 2.4 kHz peak
      Object.freeze({ hz: 2583, db: -5, q: 2.43 }),   // and the notch after it
      Object.freeze({ hz: 3211, db: 14, q: 1.21 }),   // 2–4 kHz presence
      Object.freeze({ hz: 5354, db: 14, q: 5.64 }),   // 5.1 kHz breakup peak
      Object.freeze({ hz: 5585, db: -7.2, q: 0.94 }), // the cliff, 5.7–10 kHz
      Object.freeze({ hz: 8921, db: 12, q: 2.79 }),
    ]),
    lp1Hz: 4002,
    lp1Q: 0.8,
    lp2Hz: 4807,
    lp2Q: 0.68,
    coneRipple: Object.freeze({
      seed: 1265,
      count: 16,
      minHz: 600,
      maxHz: 5000,
      maxDb: 1.0,     // the fit already holds the measured detail
    }),
    reflections: D_STYLE_REFLECTIONS,
    diffuseTail: D_STYLE_TAIL,
    lengthMs: 42,
    fadeMs: 8,
  }),
  "blue-2x12": Object.freeze({
    // 2x Celestion Alnico Blue (12" alnico, 15 W, fs = 75 Hz) in the AC30/6's open-back
    // combo (≈ 700 x 560 x 265 mm, upper and lower back boards).
    //   Low end: a close-miked AC30's direct sound (its IR gated before the room's first
    //     echo), fitted through this IR's own reflections and tail: the high-pass at the
    //     driver's Fs with a bloom near 135 Hz (as the other open backs), the open back's
    //     dip near 205 Hz (on the fit's −3 dB bound: under 250 Hz the gated IR resolves little).
    //   Above 450 Hz: Celestion's two published curves (their mean), on axis: 0.3 dB rms at
    //     1/6 octave to 10 kHz, worst 0.6. Chosen by ear over the close mic's top, which runs
    //     ≈ 5 dB darker at 2–3 kHz (as the other close-mic'd cabs).
    hpHz: BLUE_DRIVER.fsHz,
    hpQ: 1.15,
    subHpHz: 40,
    speaker: speakerImpedance(BLUE_DRIVER),   // free air: open back
    enclosure: Object.freeze({
      type: "open",
      dimsMm: Object.freeze([700, 560, 265]),
      dipoleHz: 204,
      dipoleDepthDb: -3,
      dipoleQ: 1.2,
      boxDb: 0.5,
    }),
    bands: Object.freeze([
      Object.freeze({ hz: 135, db: 5.7, q: 2.72 }),   // open-back low-end bloom
      Object.freeze({ hz: 607, db: 2.7, q: 4 }),      // 0.6 kHz lift
      Object.freeze({ hz: 1384, db: -6.5, q: 3.99 }), // 1.4 kHz dip
      Object.freeze({ hz: 2386, db: 4.0, q: 2.65 }),  // 2.4 kHz presence peak
      Object.freeze({ hz: 2918, db: -2.8, q: 4 }),    // and the 2.9 kHz notch after it
      Object.freeze({ hz: 3361, db: 4.4, q: 0.9 }),   // broad 2–5 kHz presence
      Object.freeze({ hz: 5384, db: 2.9, q: 2.65 }),  // 5.4 kHz edge before the cliff
      Object.freeze({ hz: 7260, db: -7.1, q: 3.53 }), // the 7 kHz drop
    ]),
    lp1Hz: 3859,
    lp1Q: 1.2,
    lp2Hz: 11956,
    lp2Q: 0.57,
    coneRipple: Object.freeze({
      seed: 530,
      count: 16,
      minHz: 520,
      maxHz: 5000,
      maxDb: 1.0,     // the fit already holds the measured detail
    }),
    // The Twin 2×12's (the open-back 2×12 of nearly the same size); the tail's seed among
    // the best five of 200 against both curves (the gated IR's, Celestion's).
    reflections: Object.freeze([
      Object.freeze({ ms: 0.98, db: -21, lpHz: 3400 }),
      Object.freeze({ ms: 1.80, db: -22, lpHz: 3000, invert: true }),
    ]),
    diffuseTail: Object.freeze({
      seed: 90,
      onsetMs: 2.1,
      endMs: 36,
      decayMs: 11,
      db: -14.0,
      hpHz: 240,
      lpHz: 4000,
    }),
    lengthMs: 42,
    fadeMs: 8,
  }),
});

export const CABS = Object.freeze([
  Object.freeze({ id: "bassman-4x10", label: "Bassman 4×10", synth: CAB_SPECS["bassman-4x10"] }),
  Object.freeze({ id: "greenback-4x12", label: "Greenback 4×12", synth: CAB_SPECS["greenback-4x12"] }),
  Object.freeze({ id: "v30-4x12", label: "Vintage 30 4×12", synth: CAB_SPECS["v30-4x12"] }),
  Object.freeze({ id: "twin-2x12", label: "Twin 2×12", synth: CAB_SPECS["twin-2x12"] }),
  Object.freeze({ id: "deluxe-1x12", label: "Deluxe 1×12", synth: CAB_SPECS["deluxe-1x12"] }),
  Object.freeze({ id: "evm12l-1x12", label: "EVM12L 1×12", synth: CAB_SPECS["evm12l-1x12"] }),
  Object.freeze({ id: "g1265-2x12", label: "G12-65 2×12", synth: CAB_SPECS["g1265-2x12"] }),
  Object.freeze({ id: "blue-2x12", label: "Alnico Blue 2×12", synth: CAB_SPECS["blue-2x12"] }),
  Object.freeze({ id: "off", label: "Cab off", synth: null }),
]);

export const DEFAULT_CAB = "bassman-4x10";
