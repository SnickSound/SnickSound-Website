/** Tone Stack Lab UI wiring: A/B state in models/ab.js, MNA/state-space plot, schematic, URL sync, and AudioWorklet engine. */

import { initSiteShell } from "../../src/components/site-shell.js";
import { ToneStackCircuit, topologyLabel } from "./models/topologies.js";
import { StateSpaceModel } from "../../src/lab/dsp/statespace.js";
import {
  analogDirect, logFrequencies, toDb, toPhaseDeg,
} from "../../src/lab/dsp/response.js";
import {
  configFromPreset, resolveParams, resolveSourceRS, setSourcePreset, setSourceResistance, resetSource, audioSpec,
  isModified, isWiringModified, isSourceModified,
  isBrightModified, isMillerModified, hasSource, partsFor, knobsFor, topologyOf, topologyOptions, topologyKeyFor,
  familyOf, PARTS, KNOBS, KNOB_PART, PRESETS, SOURCES, MID_WIRINGS, TAPERS,
} from "./models/config.js";
import { MENU_GROUPS, fullName } from "./models/presets.js";
import { SNAPSHOTS, levelOf, levelMakeupDb, blocksOf } from "./models/snapshots.js";
import {
  SIDES, otherOf, engage, comparedSide, copyActive, syncKnobPositions, sameStack, differences, levelOfSide, sideLabel,
  ampBrightOf, setMakeupTrim, loadPreset, setDriveLevel, rigDifferences,
} from "./models/ab.js";
import {
  parseValue, clampValue, formatResistance, formatCapacitance, LIMITS,
} from "../../src/lab/models/units.js";
import { decodeLab, encodeLab, createUrlWriter } from "./ui/url-state.js";
import { switchOfChip, switchChipLabels, switchEditor } from "./ui/stack-switches.js";
import { partNote } from "./ui/part-notes.js";
import { createKnob } from "../../src/lab/ui/knobs.js";
import { knobSubLabels } from "./ui/knob-subs.js";
import { createMakeupTrim } from "../../src/lab/ui/makeup-trim.js";
import { createBodePlot } from "../../src/lab/ui/bode-plot.js";
import { createSchematic } from "./ui/schematic.js";
import { createAmpSettings } from "./ui/amp-settings.js";
import { createChipEditor } from "../../src/lab/ui/chip-editor.js";
import { createLabAudio } from "./audio/lab-audio.js";
import { binLevelsDb } from "../../src/lab/ui/spectrum.js";
import { CABS, DEFAULT_CAB, USER_IR_ID, CLIPS, TEST_SIGNALS, DEFAULT_CLIP } from "../../src/lab/audio/assets.js";
import { createInputSelect } from "../../src/lab/ui/input-select.js";
import { pinTopBar } from "../../src/lab/ui/sticky-bar.js";
import { createLoadingNote } from "../../src/lab/ui/loading-note.js";

const $ = (id) => document.getElementById(id);

const lab = decodeLab(location.search);
const side = () => lab.sides[lab.active];
const otherSide = () => comparedSide(lab);
let config = side().config;
let drive = side().drive;
function setConfig(next) {
  config = next;
  side().config = next;
}
const writeUrl = createUrlWriter();

const FREQS = logFrequencies(20, 20000, 480);
const engines = new Map();
function engineFor(cfg) {
  const key = topologyKeyFor(cfg);
  if (!engines.has(key)) {
    const stack = new ToneStackCircuit(topologyOf(cfg), topologyOptions(cfg));
    engines.set(key, { stack, model: new StateSpaceModel(stack.circuit) });
  }
  return engines.get(key);
}

function partLabel(id) {
  const part = PARTS.find((p) => p.id === id);
  const v = config.parts[id];
  if (part.kind === "pot") return `${formatResistance(v.value)} ${TAPERS[v.taper].label}`;
  return part.kind === "C" ? formatCapacitance(v) : formatResistance(v);
}

const KNOB_LABEL = {
  treble: "TREBLE", mid: "MIDDLE", bass: "BASS", volume: "VOLUME",
  brightVolume: "BRIGHT VOL", normalVolume: "NORMAL VOL", tone: "TONE",
};

const plot = createBodePlot({ magCanvas: $("mag-canvas"), phaseCanvas: $("phase-canvas") });
const editor = createChipEditor($("chip-editor"));
const schematic = createSchematic($("schematic-host"), { onChip: openEditor });

const knobs = {};
for (const k of KNOBS) {
  knobs[k] = createKnob({
    label: KNOB_LABEL[k],
    value: config.knobs[k] ?? 5,
    onInput: (v) => { config.knobs[k] = v; update({ knobsOnly: true }); },
    getStock: () => PRESETS[config.preset].knobs[k] ?? 5,
  });
}
// Every knob, in panel order; update() hides those the preset lacks.
$("knob-bank").append(...KNOBS.map((k) => knobs[k].element));
/** Each knob at its drawing's anchor (a drawing has anchors only for its stack's knobs). */
function positionKnobs() {
  const anchors = schematic.knobAnchors();
  for (const k of KNOBS) {
    if (!anchors[k]) continue;
    knobs[k].element.style.left = `${anchors[k].x.toFixed(3)}%`;
    knobs[k].element.style.top = `${anchors[k].y.toFixed(3)}%`;
  }
}
positionKnobs();

const schematicWrap = $("schematic-wrap");
const schematicShell = $("schematic-shell");
function syncSchematicScroll() {
  const maxScroll = schematicWrap.scrollWidth - schematicWrap.clientWidth;
  schematicShell.dataset.scrollLeft = String(schematicWrap.scrollLeft > 2);
  schematicShell.dataset.scrollRight = String(maxScroll > 2 && schematicWrap.scrollLeft < maxScroll - 2);
}
schematicWrap.addEventListener("scroll", syncSchematicScroll, { passive: true });
new ResizeObserver(syncSchematicScroll).observe(schematicWrap);
new ResizeObserver(syncSchematicScroll).observe($("schematic-host"));

const presetSelect = $("preset-select");
for (const menuGroup of MENU_GROUPS) {
  const group = document.createElement("optgroup");
  group.label = menuGroup.name;
  for (const id of menuGroup.presets) {
    const p = PRESETS[id];
    group.append(new Option(`${fullName(p)} (${p.year})`, id));
  }
  presetSelect.append(group);
}
presetSelect.addEventListener("change", () => {
  editor.close({ restoreFocus: false });
  loadPreset(side(), presetSelect.value, { cabLock: lab.cabLock });
  config = side().config;
  syncKnobs();
  setCabControl(side().cab);   // the cab first, then one spec for the whole side
  update();
});

function segmented(host, items, isOn, onPick) {
  host.replaceChildren();
  const buttons = items.map((it, idx) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.textContent = it.label;
    b.addEventListener("click", () => onPick(it.id));
    b.addEventListener("keydown", (e) => {
      let next = -1;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (idx + 1) % items.length;
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (idx - 1 + items.length) % items.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = items.length - 1;
      if (next < 0) return;
      e.preventDefault();
      onPick(buttons[next].id);
      buttons[next].b.focus();
    });
    host.append(b);
    return { b, id: it.id };
  });
  return () => buttons.forEach(({ b, id }) => {
    const on = isOn(id);
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on ? 0 : -1;
  });
}

function toggleButton(btn, initial, onChange) {
  btn.setAttribute("aria-pressed", String(initial));
  btn.addEventListener("click", () => {
    const next = btn.getAttribute("aria-pressed") !== "true";
    btn.setAttribute("aria-pressed", String(next));
    onChange(next);
  });
}
toggleButton($("phase-btn"), false, (v) => plot.setShowPhase(v));

$("reset-btn").addEventListener("click", () => {
  const stock = configFromPreset(config.preset);
  stock.knobs = { ...config.knobs };
  setConfig(stock);
  update();
  toast("Parts reset to default");
});

$("share-btn").addEventListener("click", async () => {
  const url = `${location.origin}${location.pathname}?${encodeLab(lab)}`;
  try {
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  } catch {
    history.replaceState(null, "", url);
    toast("Copy the link from the address bar");
  }
});

const syncAbToggle = segmented($("ab-toggle"), SIDES.map((id) => ({ id, label: id.toUpperCase() })),
  (id) => lab.active === id, (id) => switchSide(id));
function syncAb() {
  syncAbToggle();
  const from = lab.active.toUpperCase(), to = otherOf(lab.active).toUpperCase();
  $("ab-copy").textContent = `Copy ${from}→${to}`;
  $("ab-copy").title = `Make ${to} a copy of ${from}: preset, knobs, every mod, snapshot and cab`;
}
function switchSide(id) {
  if (id === lab.active) return;
  editor.close({ restoreFocus: false });
  engage(lab);
  lab.active = id;
  config = side().config;
  drive = side().drive;
  syncKnobs();
  setCabControl(side().cab);   // the cab first, then one spec for the whole side
  syncAb();
  update();
}
/** Sync knobs (`lab.knobSync`): locks A/B knob positions together across edits; page-only setting (not in URL). */
toggleButton($("sync-btn"), lab.knobSync, (on) => {
  lab.knobSync = on;
  if (on) {
    engage(lab);
    if (syncKnobPositions(lab)) {
      toast(`${otherOf(lab.active).toUpperCase()}'s knobs now match ${lab.active.toUpperCase()}'s`);
    }
  }
  update();
});
$("ab-copy").addEventListener("click", () => {
  copyActive(lab);
  update();
  toast(`${otherOf(lab.active).toUpperCase()} is now a copy of ${lab.active.toUpperCase()}`);
});

let toastTimer = 0;
function toast(text, duration = 3500) {
  const t = $("toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, duration);
}

let loadingTimer = 0;
// While audio is on, an amp or clip download shows the note; what was playing carries on.
const loadingNote = createLoadingNote($("lab-loading"));
let audioBusy = false;
const syncLoadingNote = () => loadingNote(audio.state === "loading" || (audio.state === "playing" && audioBusy));
const audio = createLabAudio({
  onState: ({ state }) => {
    syncLoadingNote();
    const btn = $("play-btn");
    btn.dataset.state = state;
    clearTimeout(loadingTimer);
    if (state === "loading") {
      // Keep "PLAY" steady during brief loads; only swap if loading takes >200 ms.
      loadingTimer = setTimeout(() => {
        if (audio.state === "loading") $("play-label").textContent = "…";
      }, 200);
    } else {
      $("play-label").textContent = state === "playing" ? "STOP" : "PLAY";
    }
    const badge = $("audio-badge");
    badge.dataset.state = state;
    badge.textContent = { stopped: "AUDIO OFF", loading: "LOADING", playing: "PLAYING" }[state];
    if (state === "playing") startFftLoop(); else plot.setSpectrum(null);
    if (state !== "playing") showDrive({});
    input.refresh();
  },
  onMeter: (m) => {
    if (m.inputPeak !== undefined) meters.in.peak = Math.max(meters.in.peak, m.inputPeak);
    if (m.drive) showDrive(m.drive);
    if (m.peak !== undefined) meters.out.peak = Math.max(meters.out.peak, m.peak);
    if (m.gain !== undefined && m.gain < 0.989) meters.limitUntil = performance.now() + 400;   // > 0.1 dB
    if (m.autoReduced) showAutoReduction(m.level);
    scheduleMeters();
  },
  onError: (message) => toast(message),
  onClipReset: (id) => { input.syncClipSelect(id); },
  onCabReset: (id) => { syncCabSelect(id); },
  onBusy: (busy) => { audioBusy = busy; syncLoadingNote(); },
});

$("play-btn").addEventListener("click", () => {
  if (audio.state === "stopped") audio.play(); else audio.stop();
});

const currentClip = () => lab.clip ?? DEFAULT_CLIP;
const input = createInputSelect({
  select: $("clip-select"), fileInput: $("clip-file"), audio, plot, toast,
  clips: CLIPS, testSignals: TEST_SIGNALS, defaultClip: currentClip(),
  onChoose: (id) => { lab.clip = id === DEFAULT_CLIP ? null : id; writeUrl(lab); },
});
audio.setClip(currentClip());

const UPLOAD_CAB_OPT = "__upload_cab__";
const cabSelect = $("cab-select");
for (const c of CABS) cabSelect.append(new Option(c.label, c.id));
cabSelect.append(new Option("+ Load custom IR…", UPLOAD_CAB_OPT));
const syncCabLed = () => { cabSelect.closest(".hw-block").dataset.on = String(cabSelect.value !== "off"); };
let lastCabId = side().cab;
function setCabControl(id) {
  if (![...cabSelect.options].some((o) => o.value === id)) id = PRESETS[config.preset].cab ?? DEFAULT_CAB;
  lastCabId = id;
  side().cab = id;
  cabSelect.value = id;
  audio.setCab(id);
  syncCabLed();
}
function selectCab(id) {
  setCabControl(id);
  renderChain();
  pushAudioSpec();   // the power stage drives the new cab's speaker
  writeUrl(lab);
}
function syncCabSelect(id) {
  let opt = [...cabSelect.options].find((o) => o.value === USER_IR_ID);
  const label = audio.cabLabel(USER_IR_ID);
  if (label) {
    const text = `IR: ${label}`;
    if (!opt) {
      opt = new Option(text, USER_IR_ID);
      const offOpt = [...cabSelect.options].find((o) => o.value === "off");
      cabSelect.add(opt, offOpt ?? null);
    } else {
      opt.textContent = text;
    }
  } else if (opt) {
    opt.remove();
    for (const s of Object.values(lab.sides)) if (s.cab === USER_IR_ID) s.cab = id;
  }
  lastCabId = id;
  side().cab = id;
  cabSelect.value = id;
  syncCabLed();
  renderChain();
  pushAudioSpec();
  writeUrl(lab);
}
const initialCab = lastCabId;
cabSelect.value = initialCab;
audio.setCab(initialCab);
syncCabLed();
cabSelect.addEventListener("change", () => {
  if (cabSelect.value === UPLOAD_CAB_OPT) {
    cabSelect.value = lastCabId;
    $("cab-file").click();
    return;
  }
  selectCab(cabSelect.value);
});
/** Lock cab (`lab.cabLock`): shared by A and B; page-only setting (not in URL). */
toggleButton($("cab-lock-btn"), lab.cabLock, (on) => { lab.cabLock = on; });
$("cab-file").addEventListener("change", () => {
  const file = $("cab-file").files?.[0];
  $("cab-file").value = "";
  if (!file) return;
  let opt = [...cabSelect.options].find((o) => o.value === USER_IR_ID);
  const text = `IR: ${file.name}`;
  if (!opt) {
    opt = new Option(text, USER_IR_ID);
    const offOpt = [...cabSelect.options].find((o) => o.value === "off");
    cabSelect.add(opt, offOpt ?? null);
  } else {
    opt.textContent = text;
  }
  lastCabId = USER_IR_ID;
  side().cab = USER_IR_ID;
  cabSelect.value = USER_IR_ID;
  syncCabLed();
  renderChain();
  pushAudioSpec();   // a user IR names no speaker: back to the amp's own
  audio.setUserIr(file);
  if (audio.state === "stopped") toast("Press PLAY to hear your IR");
});

// Output Level: dial 0..10 → −48..+12 dB in 6 dB steps per division; 0 = mute.
const OUT_STOCK = 8;   // 0 dB
const levelDb = (v) => (v <= 0 ? -Infinity : -48 + 6 * v);
const dbText = (db) => (Number.isFinite(db) ? `${db > 0 ? "+" : db < 0 ? "−" : ""}${Math.abs(db).toFixed(1)}dB` : "−∞");
const outKnob = createKnob({
  label: "OUTPUT LEVEL",
  value: OUT_STOCK,
  className: "knob-mini",
  format: (v) => dbText(levelDb(v)),
  getStock: () => OUT_STOCK,
  onInput: (v) => {
    const db = levelDb(v);
    userLevelDb = db;
    $("out-auto").hidden = true;
    audio.setLevel(Number.isFinite(db) ? 10 ** (db / 20) : 0);
    $("out-value").textContent = dbText(db);
  },
});
$("out-knob-host").replaceWith(outKnob.element);

// Mirrors worklet auto-reduction to the knob without sending it back (avoids overwriting deeper reductions).
let userLevelDb = levelDb(OUT_STOCK);
let lastAutoToast = 0;
function showAutoReduction(gain) {
  const db = gain > 0 ? 20 * Math.log10(gain) : -Infinity;
  outKnob.setValue(Number.isFinite(db) ? Math.max(0, Math.floor(((db + 48) / 6) * 100) / 100) : 0);
  $("out-value").textContent = dbText(db);
  const warn = $("out-auto");
  warn.textContent = `⚠ AUTO ${dbText(db - userLevelDb)}`;
  warn.hidden = false;
  const now = performance.now();
  if (now - lastAutoToast > 4000) {
    lastAutoToast = now;
    toast(`Output Level lowered automatically to ${dbText(db)}: a peak hit the limiter`);
  }
}
$("out-auto").addEventListener("click", () => {
  toast("Output Level was lowered automatically when a peak hit the limiter. Turn OUT up to raise it again.", 5000);
});

const meters = { in: { peak: 0, shown: -Infinity }, out: { peak: 0, shown: -Infinity }, limitUntil: 0, last: 0, text: 0 };
const METER_FLOOR_DB = -60;
let meterFrame = 0;
function scheduleMeters() {
  if (!meterFrame) meterFrame = requestAnimationFrame(drawMeters);
}
function drawMeters(now) {
  meterFrame = 0;
  const dt = meters.last ? (now - meters.last) / 1000 : 0;
  meters.last = now;
  let active = false;
  for (const [key, fill] of [["in", "in-meter"], ["out", "out-meter"]]) {
    const m = meters[key];
    const db = m.peak > 0 ? 20 * Math.log10(m.peak) : -Infinity;
    m.peak = 0;
    m.shown = Math.max(db, m.shown - 20 * dt);
    if (m.shown < METER_FLOOR_DB) m.shown = -Infinity;
    else active = true;
    const frac = Number.isFinite(m.shown) ? (m.shown - METER_FLOOR_DB) / -METER_FLOOR_DB : 0;
    $(fill).style.height = `${Math.round(Math.min(1, Math.max(0, frac)) * 100)}%`;
  }
  if (now - meters.text > 120) {
    meters.text = now;
    $("in-value").textContent = Number.isFinite(meters.in.shown) ? dbText(meters.in.shown) : "−∞";
  }
  $("out-block").dataset.limiting = String(now < meters.limitUntil);
  if (active || now < meters.limitUntil) scheduleMeters();
  else meters.last = 0;
}

// Output spectrum (~30 fps while playing): post-amp/cab, pre-Output Level, in dBFS.
let fftRunning = false;
let fftBins = null, fftLevels = null;
function startFftLoop() {
  if (fftRunning) return;
  fftRunning = true;
  const tick = () => {
    const an = audio.analyser;
    if (audio.state !== "playing" || !an) { fftRunning = false; plot.setSpectrum(null); return; }
    if (fftBins?.length !== an.frequencyBinCount) {
      fftBins = new Float32Array(an.frequencyBinCount);
      fftLevels = new Float32Array(an.frequencyBinCount);
    }
    an.getFloatFrequencyData(fftBins);
    plot.setSpectrum({ levels: binLevelsDb(fftBins, fftLevels), binHz: audio.sampleRate / an.fftSize });
    setTimeout(() => requestAnimationFrame(tick), 33);
  };
  tick();
}

const FIXED_BLOCKS = new Set(["VOL", "GAIN", "LEVEL", "RATIO", "MASTER"]);
/** The Drive selector's tooltip; only amps with knobs of their own have the dialog it names. */
const driveTitle = (presetId) => `Amp snapshots: each level sets the amp around the stack. ${SNAPSHOTS[presetId].controls ? "Fine-tune it in Detailed amp control. " : ""}The plot shows the stack alone.`;
let chainKey = "";
let syncDrive = () => {};
/** Amp bypass (`lab.bypass`): stack alone without snapshot stages; shared across A/B and stored in URL (`bp=1`). */
toggleButton($("bypass-btn"), lab.bypass, (v) => { lab.bypass = v; renderChain(); pushAudioSpec(); writeUrl(lab); });
let driveLeds = new Map();

/** Makeup trim (per A/B side, in links as `mk`): its block sits between the last stage and the cab. */
const makeup = createMakeupTrim({
  networkName: "tone stack",
  onInput: (db) => {
    setMakeupTrim(side(), db);
    syncMakeup();
    pushAudioSpec();
    writeUrl(lab);
  },
});
function syncMakeup() {
  const id = config.preset, o = otherSide();
  makeup.setValue(side().makeupTrimDb);
  makeup.setDiffers(o !== side() && o.makeupTrimDb !== side().makeupTrimDb && otherOf(lab.active).toUpperCase());
  const calibrated = lab.bypass ? SNAPSHOTS[id].bypassMakeupDb : levelMakeupDb(id, levelOfSide(side()), side().settings);
  makeup.setCalibrated(calibrated, lab.bypass);
}

/** Volume/master knob label: drive-level override (e.g. SLO-100 Normal) or preset default. */
function masterLabel() {
  return levelOf(config.preset, drive[familyOf(config.preset).id]).masterLabel ?? PRESETS[config.preset].output.label;
}

function schematicMasterLabel() {
  return PRESETS[config.preset].output.schematicLabel ?? masterLabel();
}

const ampSettings = createAmpSettings({ button: $("amp-settings-btn"), dialog: $("amp-controls"), side, onChange: () => update() });

/** A/B: the snapshot and cab outlined when the other side's differ. */
function markRig() {
  const differs = rigDifferences(side(), otherSide()), other = otherOf(lab.active).toUpperCase();
  for (const [what, box, control] of [["level", $("drive-toggle"), $("drive-toggle")], ["cab", cabSelect.closest(".hw-block"), cabSelect]]) {
    box.dataset.differs = String(differs.has(what));
    if (differs.has(what)) control.setAttribute("aria-description", `differs from ${other}`);
    else control.removeAttribute("aria-description");
  }
}

function renderChain() {
  ampSettings.render(otherSide(), lab.bypass);
  syncMakeup();
  markRig();
  const fam = familyOf(config.preset);
  const snap = SNAPSHOTS[config.preset];
  const preset = PRESETS[config.preset];
  const out = preset.output;
  const level = levelOf(config.preset, drive[fam.id]);
  const cabOn = cabSelect.value !== "off";
  const stackSub = out.kind === "volume" ? (level.masterLabel ?? out.label) : "";
  const cabLabel = cabOn ? cabSelect.selectedOptions[0].textContent : "Off";
  const key = [fam.id, config.preset, level.id, stackSub, cabOn, cabLabel, lab.bypass].join("|");
  if (key === chainKey) return;
  const familyChanged = chainKey.split("|")[0] !== fam.id;
  chainKey = key;

  if (familyChanged) {
    syncDrive = segmented($("drive-toggle"),
      snap.levels.map((l) => ({ id: l.id, label: l.label })),
      (id) => drive[familyOf(config.preset).id] === id,
      (id) => { setDriveLevel(side(), id); update(); });
  }
  syncDrive();
  $("drive-toggle").title = driveTitle(config.preset);
  for (const b of $("drive-toggle").querySelectorAll("button")) b.disabled = lab.bypass;

  const strip = $("chain-strip");
  strip.replaceChildren();
  strip.dataset.bypassed = String(lab.bypass);
  driveLeds = new Map();
  const block = (kind, label, sub) => {
    const li = document.createElement("li");
    li.className = "chain-block";
    li.dataset.kind = kind;
    const tape = document.createElement("span");
    tape.className = "chain-tape";
    if (kind === "stage") {
      const led = document.createElement("span");
      led.className = "chain-led";
      led.setAttribute("aria-hidden", "true");
      tape.append(led);
      driveLeds.set(label, led);
    }
    tape.append(label);
    li.append(tape);
    if (sub) {
      const s = document.createElement("span");
      s.className = "chain-sub";
      s.textContent = sub;
      li.append(s);
    }
    strip.append(li);
    return li;
  };
  for (const b of blocksOf(config.preset, level.id)) {
    if (b === "STACK") block("stack", "TONE STACK", stackSub);
    else if (FIXED_BLOCKS.has(b)) block("fixed", b, "");
    else block("stage", b, "");
  }
  strip.append(makeup.element);   // the same element each time: its state carries over
  const cab = block("cab", "CAB", "");
  cab.dataset.on = String(cabOn);

  const item = (label, value) => {
    const span = document.createElement("span");
    if (value === undefined) {
      span.textContent = label;
    } else {
      span.append(`${label} `);
      const b = document.createElement("b");
      b.textContent = value;
      span.append(b);
    }
    return span;
  };
  const items = [
    lab.bypass
      ? item("Amp bypassed", "tone stack only")
      : item("Amp snapshot", `${fullName(preset)} · ${level.label}`),
    item("Cab", cabLabel),
  ];
  $("chain-readout").replaceChildren(...items);
}

function showDrive(d) {
  for (const [label, led] of driveLeds) {
    const v = d[label];
    const dB = v > 0 ? 20 * Math.log10(v) : -Infinity;
    led.dataset.level = dB > 6 ? "3" : dB > -3 ? "2" : dB > -12 ? "1" : "0";
  }
}

// ---------------------------------------------------------------------------
// Part editor (opened from schematic chips)
// ---------------------------------------------------------------------------

function openEditor(id, anchor) {
  if (editor.openId === id) { editor.close(); return; }
  const common = {
    id,
    anchor,
    getAnchor: () => schematic.chip(id),
    onClose: () => schematic.setExpanded(id, false),
  };

  if (id === "RS") {
    const currentRS = resolveSourceRS(config);
    editor.open({
      ...common,
      title: "R_SRC · DRIVE",
      subtitle: "What drives the stack: a cathode follower (low impedance), a gain stage's plate, or a custom source impedance. It changes R_src in the stack model only; the amp snapshot's gain stages stay as they are.",
      options: Object.values(SOURCES).map((s) => ({
        label: `${s.short} ${formatResistance(s.RS)}`, value: s.id,
        pressed: config.rs === undefined && config.source === s.id,
        stock: PRESETS[config.preset].rs === undefined && PRESETS[config.preset].source === s.id,
      })),
      onPick: (v) => { setSourcePreset(config, v); update(); },
      custom: {
        placeholder: formatResistance(currentRS),
        hint: "Custom value, e.g. 1k3, 10k, 38k, 470R",
        onSubmit: (text) => {
          const raw = parseValue(text);
          if (!Number.isFinite(raw) || raw <= 0) return "Not a value. Try 1k3, 38k, 10k or 470R";
          const lim = LIMITS.R;
          if (clampValue(raw, "R") !== raw) return `Must be between ${formatResistance(lim.min)} and ${formatResistance(lim.max)}`;
          setSourceResistance(config, raw);
          update();
          return null;
        },
      },
      onReset: () => { resetSource(config); update(); },
      isModified: isSourceModified(config),
    });
  } else if (id === "MW") {
    editor.open({
      ...common,
      title: "MID POT WIRING",
      subtitle: "VR: mid pot as a variable resistor (AB763). POT: C3 on the wiper (5F6-A).",
      options: Object.values(MID_WIRINGS).map((w) => ({
        label: w.short, value: w.id,
        pressed: config.midWiring === w.id, stock: PRESETS[config.preset].midWiring === w.id,
      })),
      onPick: (v) => { config.midWiring = v; update(); },
      onReset: () => { config.midWiring = PRESETS[config.preset].midWiring; update(); },
      isModified: isWiringModified(config),
    });
  } else if (id === "BR") {
    const stockOn = !!PRESETS[config.preset].output.brightOn;
    editor.open({
      ...common,
      title: "BRIGHT SWITCH",
      subtitle: "Connects CB from the volume pot's top lug to its wiper: treble bypasses the pot. Strongest at low volume, gone at 10.",
      options: [false, true].map((on) => ({
        label: on ? "ON" : "OFF", value: on, pressed: config.bright === on, stock: stockOn === on,
      })),
      onPick: (v) => { config.bright = v; update(); },
      onReset: () => { config.bright = stockOn; update(); },
      isModified: isBrightModified(config),
    });
  } else if (id === "ML") {
    const stockOn = !!PRESETS[config.preset].output.millerOn;
    editor.open({
      ...common,
      title: "MILLER CAPACITANCE",
      subtitle: "Effective input capacitance of the next tube stage's grid to ground (Miller effect plus wiring). Acting against the output source impedance, it rolls off the top end.",
      options: [false, true].map((on) => ({
        label: on ? "ON" : "OFF", value: on, pressed: config.miller === on, stock: stockOn === on,
      })),
      onPick: (v) => { config.miller = v; update(); },
      onReset: () => { config.miller = stockOn; update(); },
      isModified: isMillerModified(config),
    });
  } else if (switchOfChip(id)) {
    editor.open({ ...common, ...switchEditor(config, switchOfChip(id), update) });
  } else {
    const part = PARTS.find((p) => p.id === id);
    const isPot = part.kind === "pot";
    const stockRaw = PRESETS[config.preset].parts[id];
    const stock = isPot ? stockRaw.value : stockRaw;
    const current = isPot ? config.parts[id].value : config.parts[id];
    const values = [...new Set([...part.values, stock, current])].sort((a, b) => a - b);
    const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(a, b);
    const fmt = part.kind === "C" ? formatCapacitance : formatResistance;
    const isCap = part.kind === "C";
    const limitKind = isPot ? "POT" : part.kind;
    const set = (v) => {
      if (isPot) config.parts[id].value = v; else config.parts[id] = v;
      update();
    };
    editor.open({
      ...common,
      title: `${id} · ${part.name.toUpperCase()}`,
      subtitle: partNote(config, id),
      options: values.map((v) => ({ label: fmt(v), value: v, pressed: near(v, current), stock: near(v, stock) })),
      onPick: set,
      custom: {
        placeholder: fmt(current),
        hint: isCap ? "Custom value, e.g. 250p, 680p, 22n, 0.033u" : "Custom value, e.g. 47k, 4k7, 250k, 1M",
        onSubmit: (text) => {
          const raw = parseValue(text);
          if (!Number.isFinite(raw) || raw <= 0) {
            return isCap ? "Not a value. Try 250p, 680p, 22n or 0.033u" : "Not a value. Try 47k, 4k7, 250k or 1M";
          }
          const lim = LIMITS[limitKind];
          if (clampValue(raw, limitKind) !== raw) return `Must be between ${fmt(lim.min)} and ${fmt(lim.max)}`;
          set(raw);
          return null;
        },
      },
      taper: isPot ? {
        value: config.parts[id].taper,
        options: Object.values(TAPERS).map((t) => ({ id: t.id, label: t.label, title: t.description })),
        onChange: (t) => { config.parts[id].taper = t; update(); },
      } : undefined,
      onReset: () => {
        if (isPot) config.parts[id] = { ...stockRaw }; else config.parts[id] = stockRaw;
        update();
      },
      getModified: () => isModified(config, id),
    });
  }
  schematic.setExpanded(id, true);
}

function syncKnobs() {
  for (const k of knobsFor(config.preset)) knobs[k].setValue(config.knobs[k]);
}

/** Cached Bode curve for the inactive A/B side, or null when stacks match. */
let otherCache = { key: "", curve: null };
function otherCurve() {
  const id = otherOf(lab.active), o = otherSide();
  if (o === side() || sameStack(config, o.config)) return null;
  const key = JSON.stringify(o.config);
  if (key !== otherCache.key) {
    // Its circuit may be the selected side's (same topology): update() applies
    // the selected side's values after this.
    const { stack } = engineFor(o.config);
    stack.apply(resolveParams(o.config));
    const H = analogDirect(stack.circuit, FREQS);
    otherCache = { key, curve: { db: toDb(H), phase: toPhaseDeg(H) } };
  }
  const tag = sideLabel(id, o);
  return { ...otherCache.curve, name: id.toUpperCase(), label: tag.label, tag };
}

function syncKnobDiffers(diff) {
  const name = otherOf(lab.active).toUpperCase();
  for (const k of KNOBS) knobs[k].setDiffers(diff.knobs.has(k) && name);
}

function update({ knobsOnly = false } = {}) {
  if (lab.knobSync) syncKnobPositions(lab);   // before the other side's curve below
  const params = resolveParams(config);
  const preset = PRESETS[config.preset];
  const out = preset.output;
  const other = otherCurve();   // first: it may share the stack below
  const diff = differences(config, otherSide().config);
  const otherName = otherOf(lab.active).toUpperCase();
  const { stack, model } = engineFor(config);

  // Ghost curve (volume pot at 10) computed first while the shared stack can be overwritten before final params.
  let ghost = null;
  if (out.kind === "volume" && (config.knobs.volume ?? 10) < 10) {
    stack.apply(resolveParams({ ...config, knobs: { ...config.knobs, volume: 10 } }));
    ghost = { db: toDb(analogDirect(stack.circuit, FREQS)), label: `${schematicMasterLabel()} on 10` };
  }

  stack.apply(params);
  if (!model.update()) {
    toast("Circuit is singular with these values");
    return;
  }

  // The plot is the analog circuit, H(jω). The audio runs the stack
  // oversampled (AmpEngine), within 0.3 dB of it up to 18 kHz.
  const H = analogDirect(stack.circuit, FREQS);
  const dDb = toDb(H);
  plot.update({ freqs: FREQS, response: { db: dDb, phase: toPhaseDeg(H) }, ghost, name: lab.active.toUpperCase(), other });

  let labels = null;
  if (!knobsOnly) {
    labels = {
      // No RS chip without a source: the 5E3's is inside its stack.
      ...(hasSource(config) && {
        RS: {
          text: config.rs !== undefined
            ? formatResistance(params.RS)
            : `${SOURCES[config.source].short} ${formatResistance(params.RS)}`,
          modified: isSourceModified(config),
        },
      }),
      BR: { text: config.bright ? "ON" : "OFF", modified: isBrightModified(config) },
      ML: { text: config.miller ? "ON" : "OFF", modified: isMillerModified(config) },
      ...switchChipLabels(config),
    };
    // Only the TMB stack has a mid wiring.
    if (config.midWiring) labels.MW = { text: MID_WIRINGS[config.midWiring].short, modified: isWiringModified(config) };
    for (const p of partsFor(config.preset)) labels[p.id] = { text: partLabel(p.id), modified: isModified(config, p.id) };
    for (const [id, l] of Object.entries(labels)) l.differs = diff.chips.has(id) && otherName;
  }
  schematic.render({
    layout: {
      topology: topologyOf(config),
      midWiring: config.midWiring,
      output: out.kind,
      outputLabel: schematicMasterLabel(),
      bright: !!out.bright,
      parallelLoad: !!out.parallelLoad,
      wiperLoad: out.wiperLoad,
      miller: !!out.miller,
      drive: topologyOptions(config).drive,   // the 5E3's Normal input (absent otherwise)
      jumper: topologyOptions(config).jumper, // the 5E3's jumper (absent otherwise)
    },
    brightOn: config.bright,
    millerOn: config.miller,
    switches: { midBoost: !!config.midBoost, jazz: !!config.jazz, pab: !!config.pab },
    params,
    labels,
  });

  const shown = knobsFor(config.preset);
  const hasVolume = shown.includes("volume");
  for (const [k, text] of Object.entries(knobSubLabels(config.preset, params))) knobs[k].setSub(text);

  syncKnobDiffers(diff);
  writeUrl(lab);
  if (knobsOnly) {
    audio.setKnobs(config.knobs);
    return;
  }

  if (editor.openId) editor.reanchor(schematic.chip(editor.openId));
  positionKnobs();
  syncSchematicScroll();
  for (const k of KNOBS) knobs[k].element.hidden = !shown.includes(k);
  if (hasVolume) knobs.volume.setLabel(schematicMasterLabel());
  for (const k of KNOBS) knobs[k].setModified(isModified(config, KNOB_PART[k]));

  presetSelect.value = config.preset;
  $("schem-title").textContent = `Schematic // ${topologyLabel(topologyOf(config))}`;

  renderChain();
  pushAudioSpec();
}

/** Push active and standby A/B specs to the audio engine. */
function pushAudioSpec() {
  const opts = (s) => ({ bypass: lab.bypass, ampBright: ampBrightOf(s), ampSettings: s.settings, makeupTrimDb: s.makeupTrimDb });
  audio.setStack(audioSpec(config, levelOfSide(side()), side().cab, opts(side())));
  const o = otherSide();
  audio.setStandby(audioSpec(o.config, levelOfSide(o), o.cab, opts(o)), o.cab);
}

initSiteShell({ activeSection: "tone-stack" });
pinTopBar($("lab-topbar"), document.querySelector(".lab-ab-field"));
syncKnobs();
syncAb();
update();
