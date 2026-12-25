/** "Detailed amp control": the preamp ahead of the stage, its channel, knobs and switches (models/preamps.js), in the labs' dialog. */

import { createAmpControls } from "../../../src/lab/ui/amp-controls.js";
import { PREAMP_KNOBS, PREAMP_SWITCHES, hasPreamp, preampView, samePreamp, stockPreamp } from "../models/preamps.js";

/**
 * @param {Object} o
 * @param {HTMLButtonElement} o.button
 * @param {HTMLDialogElement} o.dialog
 * @param {(id: string, value: number | boolean | string) => void} o.onInput
 */
export function createPreampPanel({ button, dialog, onInput }) {
  const controls = createAmpControls({
    dialog, title: "Detailed amp control", stock: {}, format: (v) => v.toFixed(1),
    note: "The preamp ahead of this power stage: heard, and seen on the scope and the plate curves while it plays.",
    choice: "input", settings: PREAMP_KNOBS, switches: PREAMP_SWITCHES, onInput,
  });
  button.addEventListener("click", controls.open);
  return {
    /** Shows amp `id`'s preamp in `state`. `bypassed`: the sine goes straight into the power amp. */
    show(id, state, bypassed) {
      button.hidden = !hasPreamp(id);
      if (button.hidden) return;
      button.disabled = bypassed;
      button.title = bypassed ? "The sine goes straight into the power amp, without the preamp" : "The preamp: its channel or input, knobs and switches";
      button.dataset.modified = String(!samePreamp(state, stockPreamp(id)));
      controls.show(state, preampView(id, state));
    },
  };
}
