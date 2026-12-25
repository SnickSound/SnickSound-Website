/** Power Amp Lab's bench: a stage's parts solved on each edit, onto the drawing, the plate curves, the readouts and the sound. */

import { initSiteShell } from "../../src/components/site-shell.js";
import { createChipEditor } from "../../src/lab/ui/chip-editor.js";
import { createToast, segmented } from "../../src/lab/ui/controls.js";
import { createPlatePlot, renderPlateLegend } from "../../src/lab/ui/plate-plot.js";
import { StaticStage, Unsettled } from "./dsp/static-stage.js";
import { circuitOf, configFromPreset, delivered } from "./models/circuit.js";
import { createHeat } from "./models/heat.js";
import { stockControls } from "./models/masters.js";
import { resetPart, setPart } from "./models/parts.js";
import { PRESETS } from "./models/presets.js";
import { ratingLoads, readouts } from "./models/readouts.js";
import { loopFigures } from "./models/stage-spec.js";
import { TUBES } from "./models/tubes.js";
import { createFrontPanel } from "./ui/front-panel.js";
import { chipLabels, editorFor } from "./ui/part-editor.js";
import { coreNote, createPartsForm } from "./ui/parts-form.js";
import { plateView } from "./ui/plate-view.js";
import { createPlayer } from "./ui/player.js";
import { electrodesOver, renderLoads, renderReadouts } from "./ui/readout-strip.js";
import { DRAWN, createSchematic } from "./ui/schematic.js";
import { STATES, schematicView } from "./ui/schematic-view.js";

const $ = (id) => document.getElementById(id);

const plot = createPlatePlot($("plate-canvas"));
const form = createPartsForm($("parts-form"), edit);
const panel = createFrontPanel({ panel: $("front-panel"), host: $("front-knobs"), wiring: $("master-wiring"), onInput: turn });
const select = $("preset-select");
const toast = createToast($("toast")), editor = createChipEditor($("chip-editor"));
const player = createPlayer({ toast, editor, onTrace: listen, onLoad: () => render() });
const schematic = createSchematic($("schematic-host"), { onChip: openEditor, label: "Power stage schematic with editable component values" });

function solve(config) {
  const stage = new StaticStage(circuitOf(config)), read = readouts(stage, delivered(config));
  if (config.drive) read.loop = loopFigures(config, stage, player.speaker, controls);
  return { stage, read };
}

let config, stock, stockRead, stockLoads, stockFullV;
/** The front panel's knobs, 0 to 10, and the Master's wiring; null on a stage without an inverter. */
let controls = null, stockPanel = null;
/** The stage on the page: { shown, stage, read }. */
let solved = null, turning = 0;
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
  stockPanel = stock.drive && stockControls(stock.drive);
  controls = stockPanel && { ...stockPanel };
  panel.show(controls, stockPanel);
  stockRead = solve(stock).read;
  stockFullV = Math.sqrt(2 * stockRead.fullW * stock.speaker);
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
  editor.open({
    id, anchor, getAnchor: () => schematic.chip(id), onClose: () => schematic.setExpanded(id, false),
    ...editorFor(id, { config, read: solved.read, stock, stockRead }, (value) => edit((c) => setPart(c, id, value)), () => edit((c) => resetPart(c, stock, id))),
  });
  schematic.setExpanded(id, true);
}

/** A knob moves no operating point: only the loop's figures and the sound follow, once a frame. */
function turn(id, value) {
  controls = { ...controls, [id]: value };
  panel.mark(controls);
  turning ||= requestAnimationFrame(() => {
    turning = 0;
    if (!controls) return;
    const { shown, stage, read } = solved;
    read.loop = loopFigures(shown, stage, player.speaker, controls);
    listOut(shown, read);
    drawOut();
    player.show({ config: shown, controls, bench: stage, fullV: stockFullV });
  });
}

const drawn = (shown) => DRAWN.includes(shown.id);

function listOut(shown, read) {
  renderReadouts({ output: $("readouts"), operating: $("operating-point") }, read, drawn(shown));
  showLoads();
}

/** The drawing, its volts at `state`. */
function drawOut() {
  const { shown, read } = solved, on = drawn(shown);
  $("bench-grid").dataset.drawn = String(on);
  $("schematic-panel").hidden = !on;
  $("parts-panel").hidden = on;   // the drawing's chips do it
  if (!on) return;
  schematic.render({ ...schematicView(shown, read, controls, state), labels: chipLabels(shown, read, stock) });
  showLoads();
}

/** How hard the tubes are run: calculated, or the plates' heat as they play. */
function showLoads() {
  const { shown, read } = solved, loads = ratingLoads(read, TUBES[shown.tube].ratings, heat.watts);
  renderLoads({ limits: $("tube-limits"), flags: $("rating-flags") }, loads, stockLoads, coreNote(shown, read.idle));
  if (drawn(shown)) schematic.load(electrodesOver(loads));
}

/** The live trace, null once it stops. */
function listen(points) {
  plot.trace(points);
  const was = heat.watts, now = performance.now();
  if (points) heat.take(points, now, solved.read.idle.a.plateW); else heat.stop();
  if (points ? now - heatShown < HEAT_EVERY : was === null) return;
  heatShown = now;
  showLoads();
}

function render(shown = config) {
  const { stage, read } = solve(shown), { ratings } = TUBES[shown.tube];
  solved = { shown, stage, read };
  const view = plateView(stage, read, ratings, player.plays(shown));
  plot.update(view);
  renderPlateLegend($("plate-legend"), view);
  $("plate-caption").textContent = `${shown.tube}, screen at ${Math.round(read.idle.a.screenV)} V`;
  form.render(shown, read, stock, stockRead);
  listOut(shown, read);
  drawOut();
  player.show({ config: shown, controls, bench: stage, fullV: stockFullV });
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
