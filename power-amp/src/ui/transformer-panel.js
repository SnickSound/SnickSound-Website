/**
 * The output transformer in full, in the chip editor's popover (`body` in lab/ui/chip-editor.js): its primary's usual
 * impedances to pick from, then every detail to type over. A field takes its value on Enter or when it is left, and an
 * empty one goes back to its default. The popover stays open, so what follows from an edit shows.
 */

import { isModified, nameOf, near, partValue, setBy } from "../models/parts.js";
import { NO_POINT, editorFor, entered, noteOf, valueText } from "./part-editor.js";
import { el } from "./dom.js";

const IMPEDANCE = "RAA";
const TAPS = ["OTS2", "OTS4", "OTS8", "OTS16"];

/**
 * @param {Object} o
 * @param {() => { config: object, read: object, stock: object, stockRead: object }} o.now
 * @param {(id: string, value: number) => boolean} o.onSet  whether the stage has a steady state with it
 * @param {(ids: string[]) => boolean} o.onReset  the same
 */
export function createTransformerPanel({ now, onSet, onReset }) {
  const { config: { sides }, stock, stockRead } = now(), fields = new Map();
  const hint = el("div", { class: "editor-hint ot-hint", id: "ot-hint", role: "status" });
  const grid = el("div", { class: "value-grid", role: "group", "aria-label": "Primary impedance", onfocusin: () => explain(IMPEDANCE) });
  const reset = el("button", { class: "btn", type: "button", onclick: () => { onReset(setBy(IMPEDANCE)); refresh(true); grid.querySelector('[aria-pressed="true"]').focus(); } }, "Reset to default");
  let picks = "";

  function say(text, error = false) {
    hint.textContent = text;
    hint.classList.toggle("error", error);
  }
  /** What a detail does, or what is wrong with what was typed for it. */
  function explain(id) {
    const wrong = fields.get(id)?.wrong;
    say(wrong || `${noteOf(id, now().config)} Default: ${valueText(id, stock, stockRead)}.`, !!wrong);
  }
  function mark(id, wrong = "") {
    const f = fields.get(id);
    f.wrong = wrong;
    f.input.setAttribute("aria-invalid", String(!!wrong));
  }

  /** What is typed into the stage. @returns whether there was nothing wrong with it */
  function commit(id) {
    const { input, shown } = fields.get(id), text = input.value.trim();
    if (text === shown) { mark(id); return true; }
    const { value, error } = text ? entered(id, text, stock, shown) : {}, { config, read } = now();
    const kept = !error && (text ? near(value, partValue(config, read, id)) || onSet(id, value) : onReset([id]));
    mark(id, kept ? "" : error ?? NO_POINT);
    if (kept) {
      input.value = shown;
      refresh();
    }
    explain(id);
    return kept;
  }

  function field(id, label) {
    const input = el("input", {
      type: "text", autocomplete: "off", spellcheck: "false", "aria-label": nameOf(id, sides), "aria-describedby": hint.id, "data-part": id,
      onfocus: () => explain(id),
      oninput: () => { if (fields.get(id).wrong) { mark(id); explain(id); } },
      onchange: () => commit(id),
      onkeydown: (e) => {
        if (e.key === "Enter") { e.preventDefault(); if (commit(id)) input.select(); }
        if (e.key === "Escape") input.value = fields.get(id).shown;      // dropped, not set, as the popover closes
      },
    });
    const row = el("label", { class: "ot-field" }, el("span", {}, label), input);
    fields.set(id, { input, row, shown: "", wrong: "" });
    return row;
  }

  function showPicks() {
    const { options } = editorFor(IMPEDANCE, now), key = options.map((o) => o.label).join();
    if (key !== picks) {
      const focused = grid.contains(document.activeElement);
      picks = key;
      grid.replaceChildren(...options.map(({ value, label }) => el("button", { type: "button", onclick: () => { onSet(IMPEDANCE, value); refresh(); } }, label)));
      if (focused) grid.children[options.findIndex((o) => o.pressed)].focus();
    }
    options.forEach(({ pressed, stock: own }, k) => { grid.children[k].setAttribute("aria-pressed", String(pressed)); grid.children[k].dataset.stock = String(own); });
  }

  /** Every field as the stage has it now, but one being typed in, unless `all`. */
  function refresh(all = false) {
    const { config, read } = now();
    showPicks();
    for (const [id, f] of fields) {
      const text = valueText(id, config, read);
      if (all || f.input.value.trim() === f.shown) { f.input.value = text; mark(id); }
      f.shown = text;
      f.row.dataset.modified = String(isModified(config, stock, id));
      f.row.dataset.used = String(id === `OTS${config.tap}`);
    }
    reset.disabled = !setBy(IMPEDANCE).some((id) => isModified(config, stock, id));
  }

  const group = (title, ...children) => el("div", { class: "ot-group", role: "group", "aria-label": title }, el("div", { class: "field-label" }, title), ...children);
  const own = (id) => field(id, nameOf(id, sides));
  const element = el("div", { class: "ot-panel" },
    group("Primary", grid, field(IMPEDANCE, sides === 2 ? "Impedance, plate to plate" : "Impedance"), ...["OTLP", "OTLL", "OTCP", "OTRA", ...(sides === 2 ? ["OTRB"] : [])].map(own)),
    group("Secondary, DC resistance by tap", el("div", { class: "ot-taps" }, ...TAPS.map((id) => field(id, `${id.slice(3)} Ω`)))),
    group("Core", own("OTDC")),
    hint,
    el("div", { class: "editor-foot" }, el("span", {}, "Empty a field for its default"), reset));
  refresh(true);
  explain(IMPEDANCE);
  return {
    element,
    /** What is typed and not yet entered, as the popover closes: kept if it is right. */
    flush() { for (const id of fields.keys()) commit(id); },
  };
}
