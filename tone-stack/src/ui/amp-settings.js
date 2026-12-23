/** "Detailed amp control": the listening amp's own knobs and Bright switch, those outside the modeled stack (`ampControls`), in a dialog. */

import { ampBrightOf, ampSettingsDiffer, ampSettingsModified, ampSettingsOf, levelOfSide, setAmpBright, setAmpSetting } from "../models/ab.js";
import { AMP_KNOB_STEP, SNAPSHOTS, ampBrightStock, ampBrightTitle, ampControls, hasAmpBright } from "../models/snapshots.js";
import { createAmpControls } from "../../../src/lab/ui/amp-controls.js";

/** Every knob any amp has, in the order of the signal through them. */
const ORDER = ["gain", "normal", "lead", "level", "ratio", "master", "presence", "cut", "depth"];

/**
 * @param {Object} o
 * @param {HTMLButtonElement} o.button
 * @param {HTMLDialogElement} o.dialog
 * @param {() => import('../models/ab.js').Side} o.side  the one shown
 * @param {() => void} o.onChange  after a change to it
 */
export function createAmpSettings({ button, dialog, side, onChange }) {
  const controls = createAmpControls({
    dialog, title: "Detailed amp control", stock: {}, step: AMP_KNOB_STEP, format: (v) => v.toFixed(1),
    note: "For listening only: none of this changes the plot.",
    settings: ORDER.map((id) => ({ id, label: id.toUpperCase() })),
    switches: [{ id: "bright", label: "Bright" }],
    onInput: (id, v) => { if (id === "bright") setAmpBright(side(), v); else setAmpSetting(side(), id, v); onChange(); },
  });
  button.addEventListener("click", controls.open);
  return {
    /** @param {import('../models/ab.js').Side} other  the side compared with  @param {boolean} bypassed */
    render(other, bypassed) {
      const s = side(), { preset } = s.config, has = ampControls(preset, levelOfSide(s));
      const by = (key) => Object.fromEntries(has.map((c) => [c.id, c[key]]));
      button.hidden = !SNAPSHOTS[preset].controls;
      button.disabled = bypassed;
      button.dataset.modified = String(ampSettingsModified(s));
      button.dataset.differs = String(ampSettingsDiffer(s, other));
      const bright = ampBrightOf(s);
      controls.show({ ...ampSettingsOf(s), bright }, {
        stock: { ...by("stock"), bright: ampBrightStock(preset) }, switches: hasAmpBright(preset) ? ["bright"] : [],
        knobs: has.map((c) => c.id), idle: has.filter((c) => c.idle).map((c) => c.id), labels: by("label"),
        hints: { ...by("hint"), ...(hasAmpBright(preset) && { bright: ampBrightTitle(preset, levelOfSide(s), bright) }) },
      });
    },
  };
}
