/** The mic position beside the CAB menu: where the SM57 sits on the cabs that have a choice (`MICS`), greyed out on the others. */

import { MICS, hasMics } from "../models/cabs.js";

const TITLE = "Where the SM57 sits: Medium is where the cap meets the cone, Bright is closer to the center, Dark is further out.";
const NO_CHOICE = "No dark or bright version for this one";

/**
 * @param {Object} o
 * @param {HTMLSelectElement} o.select
 * @param {(mic: string) => void} o.onPick
 */
export function createMicSelect({ select, onPick }) {
  for (const m of MICS) select.append(new Option(m.label, m.id));
  select.addEventListener("change", () => onPick(select.value));
  return {
    show({ cab, mic }) {
      select.value = mic;
      select.disabled = !hasMics(cab);
      select.title = select.disabled ? NO_CHOICE : TITLE;
    },
    /** `otherName`: the A/B side it differs from, or false. */
    setDiffers(otherName) {
      select.dataset.differs = String(!!otherName);
      if (otherName) select.setAttribute("aria-description", `differs from ${otherName}`);
      else select.removeAttribute("aria-description");
    },
  };
}
