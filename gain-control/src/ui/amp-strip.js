/**
 * The signal chain under the schematic: the pedal, when it is on, V1 and the modeled network,
 * the listening amp's stages with their drive lights, the makeup trim and the cab.
 */

import { ampBlocks, hasNfbSwitch, playedSettings } from "../models/amps.js";
import { bypassMakeupDb, makeupDb } from "../models/audio-spec.js";
import { PEDALS, PEDAL_LED } from "../models/pedals.js";
import { BYPASS, playedPedal, setTrim, stockSettings } from "../models/sides.js";
import { createMakeupTrim } from "../../../src/lab/ui/makeup-trim.js";
import { createAmpControls } from "../../../src/lab/ui/amp-controls.js";

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...children);
  return e;
}

/** What the feedback open changes in the dialog: Presence is the Dual Rectifier's, and Depth has nothing to act on. */
const FEEDBACK_ON = Object.freeze({ hints: Object.freeze({ nfb: "On, as in the SLO-100 and the Dual Rectifier's Red channel in Vintage" }) });
const FEEDBACK_OFF = Object.freeze({
  idle: Object.freeze(["depth"]),
  hints: Object.freeze({ nfb: "Off, as in the Dual Rectifier's Red channel in Modern", presence: "Treble after the tone stack", depth: "Needs NFB" }),
});

/** How hard a stage is driven, 0 to 3: its peak against its clipping point (dB). */
const driveLevel = (drive) => { const db = drive > 0 ? 20 * Math.log10(drive) : -Infinity; return db > 6 ? 3 : db > -3 ? 2 : db > -12 ? 1 : 0; };

/**
 * @param {Object} o
 * @param {HTMLOListElement} o.strip
 * @param {HTMLButtonElement} o.settingsButton
 * @param {HTMLDialogElement} o.dialog
 * @param {() => import('../models/sides.js').Side} o.side  the one shown
 * @param {() => void} o.onChange  after a change to it
 */
export function createAmpStrip({ strip, settingsButton, dialog, side, onChange }) {
  const makeup = createMakeupTrim({ networkName: "gain control", onInput: (db) => { setTrim(side(), db); onChange(); } });
  const controls = createAmpControls({
    dialog, title: "Detailed amp control", stock: stockSettings(side().config.preset),
    note: "For listening only: none of this changes the plot.",
    settings: [
      { id: "scoop", label: "SCOOP", hint: "Mid control, reversed" },
      { id: "presence", label: "PRESENCE", hint: "Power amp treble" },
      { id: "depth", label: "DEPTH", hint: "Power amp bass" },
      { id: "master", label: "MASTER", hint: "Power amp drive, loudness matched" },
    ],
    switches: [{ id: "nfb", label: "NFB", title: "Negative feedback around the power amp" }],
    onInput: (id, v) => { side().settings = { ...side().settings, [id]: v }; onChange(); },
  });
  settingsButton.addEventListener("click", controls.open);

  let leds = new Map(), builtFor = null;
  const block = (kind, name, lit, stage = name) => {
    const tape = el("span", { class: "chain-tape" });
    if (lit) {
      const led = el("span", { class: "chain-led", "aria-hidden": "true" });
      leds.set(stage, led);
      tape.append(led);
    }
    tape.append(name);
    return el("li", { class: "chain-block", "data-kind": kind }, tape);
  };

  function build(amp, preset, pedal) {
    leds = new Map();
    const cab = block("cab", "CAB", false);
    strip.replaceChildren(
      ...(pedal ? [block("stage", PEDALS[pedal.id].name, true, PEDAL_LED)] : []),
      block("stage", "V1", true), block("stack", "GAIN CONTROL", false),
      ...ampBlocks(amp === BYPASS ? preset : amp).map((b) => (b === "STACK" ? block("fixed", "TONE STACK", false) : block("stage", b, true))),
      makeup.element, cab,
    );
    strip.dataset.bypassed = String(amp === BYPASS);
  }

  return {
    /**
     * @param {Set<string>} differs  `rigDifferences`  @param {string} otherName
     * @param {boolean} cabOn
     */
    render({ differs, otherName, cabOn, modified, matchingAmp }) {
      const { config, amp, settings, makeupTrimDb } = side(), pedal = playedPedal(side()), key = `${amp}|${matchingAmp}|${pedal?.id}`;
      if (key !== builtFor) { builtFor = key; build(amp, matchingAmp, pedal); }
      strip.lastElementChild.dataset.on = String(cabOn);
      makeup.setValue(makeupTrimDb);
      makeup.setDiffers(differs.has("trim") && otherName);
      makeup.setCalibrated(amp === BYPASS ? bypassMakeupDb(config.preset) : makeupDb(amp, settings), amp === BYPASS);
      controls.show(settings, {
        stock: stockSettings(config.preset),
        ...(amp !== BYPASS && { switches: hasNfbSwitch(amp) ? ["nfb"] : [], ...(playedSettings(amp, settings).nfb ? FEEDBACK_ON : FEEDBACK_OFF) }),
      });
      settingsButton.disabled = amp === BYPASS;
      settingsButton.dataset.modified = String(modified);
      settingsButton.dataset.differs = String(differs.has("settings"));
    },
    /** @param {Object<string, number>} drive  by stage name; {} puts the lights out */
    showDrive(drive) {
      for (const [name, led] of leds) led.dataset.level = String(driveLevel(drive[name]));
    },
  };
}
