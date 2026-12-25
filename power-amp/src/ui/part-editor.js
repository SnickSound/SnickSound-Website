/** What each schematic chip shows, and what its editor offers (`open` in lab/ui/chip-editor.js). */

import { PARTS, isModified, limitsOf, nameOf, near, offered, partOf, partValue } from "../models/parts.js";
import { formatCapacitance, formatResistance, parseValue } from "../../../src/lab/models/units.js";

const FORMAT = { R: formatResistance, C: formatCapacitance, H: (v) => `${+v.toPrecision(3)}H`, V: (v) => `${+v.toFixed(0)}V`, mA: (v) => `${+v.toFixed(1)}mA` };
const EXAMPLES = { R: "470, 1k5, 220k", C: "22n, 0.1u, 47u", H: "3, 4.5, 10", V: "425, 470", mA: "30, 35, 42.5" };
const UNIT = { H: /\s*h\s*$/i, V: /\s*v\s*$/i, mA: /\s*ma\s*$/i };

/** One line on what a part does, under its editor's title; by the stage's bias, then for one tube or `all`, where that changes it. */
const NOTES = Object.freeze({
  TUBE: { fixed: "The idle current stays as set: the bias is found again for the new tube.", cathode: { all: "The cathode resistor stays, so the new tubes find their own idle current.", single: "The cathode resistor stays, so the new tube finds its own idle current." } },
  COUNT: { fixed: "In parallel on each side of the transformer.", cathode: "In parallel on each side of the transformer. They share one cathode resistor, so more tubes each idle colder." },
  BIAS: {
    all: "Fixed comes from a supply of its own, and stays put. Cathode is the tubes' own current through a resistor, so it moves as they are driven. Switching keeps the idle current, as near as a standard resistor allows.",
    single: "Fixed comes from a supply of its own, and stays put. Cathode is the tube's own current through a resistor, so it moves as it is driven. Switching keeps the idle current, as near as a standard resistor allows.",
  },
  IDLE: { all: "Plate current of each tube at rest. The bias voltage follows it.", single: "The tube's plate current at rest. The bias voltage follows it." },
  RK: { all: "Every power tube's current goes through it, and its voltage is the bias. A smaller one idles them hotter.", single: "The tube's current goes through it, and its voltage is the bias. A smaller one idles it hotter." },
  CK: { all: "Holds the bias steady as the tubes are driven. A smaller one lets it move with the signal.", single: "Holds the bias steady as the tube is driven. A smaller one lets it move with the signal." },
  BPLUS: "The plates' supply with nothing playing. Sets the power transformer's winding, so other parts can still pull it down.",
  RSG: { all: "One for each tube. Drops the screen's voltage as the tube is driven, which protects it and takes off some power.", single: "Drops the screen's voltage as the tube is driven, which protects it and takes off some power." },
  RAA: { all: "Plate to plate, with the speaker's impedance on its own tap.", single: "What the plate sees, with the speaker's impedance on its own tap." },
  TAP: "The tap the speaker is on. With another load on it, the power stage sees another primary impedance.",
  LOAD: "The speaker's nominal impedance. The cab sets how it varies over frequency.",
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
  RFB: { all: "From the speaker back to the inverter. A smaller one gives more feedback: less gain and a tighter low end.", single: "From the speaker back to the second triode's cathode. A smaller one gives more feedback: less gain and a tighter low end." },
});

const noteOf = (id, { sides, bias }) => {
  const own = (note) => (typeof note === "string" ? note : own(note[bias.kind] ?? (sides === 1 ? note.single : note.all)));
  return own(NOTES[id]);
};

const show = ({ kind, options }, v) => (options ? options.find(([value]) => value === v)?.[1] ?? String(v) : v === 0 ? "None" : FORMAT[kind](v));

/** Every chip's label; one not drawn is ignored. */
export const chipLabels = (config, read, stock) => Object.fromEntries(PARTS.filter((p) => p.path.reduce((o, key) => o?.[key], config) != null)
  .map((p) => {
    const v = partValue(config, read, p.id), text = show(p, v);
    return [p.id, { text: p.options || v === 0 ? text.toUpperCase() : text, modified: isModified(config, stock, p.id) }];   // not a value's: nF, mA
  }));

/**
 * @param {{ config: object, read: object, stock: object, stockRead: object }} now
 * @param {(value: any) => boolean} onSet  whether the stage has a steady state with it
 * @param {() => void} onReset
 */
export function editorFor(id, { config, read, stock, stockRead }, onSet, onReset) {
  const p = partOf(id), { kind, options } = p, limits = options ? null : limitsOf(id, stock), current = partValue(config, read, id), was = partValue(stock, stockRead, id);
  const alike = (a, b) => a === b || (!options && show(p, a) === show(p, b));
  const values = options ? options.map(([v]) => v) : [...offered(id, stock), was, current].sort((a, b) => a - b).filter((v, i, all) => !i || !(near(v, all[i - 1]) || alike(v, all[i - 1])));
  return {
    title: nameOf(id, config.sides).toUpperCase(), subtitle: noteOf(id, config),
    options: values.map((value) => ({ value, label: show(p, value), pressed: alike(value, current), stock: alike(value, was) })),
    onPick: onSet, onReset, isModified: isModified(config, stock, id),
    ...(!options && {
      custom: {
        placeholder: show(p, current),
        hint: `Custom value, e.g. ${EXAMPLES[kind]}`,
        onSubmit: (text) => {
          const v = parseValue(UNIT[kind] ? text.replace(UNIT[kind], "") : text);
          if (!(v >= 0) || !Number.isFinite(v)) return `Not a value. Try ${EXAMPLES[kind]}`;
          const out = v < limits.min * (1 - 1e-9) || v > limits.max * (1 + 1e-9);
          if (out && !(limits.none && v === 0)) return `Must be between ${limits.min ? show(p, limits.min) : 0} and ${show(p, limits.max)}${limits.none ? ", or 0 for none" : ""}`;
          return onSet(v) ? null : "The stage has no steady operating point with that value.";
        },
      },
    }),
  };
}
