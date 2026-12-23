/** Small controls every lab uses: a segmented radio group, an on/off button, and the toast. */

/**
 * A segmented radio group with roving focus.
 * @param {HTMLElement} host  a `role="radiogroup"`
 * @param {{id: string, label: string}[]} items
 * @param {(id: string) => boolean} isOn
 * @param {(id: string) => void} onPick
 * @returns {() => void} shows what `isOn` says now
 */
export function segmented(host, items, isOn, onPick) {
  host.replaceChildren();
  const buttons = items.map((it, idx) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.textContent = it.label;
    b.addEventListener("click", () => onPick(it.id));
    b.addEventListener("keydown", (e) => {
      const last = items.length - 1;
      const next = { ArrowRight: idx === last ? 0 : idx + 1, ArrowDown: idx === last ? 0 : idx + 1, ArrowLeft: idx === 0 ? last : idx - 1, ArrowUp: idx === 0 ? last : idx - 1, Home: 0, End: last }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      onPick(items[next].id);
      buttons[next].focus();
    });
    host.append(b);
    return b;
  });
  return () => buttons.forEach((b, i) => {
    const on = isOn(items[i].id);
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on ? 0 : -1;
  });
}

/** An on/off button (`aria-pressed`). @returns {(on: boolean) => void} sets it without calling `onChange` */
export function toggleButton(btn, initial, onChange) {
  const show = (on) => btn.setAttribute("aria-pressed", String(on));
  show(initial);
  btn.addEventListener("click", () => {
    const next = btn.getAttribute("aria-pressed") !== "true";
    show(next);
    onChange(next);
  });
  return show;
}

/** @param {HTMLElement} el  a `role="status"`, hidden at first */
export function createToast(el) {
  let timer = 0;
  return (text, duration = 3500) => {
    el.textContent = text;
    el.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { el.hidden = true; }, duration);
  };
}
