/** CAB select: the built-in cabs, and one slot for the user's own IR (`USER_IR_ID`). */

import { USER_IR_ID } from "../models/cabs.js";

const UPLOAD = "__upload_cab__";

/**
 * @param {Object} o
 * @param {HTMLSelectElement} o.select
 * @param {HTMLInputElement} o.fileInput
 * @param {Object} o.audio
 * @param {readonly {id: string, label: string}[]} o.cabs
 * @param {() => string} o.mic  where the mic sits, for the cabs that have a choice
 * @param {(id: string) => void} o.onPick  a cab picked in the menu, or loaded; before the audio switches
 * @param {(text: string) => void} o.toast
 */
export function createCabSelect({ select, fileInput, audio, cabs, mic, onPick, toast }) {
  for (const c of cabs) select.append(new Option(c.label, c.id));
  select.append(new Option("+ Load custom IR…", UPLOAD));
  const option = (id) => [...select.options].find((o) => o.value === id);
  let current = null;

  function show(id) {
    current = id;
    select.value = id;
    select.closest(".hw-block").dataset.on = String(id !== "off");
  }
  function showUserIr(name) {
    const text = `IR: ${name}`, opt = option(USER_IR_ID);
    if (opt) opt.textContent = text;
    else select.add(new Option(text, USER_IR_ID), option("off") ?? null);
  }

  select.addEventListener("change", () => {
    const id = select.value;
    if (id === UPLOAD) {
      select.value = current;
      fileInput.click();
      return;
    }
    show(id);
    audio.setCab(id, mic());
    onPick(id);
  });
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file) return;
    showUserIr(file.name);
    show(USER_IR_ID);
    onPick(USER_IR_ID);
    audio.setUserIr(file);
    if (audio.state === "stopped") toast("Press PLAY to hear your IR");
  });

  return {
    has: (id) => !!option(id) && id !== UPLOAD,
    /** Shows and plays a cab without calling `onPick`. */
    set(id) { show(id); audio.setCab(id, mic()); },
    /** The user's IR couldn't be used: `id` plays instead. The slot goes, or keeps the IR before it. */
    reset(id) {
      const label = audio.cabLabel(USER_IR_ID);
      if (label) showUserIr(label);
      else option(USER_IR_ID)?.remove();
      show(id);
    },
    get label() { return select.selectedOptions[0]?.textContent ?? ""; },
  };
}
