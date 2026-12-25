/**
 * What each amp has ahead of its power stage: the channel or the jack the guitar is in, the preamp's knobs and its
 * switches, as "Detailed amp control" shows them (ui/preamp-panel.js). The circuits are Tone Stack Lab's: a knob is its
 * stack's own, or one of the snapshot's around it. The Master, Presence, Depth and Cut are the stage's (masters.js). A
 * single-ended amp isn't here: its preamp is in the stage's circuit, its knobs on the front panel.
 *
 * An amp's state is flat: `input`, the channel or jack, then each knob (0 to 10) and switch by id.
 */

import { plateImpedance } from "../../../src/lab/models/snapshots/stages.js";
import { taper } from "../../../src/lab/models/tapers.js";
import { PRESETS, knobsFor } from "../../../tone-stack/src/models/config.js";
import { AMP_KNOB_STEP, ampBrightStock, ampBrightTitle, ampControls, defaultLevel } from "../../../tone-stack/src/models/snapshots.js";
import { ODS_OD_STAGE, ODS_PARTS, bPlusForPlate } from "../../../tone-stack/src/models/snapshots/ods-124.js";

/** Every knob any amp has, in the order they stand. A snapshot's has a `step`: each position is a version of the amp, crossfaded to. The stack's turn freely. */
export const PREAMP_KNOBS = Object.freeze([
  { id: "gain", label: "GAIN", step: AMP_KNOB_STEP },
  { id: "volume", label: "VOLUME" },
  { id: "brightVolume", label: "BRIGHT VOLUME" },
  { id: "normalVolume", label: "NORMAL VOLUME" },
  { id: "normal", label: "NORMAL VOLUME", step: AMP_KNOB_STEP },
  { id: "lead", label: "LEAD VOLUME", step: AMP_KNOB_STEP },
  { id: "normalGain", label: "NORMAL GAIN", step: AMP_KNOB_STEP },
  { id: "odGain", label: "OD GAIN", step: AMP_KNOB_STEP },
  { id: "tone", label: "TONE" },
  { id: "treble", label: "TREBLE" },
  { id: "mid", label: "MID" },
  { id: "bass", label: "BASS" },
  { id: "level", label: "LEVEL", step: AMP_KNOB_STEP },
  { id: "ratio", label: "RATIO", step: AMP_KNOB_STEP },
].map((k) => Object.freeze({ step: 0, ...k })));

/** Every switch any amp has. */
export const PREAMP_SWITCHES = Object.freeze([
  { id: "jumper", label: "Jumper" },
  { id: "bright", label: "Bright" },
  { id: "midBoost", label: "Mid Boost" },
  { id: "jazz", label: "Jazz" },
  { id: "pab", label: "PAB" },
].map(Object.freeze));

/** Where a snapshot has its own knobs, on a level. */
const stockAt = (id, level = defaultLevel(id)) => Object.fromEntries(ampControls(id, level).map((c) => [c.id, c.stock]));
const inputs = (label, options) => Object.freeze({ label, options: Object.freeze(options.map(([id, name]) => Object.freeze({ id, label: name }))) });
const GAIN = "Preamp gain", UNPLUGGED = "Not plugged in";

/**
 * What drives the ODS's Master on its OD channel: the Ratio's wiper (Ω), its knob at `dial`.
 * The snapshot's own figure (`odChannel` in snapshots/ods-124.js).
 */
function ratioWiper(dial) {
  const { ratio, ratioFeed } = ODS_PARTS.od, { tube, rPlate, rk, ck } = ODS_OD_STAGE;
  const lower = Math.max(taper(ratio.taper, dial / 10) * ratio.track, 1);
  const above = ratio.track - lower + ratioFeed + plateImpedance({ tube, rPlate, rk, ck, bPlus: bPlusForPlate(ODS_OD_STAGE) });
  return (lower * above) / (lower + above);
}

/**
 * By amp:
 *   input     what the guitar can be plugged into or switched to: { label, options }, none where there is one way in
 *   knobs     the ids it has, `labels` where one has another name on this amp; `switches` likewise
 *   stock     where they are, the stack's knobs aside
 *   front     a state as the front end takes it (front-ends.js): the snapshot's `level`, `settings` and `ampBright`,
 *             the stack's switches, and the one channel that is `plugged`
 *   hints     a line under a control, in a state
 *   idle      knobs that do nothing in a state, greyed out; `hidden` another channel's, out of sight
 *   source    what drives the stage in a state (Ω), where it isn't always the drive's own `source` (drives.js)
 */
const AMPS = Object.freeze({
  "5e3": {
    input: inputs("INPUT", [["bright", "Bright"], ["normal", "Normal"]]),
    knobs: ["brightVolume", "normalVolume", "tone"], switches: ["jumper"],
    stock: () => ({ input: "bright", jumper: false }),
    front: ({ input, jumper }) => ({ normalInput: input === "normal", jumper }),
    hints: ({ input, jumper }) => ({
      input: input === "bright" ? "The Bright channel's Hi jack" : "The Normal channel's Hi jack: darker, without the bright cap",
      brightVolume: input === "bright" || jumper ? GAIN : "Not plugged in, but it loads the Normal channel",
      normalVolume: input === "normal" || jumper ? GAIN : "Not plugged in, but it loads the Bright channel",
      jumper: "A cable from the played channel to the other one: both play",
    }),
  },
  "5f6a": {
    input: inputs("CHANNEL", [["normal", "Normal"], ["bright", "Bright"]]),
    knobs: ["gain", "treble", "mid", "bass"], labels: { gain: "VOLUME" }, switches: [],
    stock: () => ({ input: ampBrightStock("5f6a") ? "bright" : "normal", gain: stockAt("5f6a").gain }),
    front: ({ input, gain }) => ({ ampBright: input === "bright", settings: { gain } }),
    hints: ({ input }) => ({
      input: input === "bright" ? "100 pF across its Volume: more treble, most at low settings" : "No bright cap. The other channel's Volume is at 0 on either", gain: GAIN,
    }),
  },
  ab763: {
    input: inputs("INPUT", [["hi", "Normal Hi"], ["lo", "Normal Lo"], ["vibrato", "Vibrato"]]),
    knobs: ["volume", "treble", "mid", "bass"], switches: ["bright"],
    stock: () => ({ input: defaultLevel("ab763"), bright: PRESETS.ab763.output.brightOn }),
    front: ({ input, bright }) => ({ level: input, bright }),
    hints: ({ input }) => ({
      input: { hi: "The Normal channel's first jack", lo: "The Normal channel's second jack: half the level", vibrato: "One more gain stage. Reverb and tremolo off" }[input],
      volume: GAIN, bright: "120 pF across Volume: more treble, most at low settings",
    }),
  },
  ac30tb: {
    knobs: ["gain", "treble", "bass"], labels: { gain: "VOLUME" }, switches: [],
    stock: () => ({ gain: stockAt("ac30tb").gain }),
    front: ({ gain }) => ({ settings: { gain } }),
    hints: () => ({ gain: GAIN }),
  },
  1959: {
    input: inputs("INPUT", [["both", "Jumpered"], ["normal", "Normal"], ["lead", "Lead"]]),
    knobs: ["normal", "lead", "treble", "mid", "bass"], switches: [],
    stock: () => { const { normal, lead } = stockAt("1959"); return { input: "both", normal, lead }; },
    // The channel left empty has its volume at 0: all it is then is its 470k to ground, at V2A's grid.
    front: ({ input, normal, lead }) => ({
      settings: { normal: input === "lead" ? 0 : normal, lead: input === "normal" ? 0 : lead }, ...(input !== "both" && { plugged: input }),
    }),
    idle: ({ input }) => ({ both: [], normal: ["lead"], lead: ["normal"] }[input]),
    hints: ({ input }) => ({
      input: { both: "Both channels, with a cable between them", normal: "The Normal channel alone: fuller, without bright caps", lead: "The Lead channel alone: brighter, with less bass" }[input],
      normal: input === "lead" ? UNPLUGGED : GAIN, lead: input === "normal" ? UNPLUGGED : GAIN,
    }),
  },
  jcm800: {
    input: inputs("INPUT", [["hi", "Hi"], ["lo", "Lo"]]),
    knobs: ["gain", "treble", "mid", "bass"], switches: ["bright"],
    stock: () => ({ input: "hi", gain: stockAt("jcm800").gain, bright: ampBrightStock("jcm800") }),
    front: ({ input, gain, bright }) => ({ level: input === "lo" ? "lo" : defaultLevel("jcm800"), settings: { gain }, ampBright: bright }),
    hints: ({ input }) => ({ input: input === "lo" ? "Past the first gain stage, into the Gain control" : "Through every gain stage", gain: GAIN, bright: ampBrightTitle("jcm800") }),
  },
  slo100: {
    input: inputs("CHANNEL", [["clean", "Normal Clean"], ["crunch", "Normal Crunch"], ["od", "OD"]]),
    knobs: ["normalGain", "odGain", "treble", "mid", "bass"], switches: ["bright"],
    stock: () => ({ input: defaultLevel("slo100"), normalGain: stockAt("slo100", "clean").gain, odGain: stockAt("slo100", "od").gain, bright: ampBrightStock("slo100") }),
    front: ({ input, normalGain, odGain, bright }) => ({ level: input, settings: { gain: input === "od" ? odGain : normalGain }, ampBright: bright }),
    hidden: ({ input }) => [input === "od" ? "normalGain" : "odGain"],
    hints: ({ input }) => ({
      input: { clean: "The Normal channel, padded ahead of its Gain", crunch: "The Normal channel without Clean's pad", od: "The overdrive channel, with its own Gain" }[input],
      normalGain: GAIN, odGain: GAIN, bright: ampBrightTitle("slo100", input),
    }),
  },
  ods124: {
    input: inputs("CHANNEL", [["clean", "Clean"], ["od", "OD"]]),
    knobs: ["volume", "treble", "mid", "bass", "level", "ratio"], switches: ["bright", "midBoost", "jazz", "pab"],
    stock: () => { const { level, ratio } = stockAt("ods124"); return { input: defaultLevel("ods124"), level, ratio, bright: PRESETS.ods124.output.brightOn, ...PRESETS.ods124.switches }; },
    // The snapshot's Master full up: from its top lug on, the pot is the stage's.
    front: ({ input, level, ratio, bright, midBoost, jazz, pab }) => ({ level: input, settings: { master: 10, level, ratio }, bright, midBoost, jazz, pab }),
    idle: ({ input }) => (input === "od" ? [] : ["level", "ratio"]),
    source: ({ input, ratio }) => (input === "od" ? ratioWiper(ratio) : null),
    hints: ({ input, jazz }) => ({
      input: input === "od" ? "Two more gain stages after the clean channel's" : "The clean channel alone", volume: GAIN,
      level: input === "od" ? "Second OD stage drive" : "OD only", ratio: input === "od" ? "OD output" : "OD only",
      bright: "300 pF across Volume: more treble, most at low settings", midBoost: "A larger treble cap: more mids",
      jazz: jazz ? "The Jazz voicing" : "Off: the Rock voicing", pab: "Preamp boost: takes Bass and Mid out of the signal",
    }),
  },
});

/** Whether an amp has a preamp of its own ahead of the stage. */
export const hasPreamp = (id) => Object.hasOwn(AMPS, id);

/** The knobs of an amp's that are its stack's. */
const stackKnobs = (id) => knobsFor(id).filter((k) => AMPS[id].knobs.includes(k));
const pick = (from, keys) => Object.fromEntries(keys.map((k) => [k, from[k]]));

/** An amp's preamp as it comes: {} for a single-ended one. */
export const stockPreamp = (id) => (hasPreamp(id) ? { ...pick(PRESETS[id].knobs, stackKnobs(id)), ...AMPS[id].stock() } : {});

/** A state over an amp's Tone Stack Lab config: `knobs` the stack's own, the rest as `front` above. */
export const preampFront = (id, state) => ({ ...AMPS[id].front(state), knobs: pick(state, stackKnobs(id)) });

/** What drives the stage in a state (Ω), null where it is the drive's own `source`. */
export const preampSource = (id, state) => (hasPreamp(id) ? AMPS[id].source?.(state) ?? null : null);

/** What the dialog shows of a state, as `createAmpControls` takes it. */
export function preampView(id, state) {
  const { input, knobs, labels = {}, switches, hints, idle, hidden } = AMPS[id];
  return { stock: stockPreamp(id), choice: input, knobs, labels, switches, hints: hints(state), idle: idle?.(state) ?? [], hidden: hidden?.(state) ?? [] };
}

export const samePreamp = (a, b) => Object.keys(a).every((k) => a[k] === b[k]);
