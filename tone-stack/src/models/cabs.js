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
 * own 1 W / 1 m curve: 0.6 dB rms over 450 Hz–10 kHz, 0.8 dB with the cab's
 * reflections and tail.
 * Box: the D-style 1x12 cube, 20 x 20 x 12¾" outside: ¾" shell, ⅝" baffle set
 * 1" in, ½" back cut with an oval port (4½" radii, 12⅜" wide: 94 in², 1.2 × the
 * cone). 63 L inside, less the bracing frames (1.7 L) and the driver (≈ 3.5 L).
 * Tuned near 120 Hz (±20 %: the port's end corrections are estimates).
 */
const EVM12L_DRIVER = { fsHz: 55, qts: 0.232, vasL: 82.9, qms: 4.37, reOhm: 5.4, nominalOhm: 8, leH: 1.27e-3, rlOhm: 30 };
const PORTED_1X12 = { boxL: 58, portM2: 94 * 0.0254 ** 2, panelM: 0.5 * 0.0254 };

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
    // 1x12 cube (508 x 508 x 324 mm), close-mic'd: lean, tight low end (the port
    // does the bass, so the cone is ≈ 10 dB down by 100 Hz), forward upper mids,
    // 3.2 kHz presence peak and a cliff above 5.5 kHz.
    ported: Object.freeze({
      fsHz: EVM12L_DRIVER.fsHz, qts: EVM12L_DRIVER.qts, vasL: EVM12L_DRIVER.vasL,
      ...PORTED_1X12, fbHz: portTuning(PORTED_1X12),
      ql: 7,          // box losses, typical
      leakDb: -18,    // the rear port's level at the mic, estimate
      leakMs: 1.3,    // ≈ 0.45 m round the cab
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
      Object.freeze({ hz: 3220, db: 10.3, q: 2.26 }), // 3.2 kHz presence peak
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
    reflections: Object.freeze([
      Object.freeze({ ms: 0.90, db: -22, lpHz: 3200 }),
      Object.freeze({ ms: 1.50, db: -24, lpHz: 2800, invert: true }),
    ]),
    diffuseTail: Object.freeze({
      seed: 1307,     // of 200 seeds, the texture that departs least from EV's curve
      onsetMs: 2.0,
      endMs: 36,
      decayMs: 11,
      db: -13.5,
      hpHz: 300,
      lpHz: 4400,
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
  Object.freeze({ id: "off", label: "Cab off", synth: null }),
]);

export const DEFAULT_CAB = "bassman-4x10";
