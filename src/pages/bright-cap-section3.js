/**
 * Section 3 interactive Bode plot for the Bright Cap & Miller Capacitance Bench Note.
 * Compares bright branch wirings against a fixed stock 1 nF bright cap on the
 * flat 1M test bed while keeping chosen cap and resistor values consistent across modes.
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
  none: '#8ea3b7',
  alt: '#e68a3e',
};

const FONT = "500 10.5px 'IBM Plex Mono', ui-monospace, monospace";
const PAD = { left: 48, right: 14, top: 14, bottom: 26 };
const FREQ_LABELS = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

const CAP_OPTIONS = Object.freeze([
  Object.freeze({ label: '100 pF', value: 100e-12, qs: '100p' }),
  Object.freeze({ label: '250 pF', value: 250e-12, qs: '250p' }),
  Object.freeze({ label: '470 pF', value: 470e-12, qs: '470p' }),
  Object.freeze({ label: '1 nF', value: 1e-9, qs: '1n' }),
  Object.freeze({ label: '4.7 nF', value: 4.7e-9, qs: '4.7n' }),
]);

const SERIES_R_OPTIONS = Object.freeze([
  Object.freeze({ label: '47k', value: 47e3, qs: '47k' }),
  Object.freeze({ label: '100k', value: 100e3, qs: '100k' }),
  Object.freeze({ label: '220k', value: 220e3, qs: '220k' }),
]);

const PARALLEL_R_OPTIONS = Object.freeze([
  Object.freeze({ label: '470k', value: 470e3, qs: '470k' }),
  Object.freeze({ label: '1M', value: 1e6, qs: '1M' }),
  Object.freeze({ label: '2.2M', value: 2.2e6, qs: '2.2M' }),
]);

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

function altLabel(state) {
  const cap = CAP_OPTIONS[state.capIdx].label;
  if (state.mode === 'cap') return `${cap} only`;
  if (state.mode === 'series') return `${cap} + ${SERIES_R_OPTIONS[state.rbsIdx].label}`;
  if (state.mode === 'parallel') return `${cap} ∥ ${PARALLEL_R_OPTIONS[state.rbpIdx].label}`;
  if (state.mode === 'resistor') return `${PARALLEL_R_OPTIONS[state.rbpIdx].label} resistor only`;
  return 'None (clipped)';
}

function evalTrace(freqs, state, override) {
  const cfg = configFromPreset('jcm800');
  cfg.parts.RK = 1.5e3;
  cfg.branches.cathodeCap = false;
  cfg.peaker = 'off';
  cfg.branches.miller = state.cm > 0;
  if (state.cm > 0) cfg.parts.CM = state.cm;
  cfg.knobs.gain = state.gain;

  if (override === 'stock') {
    cfg.bright = 'cap';
    cfg.brightOn = true;
    cfg.parts.CB = 1e-9;
  } else if (override === 'none' || state.mode === 'off') {
    cfg.bright = 'off';
    cfg.brightOn = false;
  } else {
    cfg.bright = state.mode;
    cfg.brightOn = true;
    cfg.parts.CB = CAP_OPTIONS[state.capIdx].value;
    cfg.parts.RBS = SERIES_R_OPTIONS[state.rbsIdx].value;
    cfg.parts.RBP = PARALLEL_R_OPTIONS[state.rbpIdx].value;
  }

  const gc = new GainCircuit('gain', topologyOptions(cfg));
  gc.apply(resolveParams(cfg));
  const rawDb = toDb(analogDirect(gc.circuit, freqs));
  const rawAt1k = valueAt(freqs, rawDb, 1000);
  const ref = state.norm1k ? rawAt1k : 0;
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
  const capGroup = root.querySelector('[data-cap-group]');
  const rGroup = root.querySelector('[data-r-group]');
  const altLegendLabel = root.querySelector('[data-alt-legend-label]');
  const labLinkEl = root.querySelector('[data-sec3-lab-link]');
  const normBtn = root.querySelector('[data-toggle-norm]');
  if (!canvas) return;

  const freqs = logFrequencies(F_MIN, F_MAX, POINT_COUNT);
  const state = {
    mode: 'parallel',
    capIdx: 3, // 1 nF
    rbsIdx: 1, // 100k
    rbpIdx: 1, // 1M
    gain: 2,
    cm: 100e-12,
    norm1k: false,
    showStock: true,
    showNone: true,
    showAlt: true,
    hoverFreq: null,
  };

  let traceStock = null;
  let traceNone = null;
  let traceAlt = null;

  function buildLabUrl() {
    const cmOff = state.cm > 0 ? 'ck' : 'ck-cm';
    const cmPf = state.cm > 0 ? Math.round(state.cm * 1e12) : 20;
    const base = `p=jcm800&g=${state.gain}&rk=1.5k&ck=25u&cm=${cmPf}p&pk=off&ms=2`;
    const capQs = CAP_OPTIONS[state.capIdx].qs;
    let bBranch = '&b.bs=0';
    if (state.mode === 'cap') bBranch = `&b.cb=${capQs}`;
    else if (state.mode === 'series') bBranch = `&b.br=series&b.cb=${capQs}&b.rbs=${SERIES_R_OPTIONS[state.rbsIdx].qs}`;
    else if (state.mode === 'parallel') bBranch = `&b.br=parallel&b.cb=${capQs}&b.rbp=${PARALLEL_R_OPTIONS[state.rbpIdx].qs}`;
    else if (state.mode === 'resistor') bBranch = `&b.br=resistor&b.rbp=${PARALLEL_R_OPTIONS[state.rbpIdx].qs}`;
    return `/gain-control/?v=1&${base}&off=${cmOff}&b.${base}&b.off=${cmOff}${bBranch}`;
  }

  function renderPartGroups() {
    if (capGroup) {
      const usesCap = state.mode === 'cap' || state.mode === 'series' || state.mode === 'parallel';
      capGroup.style.opacity = usesCap ? '1' : '0.4';
      capGroup.innerHTML = '';
      const lbl = document.createElement('span');
      lbl.className = 'plot-slider-label';
      lbl.textContent = 'Bright cap';
      capGroup.appendChild(lbl);
      CAP_OPTIONS.forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `plot-jump-btn${idx === state.capIdx ? ' is-active' : ''}`;
        btn.disabled = !usesCap;
        btn.setAttribute('aria-pressed', String(idx === state.capIdx));
        btn.textContent = opt.label;
        btn.addEventListener('click', () => {
          state.capIdx = idx;
          renderPartGroups();
          recompute();
        });
        capGroup.appendChild(btn);
      });
    }

    if (rGroup) {
      const isSeries = state.mode === 'series';
      const isPar = state.mode === 'parallel' || state.mode === 'resistor';
      const active = isSeries || isPar;
      rGroup.hidden = !active;
      if (!active) return;
      const opts = isSeries ? SERIES_R_OPTIONS : PARALLEL_R_OPTIONS;
      const curIdx = isSeries ? state.rbsIdx : state.rbpIdx;
      rGroup.innerHTML = '';
      const lbl = document.createElement('span');
      lbl.className = 'plot-slider-label';
      lbl.textContent = isSeries ? 'R series' : 'R parallel';
      rGroup.appendChild(lbl);
      opts.forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `plot-jump-btn${idx === curIdx ? ' is-active' : ''}`;
        btn.setAttribute('aria-pressed', String(idx === curIdx));
        btn.textContent = opt.label;
        btn.addEventListener('click', () => {
          if (isSeries) state.rbsIdx = idx;
          else state.rbpIdx = idx;
          renderPartGroups();
          recompute();
        });
        rGroup.appendChild(btn);
      });
    }
  }

  function updateUi() {
    for (const btn of root.querySelectorAll('[data-branch-mode]')) {
      const active = btn.dataset.branchMode === state.mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of root.querySelectorAll('[data-cm]')) {
      const active = Number(btn.dataset.cm) === state.cm;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (slider) slider.value = String(state.gain);
    if (valueEl) valueEl.textContent = fmtGain(state.gain);
    for (const btn of root.querySelectorAll('[data-gain-jump]')) {
      btn.classList.toggle('is-active', Math.abs(Number(btn.dataset.gainJump) - state.gain) < 0.05);
    }
    if (normBtn) {
      normBtn.classList.toggle('is-active', state.norm1k);
      normBtn.setAttribute('aria-pressed', String(state.norm1k));
      normBtn.textContent = `Norm 1 kHz: ${state.norm1k ? 'ON' : 'OFF'}`;
    }
    const label = altLabel(state);
    if (altLegendLabel) altLegendLabel.textContent = label;
    for (const btn of root.querySelectorAll('[data-trace-toggle]')) {
      const key = btn.dataset.traceToggle;
      const active = key === 'stock' ? state.showStock : key === 'none' ? state.showNone : state.showAlt;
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
        `<strong>Gain ${fmtGain(state.gain)}</strong> · 100 Hz: <span style="color:${COLORS.alt}">${label} ${fmtDb(a100)}</span> vs <span style="color:${COLORS.stock}">1 nF ${fmtDb(s100)}</span> · ` +
        `10 kHz: <span style="color:${COLORS.alt}">${fmtDb(a10k)}</span> vs <span style="color:${COLORS.stock}">${fmtDb(s10k)}</span>`;
    }
    if (labLinkEl) {
      const url = buildLabUrl();
      labLinkEl.href = url;
      labLinkEl.dataset.abUrl = url;
    }
  }

  function recompute() {
    traceStock = evalTrace(freqs, state, 'stock');
    traceNone = evalTrace(freqs, state, 'none');
    traceAlt = evalTrace(freqs, state, 'alt');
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

    function strokeTrace(db, color, dash, width = 2.4) {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.setLineDash(dash);
      for (let i = 0; i < freqs.length; i++) {
        const x = xOf(freqs[i]);
        const y = PAD.top + ((yMax - db[i]) / (yMax - yMin)) * ph;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (state.showNone && traceNone) strokeTrace(traceNone.db, COLORS.none, [4, 4], 1.8);
    if (state.showStock && traceStock) strokeTrace(traceStock.db, COLORS.stock, [6, 4], 2.2);
    if (state.showAlt && traceAlt) strokeTrace(traceAlt.db, COLORS.alt, [], 2.5);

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

    if (state.hoverFreq !== null && traceStock && traceNone && traceAlt) {
      const f = state.hoverFreq;
      const x = xOf(f);
      const yS = valueAt(freqs, traceStock.db, f);
      const yN = valueAt(freqs, traceNone.db, f);
      const yA = valueAt(freqs, traceAlt.db, f);
      ctx.strokeStyle = COLORS.cursor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, PAD.top + ph);
      ctx.stroke();

      if (state.showNone) {
        ctx.fillStyle = COLORS.none;
        ctx.beginPath();
        ctx.arc(x, yOf(yN), 3.3, 0, Math.PI * 2);
        ctx.fill();
      }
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
      if (state.showAlt) lines.push(`Mod:  ${fmtDb(yA)}`);
      if (state.showStock) lines.push(`1 nF: ${fmtDb(yS)}`);
      if (state.showNone) lines.push(`None: ${fmtDb(yN)}`);
      if (state.showStock && state.showAlt) lines.push(`Δ1nF: ${fmtDb(yA - yS)}`);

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
          : line.startsWith('Mod:')
            ? COLORS.alt
            : line.startsWith('1 nF:')
              ? COLORS.stock
              : line.startsWith('None:')
                ? COLORS.none
                : '#c9d6e3';
        ctx.fillText(line, boxX + 8, boxY + 6 + idx * lineH);
      });
    }
    ctx.restore();
  }

  for (const btn of root.querySelectorAll('[data-branch-mode]')) {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.branchMode;
      renderPartGroups();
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
      else if (key === 'none') state.showNone = !state.showNone;
      else state.showAlt = !state.showAlt;
      if (!state.showStock && !state.showNone && !state.showAlt) {
        state.showStock = true;
        state.showNone = true;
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
  renderPartGroups();
  recompute();
}

export function initBrightCapSection3() {
  const root = document.querySelector('[data-bright-cap-plot="bright-wirings"]');
  if (root) mountSec3Plot(root);
}
