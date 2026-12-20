/**
 * Drawing primitives and value chips shared by the schematic drawings
 * (schematic.js: TMB; schematic-skyliner.js; schematic-topboost.js;
 * schematic-5e3.js).
 */

const NS = "http://www.w3.org/2000/svg";

export function s(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.append(e);
  return e;
}

export function resistorV(x, y0, y1, zig = 6, amp = 7) {
  const step = (y1 - y0) / (zig * 2);
  let d = `M ${x} ${y0}`;
  for (let i = 0; i < zig * 2; i++) d += ` L ${x + (i % 2 === 0 ? amp : -amp)} ${y0 + step * (i + 0.5)}`;
  return `${d} L ${x} ${y1}`;
}

export function resistorH(x0, x1, y, zig = 5, amp = 7) {
  const step = (x1 - x0) / (zig * 2);
  let d = `M ${x0} ${y}`;
  for (let i = 0; i < zig * 2; i++) d += ` L ${x0 + step * (i + 0.5)} ${y + (i % 2 === 0 ? -amp : amp)}`;
  return `${d} L ${x1} ${y}`;
}

export function groundAt(g, x, y) {
  s("path", { class: "gnd", d: `M ${x} ${y - 10} L ${x} ${y} M ${x - 12} ${y} L ${x + 12} ${y} M ${x - 7} ${y + 5} L ${x + 7} ${y + 5} M ${x - 3} ${y + 10} L ${x + 3} ${y + 10}` }, g);
}

export function nodeDot(g, x, y, signal = false) {
  s("circle", { class: signal ? "node signal" : "node", cx: x, cy: y, r: 3.6 }, g);
}

export function capH(g, cx, y, signal) {
  const cls = signal ? "part signal" : "part";
  return s("path", { class: cls, d: `M ${cx - 5} ${y - 13} L ${cx - 5} ${y + 13} M ${cx + 5} ${y - 13} L ${cx + 5} ${y + 13}` }, g);
}

export function capV(g, x, cy) {
  return s("path", { class: "part", d: `M ${x - 13} ${cy - 5} L ${x + 13} ${cy - 5} M ${x - 13} ${cy + 5} L ${x + 13} ${cy + 5}` }, g);
}

export function leader(g, d) {
  s("path", { class: "leader", d }, g);
}

export function arrowPath(tipX, y, pointsLeft) {
  const d = pointsLeft ? 1 : -1;
  return `M ${tipX} ${y} L ${tipX + 11 * d} ${y - 6} L ${tipX + 11 * d} ${y + 6} Z`;
}

/**
 * Clickable value chips, by part id.
 * @param {(partId: string, chip: SVGGElement) => void} onChip
 */
export function createChips(onChip) {
  const chips = new Map();

  function chip(g, id, x, y, name, describe) {
    const grp = s("g", {
      class: "chip",
      role: "button",
      tabindex: "0",
      "aria-haspopup": "dialog",
      "aria-expanded": "false",
      "data-part": id,
    }, g);
    const nameEl = s("text", { class: "chip-name", x, y: y - 17, "text-anchor": "middle" }, grp);
    nameEl.textContent = name;
    const rect = s("rect", { x: x - 40, y: y - 13, width: 80, height: 24, rx: 3 }, grp);
    const text = s("text", { x: x - 6, y: y + 4, "text-anchor": "middle" }, grp);
    const caret = s("path", { class: "caret", d: `M ${x + 26} ${y - 3} l 8 0 l -4 6 z` }, grp);
    const activate = () => onChip(id, grp);
    grp.addEventListener("click", activate);
    grp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(); }
    });
    chips.set(id, { grp, rect, text, caret, x, y, name, describe });
    return grp;
  }

  function setChip(id, label, modified, differs = false) {
    const c = chips.get(id);
    if (!c) return;
    c.text.textContent = label;
    const w = Math.max(64, label.length * 7.4 + 30);
    c.rect.setAttribute("x", c.x - w / 2);
    c.rect.setAttribute("width", w);
    c.text.setAttribute("x", c.x - 7);
    c.caret.setAttribute("d", `M ${c.x + w / 2 - 15} ${c.y - 3} l 8 0 l -4 6 z`);
    c.grp.dataset.modified = String(modified);
    c.grp.dataset.differs = String(!!differs);
    c.grp.setAttribute("aria-label",
      `${c.describe}: ${label}${modified ? " (modified)" : ""}${differs ? ` (differs from ${differs})` : ""}. Edit`);
  }

  return { chip, setChip, map: chips };
}
