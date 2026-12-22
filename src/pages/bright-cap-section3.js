/**
 * Section 3 interactive Bode plot for the Bright Cap & Miller Capacitance Bench Note.
 * Compares a stock 1 nF bright cap against alternative bright branch wirings
 * (smaller/larger cap, series resistor, parallel resistor, resistor only, none)
 * on the flat 1M test bed.
 */

import {
  configFromPreset,
  resolveParams,
  topologyOptions,
} from '../../gain-control/src/models/config.js';
import { GainCircuit } from '../../gain-control/src/models/topologies.js';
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
  stock: '#7fb4e0',
  alt: '#e68a3e',
};

const FONT = "500 10.5px 'IBM Plex Mono', ui-monospace, monospace";
const PAD = { left: 48, right: 14, top: 14, bottom: 26 };
const FREQ_LABELS = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

const BRANCH_MODES = Object.freeze({
  cap: Object.freeze({
    label: 'Cap size',
    options: Object.freeze([
      Object.freeze({ label: '100 pF', cb: 100e-12, qs: 'cb=100p' }),
      Object.freeze({ label: '250 pF', cb: 250e-12, qs: 'cb=250p' }),
      Object.freeze({ label: '470 pF', cb: 470e-12, qs: 'cb=470p' }),
      Object.freeze({ label: '4.7 nF', cb: 4.7e-9, qs: 'cb=4.7n' }),
    ]),
    defaultIdx: 1,
  }),
  series: Object.freeze({
    label: '1 nF + series R',
    options: Object.freeze([
      Object.freeze({ label: '47k', rbs: 47e3, qs: 'br=series&rbs=47k' }),
      Object.freeze({ label: '100k', rbs: 100e3, qs: 'br=series&rbs=100k' }),
      Object.freeze({ label: '220k', rbs: 220e3, qs: 'br=series&rbs=220k' }),
    ]),
    defaultIdx: 1,
  }),
  parallel: Object.freeze({
    label: '1 nF ∥ parallel R',
    options: Object.freeze([
      Object.freeze({ label: '470k', rbp: 470e3, qs: 'br=parallel&rbp=470k' }),
      Object.freeze({ label: '1M (5150)', rbp: 1e6, qs: 'br=parallel&rbp=1M' }),
      Object.freeze({ label: '2.2M', rbp: 2.2e6, qs: 'br=parallel&rbp=2.2M' }),
    ]),
    defaultIdx: 1,
  }),
  resistor: Object.freeze({
    label: 'Resistor only',
    options: Object.freeze([
      Object.freeze({ label: '1M', rbp: 1e6, qs: 'br=resistor&rbp=1M' }),
    ]),
    defaultIdx: 0,
  }),
  off: Object.freeze({
    label: 'None (clipped)',
    options: Object.freeze([]),
    defaultIdx: 0,
  }),
});

function fmtHz(f) {
  return f >= 1000 ? `${+(f / 1000).toFixed(f >= 10000 ? 1 : 2)}k` : `${Math.round(f)}`;
}

function fmtDb(v) {
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} dB`;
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

function altLabel(mode, optIdx) {
  const def = BRANCH_MODES[mode];
  const opt = def.options[optIdx];
  if (mode === 'cap') return `Cap: ${opt.label}`;
  if (mode === 'series') return `1 nF + ${opt.label}`;
  if (mode === 'parallel') return `1 nF ∥ ${opt.label}`;
  if (mode === 'resistor') return `${opt.label} resistor only`;
  return 'None (clipped)';
}

function evalTrace(freqs, gain, mode, optIdx, cmValue, norm1k) {
  const cfg = configFromPreset('jcm800');
  cfg.parts.RK = 1.5e3;
  cfg.branches.cathodeCap = false;
  cfg.peaker = 'off';
  cfg.branches.miller = cmValue > 0;
  if (cmValue > 0) cfg.parts.CM = cmValue;
  cfg.knobs.gain = gain;
  cfg.parts.CB = 1e-9;

  if (mode === 'stock') {
    cfg.bright = 'cap';
    cfg.brightOn = true;
  } else if (mode === 'off') {
    cfg.bright = 'off';
    cfg.brightOn = false;
  } else {
    const opt = BRANCH_MODES[mode].options[optIdx];
    cfg.bright = mode;
    cfg.brightOn = true;
    if (opt.cb) cfg.parts.CB = opt.cb;
    if (opt.rbs) cfg.parts.RBS = opt.rbs;
    if (opt.rbp) cfg.parts.RBP = opt.rbp;
  }

  const gc = new GainCircuit('gain', topologyOptions(cfg));
  gc.apply(resolveParams(cfg));
  const rawDb = toDb(analogDirect(gc.circuit, freqs));
  const rawAt1k = valueAt(freqs, rawDb, 1000);
  const ref = norm1k ? rawAt1k : 0;
  const db = new Float64Array(rawDb.length);
  for (let i = 0; i < rawDb.length; i++) db[i] = rawDb[i] - ref;
  return { db, rawAt1k };
}

function mountSec3Plot(root) {
  const canvas = root.querySelector('[data-plot-canvas]');
  const detailEl = root.querySelector('[data-plot-detail]');
  const normNoteEl = root.querySelector('[data-norm-note]');
  const slider = root.querySelector('[data-gain-slider]');
  const valueEl = root.querySelector('[data-gain-value]');
  const valRow = root.querySelector('[data-branch-values]');
  const altLegendLabel = root.querySelector('[data-alt-legend-label]');
  const labLinkEl = root.querySelector('[data-sec3-lab-link]');
  const normBtn = root.querySelector('[data-toggle-norm]');
  if (!canvas) return;

  const freqs = logFrequencies(F_MIN, F_MAX, POINT_COUNT);
  const state = {
    mode: 'parallel',
    optIdx: 1,
    gain: 2,
    cm: 100e-12,
    norm1k: false,
    showStock: true,
    showAlt: true,
    hoverFreq: null,
  };

  let traceStock = null;
  let traceAlt = null;

  function buildLabUrl() {
    const cmOff = state.cm > 0 ? 'ck' : 'ck-cm';
    const cmPf = state.cm > 0 ? Math.round(state.cm * 1e12) : 20;
    const base = `p=jcm800&g=${state.gain}&rk=1.5k&ck=25u&cm=${cmPf}p&pk=off&ms=2`;
    let bBranch = '&b.bs=0';
    if (state.mode !== 'off') {
      const opt = BRANCH_MODES[state.mode].options[state.optIdx];
      bBranch = `&b.${opt.qs}`;
    }
    return `/gain-control/?v=1&${base}&off=${cmOff}&b.${base}&b.off=${cmOff}${bBranch}`;
  }

  function renderValueButtons() {
    if (!valRow) return;
    const opts = BRANCH_MODES[state.mode].options;
    valRow.innerHTML = '';
    if (opts.length <= 1) {
      valRow.hidden = true;
      return;
    }
    valRow.hidden = false;
    const lbl = document.createElement('span');
    lbl.className = 'plot-slider-label';
    lbl.textContent = 'Value';
    valRow.appendChild(lbl);
    opts.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `plot-jump-btn${idx === state.optIdx ? ' is-active' : ''}`;
      btn.setAttribute('aria-pressed', String(idx === state.optIdx));
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        state.optIdx = idx;
        renderValueButtons();
        recompute();
      });
      valRow.appendChild(btn);
    });
  }

  function updateUi() {
    for (const btn of root.querySelectorAll('[data-branch-mode]')) {
      const active = btn.dataset.branchMode === state.mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (slider) slider.value = String(state.gain);
    if (valueEl) valueEl.textContent = fmtGain(state.gain);
    for (const btn of root.querySelectorAll('[data-gain-jump]')) {
      btn.classList.toggle('is-active', Math.abs(Number(btn.dataset.gainJump) - state.gain) < 0.05);
    }
    for (const btn of root.querySelectorAll('[data-cm]')) {
      const active = Number(btn.dataset.cm) === state.cm;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (normBtn) {
      normBtn.classList.toggle('is-active', state.norm1k);
      normBtn.setAttribute('aria-pressed', String(state.norm1k));
      normBtn.textContent = `Norm 1 kHz: ${state.norm1k ? 'ON' : 'OFF'}`;
    }
    const label = altLabel(state.mode, state.optIdx);
    if (altLegendLabel) altLegendLabel.textContent = label;
    for (const btn of root.querySelectorAll('[data-trace-toggle]')) {
      const active = btn.dataset.traceToggle === 'stock' ? state.showStock : state.showAlt;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-dimmed', !active);
    }
    if (normNoteEl) {
      normNoteEl.hidden = !state.norm1k;
      if (state.norm1k && traceStock && traceAlt) {
        const shift = traceStock.rawAt1k - traceAlt.rawAt1k;
        normNoteEl.textContent =
          `Normalized at 1 kHz: both traces are pinned to 0 dB at 1 kHz (stock 1 nF is actually ${fmtDb(shift)} vs. ${label} there). ` +
          'Toggle Norm 1 kHz off to compare real levels.';
      }
    }
    if (detailEl && traceStock && traceAlt) {
      const s100 = valueAt(freqs, traceStock.db, 100);
      const a100 = valueAt(freqs, traceAlt.db, 100);
      const s10k = valueAt(freqs, traceStock.db, 10000);
      const a10k = valueAt(freqs, traceAlt.db, 10000);
      detailEl.innerHTML =
        `<strong>Gain ${fmtGain(state.gain)}</strong> · 100 Hz: <span style="color:${COLORS.stock}">1 nF ${fmtDb(s100)}</span> vs <span style="color:${COLORS.alt}">${label} ${fmtDb(a100)}</span> · ` +
        `10 kHz: <span style="color:${COLORS.stock}">${fmtDb(s10k)}</span> vs <span style="color:${COLORS.alt}">${fmtDb(a10k)}</span>`;
    }
    if (labLinkEl) {
      const url = buildLabUrl();
      labLinkEl.href = url;
      labLinkEl.dataset.abUrl = url;
    }
  }

  function recompute() {
    traceStock = evalTrace(freqs, state.gain, 'stock', 0, state.cm, state.norm1k);
    traceAlt = evalTrace(freqs, state.gain, state.mode, state.optIdx, state.cm, state.norm1k);
    updateUi();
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

    if (state.showStock && traceStock) strokeTrace(traceStock.db, COLORS.stock, true);
    if (state.showAlt && traceAlt) strokeTrace(traceAlt.db, COLORS.alt, false);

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
      ctx.fillStyle = COLORS.alt;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, rx, ry - 17);
      ctx.restore();
    }

    if (state.hoverFreq !== null && traceStock && traceAlt) {
      const f = state.hoverFreq;
      const x = xOf(f);
      const yS = valueAt(freqs, traceStock.db, f);
      const yA = valueAt(freqs, traceAlt.db, f);
      ctx.strokeStyle = COLORS.cursor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, PAD.top + ph);
      ctx.stroke();

      if (state.showStock) {
        ctx.fillStyle = COLORS.stock;
        ctx.beginPath();
        ctx.arc(x, yOf(yS), 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
      if (state.showAlt) {
        ctx.fillStyle = COLORS.alt;
        ctx.beginPath();
        ctx.arc(x, yOf(yA), 3.8, 0, Math.PI * 2);
        ctx.fill();
      }

      const lines = [`${fmtHz(f)} Hz`];
      if (state.showStock) lines.push(`1 nF: ${fmtDb(yS)}`);
      if (state.showAlt) lines.push(`Alt:  ${fmtDb(yA)}`);
      if (state.showStock && state.showAlt) lines.push(`Δ:    ${fmtDb(yA - yS)}`);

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
          : line.startsWith('1 nF:')
            ? COLORS.stock
            : line.startsWith('Alt:')
              ? COLORS.alt
              : '#c9d6e3';
        ctx.fillText(line, boxX + 8, boxY + 6 + idx * lineH);
      });
    }
    ctx.restore();
  }

  for (const btn of root.querySelectorAll('[data-branch-mode]')) {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.branchMode;
      state.optIdx = BRANCH_MODES[state.mode].defaultIdx;
      renderValueButtons();
      recompute();
    });
  }
  if (slider) {
    slider.addEventListener('input', () => {
      state.gain = Number(slider.value);
      recompute();
    });
  }
  for (const btn of root.querySelectorAll('[data-gain-jump]')) {
    btn.addEventListener('click', () => {
      state.gain = Number(btn.dataset.gainJump);
      recompute();
    });
  }
  for (const btn of root.querySelectorAll('[data-cm]')) {
    btn.addEventListener('click', () => {
      state.cm = Number(btn.dataset.cm);
      recompute();
    });
  }
  if (normBtn) {
    normBtn.addEventListener('click', () => {
      state.norm1k = !state.norm1k;
      recompute();
    });
  }
  for (const btn of root.querySelectorAll('[data-trace-toggle]')) {
    btn.addEventListener('click', () => {
      const key = btn.dataset.traceToggle;
      if (key === 'stock') state.showStock = !state.showStock;
      else state.showAlt = !state.showAlt;
      if (!state.showStock && !state.showAlt) {
        state.showStock = true;
        state.showAlt = true;
      }
      updateUi();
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
  renderValueButtons();
  recompute();
}

export function initBrightCapSection3() {
  const root = document.querySelector('[data-bright-cap-plot="bright-wirings"]');
  if (root) mountSec3Plot(root);
}
