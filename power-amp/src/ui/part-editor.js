/** What each schematic chip shows, and what its editor offers (`open` in lab/ui/chip-editor.js). */

import { PARTS, isModified, limitsOf, near, offered, partOf, partValue } from "../models/parts.js";
import { formatCapacitance, formatResistance, parseValue } from "../../../src/lab/models/units.js";

const FORMAT = { R: formatResistance, C: formatCapacitance, V: (v) => `${+v.toFixed(0)}V`, mA: (v) => `${+v.toFixed(1)}mA` };
const EXAMPLES = { R: "470, 1k5, 220k", C: "22n, 0.1u, 47u", V: "425, 470", mA: "30, 35, 42.5" };
const UNIT = { V: /\s*v\s*$/i, mA: /\s*ma\s*$/i };

/** One line on what a part does, under its editor's title. */
const NOTES = Object.freeze({
  TUBE: "The idle current stays as set: the bias is found again for the new tube.",
  COUNT: "In parallel on each side of the transformer.",
  IDLE: "Plate current of each tube at rest. The bias voltage follows it.",
  BPLUS: "The plates' supply with nothing playing. Sets the power transformer's winding, so other parts can still pull it down.",
  RSG: "One for each tube. Drops the screen's voltage as the tube is driven, which protects it and takes off some power.",
  RAA: "Plate to plate, with the speaker's impedance on its own tap.",
  TAP: "The tap the speaker is on. With another load on it, the tubes see another primary impedance.",
  LOAD: "The speaker's nominal impedance, for the curves and the power. The cab sets how it varies over frequency.",
  RECT: "A tube rectifier drops more voltage the harder the amp is driven.",
  CRES: "The first filter cap. A smaller one lets the supply sag and ripple more.",
  LCH: "From the plates' supply to the screens'. More resistance lets the screens sag more.",
  CPI: "Block the inverter's plate voltage from the power grids. Smaller ones take off bass.",
  RGL: "Bring the bias to the grids, and load the inverter.",
  RGS: "In series with each tube's grid. Limit its current when it is driven past 0 V.",
  RFB: "From the speaker back to the inverter. A smaller one gives more feedback: less gain and a tighter low end.",
});

const show = ({ kind, options }, v) => (options ? options.find(([value]) => value === v)?.[1] ?? String(v) : v === 0 ? "None" : FORMAT[kind](v));

/** Every chip's label; one not drawn is ignored. */
export const chipLabels = (config, read, stock) => Object.fromEntries(PARTS.filter((p) => p.path.reduce((o, key) => o?.[key], config) !== undefined)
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
  const p = partOf(id), { kind, name, options } = p, limits = options ? null : limitsOf(id, stock), current = partValue(config, read, id), was = partValue(stock, stockRead, id);
  const alike = (a, b) => a === b || (!options && show(p, a) === show(p, b));
  const values = options ? options.map(([v]) => v) : [...offered(id, stock), was, current].sort((a, b) => a - b).filter((v, i, all) => !i || !(near(v, all[i - 1]) || alike(v, all[i - 1])));
  return {
    title: name.toUpperCase(), subtitle: NOTES[id],
    options: values.map((value) => ({ value, label: show(p, value), pressed: alike(value, current), stock: alike(value, was) })),
    onPick: onSet, onReset, isModified: isModified(config, stock, id),
    ...(!options && {
      custom: {
        placeholder: show(p, current),
        hint: `Custom value, e.g. ${EXAMPLES[kind]}`,
        onSubmit: (text) => {
          const v = parseValue(UNIT[kind] ? text.replace(UNIT[kind], "") : text);
          if (!(v >= 0) || !Number.isFinite(v)) return `Not a value. Try ${EXAMPLES[kind]}`;
          if (v < limits.min * (1 - 1e-9) || v > limits.max * (1 + 1e-9)) return `Must be between ${limits.min ? show(p, limits.min) : 0} and ${show(p, limits.max)}`;
          return onSet(v) ? null : "The stage has no steady operating point with that value.";
        },
      },
    }),
  };
}
