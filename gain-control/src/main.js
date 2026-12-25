/** Gain Control Lab's page: its state (models/sides.js) onto the schematic, plot, amp strip, link and audio. */

import { initSiteShell } from "../../src/components/site-shell.js";
import { PRESETS } from "./models/presets.js";
import { resolveTapers } from "./models/config.js";
import { differences, hasBrightSwitch, sameNetwork } from "./models/parts.js";
import { AMP_IDS, ampLabel } from "./models/amps.js";
import {
  BYPASS, SIDES, comparedSide, copyActive, defaultCab, engage, fullName, loadPreset, matchingAmp, otherOf, pedalKnobs, resetParts, rigDifferences, setAmp, settingsModified, sideLabel, sideSpec, syncGain,
} from "./models/sides.js";
import { decodeLab, encodeLab } from "./ui/url-state.js";
import { FREQS, otherCurveOf, plottedCurve, plateVolts, referenceDb, sweepOf } from "./ui/curves.js";
import { chipLabels, editorFor } from "./ui/part-editor.js";
import { PEDAL_CHIP, createSchematic } from "./ui/schematic.js";
import { createAmpStrip } from "./ui/amp-strip.js";
import { createPedalPanel, pedalEditor } from "./ui/pedal-panel.js";
import { createPushMeter } from "./ui/push-meter.js";
import { createPedalCurve } from "./ui/pedal-curve.js";
import { PEDALS } from "./models/pedals.js";
import { v1ClipVolts } from "./models/v1.js";
import { DEFAULT_CLIP, createLabAudio } from "./audio/lab-audio.js";
import { CABS, CLIPS, TEST_SIGNALS, USER_IR_ID } from "../../src/lab/audio/assets.js";
import { DEFAULT_PICKUP } from "../../src/lab/models/pickups.js";
import { taper } from "../../src/lab/models/tapers.js";
import { createBodePlot } from "../../src/lab/ui/bode-plot.js";
import { createCabSelect } from "../../src/lab/ui/cab-select.js";
import { createChipEditor } from "../../src/lab/ui/chip-editor.js";
import { createToast, segmented, toggleButton } from "../../src/lab/ui/controls.js";
import { createInputSelect } from "../../src/lab/ui/input-select.js";
import { createKnob } from "../../src/lab/ui/knobs.js";
import { createPickupSelect } from "../../src/lab/ui/pickup-select.js";
import { createShareLink } from "../../src/lab/ui/share-link.js";
import { pinTopBar } from "../../src/lab/ui/sticky-bar.js";
import { createTransport } from "../../src/lab/ui/transport.js";

const $ = (id) => document.getElementById(id);

const lab = decodeLab(location.search);
const side = () => lab.sides[lab.active];
const config = () => side().config;
const nameOf = (id) => id.toUpperCase();

const toast = createToast($("toast"));
const writeUrl = createShareLink({ encode: () => encodeLab(lab), button: $("share-btn"), toast });
const plot = createBodePlot({ magCanvas: $("mag-canvas"), phaseCanvas: $("phase-canvas") });
const editor = createChipEditor($("chip-editor"));
const schematic = createSchematic($("schematic-host"), { onChip: openEditor, onPedal: () => switchPedal(!side().pedal.on), label: "Gain control schematic with editable component values" });

// --- Front panel ---------------------------------------------------------------------

const gainKnob = createKnob({
  label: "GAIN", value: config().knobs.gain, getStock: () => PRESETS[config().preset].knobs.gain,
  onInput: (v) => { config().knobs.gain = v; update({ gainOnly: true }); },
});
$("gain-knob-host").replaceWith(gainKnob.element);
const showBright = toggleButton($("bright-btn"), config().brightOn, (on) => { config().brightOn = on; update(); });
const showPedal = toggleButton($("pedal-btn"), side().pedal.on, switchPedal);
/** From its button or the schematic. The amp bypassed, there is no V1 for it to push. */
function switchPedal(on) {
  if (side().amp === BYPASS) return;
  side().pedal.on = on;
  update();
}

// --- Schematic -----------------------------------------------------------------------

function openEditor(id, anchor) {
  if (editor.openId === id) { editor.close(); return; }
  if (id === PEDAL_CHIP && side().amp === BYPASS) return;
  const options = id === PEDAL_CHIP ? pedalEditor(side(), update) : editorFor(config(), id, update);
  editor.open({ id, anchor, getAnchor: () => schematic.chip(id), onClose: () => schematic.setExpanded(id, false), ...options });
  schematic.setExpanded(id, true);
}

const wrap = $("schematic-wrap");
function syncScrollHints() {
  const max = wrap.scrollWidth - wrap.clientWidth;
  $("schematic-shell").dataset.scrollLeft = String(wrap.scrollLeft > 2);
  $("schematic-shell").dataset.scrollRight = String(max > 2 && wrap.scrollLeft < max - 2);
}
wrap.addEventListener("scroll", syncScrollHints, { passive: true });
for (const e of [wrap, $("schematic-host")]) new ResizeObserver(syncScrollHints).observe(e);

$("reset-btn").addEventListener("click", () => {
  resetParts(side());
  update();
  toast("Parts reset to default");
});

// --- Plot ----------------------------------------------------------------------------

let sweepOn = true;
toggleButton($("sweep-btn"), sweepOn, (on) => { sweepOn = on; update(); });
toggleButton($("phase-btn"), false, (on) => plot.setShowPhase(on));

function drawPlot() {
  const o = comparedSide(lab), id = otherOf(lab.active);
  let other = null;
  if (o !== side() && !sameNetwork(config(), o.config)) {
    const tag = sideLabel(id, o);
    other = { ...otherCurveOf(o.config), name: nameOf(id), label: tag.label, tag };
  }
  // One set of reference curves at a time: the other side's, or the sweep.
  $("sweep-btn").disabled = !!other;
  plot.update({ freqs: FREQS, response: plottedCurve(config()), sweep: sweepOn && !other ? sweepOf(config()) : null, name: nameOf(lab.active), other });
}

// --- Audio ---------------------------------------------------------------------------

const push = createPushMeter($("push-meter")), pedalCurve = createPedalCurve($("pedal-curve"));
const transport = createTransport({
  el: {
    play: $("play-btn"), playLabel: $("play-label"), badge: $("audio-badge"), loading: $("lab-loading"),
    inValue: $("in-value"), inMeter: $("in-meter"),
    outBlock: $("out-block"), outKnob: $("out-knob-host"), outValue: $("out-value"), outMeter: $("out-meter"), outAuto: $("out-auto"),
  },
  plot, toast, onState: (state) => { input.refresh(); for (const m of [push, pedalCurve]) m.setPlaying(state === "playing"); }, onDrive: (d) => strip.showDrive(d),
});
const audio = createLabAudio({
  ...transport.hooks,
  onMeter: (m) => { transport.hooks.onMeter(m); push.meter(m); pedalCurve.meter(m); },
  onError: (message) => toast(message),
  onClipReset: (id) => {
    pickup.dismiss();
    input.syncClipSelect(id);
  },
  onCabReset: (id) => {
    cabSelect.reset(id);
    side().cab = id;
    if (!cabSelect.has(USER_IR_ID)) for (const s of Object.values(lab.sides)) if (s.cab === USER_IR_ID) s.cab = id;
    update();
  },
});
transport.attach(audio);

const cabSelect = createCabSelect({
  select: $("cab-select"), fileInput: $("cab-file"), audio, cabs: CABS, toast,
  onPick: (id) => { side().cab = id; update(); },
});
toggleButton($("cab-lock-btn"), lab.cabLock, (on) => { lab.cabLock = on; });

const strip = createAmpStrip({ strip: $("chain-strip"), settingsButton: $("amp-settings-btn"), dialog: $("amp-controls"), side, onChange: update });

const pedalPanel = createPedalPanel({
  row: $("pedal-row"), select: $("pedal-select"), knobHost: $("pedal-knobs"), about: $("pedal-about"), side, onChange: update,
});

const ampSelect = $("amp-select");
for (const id of AMP_IDS) ampSelect.append(new Option(ampLabel(id), id));
ampSelect.append(new Option("Bypass (no amp)", BYPASS));
ampSelect.addEventListener("change", () => { setAmp(side(), ampSelect.value); showSide(); update(); });
toggleButton($("amp-lock-btn"), lab.ampLock, (on) => { lab.ampLock = on; });

// --- Input: the clip, and how hot its pickup plays -------------------------------------

const currentClip = () => lab.clip ?? DEFAULT_CLIP;
const pickup = createPickupSelect({
  block: $("pickup-block"), select: $("pickup-select"), clipSelect: $("clip-select"), editor, audio, clips: CLIPS, currentClip,
  effect: "It sets how hard the clip drives V1, and how a pedal loads the pickup.",
  onPick: () => update(),
});
const input = createInputSelect({
  select: $("clip-select"), fileInput: $("clip-file"), audio, plot, toast, clips: CLIPS, testSignals: TEST_SIGNALS, defaultClip: currentClip(),
  onChoose: (id) => { lab.clip = id === DEFAULT_CLIP ? null : id; pickup.show(); update(); },
  onUpload: (id) => { pickup.ask(id); update(); },
});
audio.setClip(currentClip());

// --- Presets and A/B -------------------------------------------------------------------

const presetSelect = $("preset-select");
for (const id of Object.keys(PRESETS)) presetSelect.append(new Option(fullName(id), id));
presetSelect.addEventListener("change", () => {
  editor.close({ restoreFocus: false });
  loadPreset(side(), presetSelect.value, { ampLock: lab.ampLock, cabLock: lab.cabLock });
  showSide();
  update();
});

const syncAbToggle = segmented($("ab-toggle"), SIDES.map((id) => ({ id, label: nameOf(id) })), (id) => lab.active === id, (id) => {
  if (id === lab.active) return;
  editor.close({ restoreFocus: false });
  engage(lab);
  lab.active = id;
  showSide();
  update();
});
$("ab-copy").addEventListener("click", () => {
  copyActive(lab);
  update();
  toast(`${nameOf(otherOf(lab.active))} is now a copy of ${nameOf(lab.active)}`);
});
toggleButton($("sync-btn"), lab.knobSync, (on) => {
  lab.knobSync = on;
  if (on) {
    engage(lab);
    if (syncGain(lab)) toast(`${nameOf(otherOf(lab.active))}'s Gain now matches ${nameOf(lab.active)}'s`);
  }
  update();
});

/** The controls that keep their own state, onto the side shown. */
function showSide() {
  gainKnob.setValue(config().knobs.gain);
  cabSelect.set(cabSelect.has(side().cab) ? side().cab : defaultCab(side()));
}

// --- Everything else follows the state --------------------------------------------------

function update({ gainOnly = false } = {}) {
  if (lab.knobSync) syncGain(lab);
  const c = config(), o = comparedSide(lab), otherName = nameOf(otherOf(lab.active));
  const differs = differences(c, o.config), rig = rigDifferences(side(), o);
  const { pedal } = side(), idle = side().amp === BYPASS, pedalOn = pedal.on && !idle;
  const pedalTip = idle ? "Bypassed with the amp" : pedal.on ? `Switches the ${PEDALS[pedal.id].label} off` : `Puts the ${PEDALS[pedal.id].label} in front of V1`;

  drawPlot();
  schematic.render({
    layout: { branches: c.branches, peaker: c.peaker, bright: c.bright },
    gain: taper(resolveTapers(c).gain, c.knobs.gain / 10), brightOn: c.brightOn,
    pedal: { on: pedalOn, idle, name: PEDALS[pedal.id].label, tip: pedalTip },
    levelNote: `0 dB is this preset's default V1, unloaded: ${referenceDb(c.preset).toFixed(1)} dB of gain`,
    plateNote: `PLATE (${Math.round(plateVolts(c))}V idle)`,
    ...(!gainOnly && {
      labels: { ...chipLabels(c, differs, otherName), [PEDAL_CHIP]: { text: PEDALS[pedal.id].name, modified: false, differs: rig.has("pedal") && otherName } },
    }),
  });
  gainKnob.setDiffers(differs.has("gain") && otherName);
  writeUrl();
  if (gainOnly) {
    audio.setKnobs(c.knobs);
    return;
  }

  if (editor.openId) editor.reanchor(schematic.chip(editor.openId) ?? $("clip-select"));
  const bright = $("bright-btn");
  showBright(c.brightOn);
  bright.hidden = !hasBrightSwitch(c);
  bright.dataset.differs = String(differs.has("bright"));

  presetSelect.value = c.preset;
  $("preset-source").textContent = PRESETS[c.preset].source;
  $("ab-copy").textContent = `Copy ${nameOf(lab.active)}→${otherName}`;
  syncAbToggle();

  ampSelect.value = side().amp;
  ampSelect.dataset.differs = String(rig.has("amp"));
  const pedalButton = $("pedal-btn");
  showPedal(pedalOn);
  pedalButton.disabled = idle;
  pedalButton.dataset.differs = String(rig.has("pedal"));
  pedalButton.title = pedalTip;
  pedalPanel.render({ other: o, otherName, differs: rig.has("pedal"), pickup: pickup.current });
  const cab = $("cab-select");
  cab.closest(".hw-block").dataset.differs = String(rig.has("cab"));
  if (rig.has("cab")) cab.setAttribute("aria-description", `differs from ${otherName}`);
  else cab.removeAttribute("aria-description");
  strip.render({ differs: rig, otherName, cabOn: side().cab !== "off", modified: settingsModified(side()), matchingAmp: matchingAmp(c.preset) });

  const spec = sideSpec(side(), pickup.current);
  const key = `${spec.snapshot.id}|${currentClip()}`;
  push.render({ clip: v1ClipVolts(spec.snapshot), pedal: pedalOn, key });
  pedalCurve.render({ id: pedal.id, knobs: pedalKnobs(side()), pickup: pickup.current ?? DEFAULT_PICKUP, on: pedalOn, key });
  audio.setStack(spec);
  audio.setStandby(sideSpec(o, pickup.current), o.cab);
}

initSiteShell({ activeSection: "gain-control" });
pinTopBar($("lab-topbar"), document.querySelector(".lab-ab-field"));
showSide();
update();
