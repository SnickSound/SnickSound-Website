/**
 * The bias in the chip editor's popover (`body` in lab/ui/chip-editor.js): its type, and with a fixed one how hard a tube works
 * at idle, a share of its maximum plate dissipation. The idle current is what is set (models/parts.js), so it stays as other parts
 * change and the share follows. The popover stays open on a pick, so the watts, the current and the volts it gives show.
 */

import { segmented } from "../../../src/lab/ui/controls.js";
import { Unsettled } from "../dsp/static-stage.js";
import { fixedIdle, idleFor } from "../models/circuit.js";
import { isEdited, limitsOf, partOf, setBy } from "../models/parts.js";
import { TUBES } from "../models/tubes.js";
import { NO_POINT, between, entered, idleLoad, noteOf } from "./part-editor.js";
import { el } from "./dom.js";

/** The shares offered, percent; and the range one can be typed in. */
const SHARES = [50, 60, 70, 80, 90, 100], LEAST = 10, MOST = 200;
const EXAMPLES = "65%, 16W, 35mA", HINT = `Custom value, e.g. ${EXAMPLES}`;
const TITLE = "Idle dissipation, % of max";

const volts = (v) => `${v.toFixed(1).replace("-", "−")} V`;
const short = (v) => String(+v.toFixed(1));

/** What is typed: { percent }, or { mA }, or { error } in words. A bare number is a percentage. `max` the tube's rating (W). */
export function enteredIdle(text, max, stock) {
  const [, digits, unit = "%"] = /^\s*(\d+\.?\d*|\.\d+)\s*(%|w|ma)?\s*$/i.exec(text) ?? [];
  if (digits === undefined) return { error: `Not a value. Try ${EXAMPLES}` };
  if (/ma/i.test(unit)) { const { value, error } = entered("IDLE", text, stock); return error ? { error } : { mA: value }; }
  const watts = /w/i.test(unit), percent = watts ? (100 * digits) / max : Number(digits);
  if (percent >= LEAST && percent <= MOST) return { percent };
  const words = (p) => (watts ? `${short((p * max) / 100)}W` : `${p}%`);
  return { error: between(words(LEAST), words(MOST)) };
}

/**
 * @param {Object} o
 * @param {() => { config: object, read: object, stock: object }} o.now
 * @param {(id: string, value: any) => boolean} o.onSet  whether the stage has a steady state with it
 * @param {(ids: string[]) => boolean} o.onReset  the same
 * @param {() => void} o.onSized  the popover's height may have changed
 */
export function createBiasPanel({ now, onSet, onReset, onSized }) {
  const { stock } = now(), limits = limitsOf("IDLE", stock);
  /** The share the stock current gives in the stage as it is, percent: null if it can't idle there. */
  function ownShare(config) {
    try { return idleLoad(config, fixedIdle(config, stock.bias.idleMa)).percent; } catch (error) {
      if (!(error instanceof Unsettled)) throw error;
      return null;
    }
  }
  const note = el("div", { class: "editor-hint" }), types = el("div", { class: "segmented", role: "radiogroup", "aria-label": "Type" });
  const grid = el("div", { class: "value-grid", role: "group", "aria-label": TITLE });
  const share = el("div", { class: "bias-share" }), result = el("div", { class: "bias-result", role: "status" });
  const pointer = el("div", { class: "editor-hint" }, "Set by the cathode resistor, on its own chip.");
  const hint = el("div", { class: "editor-hint", id: "hint-BIAS" }, HINT);
  const input = el("input", {
    type: "text", autocomplete: "off", spellcheck: "false", "aria-label": "Custom value", "aria-describedby": hint.id,
    oninput: () => say(), onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } },
  });
  const custom = el("div", {}, el("div", { class: "custom-row" }, input, el("button", { class: "btn", type: "button", onclick: submit }, "Set")), hint);
  const legend = el("span", {}, el("span", { class: "stock-dot", "aria-hidden": "true" }, "●"), " marks the default value");
  const reset = el("button", { class: "btn", type: "button", onclick: () => { onReset(setBy("BIAS")); say(); refresh(); focus(); } }, "Reset to default");
  let picks = [], own = null;

  /** What is wrong, or the hint again. */
  function say(error = "", typed = false) {
    hint.textContent = error || HINT;
    hint.classList.toggle("error", !!error);
    input.setAttribute("aria-invalid", String(!!error && typed));
  }

  /** @returns what is wrong with it, or "". A current that reads as the stock one is the stock one. */
  const setCurrent = (mA) => (onSet("IDLE", Math.abs(mA - stock.bias.idleMa) < 0.0501 ? stock.bias.idleMa : mA) ? "" : NO_POINT);
  function setShare(percent) {
    const { config } = now();
    try {
      const mA = idleFor(config, (percent / 100) * TUBES[config.tube].ratings.plateW, limits);
      return mA === null ? `The idle current must be between ${limits.min}mA and ${limits.max}mA` : setCurrent(mA);
    } catch (error) {
      if (!(error instanceof Unsettled)) throw error;
      return NO_POINT;
    }
  }

  function submit() {
    const { config } = now(), { percent, mA, error } = enteredIdle(input.value, TUBES[config.tube].ratings.plateW, stock);
    const wrong = error ?? (mA === undefined ? setShare(percent) : setCurrent(mA));
    if (!wrong) input.value = "";
    say(wrong, true);
    refresh();
    input.focus();
  }

  /** The shares offered with the stock one and the one there is, each once as shown. */
  function showPicks({ percent }) {
    own = ownShare(now().config);
    const all = [...new Set([...SHARES, own ?? percent, percent])].sort((a, b) => a - b);
    if (all.join() !== picks.join()) {
      const focused = grid.contains(document.activeElement);
      picks = all;
      grid.replaceChildren(...all.map((p) => el("button", { type: "button", onclick: () => { say(p === own ? setCurrent(stock.bias.idleMa) : setShare(p)); refresh(); } }, `${p}%`)));
      if (focused) grid.children[all.indexOf(percent)].focus();
    }
    all.forEach((p, k) => {
      const b = grid.children[k];
      b.setAttribute("aria-pressed", String(p === percent));
      b.dataset.stock = String(p === own);
      b.title = p === own ? "Default value" : "";
    });
  }

  const showType = segmented(types, partOf("BIAS").options.map(([id, label]) => ({ id, label })), (id) => id === now().config.bias.kind, (id) => { onSet("BIAS", id); say(); refresh(); types.querySelector('[aria-checked="true"]').focus(); });
  function refresh() {
    const { config, read: { idle } } = now(), load = idleLoad(config, idle), fixed = config.bias.kind === "fixed";
    note.textContent = noteOf("BIAS", config);
    showType();
    showPicks(load);
    share.textContent = input.placeholder = `${load.percent}%`;
    result.textContent = `${load.watts.toFixed(1)} W of ${short(load.max)} W · ${(1e3 * idle.a.plateA).toFixed(1)} mA · ${volts(fixed ? idle.gridV : idle.cathodeV)}`;
    for (const e of [grid, custom, legend]) e.hidden = !fixed;
    for (const e of [share, pointer]) e.hidden = fixed;
    reset.disabled = !isEdited(config, stock, "BIAS");
    onSized();
  }
  const focus = () => (now().config.bias.kind === "fixed" ? grid.querySelector('[aria-pressed="true"]') : types.querySelector('[aria-checked="true"]')).focus();

  const element = el("div", { class: "bias-panel" },
    note,
    el("div", { class: "control-row" }, el("span", { class: "field-label" }, "Type"), types),
    el("div", { class: "bias-idle", role: "group", "aria-label": TITLE }, el("div", { class: "field-label" }, TITLE), share, grid, result, pointer),
    custom,
    el("div", { class: "editor-foot" }, legend, reset));
  refresh();
  return { element, focus };
}
