/**
 * A dialog of stepped knobs, on/off switches and faders for a listening amp's own
 * settings: approximate, and apart from the modeled circuit's controls. A lab
 * gives it its settings.
 */

import { toggleButton } from "./controls.js";
import { createFader } from "./fader.js";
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
 * @param {{ id: string, label: string, hint?: string }[]} o.settings  each a knob, 0..10; every one any amp has
 * @param {{ label: string, switchId?: string, min: number, max: number, format: (v: number) => string, bands: { id: string, label: string }[] }} [o.faders]
 *        a bank of upright faders under the knobs, stepped by 1; `show` names those an amp has among its knobs.
 *        `switchId`: the switch that puts them in, right above them
 * @param {number} [o.step]  the knobs' step
 * @param {(v: number) => string} [o.format]  their readout
 * @param {{ id: string, label: string, title?: string }[]} [o.switches]  each an on/off button, hidden until `show` asks for it
 * @param {Object<string, number|boolean>} o.stock
 * @param {(id: string, value: number|boolean) => void} o.onInput
 */
export function createAmpControls({ dialog, title, note, settings: knobSettings, faders, switches = [], step = 1, format = String, stock: initial, onInput }) {
  const knobs = new Map(), hints = new Map(), toggles = new Map();
  const settings = [...knobSettings, ...(faders?.bands ?? [])];
  let stock = initial, values = { ...initial }, shown = settings, worked = switches;   // the knobs and faders this amp has, and its switches
  const reset = el("button", { type: "button", class: "btn", onclick: () => {
    for (const { id } of shown) { knobs.get(id).setValue(stock[id]); change(id, stock[id]); }
    for (const { id } of worked) { toggles.get(id).set(stock[id]); change(id, stock[id]); }
  } }, "Reset to default");

  function change(id, v) {
    if (values[id] === v) return;
    values = { ...values, [id]: v };
    onInput(id, v);
    mark();
  }
  function mark() {
    for (const { id } of shown) knobs.get(id).setModified(values[id] !== stock[id]);
    reset.disabled = [...shown, ...worked].every(({ id }) => values[id] === stock[id]);
  }
  /**
   * Shows a side's settings, without calling `onInput`. Only what changed: setting a knob ends a drag on it.
   * @param {Object<string, number|boolean>} next
   * @param {Object} [view]  what this amp makes of them
   * @param {Object<string, number|boolean>} [view.stock]  its defaults, when not the ones given at first
   * @param {string[]} [view.knobs]  the knobs and faders it has, when not all of them
   * @param {Object<string, string>} [view.labels]  a knob's name, in place of its own
   * @param {string[]} [view.switches]  the switches it has
   * @param {string[]} [view.idle]  knobs and faders that do nothing now: greyed out
   * @param {Object<string, string>} [view.hints]  a knob's or switch's line, in place of its own
   */
  function show(next, view = {}) {
    stock = view.stock ?? initial;
    shown = view.knobs ? settings.filter(({ id }) => view.knobs.includes(id)) : settings;
    worked = switches.filter(({ id }) => view.switches?.includes(id));
    for (const { id, label } of settings) {
      knobs.get(id).element.parentElement.hidden = !shown.some((s) => s.id === id);
      knobs.get(id).setLabel(view.labels?.[id] ?? label);
    }
    for (const { id } of shown) if (next[id] !== values[id]) knobs.get(id).setValue(next[id]);
    values = { ...next };
    for (const { id, hint = "" } of [...knobSettings, ...switches]) hints.get(id).textContent = view.hints?.[id] ?? hint;
    for (const { id } of settings) knobs.get(id).setDisabled(!!view.idle?.includes(id));
    if (faders) desk.hidden = !faders.bands.some((b) => shown.includes(b));
    for (const { id } of switches) { toggles.get(id).set(values[id]); toggles.get(id).row.hidden = !worked.some((s) => s.id === id); }
    mark();
  }

  const bank = el("div", { class: "amp-controls-knobs" }, ...knobSettings.map(({ id, label, hint }) => {
    const knob = createKnob({ label, value: stock[id] ?? 0, step, hoverWheel: true, format, getStock: () => stock[id], onInput: (v) => change(id, v) });
    knobs.set(id, knob);
    hints.set(id, el("p", {}, hint));
    return el("div", { class: "amp-controls-knob" }, knob.element, hints.get(id));
  }));
  const desk = faders && el("div", { class: "amp-controls-faders", role: "group", "aria-label": faders.label }, ...faders.bands.map(({ id, label }) => {
    const { min, max, format: reading } = faders;
    const fader = createFader({ label, name: `${faders.label} ${label}`, value: stock[id] ?? 0, min, max, format: reading, getStock: () => stock[id], onInput: (v) => change(id, v) });
    knobs.set(id, fader);
    return el("div", {}, fader.element);
  }));
  const rows = new Map(switches.map(({ id, label, title: about }) => {
    const btn = el("button", { type: "button", class: "btn btn-toggle", ...(about && { title: about }), "aria-describedby": `amp-switch-${id}` }, el("span", { class: "led", "aria-hidden": "true" }), label);
    hints.set(id, el("p", { id: `amp-switch-${id}` }));
    const row = el("div", { class: "amp-controls-switch", hidden: "" }, btn, hints.get(id));
    toggles.set(id, { row, set: toggleButton(btn, initial[id], (on) => change(id, on)) });
    return [id, row];
  }));
  dialog.setAttribute("aria-label", title);
  dialog.append(el("div", { class: "amp-controls" },
    el("div", { class: "chip-editor-head" }, el("h2", { class: "tape" }, title),
      el("button", { type: "button", class: "chip-editor-close", "aria-label": "Close", onclick: () => dialog.close() }, "✕")),
    el("p", { class: "amp-controls-note" }, note),
    ...[...rows].filter(([id]) => id !== faders?.switchId).map(([, row]) => row), bank, ...[rows.get(faders?.switchId), desk].filter(Boolean), el("div", { class: "editor-foot" }, reset)));
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });   // on the backdrop
  // The page behind stays put under the wheel; a dialog too tall for the screen still scrolls itself.
  dialog.addEventListener("wheel", (e) => { if (e.target === dialog || dialog.scrollHeight <= dialog.clientHeight) e.preventDefault(); }, { passive: false });
  mark();

  return { open: () => dialog.showModal(), show };
}
