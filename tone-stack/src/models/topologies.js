/**
 * Tone stack topologies as netlists, plus the mapping from circuit
 * parameters (component values and pot fractions) onto element values.
 * Topologies: "tmb" (below), "skyliner" (topology-skyliner.js), "topboost"
 * (topology-topboost.js) and "tweed5e3" (topology-5e3.js), chosen by the
 * preset's `topology`.
 *
 * Part naming:
 *   R1 treble pot, R2 bass pot, R3 mid pot, R4 slope resistor,
 *   C1 treble cap, C2 bass cap, C3 mid cap.
 * Plus RS (source output impedance) and the output section below.
 *
 * TMB (Treble-Mid-Bass), node names:
 *
 *        RS            C1             R1 (treble pot)
 *   u ──/\/\── in ─────||──── a ──/\/\/\──┬──/\/\/\── b
 *               │                         │ wiper
 *               │                        out ──── output section
 *               │   R4 (slope)                         b
 *               └──/\/\──── n1 ──── C2 ────────────────┤
 *                            │                         R2 (bass, rheostat)
 *                            └───── C3 ──── (mid) ──── mt
 *                                           R3 (mid pot) to gnd
 *
 * Mid pot wiring (`midWiring`):
 *  - "vr":  variable resistor. C3 and the bass pot both meet at the top
 *           of R3 (node mt); R3 = m·R3 to ground. Blackface AB763; equals
 *           a fixed mid resistor (e.g. Deluxe Reverb 6.8k) at one setting.
 *  - "pot": potentiometer. The bass pot feeds the top of R3, C3 feeds the
 *           wiper (node mw), which sits m·R3 above ground (5F6-A wiring).
 *
 * Output section (`output`):
 *  - "load":   fixed resistor RL from `out` to ground (e.g. the phase
 *              splitter's 1M grid resistor). The output is node `out`.
 *              Optional `miller`: CM from `out` to ground, the PI grid's
 *              Miller input capacitance.
 *  - "volume": volume / master pot RV from `out` to ground; its wiper is
 *              node `vol`. Options:
 *                bright: bright cap CB from `out` to `vol` (top lug to
 *                        wiper), e.g. Fender's bright switch
 *                parallelLoad: extra resistor RL2 from `out` to ground, e.g.
 *                        the SLO-100's second master volume pot
 *              What loads the wiper (`wiperLoad`):
 *                "resistor": RW from `vol` to ground, e.g. the bootstrapped
 *                        input of a long-tail-pair phase inverter. Output
 *                        is `vol`.
 *                "grid": the wiper drives the next triode's grid directly
 *                        (Fender AB763: the volume pot is that grid's
 *                        return). Output is `vol`.
 *              Optional `miller` (either wiper load): CM from `vol` to
 *              ground, the next grid's Miller input capacitance.
 *
 * Miller capacitance CM, wherever it sits, is the driven triode's input
 * capacitance Cgk·(1 − Ak) + (1 + A)·Cgp: A is the gain from its grid to
 * its own plate, Ak the gain from its grid to its cathode (0 for a grounded
 * or bypassed cathode, ≈ 0.5 for a long-tail-pair phase inverter).
 *
 * Pot fractions after tapering, 0..1: t (treble wiper, measured from b),
 * l (bass), m (mid), v (volume wiper, measured from ground).
 *
 * No DOM access (AudioWorklet-safe).
 */

import { Circuit } from "../../../src/lab/dsp/mna.js";
import { LoadProbe, DrivenLoadProbe } from "../../../src/lab/dsp/load-probe.js";
import { SKYLINER } from "./topology-skyliner.js";
import { TOPBOOST } from "./topology-topboost.js";
import { TWEED5E3 } from "./topology-5e3.js";

/**
 * Residual resistance at a pot's end stop (wiper contact + termination), in
 * ohms. Real pots never reach exactly 0 Ω. Keeping a small residual keeps
 * the nodal matrices non-singular at full rotation, and the SPICE
 * references use the same element values, so tests compare like with like.
 */
export const POT_END_RESISTANCE = 1;

/**
 * @typedef {Object} TmbOptions
 * @property {"vr"|"pot"} [midWiring]
 * @property {"load"|"volume"} [output]
 * @property {boolean} [bright]        volume output only
 * @property {boolean} [parallelLoad]  volume output only
 * @property {"resistor"|"grid"} [wiperLoad]  volume output only
 * @property {boolean} [miller]        Miller capacitance CM at the output node
 */

function tmbNetlist({ midWiring, output, bright, parallelLoad, wiperLoad, miller }) {
  const nodes = ["in", "a", "out", "b", "n1", "mt"];
  const resistors = [
    { id: "R4", a: "in", b: "n1" },
    { id: "R1u", a: "a", b: "out" },
    { id: "R1l", a: "out", b: "b" },
    { id: "R2", a: "b", b: "mt" },
  ];
  const capacitors = [
    { id: "C1", a: "in", b: "a" },
    { id: "C2", a: "n1", b: "b" },
  ];

  if (midWiring === "vr") {
    resistors.push({ id: "R3", a: "mt", b: "0" });
    capacitors.push({ id: "C3", a: "n1", b: "mt" });
  } else if (midWiring === "pot") {
    nodes.push("mw");
    resistors.push({ id: "R3u", a: "mt", b: "mw" }, { id: "R3l", a: "mw", b: "0" });
    capacitors.push({ id: "C3", a: "n1", b: "mw" });
  } else {
    throw new RangeError(`Unknown mid wiring "${midWiring}"`);
  }

  let outputNode = "out";
  if (output === "load") {
    if (bright || parallelLoad) throw new RangeError("bright / parallelLoad need a volume output");
    resistors.push({ id: "RL", a: "out", b: "0" });
  } else if (output === "volume") {
    nodes.push("vol");
    outputNode = "vol";
    resistors.push({ id: "RVu", a: "out", b: "vol" }, { id: "RVl", a: "vol", b: "0" });
    if (bright) capacitors.push({ id: "CB", a: "out", b: "vol" });
    if (parallelLoad) resistors.push({ id: "RL2", a: "out", b: "0" });
    if (wiperLoad === "resistor") resistors.push({ id: "RW", a: "vol", b: "0" });
    else if (wiperLoad !== "grid") throw new RangeError(`Unknown wiper load "${wiperLoad}"`);
  } else {
    throw new RangeError(`Unknown output section "${output}"`);
  }
  if (miller) capacitors.push({ id: "CM", a: outputNode, b: "0" });

  return { nodes, resistors, capacitors, input: "in", output: outputNode };
}

/**
 * @typedef {Object} StackParams
 * @property {number} R1 treble pot Ω   @property {number} t treble fraction 0..1
 * @property {number} R2 bass pot Ω     @property {number} l bass fraction 0..1
 * @property {number} R3 mid pot Ω      @property {number} m mid fraction 0..1
 * @property {number} R4 slope Ω
 * @property {number} C1 F  @property {number} C2 F  @property {number} C3 F
 * @property {number} RS source impedance Ω
 * @property {number} [RL]  fixed load Ω ("load" output)
 * @property {number} [RV]  volume pot Ω ("volume" output)
 * @property {number} [v]   volume fraction 0..1
 * @property {number} [CB]  bright cap F
 * @property {number} [RL2] parallel load Ω
 * @property {number} [RW]  wiper load Ω ("resistor" wiper load)
 * @property {number} [CM]  Miller capacitance F (at the output node)
 * Other topologies read more values (topology-skyliner.js,
 * topology-topboost.js, topology-5e3.js); the Top Boost has no mid pot, so it
 * reads no R3 or m, and the 5E3 none of these pots (vb, vn, tn instead).
 */

function tmbKey(o) {
  if (o.output === "load") return `tmb/${o.midWiring}/load${o.miller ? "+miller" : ""}`;
  return `tmb/${o.midWiring}/volume/${o.wiperLoad}`
    + `${o.bright ? "+bright" : ""}${o.parallelLoad ? "+rl2" : ""}${o.miller ? "+miller" : ""}`;
}

function normalizeTmb(options = {}) {
  const output = options.output ?? "load";
  return {
    midWiring: options.midWiring ?? "vr",
    output,
    bright: !!options.bright,
    parallelLoad: !!options.parallelLoad,
    wiperLoad: output === "volume" ? (options.wiperLoad ?? "resistor") : null,
    miller: !!options.miller,
  };
}

function tmbRequired(o) {
  const ids = ["R1", "R2", "R3", "R4", "C1", "C2", "C3", "RS"];
  if (o.output === "load") ids.push("RL");
  else {
    ids.push("RV");
    if (o.bright) ids.push("CB");
    if (o.parallelLoad) ids.push("RL2");
    if (o.wiperLoad === "resistor") ids.push("RW");
  }
  if (o.miller) ids.push("CM");
  return ids;
}

/** @param {ToneStackCircuit} s  @param {StackParams} p */
function applyTmb(s, p) {
  const r = s.circuit.resistance, c = s.circuit.capacitance, i = s._i, e = s.potEnd;
  r[i.R4] = p.R4;
  r[i.R1u] = (1 - p.t) * p.R1 + e;
  r[i.R1l] = p.t * p.R1 + e;
  r[i.R2] = p.l * p.R2 + e;
  if (s.midWiring === "vr") {
    r[i.R3] = p.m * p.R3 + e;
  } else {
    r[i.R3u] = (1 - p.m) * p.R3 + e;
    r[i.R3l] = p.m * p.R3 + e;
  }
  if (s.output === "load") {
    r[i.RL] = p.RL;
  } else {
    r[i.RVu] = (1 - p.v) * p.RV + e;
    r[i.RVl] = p.v * p.RV + e;
    if (s.bright) c[i.CB] = p.CB;
    if (s.parallelLoad) r[i.RL2] = p.RL2;
    if (s.wiperLoad === "resistor") r[i.RW] = p.RW;
  }
  if (s.miller) c[i.CM] = p.CM;
  c[i.C1] = p.C1;
  c[i.C2] = p.C2;
  c[i.C3] = p.C3;
  s.circuit.sourceResistance = p.RS;
}

const TMB = Object.freeze({
  label: "TMB",
  normalize: normalizeTmb,
  key: tmbKey,
  netlist: tmbNetlist,
  required: tmbRequired,
  apply: applyTmb,
  elements: Object.freeze(["R4", "R1u", "R1l", "R2", "R3", "R3u", "R3l", "RL", "RVu", "RVl", "RL2", "RW",
    "C1", "C2", "C3", "CB", "CM"]),
  values: Object.freeze(["R1", "R2", "R3", "R4", "C1", "C2", "C3", "RS", "RL", "RV", "CB", "RL2", "RW", "CM"]),
});

/**
 * Each topology: its `label` (the schematic panel's title), `normalize(options)`,
 * `key(normalized)`, `netlist(normalized)`, `required(normalized)` (the values
 * `apply` reads), `apply(stack, params)`, and the ids of its elements and values.
 * Optional `warmup: { prerollMs, warmupMs }`: its own warm-up for a switch into
 * it (StackEngine), in place of the engine's, for slow modes the engine's
 * preroll would leave unsettled. Optional `probe`: where a tube's AC load is
 * read (`LoadProbe`), or a function of the normalized options giving it.
 */
const TOPOLOGIES = topologyRegistry({ tmb: TMB, skyliner: SKYLINER, topboost: TOPBOOST, tweed5e3: TWEED5E3 });

/** A lab's topologies (each as described above), and what its engine needs to know over all of them. */
export function topologyRegistry(defs) {
  const all = Object.values(defs);
  return Object.freeze({
    /** The topology's definition; throws on an unknown one. */
    def(topology) {
      const def = Object.hasOwn(defs, topology) ? defs[topology] : undefined;
      if (!def) throw new RangeError(`Unknown topology "${topology}"`);
      return def;
    },
    values: Object.freeze([...new Set(all.flatMap((d) => d.values))]),
    longestWarmup: Object.freeze({
      prerollMs: Math.max(0, ...all.map((d) => d.warmup?.prerollMs ?? 0)),
      warmupMs: Math.max(0, ...all.map((d) => d.warmup?.warmupMs ?? 0)),
    }),
  });
}

/** Component values a stack may read, over every topology (the engine's smoothed values). */
export const STACK_VALUE_IDS = TOPOLOGIES.values;

/** The longest own preroll and warm-up over every topology (0 without any): the engine sizes its buffers for them. */
export const LONGEST_WARMUP = TOPOLOGIES.longestWarmup;

/** The topology's name, for the schematic panel's title. */
export function topologyLabel(topology) {
  return TOPOLOGIES.def(topology).label;
}

export function topologyKey(topology, options) {
  const def = TOPOLOGIES.def(topology);
  return def.key(def.normalize(options));
}

/** Component values the stack reads with these options (each must be set). */
export function requiredValues(topology, options) {
  const def = TOPOLOGIES.def(topology);
  return def.required(def.normalize(options));
}

/**
 * A compiled network: a Circuit plus an allocation-free `apply(params)`
 * that writes parameter values into the circuit's element slots.
 */
export class NetworkCircuit {
  /**
   * @param {string} topology
   * @param {Object} def  its definition (`topologyRegistry`)
   * @param {Object & { potEndResistance?: number }} [options]  the topology's options
   */
  constructor(topology, def, options = {}) {
    const o = def.normalize(options);
    this.topology = topology;
    Object.assign(this, o);
    this.key = def.key(o);
    /** Its own warm-up (`{ prerollMs, warmupMs }`), or null for the engine's. */
    this.warmup = def.warmup ?? null;
    this.potEnd = options.potEndResistance ?? POT_END_RESISTANCE;
    this.circuit = new Circuit(def.netlist(o));
    const slot = (id) => this.circuit.slot.get(id)?.i ?? -1;
    this._i = Object.fromEntries(def.elements.map((id) => [id, slot(id)]));
    this._apply = def.apply;
    /**
     * The load its topology probes, or null: at a node (`LoadProbe`), or two tubes driven at once
     * (`DrivenLoadProbe`, `kind: "driven"`); `def.probe` may depend on the options.
     */
    const probe = typeof def.probe === "function" ? def.probe(o) : def.probe;
    this.probe = !probe ? null : probe.kind === "driven" ? new DrivenLoadProbe(this.circuit, probe) : new LoadProbe(this.circuit, probe);
  }

  /** @param {StackParams} p */
  apply(p) {
    this._apply(this, p);
  }
}

/** A compiled tone stack. */
export class ToneStackCircuit extends NetworkCircuit {
  /**
   * @param {"tmb"|"skyliner"|"topboost"|"tweed5e3"} topology
   * @param {Object & { potEndResistance?: number }} [options]  the topology's options
   *        (`TmbOptions` for "tmb")
   */
  constructor(topology, options) {
    super(topology, TOPOLOGIES.def(topology), options);
  }
}
