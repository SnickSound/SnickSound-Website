/**
 * A dialog of stepped knobs for a listening amp's own settings: approximate,
 * and apart from the modeled circuit's controls. A lab gives it its settings.
 */

import { createKnob } from "./knobs.js";

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "onclick") e.addEventListener("click", v); else e.setAttribute(k, v);
  e.append(...children);
  return e;
}

/**
 * @param {Object} o
 * @param {HTMLDialogElement} o.dialog  empty
 * @param {string} o.title
 * @param {string} o.note  what these are, under the title
 * @param {{ id: string, label: string, hint: string }[]} o.settings  each a knob, 0..10 in whole steps
 * @param {Object<string, number>} o.stock
 * @param {(id: string, value: number) => void} o.onInput
 */
export function createAmpControls({ dialog, title, note, settings, stock, onInput }) {
  const knobs = new Map();
  let values = { ...stock };
  const reset = el("button", { type: "button", class: "btn", onclick: () => { for (const { id } of settings) { knobs.get(id).setValue(stock[id]); change(id, stock[id]); } } }, "Reset to default");

  function change(id, v) {
    if (values[id] === v) return;
    values = { ...values, [id]: v };
    onInput(id, v);
    mark();
  }
  function mark() {
    for (const { id } of settings) knobs.get(id).setModified(values[id] !== stock[id]);
    reset.disabled = settings.every(({ id }) => values[id] === stock[id]);
  }
  /** Shows a side's settings, without calling `onInput`. Only what changed: setting a knob ends a drag on it. */
  function show(next) {
    for (const { id } of settings) if (next[id] !== values[id]) knobs.get(id).setValue(next[id]);
    values = { ...next };
    mark();
  }

  const bank = el("div", { class: "amp-controls-knobs" }, ...settings.map(({ id, label, hint }) => {
    const knob = createKnob({ label, value: stock[id], step: 1, hoverWheel: true, format: (v) => String(v), getStock: () => stock[id], onInput: (v) => change(id, v) });
    knobs.set(id, knob);
    return el("div", { class: "amp-controls-knob" }, knob.element, el("p", {}, hint));
  }));
  dialog.setAttribute("aria-label", title);
  dialog.append(el("div", { class: "amp-controls" },
    el("div", { class: "chip-editor-head" }, el("h2", { class: "tape" }, title),
      el("button", { type: "button", class: "chip-editor-close", "aria-label": "Close", onclick: () => dialog.close() }, "✕")),
    el("p", { class: "amp-controls-note" }, note), bank, el("div", { class: "editor-foot" }, reset)));
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });   // on the backdrop
  // The page behind stays put under the wheel; a dialog too tall for the screen still scrolls itself.
  dialog.addEventListener("wheel", (e) => { if (e.target === dialog || dialog.scrollHeight <= dialog.clientHeight) e.preventDefault(); }, { passive: false });
  mark();

  return { open: () => dialog.showModal(), show };
}
