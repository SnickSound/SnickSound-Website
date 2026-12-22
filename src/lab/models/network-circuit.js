/**
 * A lab's circuits: its topologies as data (`topologyRegistry`) and one compiled
 * for the engine (`NetworkCircuit`). No DOM access (AudioWorklet-safe).
 */

import { Circuit } from "../dsp/mna.js";
import { LoadProbe, DrivenLoadProbe } from "../dsp/load-probe.js";

/**
 * Residual resistance at a pot's end stop (wiper contact + termination), in
 * ohms. Real pots never reach exactly 0 Ω. Keeping a small residual keeps
 * the nodal matrices non-singular at full rotation, and the SPICE
 * references use the same element values, so tests compare like with like.
 */
export const POT_END_RESISTANCE = 1;

/**
 * A lab's topologies, and what its engine needs to know over all of them.
 *
 * Each topology: its `label` (the schematic panel's title), `normalize(options)`,
 * `key(normalized)`, `netlist(normalized)`, `required(normalized)` (the values
 * `apply` reads), `apply(stack, params)`, and the ids of its elements and values.
 * Optional `warmup: { prerollMs, warmupMs, afterLoad? }`: its own warm-up for a switch into
 * it (NetworkEngine), in place of the engine's, for slow modes the engine's
 * preroll would leave unsettled; `afterLoad` starts it a block after the circuit
 * loads, to keep the two apart. Optional `probe`: where a tube's AC load is
 * read (`LoadProbe`), or a function of the normalized options giving it.
 */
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

  /** @param {Object} p  the topology's values and pot fractions */
  apply(p) {
    this._apply(this, p);
  }
}
