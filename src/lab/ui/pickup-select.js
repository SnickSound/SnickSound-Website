/**
 * PICKUP select: how hot the pickup on each of the user's own DIs plays, asked when one is loaded. It shows for
 * those only: a built-in clip plays at its own pickup's level, a test signal at the nominal one.
 */

import { DEFAULT_PICKUP, PICKUPS, clipPickup, pickupGain } from "../models/pickups.js";

const QUESTION = "pickup";

/**
 * @param {Object} o
 * @param {HTMLElement} o.block  around the select
 * @param {HTMLSelectElement} o.select
 * @param {HTMLSelectElement} o.clipSelect  where the question opens
 * @param {ReturnType<import('./chip-editor.js').createChipEditor>} o.editor
 * @param {{ setClipLevel: (id: string, gain: number) => void }} o.audio
 * @param {readonly {id: string}[]} o.clips  the built-in ones
 * @param {() => string} o.currentClip
 * @param {string} o.effect  what the pickup changes, under the question
 * @param {() => void} [o.onPick]  another one chosen for the current clip
 * @param {() => boolean} [o.applies]  whether the levels are played; call `refresh` when it changes
 */
export function createPickupSelect({ block, select, clipSelect, editor, audio, clips, currentClip, effect, onPick, applies = () => true }) {
  for (const { id, label } of Object.values(PICKUPS)) select.append(new Option(label, id));
  /** Each of the user's clips' pickup, by clip id. */
  const pickups = new Map();
  const pickupOf = (clipId) => pickups.get(clipId) ?? clipPickup(clipId);
  const play = (clipId) => audio.setClipLevel(clipId, applies() ? pickupGain(pickupOf(clipId)) : 1);
  const refresh = () => { for (const id of [...clips.map((c) => c.id), ...pickups.keys()]) play(id); };
  refresh();

  function show() {
    const id = pickups.get(currentClip());
    block.hidden = !id;
    if (id) select.value = id;
  }
  function set(id) {
    if (!pickups.has(currentClip())) return;
    pickups.set(currentClip(), id);
    play(currentClip());
    show();
    onPick?.();
  }
  select.addEventListener("change", () => set(select.value));

  return {
    /** The current clip's pickup type; a test signal has none. */
    get current() { return pickupOf(currentClip()); },
    /** Follows the clip selected. */
    show,
    refresh,
    /** A file just loaded: its pickup, asked. */
    ask(clipId) {
      pickups.set(clipId, DEFAULT_PICKUP);
      show();
      editor.open({
        id: QUESTION, anchor: clipSelect, title: "WHICH PICKUP IS ON THIS DI?", columns: 2, foot: false, subtitle: effect,
        options: Object.values(PICKUPS).map(({ id, label }) => ({ label, value: id, pressed: select.value === id, stock: false })),
        onPick: set,
      });
    },
    /** The question goes with a file that couldn't be read. */
    dismiss() { if (editor.openId === QUESTION) editor.close({ restoreFocus: false }); },
  };
}
