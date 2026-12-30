/** Power Amp Lab's bench: a stage's parts solved on each edit, onto the drawing, the plate curves, the readouts and the sound. */

import { initSiteShell } from "../../src/components/site-shell.js";
import { createChipEditor } from "../../src/lab/ui/chip-editor.js";
import { createToast, segmented } from "../../src/lab/ui/controls.js";
import { createPlatePlot, renderPlateLegend } from "../../src/lab/ui/plate-plot.js";
import { StaticStage, Unsettled } from "./dsp/static-stage.js";
import { circuitOf, configFromPreset, delivered } from "./models/circuit.js";
import { createHeat } from "./models/heat.js";
import { driverOf } from "./models/drives.js";
import { idleControls, potAhead, stockControls } from "./models/masters.js";
import { nameOf, resetPart, setPart } from "./models/parts.js";
import { preampSource, stockPreamp } from "./models/preamps.js";
import { PRESETS } from "./models/presets.js";
import { coreNote, ratingLoads, readouts } from "./models/readouts.js";
import { loopFigures } from "./models/stage-spec.js";
import { TUBES } from "./models/tubes.js";
import { createBiasPanel } from "./ui/bias-panel.js";
import { createFrontPanel } from "./ui/front-panel.js";
import { chipLabels, editorFor } from "./ui/part-editor.js";
import { plateView } from "./ui/plate-view.js";
import { createPlayer } from "./ui/player.js";
import { createPreampPanel } from "./ui/preamp-panel.js";
import { createScope } from "./ui/scope.js";
import { electrodesOver, renderLoads, renderReadouts } from "./ui/readout-strip.js";
import { createSchematic } from "./ui/schematic.js";
import { STATES, schematicView } from "./ui/schematic-view.js";
import { createTransformerPanel } from "./ui/transformer-panel.js";

const $ = (id) => document.getElementById(id);

const plot = createPlatePlot($("plate-canvas"));
const scope = createScope({ canvas: $("scope-canvas"), spans: $("scope-spans"), input: $("scope-input"), readings: $("scope-readings") });
const panel = createFrontPanel({ host: $("front-knobs"), wiring: $("master-wiring"), feedback: $("feedback-btn"), feedbackNote: $("feedback-note"), onInput: turn, onFeedback: switchFeedback });
const preampPanel = createPreampPanel({ button: $("amp-settings-btn"), dialog: $("amp-controls"), onInput: dial });
const select = $("preset-select");
const toast = createToast($("toast")), editor = createChipEditor($("chip-editor"));
const player = createPlayer({ toast, editor, onTrace: listen, onInput: (tone) => scope.suit(tone), onTune: (hz) => scope.tune(hz), onEntry: across, onLoad: () => render() });
const schematic = createSchematic($("schematic-host"), { onChip: openEditor, label: "Schematic with editable component values" });

function solve(config) {
  const stage = new StaticStage(circuitOf(config)), read = readouts(stage, delivered(config));
  read.loop = loopFigures(config, stage, player.speaker, controls);
  return { stage, read };
}

let config, stock, stockRead, stockLoads;
/** The front panel's knobs, 0 to 10, and the Master's wiring. */
let controls = null, stockPanel = null;
/** The preamp ahead of the stage: its channel, knobs and switches (models/preamps.js). */
let preamp = null;
/** The stage on the page: { shown, stage, read }. */
let solved = null, turning = 0, dialing = 0;
/** What the drawing's volts are taken at. */
let state = "idle";
/** The tubes' heat as they play, and when the page last showed it (ms). */
const heat = createHeat(), HEAT_EVERY = 300;
let heatShown = 0;

function load(id) {
  editor.close({ restoreFocus: false });
  heat.stop();
  player.useCabOf(id);
  stock = configFromPreset(id);
  stockPanel = stockControls(stock.drive);
  controls = { ...stockPanel };
  panel.show(controls, stockPanel);
  preamp = stockPreamp(id);
  stockRead = solve(stock).read;
  stockLoads = ratingLoads(stockRead, TUBES[stock.tube].ratings);
  config = structuredClone(stock);
  render();
}

/** An edit is kept only if the stage has a steady state with it. @returns whether it was */
function edit(change) {
  const next = structuredClone(config);
  try {
    change(next);
    render(next);
    config = next;
    return true;
  } catch (error) {
    if (!(error instanceof Unsettled)) throw error;
    render();
    toast("These values give no steady operating point, so the last ones are back.", 6000);
    return false;
  }
}

function openEditor(id, anchor) {
  if (editor.openId === id) { editor.close(); return; }
  const now = () => ({ config, read: solved.read, stock, stockRead }), set = (part, value) => edit((c) => setPart(c, part, value)), reset = (parts) => edit((c) => { for (const part of parts) resetPart(c, stock, part); });
  // The output transformer's chip opens all of it, the bias's its idle point too.
  const create = { RAA: createTransformerPanel, BIAS: createBiasPanel }[id], panel = create?.({ now, onSet: set, onReset: reset, onSized: () => editor.reanchor(schematic.chip(id)) });
  editor.open({
    id, anchor, getAnchor: () => schematic.chip(id), onClose: () => { panel?.flush?.(); schematic.setExpanded(id, false); },
    ...(panel ? { title: nameOf(id, config.sides).toUpperCase(), body: panel.element, foot: false } : editorFor(id, now, set, reset)),
  });
  panel?.focus?.();
  schematic.setExpanded(id, true);
}

/** A knob moves no operating point: only the loop's figures and the sound follow, once a frame. */
function turn(id, value) {
  controls = { ...controls, [id]: value };
  panel.mark(controls);
  turning ||= requestAnimationFrame(() => {
    turning = 0;
    const { shown, stage, read } = solved;
    read.loop = loopFigures(shown, stage, player.speaker, controls);
    showFeedback();
    listOut(read);
    drawOut();
    playOut();
    across();
  });
}

/** The feedback in or out. The inverter's or the second triode's rest moves a little with it: an edit, then, not a knob. */
function switchFeedback(on) { edit((c) => { c.drive.feedback.on = on; }); }
function showFeedback() {
  const { shown: { drive }, read } = solved;
  panel.showFeedback({ on: drive.feedback.on, stock: stock.drive.feedback.on, db: read.loop.feedbackDb, idle: idleControls(drive) });
}

/** A control of the preamp's: only the sound follows, once a frame, and the stage where another part of the preamp drives it. */
function dial(id, value) {
  preamp = { ...preamp, [id]: value };
  showPreamp();
  dialing ||= requestAnimationFrame(() => {
    dialing = 0;
    const source = preampSource(config.id, preamp) ?? stock.drive.source;
    if (source === config.drive.source) playOut(); else edit((c) => { c.drive.source = source; });
  });
}

const showPreamp = () => preampPanel.show(solved.shown.id, preamp, player.direct);

/** The stage to the player. Loudness goes by power: the stock stage's full power, in volts on the speaker there is. */
function playOut() {
  const { shown, stage } = solved;
  player.show({ config: shown, controls, preamp, bench: stage, fullV: Math.sqrt(2 * stockRead.fullW * shown.speaker) });
}

/** What the scope is across, at both ends of the power amp. The preamp's controls go with where the signal goes in. */
function across() {
  const { id, speaker, load, drive } = solved.shown;
  showPreamp();
  scope.setLoad({
    amp: id, ohms: speaker, resistive: load === "resistor", direct: player.direct,
    into: drive.preamp ? "at the guitar jack" : `into the ${driverOf(drive) ? "driver" : potAhead(drive, controls) ? "Master" : "power amp"}`,
  });
}

function listOut(read) {
  renderReadouts($("readouts"), read);
  showLoads();
}

/** The drawing, its volts at `state`. */
function drawOut() {
  const { shown, read } = solved;
  $("schem-title").textContent = shown.sides === 1 ? "Whole amp" : "Power stage";
  schematic.render({ ...schematicView(shown, read, controls, state), labels: chipLabels(shown, read, stock) });
  // An editor that stays open goes with its chip, which may have been drawn again, or be gone with its part.
  if (editor.openId && !schematic.chip(editor.openId)) editor.close({ restoreFocus: false });
  if (editor.openId) { editor.reanchor(schematic.chip(editor.openId)); schematic.setExpanded(editor.openId, true); }
  showLoads();
}

/** How hard the tubes are run: calculated, or the plates' heat as they play. */
function showLoads() {
  const { shown, read } = solved, loads = ratingLoads(read, TUBES[shown.tube].ratings, heat.watts);
  renderLoads({ limits: $("tube-limits"), flags: $("rating-flags") }, loads, stockLoads, coreNote(shown, read.idle));
  schematic.load(electrodesOver(loads));
}

/** What the stage does as it plays (dsp/power-worklet.js), null once it stops. */
function listen(trace) {
  const points = trace?.points ?? null;
  plot.trace(points, trace?.rate);
  scope.take(trace?.speaker ?? null, trace?.rate, trace?.fed, trace?.of);
  const was = heat.watts, now = performance.now();
  if (points) heat.take(points, now, solved.read.idle.a.plateW); else heat.stop();
  if (points ? now - heatShown < HEAT_EVERY : was === null) return;
  heatShown = now;
  showLoads();
}

function render(shown = config) {
  const { stage, read } = solve(shown), { ratings } = TUBES[shown.tube];
  solved = { shown, stage, read };
  const view = plateView(stage, read, ratings, player.plays);
  plot.update(view);
  renderPlateLegend($("plate-legend"), view);
  showView();
  showFeedback();
  listOut(read);
  drawOut();
  playOut();
  across();
}

/** What the panel beside the readouts shows. */
const VIEWS = [{ id: "plate", label: "Plate curves" }, { id: "scope", label: "Scope" }];
let view = "plate";
const pickView = segmented($("view-pick"), VIEWS, (id) => id === view, (id) => { view = id; showView(); });
function showView() {
  const { shown, read } = solved;
  pickView();
  for (const { id } of VIEWS) $(`${id}-view`).hidden = id !== view;
  $("view-title").textContent = VIEWS.find(({ id }) => id === view).label;
  $("view-caption").textContent = view === "plate" ? `${shown.tube}, screen at ${Math.round(read.idle.a.screenV)} V` : `Across the ${shown.load === "resistor" ? "resistive load" : "speaker"}`;
}

const showState = segmented($("state-pick"), STATES, (id) => id === state, (id) => { state = id; showState(); drawOut(); });
showState();

const wrap = $("schematic-wrap");
function syncScrollHints() {
  const max = wrap.scrollWidth - wrap.clientWidth;
  $("schematic-shell").dataset.scrollLeft = String(wrap.scrollLeft > 2);
  $("schematic-shell").dataset.scrollRight = String(max > 2 && wrap.scrollLeft < max - 2);
}
wrap.addEventListener("scroll", syncScrollHints, { passive: true });
for (const e of [wrap, $("schematic-host")]) new ResizeObserver(syncScrollHints).observe(e);

for (const { id, name } of Object.values(PRESETS)) select.append(new Option(name, id));
select.value = "jcm800";
select.addEventListener("change", () => load(select.value));
$("reset-btn").addEventListener("click", () => load(select.value));

initSiteShell({ activeSection: "power-amp" });
load(select.value);
