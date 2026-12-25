/** What each schematic chip shows, and what its editor offers. */

import { PRESETS } from "../models/presets.js";
import { configFromPreset, topologyOf } from "../models/config.js";
import {
  B_PLUS, MODE_CHIPS, inCircuit, isModeModified, isPartModified, modeChipsOf, partName, partOf, partValue, partsOf, removePart, resetPart, samePart, setPart, stockValue,
} from "../models/parts.js";
import { TAPERS } from "../../../src/lab/models/tapers.js";
import { formatCapacitance, formatResistance, parseValue } from "../../../src/lab/models/units.js";

const NONE = "None";
const FORMAT = { R: formatResistance, C: formatCapacitance, pot: formatResistance, V: (v) => `${+v.toFixed(1)}V` };
const EXAMPLES = { R: "47k, 4k7, 220k, 1M", C: "250p, 680p, 22n, 0.033u", pot: "250k, 500k, 1M", V: "250, 300, 359" };

/** Each mode's name on its chip and in its editor, in the order offered. */
const MODES = Object.freeze({
  PK: { title: "PEAKER", labels: { rc: ["R ∥ C", "R ∥ C"], r: ["R ONLY", "Resistor only"], c: ["C ONLY", "Cap only"], off: ["NONE", "None"] } },
  BR: {
    title: "BRIGHT",
    labels: { cap: ["CAP", "Cap"], series: ["CAP + R", "Cap + series R"], parallel: ["CAP ∥ R", "Cap ∥ R"], resistor: ["R ONLY", "Resistor only"], off: ["NONE", "None"] },
  },
});

/** One line on what a part does, under its editor's title. Each holds on every preset's curves over the Gain knob. The amp's own follows (`ampNotes`). */
const NOTES = Object.freeze({
  [B_PLUS]: "Sets V1's idle point, and with it the tube's gain and output impedance.",
  RP: "V1's plate load. Sets its gain and much of its output impedance, and with RK its operating point (the idle plate voltage).",
  CP: "Across the plate resistor, to AC ground. Takes off treble before the coupling cap.",
  RK: "Biases V1. With the bypass cap out, it also lowers the gain.",
  CK: "Bypasses the cathode. A small one lifts the mids and treble over the bass.",
  CC: "Blocks the plate's DC. A smaller one takes off bass.",
  RB: "From the coupling cap to ground, before the peaker.",
  RPK: "In series with the signal. Drops level, and bass more than treble with a cap across it.",
  CPK: "Lets treble past the peaker resistor.",
  RPAR: "From the pot's top to ground. Loads V1 and the peaker: less level, mostly in the bass and mids.",
  CT: "From the pot's top to ground. Takes off treble at every Gain setting.",
  CB: "Lets treble past the upper part of the Gain pot. Strongest at low Gain, gone at 10.",
  RBS: "In series with the bright cap. Limits how much treble it adds.",
  RBP: "Across the upper part of the Gain pot. Raises the level at low Gain, mostly in the bass with a bright cap in place.",
  RSH: "From the wiper to ground. Lowers the level most in the upper half of the Gain knob, which changes the taper.",
  CD: "From the wiper to ground. Takes off treble, most in the upper half of the Gain knob.",
  RG: "In series with V2's grid. Takes off treble with the Miller capacitance, and limits grid current when V2 is driven hard.",
  CM: "V2's input capacitance: its Miller effect and the wiring. Each listening amp sets its own.",
  PK: "In series between the coupling cap and the pot. Often used to cut bass ahead of the gain control.",
  BR: "What connects the pot's top to its wiper. The Bright switch works the cap; a resistor across it stays in.",
});

/** Those of the Mark's tone stack, over its four knobs, where a part is only there or does something else there. */
const STACK_NOTES = Object.freeze({
  CK2: "Across the cathode resistor with Bass Shift on, where it bypasses the bass too: about 6 dB more with stock parts.",
  RK2: "Leaves the Bass Shift cap nearly out of the circuit until the switch shorts it, and keeps it charged so the switch doesn't pop.",
  C1: "Feeds the Treble pot from V1's plate. A bigger one brings in more of the mids with the treble.",
  CTS: "Treble Shift puts it across the treble cap: the same as a bigger one, for more mids and upper mids.",
  RTS: "Keeps the Treble Shift cap charged while the switch is open, so it doesn't pop. Small ones let the cap work with the switch open.",
  R4: "From V1's plate to the bass and mid caps. A bigger one takes off bass and low mids.",
  C2: "Feeds the bass to the Bass pot. A smaller one takes off the lowest bass.",
  C3: "Feeds the mids to the Middle pot. A bigger one takes off bass and low mids.",
  R1: "Its wiper goes from the bass and mids, at 0, to the treble cap, at 10.",
  R2: "A variable resistor: turned up, or a bigger one, it lets more bass through.",
  R3: "A variable resistor under the Bass pot: turned up, or a bigger one, it lifts the whole stack, the mids most.",
  RSV: "Between the Treble pot and Volume 1. A bigger one lowers the level, the treble most.",
  RGP: "Loads the tone stack, and sets how much of it reaches V2.",
  CB: "Lets treble past the upper part of the Volume 1 pot. Strongest at low settings, gone at 10.",
});

/** The peaker cap's with no resistor beside it. */
const CPK_ALONE = "In series with the signal. Takes off bass: the smaller it is, the more.";

const isMode = (id) => Object.hasOwn(MODE_CHIPS, id);
const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(a, b);

/** What a modded preset's part, or its peaker or bright mode, was on the amp it comes from; undefined where it is the same. */
function stockOf(preset, id) {
  const now = configFromPreset(preset), was = configFromPreset(PRESETS[preset].base);
  if (isMode(id)) {
    const key = MODE_CHIPS[id], name = MODES[id].labels[was[key]][1];
    return now[key] === was[key] ? undefined : name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
  }
  const { mode } = partOf(id), on = inCircuit(was, id), still = inCircuit(now, id);
  if (!on) return still ? NONE.toLowerCase() : undefined;
  // A peaker or bright part at the same value: its mode's chip says what changed.
  return samePart(partValue(was, id), partValue(now, id)) && (mode || still) ? undefined : partText(was, id);
}

/** The amp's own lines on a part: its note, and what was stock on a modded one. */
function ampNotes({ preset, defaults }, id) {
  const { base, parts, partNotes } = PRESETS[preset], stock = base && stockOf(preset, id);
  // CM goes with the listening amp: the note is on the amp's own V2.
  const own = id === "CM" && defaults.CM !== parts.CM ? undefined : { ...PRESETS[base]?.partNotes, ...partNotes }[id];
  return [own, stock && `Stock: ${stock}.`];
}
function noteOf(config, id) {
  const own = id === "CPK" && config.peaker === "c" ? CPK_ALONE : topologyOf(config) === "stack" && STACK_NOTES[id] || NOTES[id];
  return [own, ...ampNotes(config, id)].filter(Boolean).join(" ") || undefined;
}

function partText(config, id) {
  if (!inCircuit(config, id)) return NONE.toUpperCase();
  const { kind } = partOf(id), v = partValue(config, id);
  return kind === "pot" ? `${FORMAT.pot(v.value)} ${TAPERS[v.taper].label}` : FORMAT[kind](v);
}

/** The label of every chip a circuit has; one not drawn is ignored. @param {Set<string>} differs  @param {string} otherName */
export function chipLabels(config, differs, otherName) {
  const label = (id, text, modified) => [id, { text, modified, differs: differs.has(id) && otherName }];
  return Object.fromEntries([
    ...partsOf(config).map(({ id }) => label(id, partText(config, id), isPartModified(config, id))),
    ...modeChipsOf(config).map(([id, key]) => label(id, MODES[id].labels[config[key]][0], isModeModified(config, id))),
  ]);
}

function modeEditor(config, id, done) {
  const key = MODE_CHIPS[id], stock = PRESETS[config.preset][key], set = (v) => { config[key] = v; done(); };
  return {
    title: MODES[id].title, subtitle: noteOf(config, id), columns: 2,
    options: Object.entries(MODES[id].labels).map(([value, [, label]]) => ({ value, label, pressed: config[key] === value, stock: stock === value })),
    onPick: set, onReset: () => set(stock), isModified: isModeModified(config, id),
  };
}

/** The chip editor's options for a chip (`open` in src/lab/ui/chip-editor.js). `done`: called after every change. */
export function editorFor(config, id, done) {
  if (isMode(id)) return modeEditor(config, id, done);
  const { kind, values, limits, branch } = partOf(id), name = partName(topologyOf(config), id), fmt = FORMAT[kind], isPot = kind === "pot";
  const num = (v) => (isPot ? v.value : v), stock = num(stockValue(config, id)), current = num(partValue(config, id)), on = inCircuit(config, id);
  const stockIn = !branch || PRESETS[config.preset].branches.includes(branch);
  const offered = [...values, stock, current].sort((a, b) => a - b).filter((v, i, all) => i === 0 || !near(v, all[i - 1]));
  const pick = (v) => { if (v === null) removePart(config, id); else setPart(config, id, v); done(); };
  return {
    title: id === B_PLUS ? name.toUpperCase() : `${id} · ${name.toUpperCase()}`,
    subtitle: noteOf(config, id),
    options: [
      ...(branch ? [{ label: NONE, value: null, pressed: !on, stock: !stockIn }] : []),
      ...offered.map((v) => ({ label: fmt(v), value: v, pressed: on && near(v, current), stock: stockIn && near(v, stock) })),
    ],
    onPick: pick,
    custom: {
      placeholder: fmt(current),
      hint: `Custom value, e.g. ${EXAMPLES[kind]}`,
      onSubmit: (text) => {
        const v = parseValue(kind === "V" ? text.replace(/\s*v\s*$/i, "") : text);
        if (!(v > 0) || !Number.isFinite(v)) return `Not a value. Try ${EXAMPLES[kind]}`;
        if (v < limits.min * (1 - 1e-9) || v > limits.max * (1 + 1e-9)) return `Must be between ${fmt(limits.min)} and ${fmt(limits.max)}`;
        pick(v);
        return null;
      },
    },
    ...(isPot && {
      taper: {
        value: config.parts[id].taper,
        options: Object.values(TAPERS).map((t) => ({ id: t.id, label: t.label, title: t.description })),
        onChange: (t) => { config.parts[id].taper = t; done(); },
      },
    }),
    onReset: () => { resetPart(config, id); done(); },
    getModified: () => isPartModified(config, id),
  };
}
