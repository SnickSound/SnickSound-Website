/**
 * Fender 5E3 Deluxe (factory drawing, 1957), the Bright or the Normal
 * channel's Hi input: from V1's grids to V2A's grid. Registered in
 * topologies.js as "tweed5e3".
 *
 * Both channels share V1 (12AY7), each plate drives a volume fed on its
 * wiper, and both volumes and the Tone wiper meet at V2A's grid. So each
 * volume loads both triodes, and the shared cathode couples them: both
 * triodes are in the stack, small-signal, on their shared cathode.
 *
 * Nodes and parts:
 *   in   the input u: the driven plate's open-circuit voltage, as the V1
 *        stage before the stack gives it. Only the source's conductance is
 *        on it, so it sits at u whatever R_src is (1 Ω here)
 *   pB   V1B's plate (Bright): RAB to AC ground, rpB to k, CCB to xB
 *   pA   V1A's plate (Normal): RAA, rpA, CCN to xA
 *   k    the shared cathode: RK1 ∥ CK1
 *   xB   the Bright volume's wiper: RVBl to ground, RVBu to g
 *   xA   the Normal volume's wiper: RVNl, RVNu
 *   g    V2A's grid, the output: CM (V2A's Miller capacitance)
 *   tt   the Tone pot's bright-cap end: CB (500pF) from xB; RTNu to g
 *   tb   the Tone pot's shunt-cap end: RTNl from g; CT (5nF) to ground
 *
 * The triodes: a transconductance gm = μ / rp from plate to cathode for
 * each, with rp alongside (RP1 for both). The played triode (`drive`) has
 * two, the idle one its cathode term only:
 *   GB   V1B's grid drive (Bright), controlled by v(in): −gm / G0. Its grid
 *        sits at −u / G0, G0 = μ·RA / (rp + RA) its gain with the cathode
 *        bypassed, so its plate, unloaded, sits at u
 *   GA   V1A's grid drive (Normal), the same
 *   GBk  V1B's cathode term, gm·(0 − v(k))
 *   GAk  V1A's cathode term. The idle triode's grid is at AC ground (its
 *        jacks empty), so its cathode term is all it has: it carries the
 *        shared cathode's signal to its plate
 *
 * Pot senses: a volume at 10 puts its wiper at the grid end (the taper's
 * share is the section from ground to the wiper). Tone 10 puts the wiper at
 * the bright cap's end (the taper's share is the section from the shunt
 * cap's end); at 0 the 5nF sits on the grid.
 *
 * Values: RVB, RVN, RTN (pots, fractions vb, vn, tn), CCB, CCN, CB, CT, CM;
 * fixed: RA1 (both plate resistors), RK1, CK1, MU1, RP1. The
 * transconductances are derived from MU1, RP1 and RA1, never smoothed
 * themselves (the engine smooths only positive values).
 *
 * No capacitor loop: 6 states, 5 with Miller off.
 *
 * Options: `miller` (CM); `drive`, the played input: "bright" (the default)
 * or "normal"; `jumper`, a cable from the played channel's Lo jack to the
 * other channel's Hi jack.
 *
 * The jumper: both triodes are driven, so the jacks are in the netlist, in
 * units of u (V1's open plate with the whole guitar at its grid). In the
 * nodes below "the guitar's" is the played (`drive`) triode's, "the other"
 * the other's:
 *   gB, gA  V1B's and V1A's grids: CGB, CGA (V1's input capacitance, CG1)
 *           to ground; GB and GA are controlled by them, not by `in`
 *   nj      the other channel's Hi tip: its 1M (RI) and the cable (CJP) to
 *           ground
 * Each jack's 68K (RG1) runs from its tip to its grid. The guitar's Hi
 * reaches its grid through RGG (the internal source makes up its 68K),
 * the jumpered Lo jack's 68K (RGL) joins that grid to nj, and the other
 * channel's two 68K in parallel (RGO, its Lo jack empty) join nj to the
 * other grid. At DC the guitar's grid sees 0.940 of the guitar and the
 * other's 0.880. 9 states, 8 with Miller off.
 *
 * No DOM access (AudioWorklet-safe).
 */

/**
 * R_src: any value gives the same response without the jumper, since nothing else is on `in`;
 * with it, RGG is the guitar's 68K less R_src.
 */
const SOURCE_RESISTANCE = 1;

/**
 * Its own warm-up for a switch into it (StackEngine): its slow modes grow
 * with the volumes (the coupling caps into V2A's 500k grid return: 57 ms at
 * Bright 10, 108 ms at both volumes at 10) and outlast the engine's 100 ms
 * preroll. So 350 ms of input is replayed, over 40 ms: each block then runs
 * 9.75 blocks' worth of this 6-state stack, less work than the ODS's stock
 * stack at the engine's 6 (9 states).
 */
const WARMUP = Object.freeze({ prerollMs: 350, warmupMs: 40 });

/**
 * The played triode's AC load, for its curve in the snapshot (it follows the
 * knobs): |Z| at its plate at 1 kHz, the 100K plate resistor ∥ the network,
 * the triode itself (its rp and both its transconductances) left out.
 */
const PROBES = Object.freeze({
  bright: Object.freeze({ node: "pB", open: Object.freeze(["rpB"]), off: Object.freeze(["GB", "GBk"]), hz: 1000 }),
  normal: Object.freeze({ node: "pA", open: Object.freeze(["rpA"]), off: Object.freeze(["GA", "GAk"]), hz: 1000 }),
});

/**
 * With the jumper both triodes play: each plate's load with both driven, mixed by each one's
 * share at V2A's grid (`DrivenLoadProbe`); `guitar` the played triode's index, the load when
 * neither reaches V2A's grid.
 */
const TRIODES = Object.freeze([
  Object.freeze({ plate: "pB", rp: "rpB", drive: "GB", cathode: "GBk" }),
  Object.freeze({ plate: "pA", rp: "rpA", drive: "GA", cathode: "GAk" }),
]);
const JUMPER_PROBES = Object.freeze({
  bright: Object.freeze({ kind: "driven", triodes: TRIODES, output: "g", guitar: 0, hz: 1000 }),
  normal: Object.freeze({ kind: "driven", triodes: TRIODES, output: "g", guitar: 1, hz: 1000 }),
});

const ELEMENTS = Object.freeze(["RAB", "RAA", "rpB", "rpA", "RK1", "RVBl", "RVBu", "RVNl", "RVNu", "RTNl", "RTNu",
  "CCB", "CCN", "CB", "CT", "CK1", "CM", "GB", "GA", "GBk", "GAk", "RGG", "RGL", "RI", "RGO", "CGB", "CGA", "CJP"]);

const VALUES = Object.freeze(["RVB", "RVN", "RTN", "CCB", "CCN", "CB", "CT", "RA1", "RK1", "CK1", "MU1", "RP1", "CM",
  "RG1", "RI1", "CG1", "CJP"]);

/** Read only with the jumper: the jacks, V1's input capacitance, the cable. */
const JUMPER_VALUES = Object.freeze(["RG1", "RI1", "CG1", "CJP"]);

function normalize(options = {}) {
  return { miller: !!options.miller, drive: options.drive === "normal" ? "normal" : "bright", jumper: !!options.jumper };
}

function key(o) {
  return `tweed5e3${o.drive === "normal" ? "+normal" : ""}${o.jumper ? "+jumper" : ""}${o.miller ? "+miller" : ""}`;
}

function netlist({ miller, drive, jumper }) {
  if (jumper) return jumperNetlist(miller, drive);
  const nodes = ["in", "pB", "pA", "k", "xB", "xA", "g", "tt", "tb"];
  const resistors = [
    { id: "RAB", a: "pB", b: "0" },
    { id: "RAA", a: "pA", b: "0" },
    { id: "rpB", a: "pB", b: "k" },
    { id: "rpA", a: "pA", b: "k" },
    { id: "RK1", a: "k", b: "0" },
    { id: "RVBl", a: "xB", b: "0" },
    { id: "RVBu", a: "xB", b: "g" },
    { id: "RVNl", a: "xA", b: "0" },
    { id: "RVNu", a: "xA", b: "g" },
    { id: "RTNl", a: "tb", b: "g" },
    { id: "RTNu", a: "g", b: "tt" },
  ];
  const capacitors = [
    { id: "CCB", a: "pB", b: "xB" },
    { id: "CCN", a: "pA", b: "xA" },
    { id: "CB", a: "xB", b: "tt" },
    { id: "CT", a: "tb", b: "0" },
    { id: "CK1", a: "k", b: "0" },
    ...(miller ? [{ id: "CM", a: "g", b: "0" }] : []),
  ];
  const transconductances = drive === "normal" ? [
    { id: "GA", a: "pA", b: "k", c: "in", d: "0" },
    { id: "GAk", a: "pA", b: "k", c: "0", d: "k" },
    { id: "GBk", a: "pB", b: "k", c: "0", d: "k" },
  ] : [
    { id: "GB", a: "pB", b: "k", c: "in", d: "0" },
    { id: "GBk", a: "pB", b: "k", c: "0", d: "k" },
    { id: "GAk", a: "pA", b: "k", c: "0", d: "k" },
  ];
  return { nodes, resistors, capacitors, transconductances, input: "in", output: "g" };
}

/** The jumper's netlist: the one above with the jacks and V1's grids in it (see the header). */
function jumperNetlist(miller, drive) {
  const [gG, gO] = drive === "normal" ? ["gA", "gB"] : ["gB", "gA"];
  const nodes = ["in", "pB", "pA", "k", "xB", "xA", "g", "tt", "tb", "gB", "gA", "nj"];
  const resistors = [
    { id: "RAB", a: "pB", b: "0" },
    { id: "RAA", a: "pA", b: "0" },
    { id: "rpB", a: "pB", b: "k" },
    { id: "rpA", a: "pA", b: "k" },
    { id: "RK1", a: "k", b: "0" },
    { id: "RVBl", a: "xB", b: "0" },
    { id: "RVBu", a: "xB", b: "g" },
    { id: "RVNl", a: "xA", b: "0" },
    { id: "RVNu", a: "xA", b: "g" },
    { id: "RTNl", a: "tb", b: "g" },
    { id: "RTNu", a: "g", b: "tt" },
    { id: "RGG", a: "in", b: gG },
    { id: "RGL", a: gG, b: "nj" },
    { id: "RI", a: "nj", b: "0" },
    { id: "RGO", a: "nj", b: gO },
  ];
  const capacitors = [
    { id: "CCB", a: "pB", b: "xB" },
    { id: "CCN", a: "pA", b: "xA" },
    { id: "CB", a: "xB", b: "tt" },
    { id: "CT", a: "tb", b: "0" },
    { id: "CK1", a: "k", b: "0" },
    ...(miller ? [{ id: "CM", a: "g", b: "0" }] : []),
    { id: "CGB", a: "gB", b: "0" },
    { id: "CGA", a: "gA", b: "0" },
    { id: "CJP", a: "nj", b: "0" },
  ];
  const transconductances = [
    { id: "GB", a: "pB", b: "k", c: "gB", d: "0" },
    { id: "GA", a: "pA", b: "k", c: "gA", d: "0" },
    { id: "GBk", a: "pB", b: "k", c: "0", d: "k" },
    { id: "GAk", a: "pA", b: "k", c: "0", d: "k" },
  ];
  return { nodes, resistors, capacitors, transconductances, input: "in", output: "g" };
}

function required(o) {
  return VALUES.filter((id) => (id !== "CM" || o.miller) && (o.jumper || !JUMPER_VALUES.includes(id)));
}

/** @param {import('./topologies.js').ToneStackCircuit} s */
function apply(s, p) {
  const r = s.circuit.resistance, c = s.circuit.capacitance, g = s.circuit.transconductance, i = s._i, e = s.potEnd;
  r[i.RAB] = p.RA1;
  r[i.RAA] = p.RA1;
  r[i.rpB] = p.RP1;
  r[i.rpA] = p.RP1;
  r[i.RK1] = p.RK1;
  r[i.RVBl] = p.vb * p.RVB + e;
  r[i.RVBu] = (1 - p.vb) * p.RVB + e;
  r[i.RVNl] = p.vn * p.RVN + e;
  r[i.RVNu] = (1 - p.vn) * p.RVN + e;
  r[i.RTNl] = p.tn * p.RTN + e;
  r[i.RTNu] = (1 - p.tn) * p.RTN + e;
  c[i.CCB] = p.CCB;
  c[i.CCN] = p.CCN;
  c[i.CB] = p.CB;
  c[i.CT] = p.CT;
  c[i.CK1] = p.CK1;
  if (s.miller) c[i.CM] = p.CM;
  const gm = p.MU1 / p.RP1, g0 = (p.MU1 * p.RA1) / (p.RP1 + p.RA1);
  if (s.jumper) {
    // Each grid drives its own triode; the jacks set their levels.
    g[i.GB] = -gm / g0;
    g[i.GA] = -gm / g0;
    r[i.RGG] = p.RG1 - SOURCE_RESISTANCE;
    r[i.RGL] = p.RG1;
    r[i.RI] = p.RI1;
    r[i.RGO] = p.RG1 / 2;
    c[i.CGB] = p.CG1;
    c[i.CGA] = p.CG1;
    c[i.CJP] = p.CJP;
  } else {
    g[s.drive === "normal" ? i.GA : i.GB] = -gm / g0;
  }
  g[i.GBk] = gm;
  g[i.GAk] = gm;
  s.circuit.sourceResistance = SOURCE_RESISTANCE;
}

export const TWEED5E3 = Object.freeze({
  label: "5E3", normalize, key, netlist, required, apply, elements: ELEMENTS, values: VALUES, warmup: WARMUP,
  probe: (o) => (o.jumper ? JUMPER_PROBES : PROBES)[o.drive],
});
