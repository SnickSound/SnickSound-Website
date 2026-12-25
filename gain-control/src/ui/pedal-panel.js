/**
 * The pedal's own row in the listening amp's panel: which one, its knobs, and what it does.
 * Its on/off switch is with Gain and Bright, under the schematic.
 */

import { PEDALS, PEDAL_IDS, PEDAL_STEP } from "../models/pedals.js";
import { BYPASS, pedalKnobs, setPedal } from "../models/sides.js";
import { createKnob } from "../../../src/lab/ui/knobs.js";

/** The knobs every pedal shares, under its own names for them. */
const SLOTS = Object.freeze(["gain", "tone", "level"]);

/**
 * @param {Object} o
 * @param {HTMLElement} o.row  `data-on`: whether V1 hears it
 * @param {HTMLSelectElement} o.select
 * @param {HTMLElement} o.knobHost
 * @param {HTMLElement} o.about
 * @param {() => import('../models/sides.js').Side} o.side  the one shown
 * @param {() => void} o.onChange  after a change to it
 */
export function createPedalPanel({ row, select, knobHost, about, side, onChange }) {
  const shown = {};   // what each knob is at: setting one ends a drag on it, so only a change is
  const specOf = (slot) => PEDALS[side().pedal.id].knobs.find((k) => k.id === slot);
  const knobs = new Map(SLOTS.map((slot) => [slot, createKnob({
    label: slot, value: 5, step: PEDAL_STEP, getStock: () => specOf(slot).stock,
    onInput: (v) => { shown[slot] = pedalKnobs(side())[slot] = v; onChange(); },
  })]));
  knobHost.append(...[...knobs.values()].map((k) => k.element));

  for (const id of PEDAL_IDS) select.append(new Option(PEDALS[id].label, id));
  select.addEventListener("change", () => { setPedal(side(), select.value); onChange(); });

  return {
    /** @param {Side} other  the A/B side compared with  @param {string} otherName  @param {boolean} differs */
    render({ other, otherName, differs }) {
      const { pedal, amp } = side(), values = pedalKnobs(side()), theirs = other.pedal.id === pedal.id ? pedalKnobs(other) : null, idle = amp === BYPASS;
      row.dataset.on = String(pedal.on && !idle);
      select.value = pedal.id;
      select.disabled = idle;
      select.dataset.differs = String(differs);
      if (differs) select.setAttribute("aria-description", `differs from ${otherName}`);
      else select.removeAttribute("aria-description");
      for (const [slot, knob] of knobs) {
        const spec = specOf(slot);
        knob.element.hidden = !spec;
        if (!spec) continue;
        knob.setLabel(spec.label);
        if (shown[slot] !== values[slot]) knob.setValue(shown[slot] = values[slot]);
        knob.setSub(spec.hint?.(values) ?? "");
        knob.setModified(values[slot] !== spec.stock);
        knob.setDiffers(!!theirs && theirs[slot] !== values[slot] && otherName);
        knob.setDisabled(idle);
      }
      about.textContent = idle ? "Bypassed with the amp: there is no V1 for it to push." : PEDALS[pedal.id].about;
    },
  };
}
