/** The bench's parts as plain fields. Values are typed in the unit shown, kept in SI. */

import { windingFor } from "../models/circuit.js";
import { OUTPUT_TRANSFORMERS } from "../models/output-transformers.js";
import { TUBES } from "../models/tubes.js";

const TAPS = [2, 4, 8, 16].map((v) => [v, `${v} Ω`]);
const TUBE_ORDER = ["6V6GT", "EL84", "5881", "6L6GC", "EL34"];
const fixed = (c) => c.bias.kind === "fixed";

/**
 * Fields: { id, label, options } or { id, label, unit, min, max } (`unit` in the label, `scale` SI per
 * unit), `get` and `set` on a config, `when` it is shown.
 */
const FIELDS = [
  { id: "tube", label: "Tube", options: TUBE_ORDER.filter((id) => TUBES[id]).map((id) => [id, id]), get: (c) => c.tube, set: (c, v) => { c.tube = v; } },
  { id: "count", label: "Tubes per side", options: [[1, "1"], [2, "2"]], when: (c) => c.sides === 2, get: (c) => c.perSide, set: (c, v) => { c.perSide = Number(v); } },
  { id: "idle", label: "Idle, each tube", unit: "mA", min: 2, max: 150, when: fixed, get: (c) => c.bias.idleMa, set: (c, v) => { c.bias.idleMa = v; } },
  { id: "rk", label: "Cathode resistor", unit: "Ω", min: 10, max: 2000, when: (c) => !fixed(c), get: (c) => c.bias.rk, set: (c, v) => { c.bias.rk = v; } },
  // The reservoir's idle volts with the parts as they are: from there the winding is what stays.
  { id: "bplus", label: "B+ at idle", unit: "V", min: 100, max: 700, get: (c, { idle }) => idle.supplyV, set: (c, v) => { c.winding = windingFor(c, v); } },
  { id: "stopper", label: "Screen resistor", unit: "Ω", min: 0, max: 10e3, get: (c) => c.screen.stopper, set: (c, v) => { c.screen.stopper = v; } },
  { id: "primary", label: "Primary impedance", unit: "Ω", min: 500, max: 15e3, get: (c) => c.primary, set: (c, v) => { c.primary = v; } },
  { id: "tap", label: "Secondary tap", options: TAPS, get: (c) => c.tap, set: (c, v) => { c.tap = Number(v); } },
  { id: "speaker", label: "Load", options: TAPS, get: (c) => c.speaker, set: (c, v) => { c.speaker = Number(v); } },
  { id: "rectifier", label: "Rectifier", options: [["silicon", "Silicon"], ["gz34", "GZ34"], ["5y3", "5Y3"]], get: (c) => c.supply.rectifier, set: (c, v) => { c.supply.rectifier = v; } },
  { id: "reservoir", label: "Reservoir", unit: "µF", scale: 1e-6, min: 4, max: 500, get: (c) => c.supply.c1, set: (c, v) => { c.supply.c1 = v; } },
  { id: "feed", label: "Choke or resistor", unit: "Ω", min: 10, max: 20e3, get: (c) => c.screen.feed, set: (c, v) => { c.screen.feed = v; } },
];

const shown = (field, value) => (field.options ? String(value) : String(Number((value / (field.scale ?? 1)).toPrecision(4))));

/**
 * @param {HTMLFormElement} form
 * @param {(edit: (config: object) => void) => void} onEdit
 */
export function createPartsForm(form, onEdit) {
  form.addEventListener("submit", (e) => e.preventDefault());
  const rows = FIELDS.map((field) => {
    const label = document.createElement("label"), name = document.createElement("span");
    const input = document.createElement(field.options ? "select" : "input");
    name.className = "field-label";
    name.textContent = field.label;
    if (field.unit) {
      // Apart from the label's capitals: µF must not read as MF.
      const unit = document.createElement("span");
      unit.textContent = ` (${field.unit})`;
      name.append(unit);
    }
    input.name = field.id;
    if (field.options) input.append(...field.options.map(([value, text]) => new Option(text, value)));
    else Object.assign(input, { type: "number", min: field.min, max: field.max, step: "any", inputMode: "decimal" });
    input.addEventListener("change", () => {
      const value = field.options ? input.value : input.valueAsNumber, ok = field.options || (value >= field.min && value <= field.max);
      input.setAttribute("aria-invalid", String(!ok));
      if (ok) onEdit((config) => field.set(config, field.options ? value : value * (field.scale ?? 1)));
    });
    label.append(name, input);
    form.append(label);
    return { field, label, input };
  });
  return {
    /** Shows `config`, solved to `read`, against its preset's (`stock`, `stockRead`). */
    render(config, read, stock, stockRead) {
      for (const { field, label, input } of rows) {
        label.hidden = field.when ? !field.when(config) : false;
        if (label.hidden) continue;
        input.value = shown(field, field.get(config, read));
        input.setAttribute("aria-invalid", "false");
        input.dataset.modified = String(input.value !== shown(field, field.get(stock, stockRead)));
      }
    },
  };
}

/** The note on the core's DC: the transformer files give a recommended steady current, not a rating. */
export function coreNote(config, idle) {
  const { dcA } = OUTPUT_TRANSFORMERS[config.transformer], side = config.perSide * Math.max(idle.a.plateA, idle.b?.plateA ?? 0);
  return dcA && side > dcA ? { side, dcA } : null;
}
