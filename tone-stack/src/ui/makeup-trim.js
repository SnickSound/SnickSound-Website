/**
 * Makeup trim stepper for the chain strip (`role="spinbutton"`): − / + and
 * arrows ±step, PageUp/Down ±3 dB, Home / End, focused wheel, double-click
 * resets to 0 dB (the calibrated level). A lab control rather than a knob:
 * knobs are kept for the modelled circuit.
 */

import { MAKEUP_TRIM, clampTrim } from "../models/makeup.js";

const PAGE_DB = 3;

let count = 0;

/** dB as the lab writes it: sign, one decimal, true minus. */
export function formatDb(db) {
  return `${db > 0 ? "+" : db < 0 ? "−" : ""}${Math.abs(db).toFixed(1)}dB`;
}

function el(tag, attrs = {}, text) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * @param {Object} opts
 * @param {(db: number) => void} opts.onInput  called on every change (clamped, on the step)
 * @param {string} opts.networkName  the lab's network, as the tooltip names it: what plays last when the amp is bypassed
 */
export function createMakeupTrim({ onInput, networkName }) {
  const { min, max, step } = MAKEUP_TRIM;
  const id = `makeup-${++count}`;
  const root = el("li", { class: "chain-block", "data-kind": "makeup" });
  const group = el("div", { class: "chain-makeup", role: "group", "aria-labelledby": `${id}-label` });
  const label = el("span", { class: "chain-makeup-label", id: `${id}-label` }, "MAKEUP");
  const down = el("button", { type: "button", class: "chain-makeup-step", tabindex: "-1", "aria-label": `Makeup down ${step} dB` }, "−");
  const value = el("span", {
    class: "chain-makeup-value", role: "spinbutton", tabindex: "0", "aria-labelledby": `${id}-label`,
    "aria-valuemin": String(min), "aria-valuemax": String(max),
  });
  const up = el("button", { type: "button", class: "chain-makeup-step", tabindex: "-1", "aria-label": `Makeup up ${step} dB` }, "+");
  group.append(label, down, value, up);
  root.append(group);

  let current = Number.NaN;

  function render() {
    const text = formatDb(current);
    value.textContent = text;
    value.setAttribute("aria-valuenow", String(current));
    value.setAttribute("aria-valuetext", current === 0 ? `${text}, calibrated level` : text);
    down.disabled = current <= min;
    up.disabled = current >= max;
    root.dataset.modified = String(current !== 0);
  }

  function set(db, emit) {
    const next = clampTrim(db);
    if (next === current) return;
    current = next;
    render();
    if (emit) onInput(current);
  }

  down.addEventListener("click", () => set(current - step, true));
  up.addEventListener("click", () => set(current + step, true));
  value.addEventListener("dblclick", () => set(0, true));
  value.addEventListener("keydown", (e) => {
    const steps = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: PAGE_DB, PageDown: -PAGE_DB };
    if (e.key in steps) set(current + steps[e.key], true);
    else if (e.key === "Home") set(min, true);
    else if (e.key === "End") set(max, true);
    else return;
    e.preventDefault();
  });
  // Wheel: only when focused, so scrolling the page over it scrolls the page.
  value.addEventListener("wheel", (e) => {
    if (document.activeElement !== value) return;
    e.preventDefault();
    set(current + (e.deltaY < 0 ? step : -step), true);
  }, { passive: false });

  set(0, false);

  return {
    element: root,
    setValue(db) { set(db, false); },
    /** Set differently on the other A/B side (its name, e.g. "A"), or not (false). */
    setDiffers(differs) {
      root.dataset.differs = String(!!differs);
      if (differs) value.setAttribute("aria-description", `differs from ${differs}`);
      else value.removeAttribute("aria-description");
    },
    /** The calibrated makeup the trim adds to (dB), for the tooltip. */
    setCalibrated(db, bypass) {
      group.title = `Makeup trim: playback gain after the ${bypass ? networkName : "power stage"}, before the cab. `
        + "It changes loudness only: nothing is driven harder. "
        + `0 dB is the calibrated makeup of ${bypass ? "this amp bypassed" : "this amp and drive level"} (${formatDb(db)}). `
        + "Each A/B side has its own, to compare at equal loudness: cut the louder side, since a boost can trip "
        + "the automatic Output Level cut. Double-click the value to reset.";
    },
  };
}
