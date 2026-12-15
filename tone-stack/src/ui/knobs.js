/** Rotary knob (`role="slider"`): drag (Shift = fine), focused wheel,
 * arrows ±0.1 / PageUp/Down ±1 / Home / End, double-click resets to stock. */

const SVG_NS = "http://www.w3.org/2000/svg";
const MIN = 0, MAX = 10;
const SWEEP_DEG = 270;
const DRAG_PX_FULL_RANGE = 220;

let gradientCount = 0;

function el(tag, attrs = {}, ns) {
  const e = ns ? document.createElementNS(ns, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

function buildDial() {
  const id = `knob-cap-${++gradientCount}`;
  const svg = el("svg", { viewBox: "-50 -50 100 100", "aria-hidden": "true", focusable: "false" }, SVG_NS);
  const defs = el("defs", {}, SVG_NS);
  const grad = el("radialGradient", { id, cx: "38%", cy: "32%", r: "75%" }, SVG_NS);
  grad.append(
    el("stop", { offset: "0%", "stop-color": "#f4f8fc" }, SVG_NS),
    el("stop", { offset: "65%", "stop-color": "#b9c7d4" }, SVG_NS),
    el("stop", { offset: "100%", "stop-color": "#7f93a6" }, SVG_NS),
  );
  defs.append(grad);
  svg.append(defs);

  for (let i = 0; i <= 10; i++) {
    const a = ((-SWEEP_DEG / 2 + (SWEEP_DEG * i) / 10) * Math.PI) / 180;
    const r0 = i % 5 === 0 ? 40 : 42, r1 = 47;
    svg.append(el("line", {
      x1: (Math.sin(a) * r0).toFixed(2), y1: (-Math.cos(a) * r0).toFixed(2),
      x2: (Math.sin(a) * r1).toFixed(2), y2: (-Math.cos(a) * r1).toFixed(2),
      stroke: i % 5 === 0 ? "#ede8dc" : "#647d94", "stroke-width": i % 5 === 0 ? 2 : 1.4,
      "stroke-linecap": "round",
    }, SVG_NS));
  }
  svg.append(el("circle", { r: 35, fill: "#0b1622", stroke: "#2e4359", "stroke-width": 2 }, SVG_NS));
  const rotor = el("g", {}, SVG_NS);
  for (let i = 0; i < 36; i++) {
    const a = (i * 10 * Math.PI) / 180;
    rotor.append(el("line", {
      x1: (Math.sin(a) * 30).toFixed(2), y1: (-Math.cos(a) * 30).toFixed(2),
      x2: (Math.sin(a) * 34).toFixed(2), y2: (-Math.cos(a) * 34).toFixed(2),
      stroke: "#1c2f44", "stroke-width": 1.2,
    }, SVG_NS));
  }
  rotor.append(el("circle", { r: 24, fill: `url(#${id})`, stroke: "#0b1622", "stroke-width": 1.5 }, SVG_NS));
  rotor.append(el("line", { x1: 0, y1: -6, x2: 0, y2: -33, stroke: "#e68a3e", "stroke-width": 4, "stroke-linecap": "round" }, SVG_NS));
  svg.append(rotor);
  return { svg, rotor };
}

/**
 * @param {Object} opts
 * @param {string} opts.label        e.g. "TREBLE"
 * @param {number} opts.value        initial dial value 0..10
 * @param {(v:number)=>void} opts.onInput   called on every change
 * @param {()=>number} opts.getStock dial value to return to on double-click
 * @param {(v:number)=>string} [opts.format]  readout text (default "5.0")
 * @param {string} [opts.className]  extra class, e.g. "knob-mini"
 */
export function createKnob({ label, value, onInput, getStock, format = (v) => v.toFixed(1), className }) {
  const root = el("div", { class: className ? `knob ${className}` : "knob" });
  const labelEl = el("span", { class: "knob-label", id: `knob-${++gradientCount}-label` });
  labelEl.textContent = label;
  const dial = el("div", {
    class: "knob-dial",
    role: "slider",
    tabindex: "0",
    "aria-labelledby": labelEl.id,
    "aria-valuemin": String(MIN),
    "aria-valuemax": String(MAX),
  });
  const { svg, rotor } = buildDial();
  dial.append(svg);
  const valueEl = el("output", { class: "knob-value", "aria-hidden": "true" });
  const subEl = el("span", { class: "knob-sub" });
  root.append(labelEl, dial, valueEl, subEl);

  let current = value;

  function render() {
    const deg = -SWEEP_DEG / 2 + (SWEEP_DEG * (current - MIN)) / (MAX - MIN);
    rotor.setAttribute("transform", `rotate(${deg.toFixed(2)})`);
    const text = format(current);
    valueEl.textContent = text;
    dial.setAttribute("aria-valuenow", current.toFixed(2));
    dial.setAttribute("aria-valuetext", `${text}${subEl.textContent ? `, ${subEl.textContent}` : ""}`);
  }

  function set(v, emit) {
    const next = Math.round(Math.min(MAX, Math.max(MIN, v)) * 100) / 100;
    if (next === current) return;
    current = next;
    render();
    if (emit) onInput(current);
  }

  let drag = null;
  dial.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    dial.focus({ preventScroll: true });
    // Capture keeps the drag alive when the pointer leaves the dial. It can
    // fail (e.g. the pointer is already gone); dragging still works without it.
    try { dial.setPointerCapture(e.pointerId); } catch {}
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, v: current };
    e.preventDefault();
  });
  dial.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const fine = e.shiftKey ? 0.2 : 1;
    const delta = ((drag.y - e.clientY) + (e.clientX - drag.x)) / DRAG_PX_FULL_RANGE * (MAX - MIN) * fine;
    set(drag.v + delta, true);
  });
  const endDrag = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
  dial.addEventListener("pointerup", endDrag);
  dial.addEventListener("pointercancel", endDrag);

  dial.addEventListener("dblclick", () => set(getStock(), true));

  // Wheel: only when the dial has focus (click or Tab to it first), so
  // scrolling the page over a knob scrolls the page instead of turning it.
  dial.addEventListener("wheel", (e) => {
    if (document.activeElement !== dial) return;
    e.preventDefault();
    const step = e.shiftKey ? 0.02 : 0.1;
    set(current + (e.deltaY < 0 ? step : -step) * Math.max(1, Math.min(5, Math.abs(e.deltaY) / 50)), true);
  }, { passive: false });

  dial.addEventListener("keydown", (e) => {
    const steps = {
      ArrowUp: 0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowLeft: -0.1,
      PageUp: 1, PageDown: -1,
    };
    if (e.key in steps) set(current + steps[e.key] * (e.shiftKey ? 0.1 : 1), true);
    else if (e.key === "Home") set(MIN, true);
    else if (e.key === "End") set(MAX, true);
    else return;
    e.preventDefault();
  });

  render();

  return {
    element: root,
    setValue(v) {
      if (drag) {
        try { dial.releasePointerCapture(drag.id); } catch {}
        drag = null;
      }
      set(v, false);
    },
    setModified(modified) { root.dataset.modified = String(modified); },
    /** Mark the knob as set differently on the other A/B side (its name, e.g. "A"), or not (false). */
    setDiffers(differs) {
      root.dataset.differs = String(!!differs);
      if (differs) dial.setAttribute("aria-description", `differs from ${differs}`);
      else dial.removeAttribute("aria-description");
    },
    setSub(text) { subEl.textContent = text; render(); },
    setLabel(text) { if (labelEl.textContent !== text) labelEl.textContent = text; },
  };
}
