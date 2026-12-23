/**
 * Modified nodal analysis (MNA) for R/C networks driven by a voltage source
 * through R_src, with optional transconductances (AudioWorklet-safe: compiled
 * once, values updated in place).
 *
 * - Node 0 is ground; nodes 1..N map to rows 0..N−1.
 * - Source u at `input` is stamped as Norton equivalent (1/R_src, current u/R_src).
 * - Transconductance gm (a voltage-controlled current source, SPICE's G): a
 *   current gm·(v(c) − v(d)) from node a through the element to node b, e.g.
 *   a triode's plate current, small-signal. Any of the four nodes may be
 *   ground and gm may be negative; it makes G non-symmetric.
 * - Continuous-time descriptor form: C·dx/dt + G·x = b·u, y = x[output].
 */

/**
 * @typedef {Object} NetlistElement
 * @property {string} id    Unique element id, e.g. "R4", "C1", "R1u"
 * @property {string} a     Node name
 * @property {string} b     Node name ("0" is ground)
 */

/**
 * @typedef {Object} TransconductanceElement
 * @property {string} id    Unique element id
 * @property {string} a     Node the current leaves, through the element to b
 * @property {string} b     Node the current enters
 * @property {string} c     Controlling node (+)
 * @property {string} d     Controlling node (−)
 */

/**
 * @typedef {Object} Netlist
 * @property {string[]}         nodes      Non-ground node names
 * @property {NetlistElement[]} resistors
 * @property {NetlistElement[]} capacitors
 * @property {TransconductanceElement[]} [transconductances]
 * @property {string}           input      Node driven through R_src
 * @property {string}           output     Node whose voltage is the output
 */

export class Circuit {
  /** @param {Netlist} netlist */
  constructor(netlist) {
    const index = new Map([["0", 0]]);
    netlist.nodes.forEach((name, i) => {
      if (index.has(name)) throw new Error(`Duplicate node "${name}"`);
      index.set(name, i + 1);
    });
    const node = (name) => {
      const k = index.get(name);
      if (k === undefined) throw new Error(`Unknown node "${name}"`);
      return k;
    };

    this.nodeCount = netlist.nodes.length;
    this.nodeNames = netlist.nodes.slice();
    this.input = node(netlist.input);
    this.output = node(netlist.output);
    if (this.input === 0 || this.output === 0) {
      throw new Error("Input and output must not be ground");
    }

    this.resistorIds = netlist.resistors.map((e) => e.id);
    this.resistorA = Int32Array.from(netlist.resistors, (e) => node(e.a));
    this.resistorB = Int32Array.from(netlist.resistors, (e) => node(e.b));
    this.resistance = new Float64Array(netlist.resistors.length);

    this.capacitorIds = netlist.capacitors.map((e) => e.id);
    this.capacitorA = Int32Array.from(netlist.capacitors, (e) => node(e.a));
    this.capacitorB = Int32Array.from(netlist.capacitors, (e) => node(e.b));
    this.capacitance = new Float64Array(netlist.capacitors.length);

    const gms = netlist.transconductances ?? [];
    this.transconductanceIds = gms.map((e) => e.id);
    this.transconductanceA = Int32Array.from(gms, (e) => node(e.a));
    this.transconductanceB = Int32Array.from(gms, (e) => node(e.b));
    this.transconductanceC = Int32Array.from(gms, (e) => node(e.c));
    this.transconductanceD = Int32Array.from(gms, (e) => node(e.d));
    this.transconductance = new Float64Array(gms.length);

    this.sourceResistance = 1;

    this.slot = new Map();
    this.resistorIds.forEach((id, i) => this.slot.set(id, { kind: "R", i }));
    this.capacitorIds.forEach((id, i) => this.slot.set(id, { kind: "C", i }));
    this.transconductanceIds.forEach((id, i) => this.slot.set(id, { kind: "G", i }));
  }

  get order() {
    return this.capacitance.length;
  }

  /**
   * Stamp the conductance matrix G (including the Norton source
   * conductance and any transconductances) into `g`, an N×N row-major
   * array of stride `stride`. `g` is not cleared: callers zero it first.
   */
  stampConductance(g, stride) {
    const n = this.resistance.length;
    for (let i = 0; i < n; i++) {
      stampAdmittance(g, stride, this.resistorA[i], this.resistorB[i], 1 / this.resistance[i]);
    }
    const k = this.input - 1;
    g[k * stride + k] += 1 / this.sourceResistance;
    const gm = this.transconductance;
    for (let i = 0; i < gm.length; i++) {
      stampTransconductance(g, stride, this.transconductanceA[i], this.transconductanceB[i],
        this.transconductanceC[i], this.transconductanceD[i], gm[i]);
    }
  }

  stampSusceptance(c, stride, omega) {
    const n = this.capacitance.length;
    for (let i = 0; i < n; i++) {
      stampAdmittance(c, stride, this.capacitorA[i], this.capacitorB[i], omega * this.capacitance[i]);
    }
  }

  validate() {
    for (let i = 0; i < this.resistance.length; i++) {
      const r = this.resistance[i];
      if (!(r > 0) || !Number.isFinite(r)) {
        throw new RangeError(`${this.resistorIds[i]} = ${r} Ω is not a positive finite resistance`);
      }
    }
    for (let i = 0; i < this.capacitance.length; i++) {
      const c = this.capacitance[i];
      if (!(c > 0) || !Number.isFinite(c)) {
        throw new RangeError(`${this.capacitorIds[i]} = ${c} F is not a positive finite capacitance`);
      }
    }
    // A transconductance may be negative (an inverting term) or zero (an idle drive).
    for (let i = 0; i < this.transconductance.length; i++) {
      const gm = this.transconductance[i];
      if (!Number.isFinite(gm)) {
        throw new RangeError(`${this.transconductanceIds[i]} = ${gm} S is not a finite transconductance`);
      }
    }
    const rs = this.sourceResistance;
    if (!(rs > 0) || !Number.isFinite(rs)) {
      throw new RangeError(`R_src = ${rs} Ω is not a positive finite resistance`);
    }
  }
}

export function stampAdmittance(m, stride, a, b, y) {
  if (a > 0) m[(a - 1) * stride + (a - 1)] += y;
  if (b > 0) m[(b - 1) * stride + (b - 1)] += y;
  if (a > 0 && b > 0) {
    m[(a - 1) * stride + (b - 1)] -= y;
    m[(b - 1) * stride + (a - 1)] -= y;
  }
}

/** Current gm·(v_c − v_d) leaves node a (row a) and enters node b (row b). */
export function stampTransconductance(m, stride, a, b, c, d, gm) {
  if (a > 0) {
    const row = (a - 1) * stride;
    if (c > 0) m[row + c - 1] += gm;
    if (d > 0) m[row + d - 1] -= gm;
  }
  if (b > 0) {
    const row = (b - 1) * stride;
    if (c > 0) m[row + c - 1] -= gm;
    if (d > 0) m[row + d - 1] += gm;
  }
}
