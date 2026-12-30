/** What each schematic chip shows, and what its editor offers (`open` in lab/ui/chip-editor.js). */

import { idlePlateW } from "../models/readouts.js";
import { TUBES } from "../models/tubes.js";
import { PARTS, isEdited, limitsOf, nameOf, near, offered, partOf, partValue, setBy } from "../models/parts.js";
import { formatCapacitance, formatResistance, parseValue } from "../../../src/lab/models/units.js";

const FORMAT = { R: formatResistance, C: formatCapacitance, H: (v) => (v < 0.1 ? `${+(1e3 * v).toPrecision(3)}mH` : `${+v.toPrecision(3)}H`), wire: (v) => `${+v.toPrecision(3)} Ω`, V: (v) => `${+v.toFixed(0)}V`, mA: (v) => `${+v.toFixed(1)}mA` };
const EXAMPLES = { R: "470, 1k5, 220k", C: "22n, 0.1u, 47u", H: "3, 4.5, 10", wire: "0.25, 18, 150", V: "425, 470", mA: "30, 35, 42.5" };
const UNIT = { H: /\s*h\s*$/i, V: /\s*v\s*$/i, mA: /\s*ma\s*$/i };

/** One line on what a part does, under its editor's title; by the stage's bias, then for one tube or `all`, where that changes it. */
const NOTES = Object.freeze({
  TUBE: { fixed: "The idle current stays as set: the bias is found again for the new tube.", cathode: { all: "The cathode resistor stays, so the new tubes find their own idle current.", single: "The cathode resistor stays, so the new tube finds its own idle current." } },
  COUNT: { fixed: "In parallel on each side of the transformer.", cathode: "In parallel on each side of the transformer. They share one cathode resistor, so more tubes each idle colder." },
  BIAS: {
    fixed: {
      all: "Fixed bias comes from its own supply and stays put as the tubes are driven. Pick how hard each tube works at idle: the current and the bias voltage follow.",
      single: "Fixed bias comes from its own supply and stays put as the tube is driven. Pick how hard the tube works at idle: the current and the bias voltage follow.",
    },
    cathode: {
      all: "Cathode bias is the tubes' own current through a resistor, so it moves as they are driven. Switching keeps the idle current, as near as a standard resistor allows.",
      single: "Cathode bias is the tube's own current through a resistor, so it moves as it is driven. Switching keeps the idle current, as near as a standard resistor allows.",
    },
  },
  RK: { all: "Every power tube's current goes through it, and its voltage is the bias. A smaller one idles them hotter.", single: "The tube's current goes through it, and its voltage is the bias. A smaller one idles it hotter." },
  CK: { all: "Holds the bias steady as the tubes are driven. A smaller one lets it move with the signal.", single: "Holds the bias steady as the tube is driven. A smaller one lets it move with the signal." },
  BPLUS: "The plates' supply with nothing playing. Sets the power transformer's winding, so other parts can still pull it down.",
  RSG: { all: "One for each tube. Drops the screen's voltage as the tube is driven, which protects it and takes off some power.", single: "Drops the screen's voltage as the tube is driven, which protects it and takes off some power." },
  RAA: {
    all: "Plate to plate, with the speaker's impedance on its own tap. What you haven't set below goes with it.",
    single: "What the plate sees, with the speaker's impedance on its own tap. What you haven't set below goes with it.",
  },
  OTLP: "Of the whole primary. With less of it, the lows drop off sooner.",
  OTLL: "What the windings don't share, across the whole primary. With more of it, the highs drop off sooner, or peak before they do.",
  OTCP: "Across the whole primary. With more of it, the highs drop off sooner.",
  OTRA: { all: "The wire of one half of the primary. More of it takes off some power.", single: "The primary's wire. More of it takes off some power." },
  OTRB: "The wire of the other half of the primary. More of it takes off some power.",
  OTDC: { all: "What the core is made to carry at idle. Over it, the readouts say so. The sound stays the same: the lab's core doesn't saturate.", single: "What the core is made to carry at idle. Over it, the readouts say so. The sound stays the same: the lab's core doesn't saturate." },
  TAP: "The tap the speaker is on. With another load on it, the power stage sees another primary impedance.",
  LOAD: "A speaker's impedance varies with frequency: this is its nominal value, and the cab sets the rest. A resistive load, like a dummy load, stays the same at every frequency.",
  RECT: "A tube rectifier drops more voltage the harder the amp is driven.",
  CRES: "The first filter cap. A smaller one lets the supply sag more.",
  FEED: {
    all: "A choke has little resistance, so the screens hold up as the tubes are driven. A resistor drops more voltage the more they draw, so they sag.",
    single: "A choke has little resistance, so the screen holds up as the tube is driven. A resistor drops more voltage the more it draws, so it sags.",
  },
  LCH: "Its henries keep hum off the supply. The lab plays no hum, so they change little here: its DCR counts for more.",
  DCR: {
    all: "The resistance of the choke's wire. More of it lowers the screens' voltage, and lets it sag more as the tubes are driven.",
    single: "The resistance of the choke's wire. More of it lowers the screen's voltage, and lets it sag more as the tube is driven.",
  },
  RSN: { all: "From the plates' supply to the screens'. A larger one lets the screens sag more.", single: "From the plate's supply to the screen's. A larger one lets the screen sag more." },
  CSN: { all: "Holds the screens' supply up on each note. A smaller one lets it sag sooner.", single: "Holds the screen's supply up on each note. A smaller one lets it sag sooner." },
  RPI: {
    all: "Feeds the phase inverter and the rest of the preamp. A larger one gives them less voltage, so the inverter clips sooner. The preamp's own sound doesn't follow it here.",
    single: "Feeds the two triodes. A larger one gives them less voltage, so they clip sooner. With one that is far too small, the amp motorboats.",
  },
  CPN: { all: "Keeps the power tubes' swings out of the inverter's supply. A smaller one lets more of them in.", single: "Keeps the power tube's swings out of the two triodes' supply. With one that is far too small, the amp motorboats." },
  CPI: { all: "Block the inverter's plate voltage from the power grids. Smaller ones take off bass.", single: "Blocks the second triode's plate voltage from the power tube's grid. A smaller one takes off bass." },
  RGL: {
    fixed: { all: "Bring the bias to the grids, and load the inverter.", single: "Brings the bias to the grid, and loads what drives it." },
    cathode: { all: "Hold the grids at ground, and load the inverter.", single: "Holds the grid at ground, and loads what drives it." },
  },
  RGS: { all: "In series with each tube's grid. Limit its current when it is driven past 0 V.", single: "In series with the tube's grid. Limits its current when it is driven past 0 V." },
  RFB: { all: "From the speaker back to the inverter, or to the triode ahead of it. A smaller one gives more feedback: less gain and a tighter low end.", single: "From the speaker back to the second triode's cathode. A smaller one gives more feedback: less gain and a tighter low end." },
});

export const noteOf = (id, { sides, bias, tap }) => {
  if (id.startsWith("OTS")) return `The secondary's wire, up to this tap. More of it takes off some power. Only the ${tap} Ω tap's counts now: the speaker is on it.`;
  const own = (note) => (typeof note === "string" ? note : own(note[bias.kind] ?? (sides === 1 ? note.single : note.all)));
  return own(NOTES[id]);
};

const show = ({ kind, options }, v) => (options ? options.find(([value]) => value === v)?.[1] ?? String(v) : v === 0 ? "None" : FORMAT[kind](v));

/** A part's value as text. */
export const valueText = (id, config, read) => show(partOf(id), partValue(config, read, id));

/** What is typed for a part, over `shown`: { value }, or { error } in words. A bare number of henries or farads is in the unit shown. */
export function entered(id, text, stock, shown = "") {
  const p = partOf(id), { kind } = p, limits = limitsOf(id, stock);
  const bare = /[a-zµ]/i.test(text) || !/^[CH]$/.test(kind) ? "" : /([pnµm])[FH]$/.exec(shown)?.[1] ?? "";
  const v = limits.none && /^\s*none\s*$/i.test(text) ? 0 : parseValue((UNIT[kind] ? text.replace(UNIT[kind], "") : text).trim() + bare);
  if (!(v >= 0) || !Number.isFinite(v)) return { error: `Not a value. Try ${EXAMPLES[kind]}` };
  const out = v < limits.min * (1 - 1e-9) || v > limits.max * (1 + 1e-9);
  if (out && !(limits.none && v === 0)) return { error: `${between(limits.min ? show(p, limits.min) : 0, show(p, limits.max))}${limits.none ? ", or 0 for none" : ""}` };
  return { value: v };
}
export const NO_POINT = "The stage has no steady operating point with that value.";

/** The range a typed value has to be in, in words. */
export const between = (low, high) => `Must be between ${low} and ${high}`;

/** A tube's plate dissipation at idle: the hotter side's watts, the most it is rated for, and one over the other in whole percent. */
export function idleLoad({ tube }, idle) {
  const watts = idlePlateW(idle), max = TUBES[tube].ratings.plateW;
  return { watts, max, percent: Math.round((100 * watts) / max) };
}

/** Every chip's label; one not drawn is ignored. The bias's has the idle dissipation too. */
export const chipLabels = (config, read, stock) => Object.fromEntries(PARTS.filter((p) => p.path.reduce((o, key) => o?.[key], config) != null)
  .map((p) => {
    const v = partValue(config, read, p.id), text = p.id === "BIAS" ? `${show(p, v)} ${idleLoad(config, read.idle).percent}%` : show(p, v);
    return [p.id, { text: p.options || v === 0 ? text.toUpperCase() : text, modified: isEdited(config, stock, p.id) }];   // not a value's: nF, mA
  }));

/**
 * @param {() => { config: object, read: object, stock: object, stockRead: object }} now
 * @param {(id: string, value: any) => boolean} onSet  whether the stage has a steady state with it
 * @param {(ids: string[]) => void} onReset
 */
export function editorFor(id, now, onSet, onReset) {
  const { config, read, stock, stockRead } = now(), p = partOf(id), { kind, options } = p, current = partValue(config, read, id), was = partValue(stock, stockRead, id);
  const alike = (a, b) => a === b || (!options && show(p, a) === show(p, b));
  const values = options ? options.map(([v]) => v) : [...offered(id, stock), was, current].sort((a, b) => a - b).filter((v, i, all) => !i || !(near(v, all[i - 1]) || alike(v, all[i - 1])));
  return {
    title: nameOf(id, config.sides).toUpperCase(), subtitle: noteOf(id, config),
    options: values.map((value) => ({ value, label: show(p, value), pressed: alike(value, current), stock: alike(value, was) })),
    onPick: (value) => onSet(id, value), onReset: () => onReset(setBy(id)), getModified: () => isEdited(now().config, stock, id),
    ...(id === "LOAD" && {
      taper: { name: "Type", value: config.load, options: partOf("LKIND").options.map(([kind, label]) => ({ id: kind, label })), onChange: (kind) => onSet("LKIND", kind) },
    }),
    ...(!options && {
      custom: {
        placeholder: show(p, current),
        hint: `Custom value, e.g. ${EXAMPLES[kind]}`,
        onSubmit: (text) => {
          const { value, error } = entered(id, text, stock);
          return error ?? (onSet(id, value) ? null : NO_POINT);
        },
      },
    }),
  };
}
