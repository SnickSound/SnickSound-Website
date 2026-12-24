/** Power Amp Lab's bench: a stage's parts solved on each edit, onto the plate curves and the readouts. */

import { initSiteShell } from "../../src/components/site-shell.js";
import { createPlatePlot, renderPlateLegend } from "../../src/lab/ui/plate-plot.js";
import { StaticStage, Unsettled } from "./dsp/static-stage.js";
import { circuitOf, configFromPreset, delivered } from "./models/circuit.js";
import { PRESETS } from "./models/presets.js";
import { ratingFlags, readouts } from "./models/readouts.js";
import { TUBES } from "./models/tubes.js";
import { coreNote, createPartsForm } from "./ui/parts-form.js";
import { plateView } from "./ui/plate-view.js";
import { renderReadouts } from "./ui/readout-strip.js";

const $ = (id) => document.getElementById(id);

const plot = createPlatePlot($("plate-canvas"));
const form = createPartsForm($("parts-form"), edit);
const select = $("preset-select");

function solve(config) {
  const stage = new StaticStage(circuitOf(config));
  return { stage, read: readouts(stage, delivered(config)) };
}

let config, stock, stockRead;

function load(id) {
  stock = configFromPreset(id);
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

function render(shown = config) {
  const { stage, read } = solve(shown), { ratings } = TUBES[shown.tube];
  $("bench-error").hidden = true;
  const view = plateView(stage, read, ratings);
  plot.update(view);
  renderPlateLegend($("plate-legend"), view);
  $("plate-caption").textContent = `${shown.tube}, screen at ${Math.round(read.idle.a.screenV)} V`;
  form.render(shown, read, stock, stockRead);
  renderReadouts({ list: $("readouts"), flags: $("rating-flags") }, read, ratings, ratingFlags(read, ratings), coreNote(shown, read.idle));
}

for (const { id, name } of Object.values(PRESETS)) select.append(new Option(name, id));
select.value = "jcm800";
select.addEventListener("change", () => load(select.value));
$("reset-btn").addEventListener("click", () => load(select.value));

initSiteShell({ activeSection: "power-amp" });
load(select.value);
