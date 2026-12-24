/** The stage's front panel: the Master with its wiring, and Presence, Depth and Cut where the stage has them. */

import { createKnob } from "../../../src/lab/ui/knobs.js";

const KNOBS = [["master", "MASTER"], ["presence", "PRESENCE"], ["depth", "DEPTH"], ["cut", "CUT"]];
const WIRINGS = [["level", "Lab level"], ["true", "True master"], ["dual", "PPIMV, dual-gang"], ["cross", "PPIMV, cross-line"]];

/** A knob holds two decimals. */
const same = (a, b) => Math.abs(a - b) < 0.0051;

/**
 * @param {Object} o
 * @param {HTMLElement} o.panel  hidden on a stage with no controls
 * @param {HTMLElement} o.host   the knobs go in it, the Master ahead of its wiring
 * @param {HTMLSelectElement} o.wiring
 * @param {(id: string, value: number | string) => void} o.onInput
 */
export function createFrontPanel({ panel, host, wiring, onInput }) {
  let stock = {};
  const knobs = new Map(KNOBS.map(([id, label]) => {
    const knob = createKnob({ label, value: 0, getStock: () => stock[id], onInput: (v) => onInput(id, same(v, stock[id]) ? stock[id] : v) });
    knob.element.dataset.knob = id;
    return [id, knob];
  }));
  const [master, ...rest] = [...knobs.values()].map((k) => k.element);
  host.prepend(master);
  host.append(...rest);
  wiring.append(...WIRINGS.map(([id, text]) => new Option(text, id)));
  wiring.addEventListener("change", () => onInput("wiring", wiring.value));
  return {
    /** Shows `controls` (models/masters.js) against the amp's `atStock`; null for a stage without any. */
    show(controls, atStock) {
      panel.hidden = !controls;
      if (!controls) return;
      stock = atStock;
      for (const [id, knob] of knobs) {
        const has = id in stock;
        knob.element.hidden = !has;
        if (!has) continue;
        knob.setModified(!same(controls[id], stock[id]));
        knob.setValue(controls[id]);
      }
      wiring.parentElement.hidden = stock.wiring === "own";
      if (stock.wiring !== "own") wiring.value = controls.wiring;
      wiring.dataset.modified = String(controls.wiring !== stock.wiring);
    },
    /** The amber of what isn't at stock, the knobs left where the pointer has them. */
    mark(controls) {
      for (const [id, knob] of knobs) if (id in stock) knob.setModified(!same(controls[id], stock[id]));
      wiring.dataset.modified = String(controls.wiring !== stock.wiring);
    },
  };
}
