/**
 * The stage's front panel: the Master with its wiring, the feedback's switch, and Presence, Depth and Cut where the stage has them; a
 * single-ended amp's volume and tone.
 */

import { toggleButton } from "../../../src/lab/ui/controls.js";
import { createKnob } from "../../../src/lab/ui/knobs.js";

const OWN = [["volume", "VOLUME"], ["tone", "TONE"], ["treble", "TREBLE"], ["bass", "BASS"], ["middle", "MIDDLE"]];
const KNOBS = [...OWN, ["master", "MASTER"], ["presence", "PRESENCE"], ["depth", "DEPTH"], ["cut", "CUT"]];
const WIRINGS = [["level", "Lab level"], ["true", "True master"], ["dual", "PPIMV, dual-gang"], ["cross", "PPIMV, cross-line"]];

/** A knob holds two decimals. */
const same = (a, b) => Math.abs(a - b) < 0.0051;

/**
 * @param {Object} o
 * @param {HTMLElement} o.host   the knobs go in it, the Master ahead of its wiring
 * @param {HTMLSelectElement} o.wiring
 * @param {HTMLButtonElement} o.feedback   an on/off button, and the line under it
 * @param {HTMLElement} o.feedbackNote
 * @param {(id: string, value: number | string) => void} o.onInput
 * @param {(on: boolean) => void} o.onFeedback
 */
export function createFrontPanel({ host, wiring, feedback, feedbackNote, onInput, onFeedback }) {
  let stock = {};
  const knobs = new Map(KNOBS.map(([id, label]) => {
    const knob = createKnob({ label, value: 0, getStock: () => stock[id], onInput: (v) => onInput(id, same(v, stock[id]) ? stock[id] : v) });
    knob.element.dataset.knob = id;
    return [id, knob];
  }));
  const elements = [...knobs.values()].map((k) => k.element), ahead = OWN.length + 1;
  host.prepend(...elements.slice(0, ahead));
  host.append(...elements.slice(ahead));
  wiring.append(...WIRINGS.map(([id, text]) => new Option(text, id)));
  wiring.addEventListener("change", () => onInput("wiring", wiring.value));
  const switchFeedback = toggleButton(feedback, true, onFeedback);
  return {
    /** Shows `controls` (models/masters.js) against the amp's `atStock`. */
    show(controls, atStock) {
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
    /** The feedback's switch, against how the amp comes, its decibels at 1 kHz, and the knobs that do nothing now. */
    showFeedback({ on, stock: asStock, db, idle }) {
      switchFeedback(on);
      feedbackNote.textContent = `${on ? `${db.toFixed(1)} dB at 1 kHz` : "Off"}${on === asStock ? "" : " · not stock"}`;
      feedbackNote.dataset.modified = String(on !== asStock);
      for (const [id, knob] of knobs) knob.setDisabled(idle.includes(id));
    },
    /** The amber of what isn't at stock, the knobs left where the pointer has them. */
    mark(controls) {
      for (const [id, knob] of knobs) if (id in stock) knob.setModified(!same(controls[id], stock[id]));
      wiring.dataset.modified = String(controls.wiring !== stock.wiring);
    },
  };
}
