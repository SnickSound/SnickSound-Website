/** Power Amp Lab's bench: a stage's parts solved on each edit, onto the plate curves, the readouts and the sound. */

import { initSiteShell } from "../../src/components/site-shell.js";
import { createChipEditor } from "../../src/lab/ui/chip-editor.js";
import { createToast } from "../../src/lab/ui/controls.js";
import { createPlatePlot, renderPlateLegend } from "../../src/lab/ui/plate-plot.js";
import { StaticStage, Unsettled } from "./dsp/static-stage.js";
import { circuitOf, configFromPreset, delivered } from "./models/circuit.js";
import { stockControls } from "./models/masters.js";
import { PRESETS } from "./models/presets.js";
import { ratingFlags, readouts } from "./models/readouts.js";
import { loopFigures } from "./models/stage-spec.js";
import { TUBES } from "./models/tubes.js";
import { createFrontPanel } from "./ui/front-panel.js";
import { coreNote, createPartsForm } from "./ui/parts-form.js";
import { plateView } from "./ui/plate-view.js";
import { createPlayer } from "./ui/player.js";
import { renderReadouts } from "./ui/readout-strip.js";

const $ = (id) => document.getElementById(id);

const plot = createPlatePlot($("plate-canvas"));
const form = createPartsForm($("parts-form"), edit);
const panel = createFrontPanel({ panel: $("front-panel"), host: $("front-knobs"), wiring: $("master-wiring"), onInput: turn });
const select = $("preset-select");
const player = createPlayer({ toast: createToast($("toast")), editor: createChipEditor($("chip-editor")), onTrace: plot.trace, onLoad: () => render() });

function solve(config) {
  const stage = new StaticStage(circuitOf(config)), read = readouts(stage, delivered(config));
  if (config.drive) read.loop = loopFigures(config, stage, player.speaker, controls);
  return { stage, read };
}

let config, stock, stockRead;
/** The front panel's knobs, 0 to 10, and the Master's wiring; null on a stage without an inverter. */
let controls = null, stockPanel = null;
/** The stage on the page: { shown, stage, read }. */
let solved = null, turning = 0;

function load(id) {
  player.useCabOf(id);
  stock = configFromPreset(id);
  stockPanel = stock.drive && stockControls(stock.drive);
  controls = stockPanel && { ...stockPanel };
  panel.show(controls, stockPanel);
  stockRead = solve(stock).read;
  config = structuredClone(stock);
  render();
}

/** An edit is kept only if the stage has a steady state with it. */
function edit(change) {
  const next = structuredClone(config);
  try {
    change(next);
    render(next);
    config = next;
  } catch (error) {
    if (!(error instanceof Unsettled)) throw error;
    render();
    $("bench-error").textContent = "These values give no steady operating point, so the last ones are back.";
    $("bench-error").hidden = false;
  }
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
    player.show({ config: shown, controls, bench: stage, fullW: read.fullW });
  });
}

function listOut(shown, read) {
  const { ratings } = TUBES[shown.tube];
  renderReadouts({ list: $("readouts"), flags: $("rating-flags") }, read, ratings, ratingFlags(read, ratings), coreNote(shown, read.idle));
}

function render(shown = config) {
  const { stage, read } = solve(shown), { ratings } = TUBES[shown.tube];
  $("bench-error").hidden = true;
  const view = plateView(stage, read, ratings, player.plays(shown));
  plot.update(view);
  renderPlateLegend($("plate-legend"), view);
  $("plate-caption").textContent = `${shown.tube}, screen at ${Math.round(read.idle.a.screenV)} V`;
  form.render(shown, read, stock, stockRead);
  listOut(shown, read);
  solved = { shown, stage, read };
  player.show({ config: shown, controls, bench: stage, fullW: read.fullW });
}

for (const { id, name } of Object.values(PRESETS)) select.append(new Option(name, id));
select.value = "jcm800";
select.addEventListener("change", () => load(select.value));
$("reset-btn").addEventListener("click", () => load(select.value));

initSiteShell({ activeSection: "power-amp" });
load(select.value);
