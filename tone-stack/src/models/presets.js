/**
 * Amp families and presets: component values, pot values and tapers, mid
 * pot wiring, source drive and load, and default knob positions.
 *
 * Provenance policy: each value is either taken from a cited source or
 * marked "typical" (common practice, not confirmed against a schematic).
 * The `sources` and `notes` fields record this. Users are expected to mod
 * values to explore revisions; presets are sensible starting points, not
 * the last word on every production run.
 */

/** Source (driver) types. R_src is the stack's driving impedance. */
export const SOURCES = Object.freeze({
  cf: Object.freeze({ id: "cf", label: "Cathode follower", short: "CF", RS: 1.3e3 }),
  plate: Object.freeze({ id: "plate", label: "Plate-driven", short: "PLATE", RS: 38e3 }),
});

export const MID_WIRINGS = Object.freeze({
  vr: Object.freeze({ id: "vr", label: "Variable resistor", short: "VR" }),
  pot: Object.freeze({ id: "pot", label: "Potentiometer (C3 on wiper)", short: "POT" }),
});

const PI_LOAD_NOTE = "Represents the bootstrapped input impedance of the long-tail-pair phase inverter.";

/**
 * Preset shape:
 *  parts: { R1, R2, R3: { value, taper }, R4, C1, C2, C3: value }
 *  midWiring: "vr" | "pot"
 *  source: key of SOURCES
 *  rs?: Ω  the amp's own source impedance, when its driving stage is known
 *    (e.g. the ODS's V1A), in place of the source type's RS
 *  output: the stack's output section
 *    { kind: "load", miller, millerOn }  resistive load RL (Ω, in parts)
 *    { kind: "volume", label, bright, brightOn, parallelLoad, wiperLoad, miller, millerOn }
 *      volume/master pot RV (in parts); `bright`: the preset has a bright
 *      cap CB, switched by `brightOn`; `parallelLoad`: extra load RL2 across
 *      the pot; `wiperLoad`: "resistor" (RW, output at the wiper) or "grid"
 *      (the wiper drives the next triode's grid directly, output at the
 *      wiper)
 *    `miller` (either kind): the next grid's switchable Miller capacitance
 *      CM at the output node, default state `millerOn`
 *  parts.RL / RV / CB / RL2 / RW / CM: present only when used
 *  topology: "tmb" | "skyliner" | "topboost" | "tweed5e3" (topologies.js). A
 *    Skyliner, Top Boost or 5E3 preset has no `midWiring`, and more parts
 *    (topology-skyliner.js, topology-topboost.js, topology-5e3.js). A Top
 *    Boost preset has no mid pot (R3) and no mid knob. A 5E3 preset has none
 *    of the tone pots and no source (its input triodes are in its stack); its
 *    `output` has only `miller`
 *  fixed?: { [id]: value }  parts that have no editor (e.g. a bleed resistor)
 *  switches?: { [id]: boolean }  the stack's own switches (`STACK_SWITCHES` in
 *    config.js) at their stock positions; a preset has only those it lists
 *  partNotes?: { [partId]: string }  optional per-part descriptions shown in the part editor modal,
 *    in place of the shared ones (ui/part-notes.js)
 *  knobs: { treble[, mid], bass[, volume] } on the 0..10 dial scale (the
 *    5E3: { brightVolume, normalVolume, tone })
 */
export const PRESETS = Object.freeze({
  "5f6a": {
    id: "5f6a",
    name: "5F6-A Bassman",
    maker: "Fender",
    year: "1958–60",
    family: "tweed-plexi",
    cab: "bassman-4x10",
    topology: "tmb",
    midWiring: "pot",
    source: "cf",
    output: { kind: "load", miller: true, millerOn: true },
    parts: {
      R1: { value: 250e3, taper: "B" },
      R2: { value: 1e6, taper: "A30" },
      R3: { value: 25e3, taper: "B" },
      R4: 56e3, C1: 250e-12, C2: 20e-9, C3: 20e-9, RL: 2.2e6, CM: 50e-12,
    },
    partNotes: { RL: PI_LOAD_NOTE },
    knobs: { treble: 5, mid: 5, bass: 5 },
    sources: ["Fender 5F6-A Bassman schematic (1958–60)"],
    notes: [
      "Schematic values. Many production units used a 100k slope resistor and a 0.1µF bass cap. Mod R4 and C2 to compare.",
      "Early Marshall JTM45 amps copied this stack (56k / 250pF, 20nF caps).",
      "Treble and mid pots linear, bass audio taper (30A, chosen). Mid pot wired as a potentiometer with C3 on the wiper.",
      "Load RL defaults to 2.2M (estimated bootstrapped input impedance of the long-tail-pair phase inverter; mod RL to 1M to compare against a 1M load).",
      "Cathode-follower source ≈ 1.3k.",
      "Miller switch (on, as in the amp): the long-tail-pair phase inverter's input capacitance Cgk·(1 − Ak) + (1 + A)·Cgp. Its gain to its own plate is about half a normal 12AX7 stage's (A ≈ 25), and its cathode follows the grid at about half (Ak ≈ 0.5): 1.6 × 0.5 + 26 × 1.7 ≈ 45pF, ≈ 50pF with wiring (estimated).",
    ],
  },
  "1959": {
    id: "1959",
    name: "1959 Super Lead (Plexi)",
    maker: "Marshall",
    year: "1968+",
    family: "tweed-plexi",
    cab: "greenback-4x12",
    topology: "tmb",
    midWiring: "pot",
    source: "cf",
    output: { kind: "load", miller: true, millerOn: true },
    parts: {
      R1: { value: 250e3, taper: "B" },
      R2: { value: 1e6, taper: "A25" },
      R3: { value: 25e3, taper: "B" },
      R4: 33e3, C1: 500e-12, C2: 22e-9, C3: 22e-9, RL: 2.2e6, CM: 50e-12,
    },
    partNotes: { RL: PI_LOAD_NOTE },
    knobs: { treble: 5, mid: 5, bass: 5 },
    sources: ["Marshall 1959 Super Lead schematic (1968+)"],
    notes: [
      "1968 change from 56k/250pF to 33k/500pF; 0.022µF bass/mid caps as in the JMP 1987.",
      "Treble pot 250k linear (chosen for this lab's 1959; some units used 220k audio taper).",
      "Bass pot taper 25A (chosen). Bass and mid pot values, mid taper, mid wiring and load are typical.",
      "Miller switch (on, as in the amp): the long-tail-pair phase inverter's input capacitance Cgk·(1 − Ak) + (1 + A)·Cgp. Its gain to its own plate is about half a normal 12AX7 stage's (A ≈ 25), and its cathode follows the grid at about half (Ak ≈ 0.5): 1.6 × 0.5 + 26 × 1.7 ≈ 45pF, ≈ 50pF with wiring (estimated).",
    ],
  },
  ab763: {
    id: "ab763",
    name: "AB763 Twin Reverb",
    maker: "Fender",
    year: "1963–67",
    family: "blackface",
    cab: "twin-2x12",
    topology: "tmb",
    midWiring: "vr",
    source: "plate",
    output: {
      kind: "volume", label: "VOLUME", bright: true, brightOn: true, parallelLoad: false,
      wiperLoad: "grid", miller: true, millerOn: true,
    },
    parts: {
      R1: { value: 250e3, taper: "A30" },
      R2: { value: 250e3, taper: "A30" },
      R3: { value: 10e3, taper: "B" },
      R4: 100e3, C1: 250e-12, C2: 100e-9, C3: 47e-9,
      RV: { value: 1e6, taper: "A30" }, CB: 120e-12, CM: 100e-12,
    },
    knobs: { treble: 5, mid: 5, bass: 5, volume: 5 },
    sources: ["Fender AB763 Twin Reverb schematic (1963)"],
    notes: [
      "Plate-driven stack, Z_src ≈ 38k. Twin Reverb has a real mid pot.",
      "Mid at 6.8 on a linear 10k pot equals the Deluxe Reverb's fixed 6.8k mid resistor. Super Reverb/Concert use a 22nF mid cap.",
      "The stack feeds a 1M audio-taper volume pot; the output is its wiper. Bright switch: a cap from the volume pot's top lug to its wiper, which passes treble around the pot at low volume settings. Its effect fades as volume rises and vanishes at 10. On by default.",
      "120pF bright cap (the Twin Reverb value); the Deluxe Reverb vibrato channel uses 47pF. Pot values are typical; treble, bass and volume tapers 30A (chosen).",
      "The volume wiper drives the second gain stage's grid (V1B) directly: the pot is that grid's return. The 220k channel mixing resistors come after V1B, at the phase inverter input, so they are in the amp snapshot, not here.",
      "Miller switch (on, as in the amp): V1B's input capacitance Cgk + (1 + A)·Cgp ≈ 1.6 + 56 × 1.7 ≈ 100pF for a 12AX7 at a gain of about 55, the wiper's only load. With the wiper's source impedance it rolls off the top end, most around the middle of the volume's travel; the bright cap works against it at low settings.",
    ],
  },
  jcm800: {
    id: "jcm800",
    name: "JCM800 2203",
    maker: "Marshall",
    year: "1981–89",
    family: "british-crunch",
    cab: "greenback-4x12",
    topology: "tmb",
    midWiring: "pot",
    source: "cf",
    output: {
      kind: "volume", label: "MASTER", bright: false, parallelLoad: false,
      wiperLoad: "resistor", miller: true, millerOn: true,
    },
    parts: {
      R1: { value: 250e3, taper: "B" },
      R2: { value: 1e6, taper: "A15" },
      R3: { value: 25e3, taper: "B" },
      R4: 33e3, C1: 470e-12, C2: 22e-9, C3: 22e-9,
      RV: { value: 1e6, taper: "A15" }, RW: 2.2e6, CM: 50e-12,
    },
    partNotes: { RW: PI_LOAD_NOTE },
    knobs: { treble: 5, mid: 5, bass: 5, volume: 5 },
    sources: ["Marshall JCM800 2203 schematic (1981)"],
    notes: [
      "Slope resistor varies 33k–56k across production. Stack is cathode-follower driven and loads straight into the 1M master volume; the output is the master's wiper.",
      "The wiper drives the long-tail-pair phase inverter, whose bootstrapped input looks like about 2.2M (RW), in parallel with its Miller capacitance (CM).",
      "Miller switch (on, as in the amp): the long-tail-pair phase inverter's input capacitance Cgk·(1 − Ak) + (1 + A)·Cgp. Its gain to its own plate is about half a normal 12AX7 stage's (A ≈ 25), and its cathode follows the grid at about half (Ak ≈ 0.5): 1.6 × 0.5 + 26 × 1.7 ≈ 45pF, ≈ 50pF with wiring (estimated).",
      "Treble pot 250k linear (chosen for this lab's 1959; some units used 220k audio taper).",
      "Caps, slope resistor, mid wiring, and the bass and master pots' values are those of the 1988 drawing, which has a 220k linear treble pot and a 22k linear mid pot. Bass and master tapers 15A (chosen; the drawing says log).",
    ],
  },
  slo100: {
    id: "slo100",
    name: "SLO-100",
    maker: "Soldano",
    year: "1987+",
    family: "cascaded",
    cab: "v30-4x12",
    topology: "tmb",
    midWiring: "pot",
    source: "cf",
    output: {
      kind: "volume", label: "OD MASTER", schematicLabel: "MASTER", bright: false, parallelLoad: true,
      wiperLoad: "resistor", miller: true, millerOn: true,
    },
    parts: {
      R1: { value: 250e3, taper: "B" },
      R2: { value: 1e6, taper: "A15" },
      R3: { value: 25e3, taper: "B" },
      R4: 47e3, C1: 470e-12, C2: 20e-9, C3: 20e-9,
      RV: { value: 1e6, taper: "A15" }, RL2: 1e6, RW: 2.2e6, CM: 50e-12,
    },
    partNotes: {
      RL2: "Represents the load of the SLO-100's 2nd parallel Master Volume pot (the inactive channel's full track to ground across the tone stack output).",
      RW: PI_LOAD_NOTE,
    },
    knobs: { treble: 5, mid: 5, bass: 5, volume: 5 },
    sources: ["Soldano SLO-100 schematic (1996)"],
    notes: [
      "The Marshall JCM800 stack with a 47k slope resistor and 0.02µF bass and mid caps, as drawn.",
      "The stack output feeds both master volume pots (Normal and OD) in parallel; the selected channel's wiper is the output. The other master is modeled as RL2, a fixed 1M load to ground (its full track). The wiper drives the bootstrapped long-tail-pair phase inverter input, about 2.2M (RW), with its ≈ 50pF Miller capacitance (CM, as on the JCM800).",
      "Treble pot 250k linear (chosen for this lab's 1959 and JCM800; some units used 220k audio taper).",
      "Every part value is the drawing's. It gives no tapers: bass and master 15A, mid linear (chosen, as the JCM800's).",
    ],
  },
  ods124: {
    id: "ods124",
    name: "Overdrive Special #124 (Skyliner)",
    year: "1988",
    topology: "skyliner",
    source: "plate",
    rs: 34e3,
    cab: "evm12l-1x12",
    output: { kind: "volume", label: "VOLUME", bright: true, brightOn: true, miller: true, millerOn: true },
    parts: {
      R1: { value: 250e3, taper: "A30" },
      R2: { value: 500e3, taper: "A30" },
      R3: { value: 250e3, taper: "A15" },
      R4: 150e3, C1: 2e-9, C1B: 300e-12, C2: 100e-9, CX: 1e-9, RT: 10e3, C3: 10e-9,
      CJ: 5e-9, RJ: 100e3,
      RV: { value: 1e6, taper: "A30" }, CB: 300e-12, CW: 25e-12, RG: 220e3, CG: 500e-12,
      CM: 103.8e-12,
    },
    // Fixed parts (no editor): the bleed between the two treble caps, the
    // 22M across each PAB relay contact, and V1B's plate-to-grid feedback
    // (4 × 10M + 0.05µF) as its load at the grid: RF0 ∥ (RFX + CFX), from
    // V1B's gain (`v1bGridLoad`, models/snapshots/ods-124.js).
    fixed: { RQ: 4.7e6, RPA: 22e6, RPB: 22e6, RF0: 1.30e6, RFX: 1.36e6, CFX: 5.5e-9 },
    // The stack's own switches (topology-skyliner.js), at their stock positions.
    switches: { midBoost: false, jazz: false, pab: false },
    partNotes: {
      C1: "In series with C1B, which is much smaller and sets most of the pair's value. Changing this one does little until Mid Boost or PAB is on.",
      C1B: "In series with C1 (2nF + 300pF = 261pF). The Mid Boost switch shorts it.",
      CX: "Across the bass pot's outer lugs.",
      RT: "From the bass pot's bottom lug to ground.",
      CJ: "Two 0.01µF in series. On Jazz, from the treble pot's bottom lug to ground.",
      RJ: "On Jazz, from the bass pot's wiper to the treble pot's wiper.",
      CW: "Estimated: the shielded lead from the volume wiper to the grid stopper (about 20 cm at ~125pF/m; its length isn't on the schematic).",
      RG: "V1B's grid stopper.",
      CG: "Across V1B's grid stopper.",
      CM: "V1B's input capacitance Cgk + (1 + A)·Cgp at its bypassed gain (A = 59.1). Computed from the 12AX7 model.",
    },
    knobs: { treble: 5, mid: 5, bass: 5, volume: 5 },
    sources: ["Dumble Overdrive Special #124 schematic, 1988 Skyliner version (sheet 1.6)"],
    notes: [
      "The 1988 Skyliner stack, at its default switch positions: Rock, PAB off, Mid Boost off, Bright on.",
      "Treble: 0.002µF in series with 300pF (261pF), a 4.7M bleed between them, into a 250k pot. No taper is marked on this amp: 30A for treble, bass and volume, 15A for mid (chosen).",
      "Bass: 150k slope resistor, 0.1µF cap into a 500k audio pot with 0.001µF across it and a 10k tail to ground. On Rock the pot works as a variable resistor. Mid: 0.01µF cap into a 250k audio pot wired as a variable resistor.",
      "Plate-driven from V1A (100k plate, 1.5k / 10µF cathode, 190 V): Z_src = 100k ∥ rp ≈ 34k, rp ≈ 51k from the 12AX7 model at that operating point (the generic plate source is 38k).",
      "The treble wiper drives the 1M audio volume pot. Its wiper feeds V1B's grid through a 220k stopper with 500pF across it. The shielded lead between them adds an estimated 25pF to ground.",
      "V1B's grid load is its own: the plate-to-grid feedback (4 × 10M + 0.05µF, fixed as on the schematic), divided by 1 + A as the grid sees it, and its Miller capacitance, all from V1B's gain A (12AX7 model, 190 V plate, 1M master as the clean load). The feedback's load follows the cathode bypass: 1.30M below it, 666k above. The 0.05µF is a short in the audio band (0.08 Hz against 40M). On the OD channel V1B's plate load is lower (A = 57.6), so its grid's load is lighter. The stack keeps the clean values: on OD the grid would sit 0.04 to 0.16 dB higher, the curve's shape within 0.07 dB.",
      "Miller switch (on, as in the amp): V1B's input capacitance Cgk + (1 + A)·Cgp ≈ 1.6 + 60.1 × 1.7 ≈ 104pF. The feedback load and the shielded lead stay in either way.",
    ],
  },
  ac30tb: {
    id: "ac30tb",
    name: "AC30/6 Top Boost",
    maker: "Vox",
    year: "1965",
    topology: "topboost",
    source: "cf",
    rs: 324,
    cab: "blue-2x12",                  // its own: two Celestion Alnico Blues in the open-back combo
    output: { kind: "load", miller: true, millerOn: true },
    parts: {
      R1: { value: 1e6, taper: "A30" },
      R2: { value: 1e6, taper: "A30" },
      R4: 100e3, C1: 50e-12, C2: 22e-9, C3: 22e-9, RM: 10e3, RX: 220e3, RL: 197e3, CM: 30e-12,
    },
    partNotes: {
      RM: "In the mid control's place: from the bass pot's wiper to ground.",
      RX: "R9, this channel's mixing resistor: from the treble wiper to the phase inverter's grid.",
      RL: "The long-tail-pair phase inverter's input (its bootstrapped 1M grid resistor, 1.91M) in parallel with the Normal channel's 220k mixing resistor, its volume at 0: 197k. With the Normal volume up, R7's path to ground grows (about 138k more at 7.5, so RL ≈ 301k).",
      CM: "The phase inverter's input capacitance Cgk·(1 − Ak) + (1 + A)·Cgp at A = 15.7 and Ak = 0.489: the Cut control loads its plates, its 250k rheostat at 124k on every drive level (about half its resistance, near the least cut). Computed from the 12AX7 model (29.1pF), rounded to 30pF.",
    },
    knobs: { treble: 5, bass: 5 },
    sources: [
      "JMI drawing OS/010 issue 3 (15-2-65): optional brilliance unit and connections to AC30/6",
      "JMI drawing OS/065 issue 4 (11-9-64): AC30/36 Normal",
    ],
    notes: [
      "The Top Boost on the Brilliant channel: a 12AX7 gain stage drives a cathode follower, whose cathode drives the network directly.",
      "Treble: 50pF into a 1M audio pot, whose wiper is the output. Bass: a 100k into two 0.022µF caps, one to the bass pot's top lug (also the treble pot's bottom lug), the other to its wiper. The bass pot is 1M audio, its bottom lug grounded. A fixed 10k from the bass wiper to ground takes a mid control's place: there's no Mid knob.",
      "Both pots are marked only \"1M LOG\" on every sheet: 30A taper (chosen).",
      "The Brilliant volume comes before the Top Boost stage, so it isn't part of the stack: the amp sets it per drive level.",
      "The treble wiper drives the phase inverter's grid through the channel's 220k mixing resistor (RX). The Normal channel's 220k mixing resistor joins at the grid, its volume held at 0; it's part of RL. The Vib-Trem channel feeds the phase inverter's other grid, so it doesn't load the stack.",
      "Source: the cathode follower's output impedance, 324 Ω, from the 12AX7 model with its 56k cathode resistor at the sheet's 180 V (the generic cathode follower is 1.3k).",
      "Load: the phase inverter's bootstrapped 1M grid resistor (1.91M) in parallel with the Normal channel's 220k, 197k (RL), and its input capacitance, 30pF (CM). Both are computed from the 12AX7 model at the sheet's voltages, with the Cut as the drive levels set it.",
      "Miller switch (on, as in the amp): the phase inverter's input capacitance Cgk·(1 − Ak) + (1 + A)·Cgp ≈ 1.6 × 0.51 + 16.7 × 1.7 ≈ 29pF, rounded to 30pF. The Cut control loads its plates, so its gain is lower than on the other amps (A ≈ 16 with its rheostat at 124k, as the drive levels set it; 19 at its least cut, 35pF).",
      "Earlier and later units: OS/010 issue 1 drew 0.02µF bass caps (C2, C3); the 1971 Vox Sound sheet has a 47pF treble cap (C1). Mod them to compare.",
    ],
  },
  "5e3": {
    id: "5e3",
    name: "5E3 Deluxe",
    maker: "Fender",
    year: "1957",
    family: "tweed-deluxe",
    topology: "tweed5e3",
    cab: "deluxe-1x12",                // the lab's P12N 1×12 open back, for now (it shipped with a Jensen P12R)
    output: { miller: true, millerOn: true },
    // The played input: off, the Bright channel's Hi input; on, the Normal channel's (topology-5e3.js
    // `drive`). The jumper: a cable from the played channel's Lo jack to the other channel's Hi.
    switches: { normalInput: false, jumper: false },
    parts: {
      RVB: { value: 1e6, taper: "A30" },
      RVN: { value: 1e6, taper: "A30" },
      RTN: { value: 1e6, taper: "A30" },
      CCB: 0.1e-6, CCN: 0.1e-6, CB: 500e-12, CT: 5e-9, CM: 106e-12,
      CJP: 10e-12,                       // the jumper cable, read only with the jumper: a 3-inch patch with its plugs
    },
    // V1's plate resistors, its shared cathode, its μ and rp: each moves an
    // operating point, so none is editable. Read only with the jumper: each
    // jack's 68K grid stopper (RG1) and each Hi jack's 1M (RI1); V1's input
    // capacitance (CG1), Cgk + (1 + A)·Cgp with the GE and Tung-Sol sheets'
    // 1.3pF each, at A on the jumped stock loads (28.1 and 28.5: 39.2 and
    // 39.6pF), rounded.
    fixed: { RA1: 100e3, RK1: 820, CK1: 25e-6, MU1: 39.9, RP1: 28.8e3, RG1: 68e3, RI1: 1e6, CG1: 39e-12 },
    partNotes: {
      RVB: "Fed on its wiper from V1B's coupling cap, with one end grounded and the other on V2A's grid (10 puts the wiper at the grid end). Unjumpered on the Normal input, it still loads V2A's grid and the Normal channel. Jumpered, it blends Bright in, though the boost tapers off as Normal nears 10.",
      RVN: "The Normal channel's volume, wired like Bright's. Unjumpered on the Bright input, it still loads V2A's grid and the Bright channel. Jumpered, it blends Normal in, though the boost tapers off as Bright nears 10.",
      RTN: "Its wiper on V2A's grid, the bright cap to one end and the shunt cap to the other. Tone 10 puts the wiper at the bright cap's end.",
      CCB: "From V1B's plate (the Bright channel) to the Bright volume's wiper.",
      CCN: "From V1A's plate (the Normal channel) to the Normal volume's wiper.",
      CB: "The Tone control's bright cap (.0005): from the Bright volume's wiper to the Tone pot's top end. On the Normal input, unjumpered, it works the other way: toward Tone 10 it bleeds treble into the Bright wiper, unless the Bright volume is near 10. Jumpered, V1B drives the Bright wiper, so nothing bleeds away, unless the Bright volume is at 0: at Tone 10, 5 kHz sits within 0.3 dB of 1 kHz with the volumes at 5.",
      CT: "The Tone control's shunt cap (.005): from the Tone pot's other end to ground.",
      CM: "V2A's input capacitance Cgk + (1 + A)·Cgp at its bypassed gain (A = 60.5, with the cathodyne phase inverter on its plate). Computed from the 12AX7 model (106.2pF), rounded to 106pF.",
      CJP: "The jumper cable's capacitance, from the jumpered Lo jack to the other channel's Hi tip. A 3-inch patch is about 10pF with its plugs.",
    },
    knobs: { brightVolume: 5, normalVolume: 5, tone: 5 },
    sources: ["Fender Deluxe model 5E3 schematic (factory drawing, 1957)"],
    notes: [
      "The Bright or the Normal channel's Hi input (the INPUT switch, normalInput), jumpered or not (the JUMPER switch, jumper). Both channels share V1 (12AY7) and its cathode. Each plate drives a 1M volume fed on its wiper, and both volumes and the Tone control meet at V2A's grid, with no mixing resistors. So each volume loads both triodes, and the stack includes them, small-signal, on their shared 820Ω ∥ 25µF cathode.",
      "Unjumpered, the idle channel (its jacks empty: its grid goes to ground through 34k) still loads the played one: its volume at 10 costs about 17 dB with the played volume between 2 and 7, 5.5 dB with it at 10. Through the shared cathode, the idle triode also passes some of the played signal to its own plate.",
      "On the Normal input, unjumpered: its channel has no bright cap of its own, so it is about 5 dB quieter with the knobs at 5, and darker. Toward Tone 10 the 500pF bleeds its treble into the Bright wiper, which V1B's plate holds low (−10.8 dB at 5 kHz against 1 kHz with the Bright volume at 5), unless the Bright volume is up.",
      "Jumpered mode plugs the guitar into one channel's Hi jack and runs a patch cable (CJP) from its Lo jack to the other channel's Hi jack. The played grid gets 0.940 of the input through 68k; the other grid gets 0.880 through the Lo 68k, the 1M jack resistor (RG1, RI1), and 68k ∥ 68k. Both triodes arrive nearly in phase at V2A's grid: at stock 5/5/5, that is 3.0 dB louder than Bright alone at 1 kHz (4.9 dB at 100 Hz) and 8.1 dB above Normal. V1's input capacitance (CG1, 39 pF per grid) plus the cable rolls off about 1 dB at 10 kHz. Both volumes now blend instead of only loading each other; V1's curve weights both plate loads by their share at V2A's grid, and cathode drift scales with both triodes' DC.",
      "Tone: a 1M pot with its wiper on V2A's grid, 500pF from the Bright volume's wiper to one end, 5nF from the other end to ground. Tone 10 puts the wiper at the 500pF's end.",
      "All three pots are 1M audio: 30A taper (chosen).",
      "V1's μ (39.9) and rp (28.8k) are computed from the 12AY7 model at the published B+3 of 250 V: 100k plates and the shared 820Ω give 1.22 mA each, plates at 127.8 V, the cathode at 2.0 V. The stack and the preamp stages stay on 250 V; the amp's power stage solves its rails from B+1 370 V through the 5K and 22K droppers, which would put B+3 near 240 V (the published 295 and 250 V don't fit those droppers).",
      "Miller switch (on, as in the amp): V2A's input capacitance Cgk + (1 + A)·Cgp ≈ 1.6 + 61.5 × 1.7 ≈ 106pF at its bypassed gain (A = 60.5, with the cathodyne phase inverter on its plate). Computed from the 12AX7 model.",
      "Schematic values. Many builds use modern substitutes: a 470pF bright cap (CB) and a 4.7nF shunt cap (CT). Mod them to compare.",
      "Not modelled: the Lo inputs on their own (6 dB lower, 136k source instead of 34k). When jumpered, the guitar sees a 532k load rather than 1M, the grid sources stay at 34k past conduction, and below 0.5 on either volume that triode's rectification can be underestimated by up to 2× because its load drops below the lowest curve in the family.",
    ],
  },
});

/**
 * Amp families: each keeps its own drive level. A preset is live (menu, links, audio) once listed here,
 * which needs its snapshot (models/snapshots.js); until then only its
 * stack exists.
 */
export const FAMILIES = Object.freeze([
  Object.freeze({ id: "tweed-plexi", name: "Tweed / Plexi", presets: Object.freeze(["5f6a", "1959"]) }),
  Object.freeze({ id: "blackface", name: "Blackface", presets: Object.freeze(["ab763"]) }),
  Object.freeze({ id: "british-crunch", name: "Cascaded British crunch", presets: Object.freeze(["jcm800"]) }),
  Object.freeze({ id: "cascaded", name: "Cascaded high-gain", presets: Object.freeze(["slo100"]) }),
  Object.freeze({ id: "d-style", name: "D-style", presets: Object.freeze(["ods124"]) }),
  Object.freeze({ id: "top-boost", name: "Top Boost", presets: Object.freeze(["ac30tb"]) }),
  Object.freeze({ id: "tweed-deluxe", name: "Tweed Deluxe", presets: Object.freeze(["5e3"]) }),
]);

/**
 * Amp menu headings, by maker. Display only: drive state stays keyed by
 * `FAMILIES`. Must list the same presets as `FAMILIES`.
 */
export const MENU_GROUPS = Object.freeze([
  Object.freeze({ name: "Fender", presets: Object.freeze(["5e3", "5f6a", "ab763"]) }),
  Object.freeze({ name: "Marshall", presets: Object.freeze(["1959", "jcm800"]) }),
  Object.freeze({ name: "Vox", presets: Object.freeze(["ac30tb"]) }),
  Object.freeze({ name: "Boutique", presets: Object.freeze(["slo100", "ods124"]) }),
]);

export const DEFAULT_PRESET = "5f6a";

/** A preset's full name: its maker (when it has one) and its name. */
export function fullName(preset) {
  return preset.maker ? `${preset.maker} ${preset.name}` : preset.name;
}
