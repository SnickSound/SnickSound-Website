/** An upright fader, as on a graphic EQ: a native range input, with the same handles as a knob (knobs.js). Double-click goes to its default. */

let count = 0;

/**
 * @param {Object} o
 * @param {string} o.label
 * @param {string} [o.name]  its name for screen readers, when the label is short
 * @param {number} o.value
 * @param {number} o.min  @param {number} o.max  @param {number} [o.step]
 * @param {(v: number) => string} [o.format]  the readout
 * @param {() => number} o.getStock  the value to return to on double-click
 * @param {(v: number) => void} o.onInput
 */
export function createFader({ label, name = label, value, min, max, step = 1, format = String, getStock, onInput }) {
  const root = document.createElement("div"), labelEl = document.createElement("label"), input = document.createElement("input"), out = document.createElement("output");
  root.className = "fader";
  labelEl.className = "fader-label";
  labelEl.textContent = label;
  Object.assign(input, { type: "range", className: "fader-track", id: `fader-${++count}` });
  for (const [k, v] of Object.entries({ min, max, step, "aria-label": name, "aria-orientation": "vertical" })) input.setAttribute(k, v);
  labelEl.htmlFor = input.id;
  out.className = "fader-value";
  out.setAttribute("aria-hidden", "true");
  root.append(labelEl, input, out);

  let current = value;
  function render() {
    out.textContent = format(current);
    input.setAttribute("aria-valuetext", format(current));
  }
  function change(v) {
    if (v === current) return;
    current = v;
    render();
    onInput(v);
  }
  input.addEventListener("input", () => change(Number(input.value)));
  root.addEventListener("dblclick", () => {
    if (input.disabled) return;
    input.value = String(getStock());
    change(getStock());
  });
  // One step a notch, as the stepped knobs do in the same dialog.
  input.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (input.disabled || !e.deltaY) return;
    input.value = String(current + (e.deltaY < 0 ? step : -step));
    change(Number(input.value));
  }, { passive: false });
  input.value = String(value);
  render();

  return {
    element: root,
    setValue(v) {
      current = v;
      if (Number(input.value) !== v) input.value = String(v);
      render();
    },
    setModified(modified) { root.dataset.modified = String(modified); },
    setDisabled(off) {
      input.disabled = off;
      root.dataset.disabled = String(off);
    },
    setLabel(text) { if (labelEl.textContent !== text) labelEl.textContent = text; },
  };
}
