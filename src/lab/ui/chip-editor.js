/** Non-modal popover editor for schematic value chips (value grid, custom input,
 * taper switch, reset to default). Escape or outside click closes and restores focus. */

function h(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== false && v !== undefined) e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children) if (c !== null && c !== undefined) e.append(c);
  return e;
}

/**
 * @param {HTMLElement} root  the (initially hidden) dialog element
 */
export function createChipEditor(root) {
  let state = null;

  function position() {
    if (!state) return;
    const a = state.anchor.getBoundingClientRect();
    const r = root.getBoundingClientRect();
    const margin = 8;
    const vv = window.visualViewport;
    const vpLeft = vv ? vv.offsetLeft : 0;
    const vpTop = vv ? vv.offsetTop : 0;
    const vpW = vv ? vv.width : window.innerWidth;
    const vpH = vv ? vv.height : window.innerHeight;
    let left = a.left + a.width / 2 - r.width / 2;
    left = Math.max(vpLeft + margin, Math.min(left, vpLeft + vpW - r.width - margin));
    let top = a.bottom + margin;
    if (top + r.height > vpTop + vpH - margin && a.top - r.height - margin > vpTop + margin) {
      top = a.top - r.height - margin;
    }
    top = Math.max(vpTop + margin, Math.min(top, vpTop + vpH - r.height - margin));
    root.style.left = `${Math.round(left)}px`;
    root.style.top = `${Math.round(top)}px`;
  }

  function close({ restoreFocus = true } = {}) {
    if (!state) return;
    const { anchor, onClose, getAnchor } = state;
    state = null;
    root.hidden = true;
    root.replaceChildren();
    onClose?.();
    if (restoreFocus) (getAnchor?.() ?? anchor)?.focus?.();
  }

  document.addEventListener("pointerdown", (e) => {
    if (!state) return;
    if (root.contains(e.target)) return;
    if (state.anchor.contains?.(e.target)) return;
    close({ restoreFocus: false });
  }, true);
  document.addEventListener("keydown", (e) => {
    if (state && e.key === "Escape") { e.preventDefault(); close(); }
  });
  window.addEventListener("resize", () => position());
  window.addEventListener("scroll", () => position(), true);
  window.visualViewport?.addEventListener("resize", () => position());
  window.visualViewport?.addEventListener("scroll", () => position());

  /**
   * @param {Object} o
   * @param {string} o.id
   * @param {Element} o.anchor
   * @param {() => Element} [o.getAnchor] re-resolve the anchor (after a rebuild)
   * @param {string} o.title
   * @param {string} [o.subtitle]
   * @param {{label:string, value:any, pressed:boolean, stock:boolean}[]} [o.options]
   * @param {(value:any) => void} o.onPick
   * @param {{placeholder:string, onSubmit:(text:string)=>string|null}} [o.custom]
   *        onSubmit returns an error message, or null on success
   * @param {{value:string, options:{id:string,label:string,title?:string}[], onChange:(id:string)=>void, name?:string}} [o.taper]
   *        `name` for a switch of another kind, picked with the popover open too
   * @param {() => void} [o.onReset]
   * @param {boolean} [o.isModified]      initial "differs from stock" state
   * @param {() => boolean} [o.getModified] live check, used after in-place edits
   * @param {() => void} [o.onClose]
   * @param {number} [o.columns]  of the options grid, for longer labels (four otherwise)
   * @param {boolean} [o.foot]    false: no default-value legend or reset, for a plain question
   * @param {HTMLElement} [o.body]  the caller's own, in place of the options: what it edits, it edits with the popover open
   */
  function open(o) {
    if (state) close({ restoreFocus: false });
    state = { id: o.id, anchor: o.anchor, getAnchor: o.getAnchor, onClose: o.onClose };
    root.setAttribute("aria-label", o.title);

    const grid = o.body ?? h("div", { class: "value-grid", role: "group", "aria-label": "Values" },
      ...o.options.map((opt) => h("button", {
        type: "button",
        "aria-pressed": String(opt.pressed),
        "data-stock": String(opt.stock),
        title: opt.stock ? "Default value" : undefined,
        onclick: () => { o.onPick(opt.value); close(); },
      }, opt.label)));
    if (o.columns) grid.style.gridTemplateColumns = `repeat(${o.columns}, 1fr)`;

    let customBlock = null;
    if (o.custom) {
      const defaultHint = o.custom.hint ?? "Custom value, e.g. 47k, 4k7, 680p, 0.033u";
      const hint = h("div", { class: "editor-hint", id: `hint-${o.id}` }, defaultHint);
      const input = h("input", {
        type: "text",
        inputmode: "text",
        autocomplete: "off",
        spellcheck: "false",
        placeholder: o.custom.placeholder,
        "aria-label": "Custom value",
        "aria-describedby": hint.id,
      });
      const submit = () => {
        const err = o.custom.onSubmit(input.value);
        if (err) {
          input.setAttribute("aria-invalid", "true");
          hint.textContent = err;
          hint.classList.add("error");
          input.focus();
        } else {
          close();
        }
      };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
      input.addEventListener("input", () => {
        input.removeAttribute("aria-invalid");
        hint.classList.remove("error");
        hint.textContent = defaultHint;
      });
      customBlock = h("div", {},
        h("div", { class: "custom-row" }, input, h("button", { class: "btn", type: "button", onclick: submit }, "Set")),
        hint);
    }

    const resetBtn = o.onReset ? h("button", {
      class: "btn", type: "button", disabled: !(o.getModified ? o.getModified() : o.isModified),
      onclick: () => { o.onReset(); close(); },
    }, "Reset to default") : null;

    let taperBlock = null;
    if (o.taper) {
      const taperOpts = o.taper.options;
      const { name = "Taper" } = o.taper, seg = h("div", { class: "segmented", role: "radiogroup", "aria-label": name });
      const btns = taperOpts.map((t, idx) => {
        const on = t.id === o.taper.value;
        const pick = () => {
          o.taper.onChange(t.id);
          btns.forEach((b) => {
            const active = b === btn;
            b.setAttribute("aria-checked", String(active));
            b.tabIndex = active ? 0 : -1;
          });
          if (resetBtn && o.getModified) resetBtn.disabled = !o.getModified();
        };
        const btn = h("button", {
          type: "button",
          role: "radio",
          tabindex: on ? "0" : "-1",
          "aria-checked": String(on),
          title: t.title,
          onclick: pick,
          onkeydown: (e) => {
            let next = -1;
            if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (idx + 1) % taperOpts.length;
            else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (idx - 1 + taperOpts.length) % taperOpts.length;
            else if (e.key === "Home") next = 0;
            else if (e.key === "End") next = taperOpts.length - 1;
            if (next < 0) return;
            e.preventDefault();
            btns[next].click();
            btns[next].focus();
          },
        }, t.label);
        seg.append(btn);
        return btn;
      });
      taperBlock = h("div", { class: "control-row" }, h("span", { class: "field-label" }, name), seg);
    }

    const foot = o.foot === false ? null : h("div", { class: "editor-foot" },
      h("span", {}, h("span", { class: "stock-dot", "aria-hidden": "true" }, "●"), " marks the default value"),
      resetBtn);

    root.replaceChildren(...[
      h("div", { class: "chip-editor-head" },
        h("span", { class: "tape" }, o.title),
        h("button", { class: "chip-editor-close", type: "button", "aria-label": "Close", onclick: () => close() }, "✕")),
      o.subtitle ? h("div", { class: "editor-hint" }, o.subtitle) : null,
      grid,
      taperBlock,
      customBlock,
      foot,
    ].filter(Boolean));
    root.hidden = false;
    position();
    (grid.querySelector('[aria-pressed="true"]') ?? grid.querySelector("button"))?.focus();
  }

  return {
    open,
    close,
    get openId() { return state?.id ?? null; },
    reanchor(el) { if (state && el) { state.anchor = el; position(); } },
  };
}
