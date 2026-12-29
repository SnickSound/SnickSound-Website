/**
 * The dock's knob for a steady test signal, there while one is the input: a sine's frequency, or the harmonic tone's
 * and the two-tone's note, a semitone at a time. Each keeps its own.
 */

import { NOTE_RANGE_HZ, SIGNAL_BAND_HZ, TONE_DEFAULT_HZ, noteName, playsNotes, tuneTarget, twoToneHz } from "../../../src/lab/audio/generators.js";
import { formatHz } from "../../../src/lab/ui/input-select.js";
import { createKnob } from "../../../src/lab/ui/knobs.js";

const WORDS = {
  sine: { label: "FREQ", name: "FREQUENCY", title: "The sine's frequency. Double-click for the default, 1 kHz." },
  harmonic: { label: "NOTE", name: "NOTE", title: "The harmonic tone's note, in semitones. Double-click for the default, A2." },
  twoTone: { label: "NOTE", name: "LOWER NOTE", title: "The lower of the two notes, in semitones. The other is a fifth above. Double-click for the default, E2." },
};
const READING = {
  sine: formatHz,
  harmonic: (hz) => `${noteName(hz)} · ${formatHz(hz)}`,
  twoTone: (hz) => twoToneHz(hz).map(noteName).join(" + "),
};

/** The knob keeps its dial to a hundredth. */
const rounded = (dial) => Math.round(100 * dial) / 100;

/** A dial of 0 to 10 over all the frequencies a tone goes to, evenly by octave. */
function scaleOf(key) {
  const [low, high] = playsNotes(key) ? NOTE_RANGE_HZ : SIGNAL_BAND_HZ, octaves = Math.log2(high / low), stock = TONE_DEFAULT_HZ[key];
  const dialOf = (hz) => rounded((10 * Math.log2(hz / low)) / octaves);
  // The default is itself, not the nearest hundredth of the dial.
  return { dialOf, hzAt: (dial) => (dial === dialOf(stock) ? stock : tuneTarget(key, low * 2 ** ((dial * octaves) / 10))), step: playsNotes(key) ? 10 / (12 * octaves) : 0 };
}

/**
 * @param {Object} o
 * @param {HTMLElement} o.block  its place in the dock, filled here
 * @param {{ toneHz(key: string): number, setToneHz(key: string, hz: number): void }} o.audio
 * @param {(hz: number) => void} o.onTune  after a turn
 */
export function createToneKnob({ block, audio, onTune }) {
  const host = document.createElement("span"), label = document.createElement("span"), value = document.createElement("span"), knobs = {};
  label.className = "hw-label";
  value.className = "hw-value";
  block.append(host, label, value);

  function make(key) {
    const { dialOf, hzAt, step } = scaleOf(key), read = () => { value.textContent = READING[key](audio.toneHz(key)); };
    // Where the dial already is, the tone's own frequency, which may be between two of its hundredths.
    const at = (dial) => { const now = audio.toneHz(key); return dial === dialOf(now) ? now : hzAt(dial); };
    const knob = createKnob({
      label: WORDS[key].name, className: "knob-mini", step, value: dialOf(audio.toneHz(key)), getStock: () => dialOf(TONE_DEFAULT_HZ[key]),
      format: (dial) => READING[key](at(dial)),
      onInput: (dial) => { const hz = hzAt(dial); audio.setToneHz(key, hz); read(); onTune(hz); },
    });
    return { element: knob.element, sync() { knob.setValue(dialOf(audio.toneHz(key))); read(); } };
  }

  return {
    /** @param {"sine" | "harmonic" | "twoTone" | null} key  the tone that is the input, null for anything else */
    show(key) {
      block.hidden = !key;
      if (!key) return;
      const knob = (knobs[key] ??= make(key));
      block.dataset.tone = key;
      block.title = WORDS[key].title;
      label.textContent = WORDS[key].label;
      host.replaceChildren(knob.element);
      knob.sync();
    },
  };
}
