/**
 * Section 2 visuals for the Bright Cap & Miller Capacitance Bench Note:
 * aligned 4-amp schematic switcher synced to Plot #2, plus the V1 AC plate
 * load chart inside the collapsible note.
 */

import {
  configFromPreset,
  resolveParams,
  topologyOptions,
} from '../../gain-control/src/models/config.js';
import { GainCircuit, POT_END_RESISTANCE } from '../../gain-control/src/models/topologies.js';
import { logFrequencies, analogDirect, toDb } from '../lab/dsp/response.js';

const F_MIN = 50;
const F_MAX = 20000;
const POINT_COUNT = 260;

const COLORS = {
  field: '#0f1d2c',
  border: 'rgba(100,125,148,0.45)',
  gridMajor: 'rgba(100,125,148,0.42)',
  gridMinor: 'rgba(100,125,148,0.16)',
  zero: 'rgba(237,232,220,0.35)',
  label: '#8ea3b7',
  cursor: 'rgba(237,232,220,0.55)',
  tipBg: 'rgba(9,17,26,0.94)',
  tipText: '#ede8dc',
  capOn: '#e68a3e',
  capOff: '#7fb4e0',
  jcm: '#e68a3e',
  slo: '#45d1d8',
};

const FONT = "500 10.5px 'IBM Plex Mono', ui-monospace, monospace";
const PAD = { left: 48, right: 14, top: 14, bottom: 26 };
const FREQ_LABELS = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

const SCHEM_AMPS = Object.freeze({
  jcm800: Object.freeze({
    id: 'jcm800',
    label: 'JCM800 2203',
    summary: 'No grid stopper, 1M pot, unbypassed 10k cold clipper at V1B (CM ≈ 20 pF).',
    plot: Object.freeze({ pot: 1e6, rg: 0, cm: 20e-12 }),
    note: '',
    rp: '100k',
    rk: '2.7k',
    ck: '0.68 µF',
    cc: '22 nF',
    rb: null,
    rpk: '470k',
    cpk: '470 pF',
    rpar: null,
    rgp: '1M',
    rgpSub: '10A',
    cb: '1 nF',
    rbp: null,
    rg: null,
    cm: '≈ 20 pF',
    cmSub: 'cold clipper',
    v2Label: 'V1B (10k)',
  }),
  slo100: Object.freeze({
    id: 'slo100',
    label: 'SLO-100 (OD)',
    summary: 'Steps pot down to 500k, adds 470k stopper ahead of bypassed V2A (CM ≈ 110 pF).',
    plot: Object.freeze({ pot: 500e3, rg: 470e3, cm: 110e-12 }),
    note: '',
    rp: '220k',
    rk: '1.8k',
    ck: '1 µF',
    cc: '20 nF',
    rb: '820k',
    rbSub: 'idle norm.',
    rpk: '470k',
    cpk: '2 nF',
    rpar: null,
    rgp: '500k',
    rgpSub: '10A',
    cb: '1 nF',
    rbp: null,
    rg: '470k',
    cm: '≈ 110 pF',
    cmSub: 'bypassed V2A',
    v2Label: 'V2A (1.8k / 1µ)',
  }),
  peavey5150: Object.freeze({
    id: 'peavey5150',
    label: '5150 (Lead)',
    summary: 'SLO lineage: 1M pot ∥ 1M (500k effective), 470k stopper, and 1M parallel across 1 nF bright cap.',
    plot: Object.freeze({ pot: 500e3, rg: 470e3, cm: 110e-12 }),
    note: 'Plot uses 500k effective pot (1M ∥ 1M). The 5150\'s 1M parallel bright resistor is isolated in Section 3.',
    rp: '220k',
    rk: '1.82k',
    ck: '1 µF',
    cc: '22 nF',
    rb: null,
    rpk: '470k',
    cpk: '2.2 nF',
    rpar: '1M',
    rgp: '1M',
    rgpSub: '500k w/ 1M∥',
    cb: '1 nF',
    rbp: '1M',
    rg: '470k',
    cm: '≈ 110 pF',
    cmSub: 'bypassed V1B',
    v2Label: 'V1B (1.82k / 1µ)',
  }),
  dualrec: Object.freeze({
    id: 'dualrec',
    label: 'Dual Rectifier (Red)',
    summary: 'SLO lineage: drops pot to 250k, keeps 470k stopper, adds 20 pF grid-to-ground (CM ≈ 127 pF). Its 519k ∥ 2.08 nF peaker combines two parallel branches (680k ∥ 2 nF and 2.2M ∥ 82 pF).',
    plot: Object.freeze({ pot: 250e3, rg: 470e3, cm: 127e-12 }),
    note: '',
    rp: '220k',
    rk: '1.8k',
    ck: '1 µF',
    cc: '20 nF',
    rb: '2.2M',
    rpk: '519k',
    cpk: '2.08 nF',
    rpar: null,
    rgp: '250k',
    rgpSub: '10A*',
    cb: '1 nF',
    rbp: null,
    rg: '470k',
    cm: '≈ 127 pF',
    cmSub: 'incl. 20p drawn',
    v2Label: 'V2A (1.8k / 1µ)',
  }),
});

function fmtHz(f) {
  return f >= 1000 ? `${+(f / 1000).toFixed(f >= 10000 ? 1 : 2)}k` : `${Math.round(f)}`;
}

function fmtDb(v) {
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} dB`;
}

function fmtOhms(ohms) {
  if (ohms >= 1e6) return `${(ohms / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
  if (ohms >= 1e3) return `${Math.round(ohms / 1e3)}k`;
  return `${Math.round(ohms)} Ω`;
}

function fmtGain(g) {
  return Number.isInteger(g) ? String(g) : g.toFixed(1);
}

function valueAt(freqs, values, f) {
  if (f <= freqs[0]) return values[0];
  for (let i = 1; i < freqs.length; i++) {
    if (freqs[i] >= f) {
      const t = Math.log(f / freqs[i - 1]) / Math.log(freqs[i] / freqs[i - 1]);
      return values[i - 1] + t * (values[i] - values[i - 1]);
    }
  }
  return values[values.length - 1];
}

function updateSchematic(root, ampId) {
  const amp = SCHEM_AMPS[ampId];
  if (!amp) return;

  for (const btn of root.querySelectorAll('[data-schem-amp]')) {
    const active = btn.dataset.schemAmp === ampId;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  const setText = (sel, val) => {
    const el = root.querySelector(sel);
    if (el) el.textContent = val;
  };
  const setActive = (sel, active) => {
    const el = root.querySelector(sel);
    if (!el) return;
    el.setAttribute('opacity', active ? '1' : '0.2');
    el.dataset.absent = active ? 'false' : 'true';
  };
  const setVis = (sel, vis) => {
    const el = root.querySelector(sel);
    if (el) el.style.display = vis ? '' : 'none';
  };

  setText('[data-val="rp"]', amp.rp);
  setText('[data-val="rk"]', amp.rk);
  setText('[data-val="ck"]', amp.ck);
  setText('[data-val="cc"]', amp.cc);
  setText('[data-val="rb"]', amp.rb ?? '—');
  setText('[data-val="rb-sub"]', amp.rbSub ?? '');
  setText('[data-val="rpk"]', amp.rpk);
  setText('[data-val="cpk"]', amp.cpk);
  setText('[data-val="rpar"]', amp.rpar ?? '—');
  setText('[data-val="rgp"]', amp.rgp);
  setText('[data-val="rgp-sub"]', amp.rgpSub);
  setText('[data-val="cb"]', amp.cb);
  setText('[data-val="rbp"]', amp.rbp ?? '—');
  setText('[data-val="rg"]', amp.rg ?? '0 Ω');
  setText('[data-val="cm"]', amp.cm);
  setText('[data-val="cm-sub"]', amp.cmSub);
  setText('[data-val="v2"]', amp.v2Label);
  setText('[data-schem-summary]', amp.summary);

  setActive('[data-branch="rb"]', Boolean(amp.rb));
  setActive('[data-branch="rpar"]', Boolean(amp.rpar));
  setActive('[data-branch="rbp"]', Boolean(amp.rbp));
  setActive('[data-branch="rg-part"]', Boolean(amp.rg));
  setVis('[data-branch="rg-bypass"]', !amp.rg);

  const highlightStroke = (sel, on, color) => {
    for (const el of root.querySelectorAll(sel)) {
      el.style.stroke = on ? color : '';
    }
  };
  highlightStroke('[data-hl="rpar"]', Boolean(amp.rpar), COLORS.capOn);
  highlightStroke('[data-hl="rbp"]', Boolean(amp.rbp), COLORS.capOn);
  highlightStroke('[data-hl="rg"]', Boolean(amp.rg), COLORS.capOff);
}

function evalSec2Trace(freqs, state, brightOn) {
  const cfg = configFromPreset('jcm800');
  cfg.parts.RK = 1.5e3;
  cfg.branches.cathodeCap = false;
  cfg.peaker = 'off';
  cfg.parts.RGP.value = state.pot;
  cfg.parts.CB = 1e-9;
  cfg.brightOn = brightOn;
  cfg.branches.stopper = state.rg > 0;
  if (state.rg > 0) cfg.parts.RG = state.rg;
  cfg.branches.miller = state.cm > 0;
  if (state.cm > 0) cfg.parts.CM = state.cm;
  cfg.knobs.gain = state.gain;

  const params = resolveParams(cfg);
  const gc = new GainCircuit('gain', topologyOptions(cfg));
  gc.apply(params);
  const rawDb = toDb(analogDirect(gc.circuit, freqs));
  const rawAt1k = valueAt(freqs, rawDb, 1000);
  const ref = state.norm1k ? rawAt1k : 0;
  const db = new Float64Array(rawDb.length);
  for (let i = 0; i < rawDb.length; i++) db[i] = rawDb[i] - ref;
  const rBot = params.gain * params.RGP;
  const rTop = params.RGP - rBot;
  return { db, rawAt1k, rTop, rBot };
}

function matchAmpId(state) {
  for (const amp of Object.values(SCHEM_AMPS)) {
    if (amp.plot.pot === state.pot && amp.plot.rg === state.rg && amp.plot.cm === state.cm) {
      return amp.id;
    }
  }
  return null;
}

function mountSec2Plot(plotRoot, schemRoot) {
  const canvas = plotRoot.querySelector('[data-plot-canvas]');
  const detailEl = plotRoot.querySelector('[data-plot-detail]');
  const normNoteEl = plotRoot.querySelector('[data-norm-note]');
  const ampNoteEl = plotRoot.querySelector('[data-amp-note]');
  const slider = plotRoot.querySelector('[data-gain-slider]');
  const valueEl = plotRoot.querySelector('[data-gain-value]');
  const labLinkEl = plotRoot.querySelector('[data-sec2-lab-link]');
  if (!canvas) return;

  const freqs = logFrequencies(F_MIN, F_MAX, POINT_COUNT);
  const state = {
    ampId: 'slo100',
    pot: 500e3,
    rg: 470e3,
    cm: 110e-12,
    gain: 7,
    norm1k: false,
    showOn: true,
    showOff: true,
    hoverFreq: null,
  };

  let traceOn = null;
  let traceOff = null;

  function buildLabUrl() {
    const potStr = state.pot >= 1e6 ? `${state.pot / 1e6}M` : `${state.pot / 1e3}k`;
    const rgPart = state.rg > 0 ? `&rg=${state.rg / 1e3}k&on=rg` : '';
    const bRgPart = state.rg > 0 ? `&b.rg=${state.rg / 1e3}k&b.on=rg` : '';
    const cmPf = Math.round(state.cm * 1e12);
    const cmPart = state.cm > 0 ? `&cm=${cmPf}p` : '&cm=20p';
    const bCmPart = state.cm > 0 ? `&b.cm=${cmPf}p` : '&b.cm=20p';
    const offList = state.cm > 0 ? 'ck' : 'ck-cm';
    const bOffList = state.cm > 0 ? 'ck' : 'ck-cm';
    return `/gain-control/?v=1&p=jcm800&g=${state.gain}&rk=1.5k&ck=25u&rgp=${potStr}&cb=1n${cmPart}${rgPart}&off=${offList}&pk=off&ms=2&b.p=jcm800&b.g=${state.gain}&b.rk=1.5k&b.ck=25u&b.rgp=${potStr}&b.cb=1n${bCmPart}${bRgPart}&b.off=${bOffList}&b.pk=off&b.bs=0&b.ms=2`;
  }

  function updateControls() {
    for (const btn of plotRoot.querySelectorAll('[data-pot]')) {
      const active = Number(btn.dataset.pot) === state.pot;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of plotRoot.querySelectorAll('[data-rg]')) {
      const active = Number(btn.dataset.rg) === state.rg;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of plotRoot.querySelectorAll('[data-cm]')) {
      const active = Number(btn.dataset.cm) === state.cm;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of plotRoot.querySelectorAll('[data-gain-jump]')) {
      btn.classList.toggle('is-active', Math.abs(Number(btn.dataset.gainJump) - state.gain) < 0.05);
    }
    if (slider) slider.value = String(state.gain);
    if (valueEl) valueEl.textContent = fmtGain(state.gain);

    const normBtn = plotRoot.querySelector('[data-toggle-norm]');
    if (normBtn) {
      normBtn.classList.toggle('is-active', state.norm1k);
      normBtn.setAttribute('aria-pressed', String(state.norm1k));
      normBtn.textContent = `Norm 1 kHz: ${state.norm1k ? 'ON' : 'OFF'}`;
    }
    if (normNoteEl) {
      normNoteEl.hidden = !state.norm1k;
      if (state.norm1k && traceOn && traceOff) {
        const shift = traceOn.rawAt1k - traceOff.rawAt1k;
        normNoteEl.textContent =
          `Normalized at 1 kHz: both traces are pinned to 0 dB at 1 kHz (cap-on is actually ${fmtDb(shift)} vs. off there). ` +
          `That shifts the amber curve downward in the bass, even though the bright cap is not cutting lows.`;
      }
    }

    for (const btn of plotRoot.querySelectorAll('[data-trace-toggle]')) {
      const active = btn.dataset.traceToggle === 'on' ? state.showOn : state.showOff;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-dimmed', !active);
    }

    const syncedAmp = state.ampId ? SCHEM_AMPS[state.ampId] : null;
    if (ampNoteEl) {
      const msg = syncedAmp?.note || '';
      ampNoteEl.textContent = msg;
      ampNoteEl.hidden = !msg;
    }
    for (const scope of [schemRoot, plotRoot]) {
      if (!scope) continue;
      for (const btn of scope.querySelectorAll('[data-schem-amp]')) {
        const active = btn.dataset.schemAmp === state.ampId;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    }
    if (detailEl && traceOn && traceOff) {
      const on10k = valueAt(freqs, traceOn.db, 10000);
      const off10k = valueAt(freqs, traceOff.db, 10000);
      const rgLabel = state.rg > 0 ? `${state.rg / 1e3}k stopper` : 'no stopper';
      const cmLabel = state.cm > 0 ? `C_miller ${Math.round(state.cm * 1e12)} pF` : 'C_miller off';
      detailEl.innerHTML =
        `<strong>${fmtOhms(state.pot)} pot</strong> · ${rgLabel} · ${cmLabel} · Gain ${fmtGain(state.gain)} · ` +
        `10 kHz: <span style="color:${COLORS.capOn}">1 nF on ${fmtDb(on10k)}</span>, ` +
        `<span style="color:${COLORS.capOff}">off ${fmtDb(off10k)}</span> ` +
        `(Δ ${fmtDb(on10k - off10k)})`;
    }
    if (labLinkEl) {
      const url = buildLabUrl();
      labLinkEl.href = url;
      labLinkEl.dataset.abUrl = url;
    }
  }

  function recompute() {
    traceOn = evalSec2Trace(freqs, state, true);
    traceOff = evalSec2Trace(freqs, state, false);
    updateControls();
    draw();
  }

  function draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width));
    const h = Math.max(220, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pw = w - PAD.left - PAD.right;
    const ph = h - PAD.top - PAD.bottom;
    const yMin = state.norm1k ? -20 : -50;
    const yMax = state.norm1k ? 20 : 0;
    const yStep = state.norm1k ? 5 : 10;

    const xOf = (f) => PAD.left + (Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN)) * pw;
    const yOf = (db) => PAD.top + ((yMax - Math.max(yMin, Math.min(yMax, db))) / (yMax - yMin)) * ph;

    ctx.fillStyle = COLORS.field;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.lineWidth = 1;
    for (const dec of [10, 100, 1000, 10000]) {
      for (let m = 1; m < 10; m++) {
        const f = dec * m;
        if (f <= F_MIN || f >= F_MAX) continue;
        const x = Math.round(xOf(f)) + 0.5;
        ctx.strokeStyle = m === 1 || m === 2 || m === 5 ? COLORS.gridMajor : COLORS.gridMinor;
        ctx.beginPath();
        ctx.moveTo(x, PAD.top);
        ctx.lineTo(x, PAD.top + ph);
        ctx.stroke();
      }
    }

    for (let db = yMin; db <= yMax; db += yStep) {
      const y = Math.round(yOf(db)) + 0.5;
      ctx.strokeStyle = db === 0 ? COLORS.zero : COLORS.gridMajor;
      ctx.beginPath();
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(PAD.left + pw, y);
      ctx.stroke();
    }

    ctx.strokeStyle = COLORS.border;
    ctx.strokeRect(PAD.left + 0.5, PAD.top + 0.5, pw, ph);

    ctx.font = FONT;
    ctx.fillStyle = COLORS.label;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let db = yMin; db <= yMax; db += yStep) {
      if (state.norm1k && Math.abs(db) % 10 !== 0 && db !== 0) continue;
      ctx.fillText(db > 0 ? `+${db}` : String(db), PAD.left - 8, yOf(db));
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const f of FREQ_LABELS) {
      if ((f === 200 || f === 2000) && w < 420) continue;
      ctx.fillText(fmtHz(f), xOf(f), PAD.top + ph + 8);
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.left, PAD.top, pw, ph);
    ctx.clip();

    function strokeTrace(db, color, dashed) {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.setLineDash(dashed ? [6, 4] : []);
      for (let i = 0; i < freqs.length; i++) {
        const x = xOf(freqs[i]);
        const y = PAD.top + ((yMax - db[i]) / (yMax - yMin)) * ph;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (state.showOff && traceOff) strokeTrace(traceOff.db, COLORS.capOff, true);
    if (state.showOn && traceOn) strokeTrace(traceOn.db, COLORS.capOn, false);

    if (state.norm1k) {
      const rx = xOf(1000);
      const ry = yOf(0);
      ctx.save();
      ctx.fillStyle = COLORS.tipText;
      ctx.strokeStyle = COLORS.field;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = FONT;
      const tag = '1 kHz pinned (0 dB)';
      const tw = ctx.measureText(tag).width + 10;
      ctx.fillStyle = COLORS.tipBg;
      ctx.strokeStyle = 'rgba(230,138,62,0.55)';
      ctx.lineWidth = 1;
      ctx.fillRect(rx - tw / 2, ry - 26, tw, 17);
      ctx.strokeRect(rx - tw / 2 + 0.5, ry - 25.5, tw, 17);
      ctx.fillStyle = COLORS.capOn;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, rx, ry - 17);
      ctx.restore();
    }

    if (state.hoverFreq !== null && traceOn && traceOff) {
      const f = state.hoverFreq;
      const x = xOf(f);
      const yOnRaw = valueAt(freqs, traceOn.db, f);
      const yOffRaw = valueAt(freqs, traceOff.db, f);
      ctx.strokeStyle = COLORS.cursor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, PAD.top + ph);
      ctx.stroke();

      if (state.showOff) {
        ctx.fillStyle = COLORS.capOff;
        ctx.beginPath();
        ctx.arc(x, yOf(yOffRaw), 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
      if (state.showOn) {
        ctx.fillStyle = COLORS.capOn;
        ctx.beginPath();
        ctx.arc(x, yOf(yOnRaw), 3.8, 0, Math.PI * 2);
        ctx.fill();
      }

      const lines = [`${fmtHz(f)} Hz`];
      if (state.showOn) lines.push(`On:  ${fmtDb(yOnRaw)}`);
      if (state.showOff) lines.push(`Off: ${fmtDb(yOffRaw)}`);
      if (state.showOn && state.showOff) lines.push(`Δ:   ${fmtDb(yOnRaw - yOffRaw)}`);

      ctx.font = FONT;
      const lineH = 15;
      let maxW = 0;
      for (const l of lines) maxW = Math.max(maxW, ctx.measureText(l).width);
      const boxW = maxW + 16;
      const boxH = lines.length * lineH + 10;
      const boxX = x + 12 + boxW > PAD.left + pw ? x - boxW - 12 : x + 12;
      const boxY = PAD.top + 8;

      ctx.fillStyle = COLORS.tipBg;
      ctx.strokeStyle = COLORS.border;
      ctx.lineWidth = 1;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW, boxH);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      lines.forEach((line, idx) => {
        ctx.fillStyle = idx === 0
          ? COLORS.tipText
          : line.startsWith('On:')
            ? COLORS.capOn
            : line.startsWith('Off:')
              ? COLORS.capOff
              : '#c9d6e3';
        ctx.fillText(line, boxX + 8, boxY + 6 + idx * lineH);
      });
    }
    ctx.restore();
  }

  function selectAmp(ampId) {
    const amp = SCHEM_AMPS[ampId];
    if (!amp) return;
    state.ampId = ampId;
    state.pot = amp.plot.pot;
    state.rg = amp.plot.rg;
    state.cm = amp.plot.cm;
    if (schemRoot) updateSchematic(schemRoot, ampId);
    recompute();
  }

  for (const scope of [schemRoot, plotRoot]) {
    if (!scope) continue;
    for (const btn of scope.querySelectorAll('[data-schem-amp]')) {
      btn.addEventListener('click', () => selectAmp(btn.dataset.schemAmp));
    }
  }
  if (schemRoot) updateSchematic(schemRoot, state.ampId);

  for (const btn of plotRoot.querySelectorAll('[data-pot]')) {
    btn.addEventListener('click', () => {
      state.pot = Number(btn.dataset.pot);
      state.ampId = matchAmpId(state);
      if (schemRoot && state.ampId) updateSchematic(schemRoot, state.ampId);
      recompute();
    });
  }
  for (const btn of plotRoot.querySelectorAll('[data-rg]')) {
    btn.addEventListener('click', () => {
      state.rg = Number(btn.dataset.rg);
      state.ampId = matchAmpId(state);
      if (schemRoot && state.ampId) updateSchematic(schemRoot, state.ampId);
      recompute();
    });
  }
  for (const btn of plotRoot.querySelectorAll('[data-cm]')) {
    btn.addEventListener('click', () => {
      state.cm = Number(btn.dataset.cm);
      state.ampId = matchAmpId(state);
      if (schemRoot && state.ampId) updateSchematic(schemRoot, state.ampId);
      recompute();
    });
  }
  if (slider) {
    slider.addEventListener('input', () => {
      state.gain = Number(slider.value);
      recompute();
    });
  }
  for (const btn of plotRoot.querySelectorAll('[data-gain-jump]')) {
    btn.addEventListener('click', () => {
      state.gain = Number(btn.dataset.gainJump);
      recompute();
    });
  }
  const normBtn = plotRoot.querySelector('[data-toggle-norm]');
  if (normBtn) {
    normBtn.addEventListener('click', () => {
      state.norm1k = !state.norm1k;
      recompute();
    });
  }
  for (const btn of plotRoot.querySelectorAll('[data-trace-toggle]')) {
    btn.addEventListener('click', () => {
      const key = btn.dataset.traceToggle;
      if (key === 'on') state.showOn = !state.showOn;
      else state.showOff = !state.showOff;
      if (!state.showOn && !state.showOff) {
        state.showOn = true;
        state.showOff = true;
      }
      updateControls();
      draw();
    });
  }

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const pw = rect.width - PAD.left - PAD.right;
    if (x < PAD.left || x > PAD.left + pw) state.hoverFreq = null;
    else state.hoverFreq = F_MIN * Math.pow(F_MAX / F_MIN, (x - PAD.left) / pw);
    draw();
  });
  canvas.addEventListener('pointerleave', () => {
    state.hoverFreq = null;
    draw();
  });

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => draw()).observe(canvas);
  }
  recompute();
}

const cAdd = ([a, b], [c, d]) => [a + c, b + d];
const cInv = ([a, b]) => { const m = a * a + b * b; return [a / m, -b / m]; };
const cPar = (z1, z2) => cInv(cAdd(cInv(z1), cInv(z2)));
const zR = (r) => [r, 0];
const zC = (c, w) => [0, -1 / (w * c)];

function computePlateLoad(presetId, gain, brightOn, f) {
  const cfg = configFromPreset(presetId);
  cfg.knobs.gain = gain;
  cfg.brightOn = brightOn;
  const p = resolveParams(cfg);
  const w = 2 * Math.PI * f;
  const end = POT_END_RESISTANCE;
  let zW = zR(p.gain * p.RGP + end);
  if (cfg.branches.stopper) {
    const zG = cfg.branches.miller ? zC(p.CM, w) : [1e15, 0];
    zW = cPar(zW, cAdd(zR(p.RG), zG));
  } else if (cfg.branches.miller) {
    zW = cPar(zW, zC(p.CM, w));
  }
  let zTop = zR((1 - p.gain) * p.RGP + end);
  if (brightOn) zTop = cPar(zTop, zC(p.CB, w));
  let zT = cAdd(zTop, zW);
  let zCnode = zT;
  if (cfg.peaker === 'rc') zCnode = cAdd(cPar(zR(p.RPK), zC(p.CPK, w)), zT);
  if (cfg.branches.bleed) zCnode = cPar(zCnode, zR(p.RB));
  const zDown = cAdd(zC(p.CC, w), zCnode);
  const [re, im] = cPar(zR(p.RP), zDown);
  return Math.hypot(re, im) / 1000;
}

function mountPlateLoadPlot(root) {
  const canvas = root.querySelector('[data-plot-canvas]');
  if (!canvas) return;
  const gains = [];
  for (let i = 0; i <= 40; i++) gains.push(i * 0.25);

  const series = [
    { label: 'JCM800 (1 nF on)', color: COLORS.jcm, dash: false, values: gains.map((g) => computePlateLoad('jcm800', g, true, 5000)) },
    { label: 'JCM800 (bright off)', color: COLORS.jcm, dash: true, values: gains.map((g) => computePlateLoad('jcm800', g, false, 5000)) },
    { label: 'SLO-100 (1 nF on)', color: COLORS.slo, dash: false, values: gains.map((g) => computePlateLoad('slo100', g, true, 5000)) },
    { label: 'SLO-100 (bright off)', color: COLORS.slo, dash: true, values: gains.map((g) => computePlateLoad('slo100', g, false, 5000)) },
  ];

  function draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, Math.round(rect.width));
    const h = 230;
    if (w < 20) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = { left: 52, right: 16, top: 14, bottom: 28 };
    const pw = w - pad.left - pad.right;
    const ph = h - pad.top - pad.bottom;
    const yMin = 0;
    const yMax = 150;
    const xOf = (g) => pad.left + (g / 10) * pw;
    const yOf = (k) => pad.top + ((yMax - k) / (yMax - yMin)) * ph;

    ctx.fillStyle = COLORS.field;
    ctx.fillRect(0, 0, w, h);

    ctx.lineWidth = 1;
    for (let g = 0; g <= 10; g += 2) {
      const x = Math.round(xOf(g)) + 0.5;
      ctx.strokeStyle = COLORS.gridMajor;
      ctx.beginPath();
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, pad.top + ph);
      ctx.stroke();
    }
    for (let k = 0; k <= 150; k += 30) {
      const y = Math.round(yOf(k)) + 0.5;
      ctx.strokeStyle = COLORS.gridMajor;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + pw, y);
      ctx.stroke();
    }
    ctx.strokeStyle = COLORS.border;
    ctx.strokeRect(pad.left + 0.5, pad.top + 0.5, pw, ph);

    ctx.font = FONT;
    ctx.fillStyle = COLORS.label;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let k = 0; k <= 150; k += 30) ctx.fillText(`${k}k`, pad.left - 8, yOf(k));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let g = 0; g <= 10; g += 2) ctx.fillText(String(g), xOf(g), pad.top + ph + 8);

    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.left, pad.top, pw, ph);
    ctx.clip();
    for (const s of series) {
      ctx.beginPath();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2.2;
      ctx.setLineDash(s.dash ? [6, 4] : []);
      s.values.forEach((v, i) => {
        const x = xOf(gains[i]);
        const y = yOf(v);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  const details = root.closest('details');
  if (details) details.addEventListener('toggle', () => { if (details.open) draw(); });
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => draw()).observe(canvas);
  }
  draw();
}

export function initBrightCapSection2() {
  const schemRoot = document.querySelector('[data-bright-cap-schematic]');
  const plotRoot = document.querySelector('[data-bright-cap-plot="pot-stopper-miller"]');
  if (plotRoot) mountSec2Plot(plotRoot, schemRoot);
  const plateRoot = document.querySelector('[data-plate-load-plot]');
  if (plateRoot) mountPlateLoadPlot(plateRoot);
}
