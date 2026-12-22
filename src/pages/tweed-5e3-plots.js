/**
 * Unified interactive 5E3 Tweed Deluxe Bode explorer for Bench Notes.
 * Plots Bright Only, Normal Only, and Jumpered live from Tone Stack Lab's MNA solver.
 */

import {
  configFromPreset,
  topologyOf,
  topologyOptions,
  resolveParams,
} from '../../tone-stack/src/models/config.js';
import { ToneStackCircuit } from '../../tone-stack/src/models/topologies.js';
import { TWEED5E3 } from '../../tone-stack/src/models/topology-5e3.js';
import { analogDirect, logFrequencies, toDb } from '../lab/dsp/response.js';
import { LoadProbe } from '../lab/dsp/load-probe.js';
import { complexSolveInPlace } from '../lab/dsp/linalg.js';
import { newSide } from '../../tone-stack/src/models/ab.js';
import { encodeLab } from '../../tone-stack/src/ui/url-state.js';

const F_MIN = 20;
const F_MAX = 20000;
const POINT_COUNT = 220;

const COLORS = {
  field: '#0f1d2c',
  border: 'rgba(100,125,148,0.45)',
  gridMajor: 'rgba(100,125,148,0.42)',
  gridMinor: 'rgba(100,125,148,0.16)',
  zero: 'rgba(237,232,220,0.45)',
  label: '#8ea3b7',
  cursor: 'rgba(237,232,220,0.55)',
  tipBg: 'rgba(9,17,26,0.94)',
  tipText: '#ede8dc',
  bright: '#e68a3e',
  normal: '#7fb4e0',
  jumped: '#4fd18b',
};

const SPEAKER_ICON = '<svg width="16" height="11" viewBox="-1 0 14 11" style="color: var(--trace-color); flex: none;" aria-hidden="true"><path d="M0 3.6h2.4L5.6 1v9L2.4 7.4H0z" fill="currentColor"/><path d="M7.4 3.3a3 3 0 0 1 0 4.4M9.2 1.6a5.4 5.4 0 0 1 0 7.8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>';

const FONT = "500 10.5px 'IBM Plex Mono', ui-monospace, monospace";
const PAD = { left: 46, right: 14, top: 14, bottom: 26 };
const FREQ_LABELS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const FREQS = logFrequencies(F_MIN, F_MAX, POINT_COUNT);

/** `labMode`: the input a preset is about. Without one, the input stays where it is. */
const PRESETS = Object.freeze({
  stock: { label: '5 / 5 / 5', vb: 5, vn: 5, tn: 5, miller: true, ccb: 100e-9, split: false, norm: false },
  scoop150: { label: '150 Hz scoop', vb: 1, vn: 5, tn: 5, miller: true, ccb: 100e-9, split: false, norm: false, labMode: 'bright' },
  unused10: { label: 'Unused @ 10', vb: 5, vn: 10, tn: 5, miller: true, ccb: 100e-9, split: false, norm: false, labMode: 'bright' },
  jumped510: { label: 'Jumpered 5/10', vb: 5, vn: 10, tn: 5, miller: true, ccb: 100e-9, split: false, norm: false, labMode: 'jumped' },
  normalT10: { label: 'B9 / N5 / T10', vb: 9, vn: 5, tn: 10, miller: true, ccb: 100e-9, split: false, norm: false, labMode: 'normal' },
  tone0: { label: 'Tone 0', vb: 5, vn: 5, tn: 0, miller: true, ccb: 100e-9, split: false, norm: false, labMode: 'normal' },
  bright10: { label: 'Bright 10 / T10', vb: 10, vn: 5, tn: 10, miller: true, ccb: 100e-9, split: false, norm: false, labMode: 'bright' },
  cathode110: { label: 'B1 / N10 (cathode)', vb: 1, vn: 10, tn: 5, miller: true, ccb: 100e-9, split: true, norm: false, labMode: 'bright' },
  midscoop: { label: 'CCB 2.2n scoop', vb: 2, vn: 10, tn: 5, miller: true, ccb: 2.2e-9, split: false, norm: true, labMode: 'bright' },
});

function fmtDb(v, signed = false) {
  const s = v.toFixed(1);
  return signed && v > 0 ? `+${s}` : s;
}

function fmtFreq(f) {
  return f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 0 : 1).replace(/\.0$/, '')} kHz` : `${Math.round(f)} Hz`;
}

function valueAt(freqs, values, f) {
  if (f <= freqs[0]) return values[0];
  if (f >= freqs[freqs.length - 1]) return values[values.length - 1];
  for (let i = 1; i < freqs.length; i++) {
    if (freqs[i] >= f) {
      const t = Math.log(f / freqs[i - 1]) / Math.log(freqs[i] / freqs[i - 1]);
      return values[i - 1] + t * (values[i] - values[i - 1]);
    }
  }
  return values[values.length - 1];
}

function makeConfig({ mode, vb, vn, tn, miller, ccb }) {
  const cfg = configFromPreset('5e3');
  cfg.normalInput = mode === 'normal';
  cfg.jumper = mode === 'jumped';
  cfg.miller = miller;
  cfg.parts.CCB = ccb;
  cfg.knobs.brightVolume = vb;
  cfg.knobs.normalVolume = vn;
  cfg.knobs.tone = tn;
  return cfg;
}

function eval5e3(opts) {
  const cfg = makeConfig(opts);
  const params = resolveParams(cfg);
  const topoOpts = TWEED5E3.normalize(topologyOptions(cfg));
  const stack = new ToneStackCircuit(topologyOf(cfg), topoOpts);
  stack.apply(params);
  const db = toDb(analogDirect(stack.circuit, FREQS));
  return { db, stack, params, topoOpts };
}

function couplingCornerHz(p, mode) {
  const isBright = mode !== 'normal';
  const rLow = isBright ? p.vb * p.RVB : p.vn * p.RVN;
  const rUp = isBright ? (1 - p.vb) * p.RVB : (1 - p.vn) * p.RVN;
  const rOther = isBright ? p.RVN : p.RVB;
  const rWiper = 1 / (1 / rLow + 1 / (rUp + rOther));
  const rTube = 1 / (1 / p.RA1 + 1 / p.RP1);
  const c = isBright ? p.CCB : p.CCN;
  return 1 / (2 * Math.PI * (rTube + rWiper) * c);
}

/**
 * Split-cathode reference: ideal Thevenin plates (no shared-cathode
 * grounded-grid path) multiplied by the single-triode cathode-bypass shelf.
 */
function evalSplitCathodeDb(opts) {
  const p = resolveParams(makeConfig(opts));
  const mode = opts.mode;
  const g0 = (p.MU1 * p.RA1) / (p.RP1 + p.RA1);
  const n = mode === 'jumped' ? 10 : 7;
  const ar = new Float64Array(n * n);
  const ai = new Float64Array(n * n);
  const br = new Float64Array(n);
  const bi = new Float64Array(n);
  const out = new Float64Array(FREQS.length);

  const pB = 0, pA = 1, xB = 2, xA = 3, g = 4, tt = 5, tb = 6;
  const gB = 7, gA = 8, nj = 9;
  const stampR = (a, b, r) => {
    const y = 1 / Math.max(r, 1);
    if (a >= 0) ar[a * n + a] += y;
    if (b >= 0) ar[b * n + b] += y;
    if (a >= 0 && b >= 0) { ar[a * n + b] -= y; ar[b * n + a] -= y; }
  };
  const stampC = (a, b, w, c) => {
    const y = w * c;
    if (a >= 0) ai[a * n + a] += y;
    if (b >= 0) ai[b * n + b] += y;
    if (a >= 0 && b >= 0) { ai[a * n + b] -= y; ai[b * n + a] -= y; }
  };

  const rB_low = p.vb * p.RVB + 1, rB_up = (1 - p.vb) * p.RVB + 1;
  const rN_low = p.vn * p.RVN + 1, rN_up = (1 - p.vn) * p.RVN + 1;
  const rT_low = p.tn * p.RTN + 1, rT_up = (1 - p.tn) * p.RTN + 1;
  const rkEff = mode === 'jumped'
    ? 2 * p.RK1
    : (p.RK1 * ((p.RP1 + p.RA1) / (p.MU1 + 1))) / (p.RK1 + (p.RP1 + p.RA1) / (p.MU1 + 1));
  const ckEff = mode === 'jumped' ? p.CK1 / 2 : p.CK1;
  const gm = p.MU1 / p.RP1;
  const rpa = p.RP1 + p.RA1;

  for (let k = 0; k < FREQS.length; k++) {
    const w = 2 * Math.PI * FREQS[k];
    ar.fill(0); ai.fill(0); br.fill(0); bi.fill(0);

    stampR(pB, -1, p.RA1); stampR(pB, -1, p.RP1);
    stampR(pA, -1, p.RA1); stampR(pA, -1, p.RP1);
    stampC(pB, xB, w, p.CCB); stampC(pA, xA, w, p.CCN);
    stampR(xB, -1, rB_low); stampR(xB, g, rB_up);
    stampR(xA, -1, rN_low); stampR(xA, g, rN_up);
    stampC(xB, tt, w, p.CB); stampR(tt, g, rT_up); stampR(g, tb, rT_low); stampC(tb, -1, w, p.CT);
    if (opts.miller) stampC(g, -1, w, p.CM);

    if (mode === 'jumped') {
      stampR(gB, -1, p.RG1);
      stampR(gB, nj, p.RG1);
      stampR(nj, -1, p.RI1);
      stampC(nj, -1, w, p.CJP);
      stampR(nj, gA, p.RG1 / 2);
      stampC(gB, -1, w, p.CG1);
      stampC(gA, -1, w, p.CG1);
      br[gB] += (1 / p.RG1) * (-1 / g0);
      ar[pB * n + gB] += gm;
      ar[pA * n + gA] += gm;
    } else if (mode === 'normal') {
      br[pA] = gm / g0;
    } else {
      br[pB] = gm / g0;
    }

    complexSolveInPlace(ar, ai, n, br, bi);
    const vMag = Math.hypot(br[g], bi[g]);
    const yc = w * ckEff;
    const gzk = 1 / rkEff;
    const denom = gzk * gzk + yc * yc;
    const shelfMag = rpa / Math.hypot(rpa + (p.MU1 + 1) * (gzk / denom), -(p.MU1 + 1) * (yc / denom));
    out[k] = 20 * Math.log10(Math.max(vMag * shelfMag, 1e-12));
  }
  return out;
}

function normalizeAt1k(db) {
  const ref = valueAt(FREQS, db, 1000);
  const out = new Float64Array(db.length);
  for (let i = 0; i < db.length; i++) out[i] = db[i] - ref;
  return out;
}

function labHref(state) {
  const a = newSide(makeConfig({
    mode: state.labMode || 'bright',
    vb: state.vb,
    vn: state.vn,
    tn: state.tn,
    miller: state.miller,
    ccb: state.ccb,
  }));
  const lab = { sides: { a, b: a }, active: 'a', bypass: false, engaged: false, knobSync: false };
  return `/tone-stack/?${encodeLab(lab)}`;
}

/** The settings as the player's title, for when the plot is out of sight. */
function settingsTitle({ vb, vn, tn, miller, ccb }) {
  return `5E3: B${vb} / N${vn} / T${tn}${ccb < 50e-9 ? ', CCB 2.2 nF' : ''}${miller ? '' : ', Miller off'}`;
}

/** The input a lab query plays. */
function modeOfQuery(query) {
  const q = new URLSearchParams(query);
  return q.get('jp') === '1' ? 'jumped' : q.get('ni') === '1' ? 'normal' : 'bright';
}

function pickYRange(_traces, norm) {
  if (norm) return { min: -24, max: 24, step: 6 };
  return { min: -50, max: 0, step: 10 };
}

export function initTweed5e3Explorer() {
  const root = document.querySelector('[data-5e3-explorer]');
  if (!root) return;

  const canvas = root.querySelector('[data-plot-canvas]');
  const legendEl = root.querySelector('[data-plot-legend]');
  const detailEl = root.querySelector('[data-plot-detail]');
  const labLinkEl = root.querySelector('[data-lab-link]');
  const bSlider = root.querySelector('[data-slider="bright"]');
  const nSlider = root.querySelector('[data-slider="normal"]');
  const tSlider = root.querySelector('[data-slider="tone"]');
  const bVal = root.querySelector('[data-value="bright"]');
  const nVal = root.querySelector('[data-value="normal"]');
  const tVal = root.querySelector('[data-value="tone"]');
  const millerBtn = root.querySelector('[data-toggle="miller"]');
  const ccbBtn = root.querySelector('[data-toggle="ccb"]');
  const splitBtn = root.querySelector('[data-toggle="split"]');
  const normBtn = root.querySelector('[data-toggle="norm"]');
  const loadBtns = [...document.querySelectorAll('[data-load-preset]')];
  const listenBtns = [...document.querySelectorAll('[data-listen-preset]')];

  if (!canvas) return;

  const state = { vb: 5, vn: 5, tn: 5, miller: true, ccb: 100e-9, split: false, norm: false, labMode: 'bright', preset: 'stock' };
  let traces = [];
  let playState = 'stopped';   // the article player's, for this plot
  let heard = null;   // the input playing there
  let yRange = { min: -25, max: 0, step: 5 };
  let hoverX = null;

  function xOf(f, w) {
    return PAD.left + (Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN)) * (w - PAD.left - PAD.right);
  }
  function fOf(x, w) {
    const t = Math.min(1, Math.max(0, (x - PAD.left) / (w - PAD.left - PAD.right)));
    return F_MIN * Math.exp(t * Math.log(F_MAX / F_MIN));
  }
  function yOf(v, h) {
    return PAD.top + ((yRange.max - v) / (yRange.max - yRange.min)) * (h - PAD.top - PAD.bottom);
  }

  function draw() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, rect.width);
    const h = Math.max(200, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = COLORS.field;
    ctx.fillRect(0, 0, w, h);

    ctx.font = FONT;
    ctx.lineWidth = 1;
    for (const dec of [10, 100, 1000, 10000]) {
      for (let m = 1; m <= 9; m++) {
        const f = dec * m;
        if (f < F_MIN || f > F_MAX) continue;
        const x = Math.round(xOf(f, w)) + 0.5;
        ctx.strokeStyle = (m === 1 || m === 2 || m === 5) ? COLORS.gridMajor : COLORS.gridMinor;
        ctx.beginPath();
        ctx.moveTo(x, PAD.top);
        ctx.lineTo(x, h - PAD.bottom);
        ctx.stroke();
      }
    }

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const start = Math.ceil(yRange.min / yRange.step) * yRange.step;
    for (let v = start; v <= yRange.max; v += yRange.step) {
      const y = Math.round(yOf(v, h)) + 0.5;
      ctx.strokeStyle = v === 0 ? COLORS.zero : COLORS.gridMinor;
      ctx.beginPath();
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(w - PAD.right, y);
      ctx.stroke();
      ctx.fillStyle = COLORS.label;
      ctx.fillText(`${v > 0 ? '+' : ''}${v}`, PAD.left - 7, y);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = COLORS.label;
    for (const f of FREQ_LABELS) {
      if (w < 420 && (f === 200 || f === 2000 || f === 20000)) continue;
      ctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), xOf(f, w), h - PAD.bottom + 8);
    }

    ctx.strokeStyle = COLORS.border;
    ctx.strokeRect(PAD.left + 0.5, PAD.top + 0.5, w - PAD.left - PAD.right - 1, h - PAD.top - PAD.bottom - 1);

    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.left, PAD.top, w - PAD.left - PAD.right, h - PAD.top - PAD.bottom);
    ctx.clip();

    const strokeTrace = (t, width, alpha) => {
      ctx.strokeStyle = t.color;
      ctx.lineWidth = width;
      ctx.globalAlpha = alpha;
      ctx.setLineDash(t.dash || []);
      ctx.beginPath();
      for (let i = 0; i < FREQS.length; i++) {
        const x = xOf(FREQS[i], w);
        const y = yOf(t.db[i], h);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    // The curve heard goes on top, wider and with a halo, the other inputs faded behind it.
    for (const t of traces) {
      if (heard && t.mode === heard && !t.dash) continue;
      strokeTrace(t, t.width ?? 2.3, (t.alpha ?? 1) * (heard && t.mode !== heard ? 0.4 : 1));
    }
    const played = heard && traces.find((t) => t.mode === heard && !t.dash);
    if (played) {
      strokeTrace(played, 11, 0.24);
      strokeTrace(played, 3.6, 1);
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.restore();

    if (hoverX !== null && hoverX >= PAD.left && hoverX <= w - PAD.right) {
      const f = fOf(hoverX, w);
      const x = xOf(f, w);
      ctx.strokeStyle = COLORS.cursor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, h - PAD.bottom);
      ctx.stroke();

      const tipTraces = traces.filter((t) => !t.skipTip);
      const lines = [fmtFreq(f), ...tipTraces.map((t) => `${t.shortLabel}: ${fmtDb(valueAt(FREQS, t.db, f), state.norm)} dB`)];
      let boxW = 0;
      for (const line of lines) boxW = Math.max(boxW, ctx.measureText(line).width);
      boxW += 16;
      const boxH = lines.length * 14 + 10;
      const bx = x + 12 + boxW > w - PAD.right ? x - 12 - boxW : x + 12;
      const by = PAD.top + 8;
      ctx.fillStyle = COLORS.tipBg;
      ctx.strokeStyle = COLORS.border;
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeRect(bx + 0.5, by + 0.5, boxW - 1, boxH - 1);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      lines.forEach((line, i) => {
        ctx.fillStyle = i === 0 ? COLORS.tipText : (tipTraces[i - 1]?.color || COLORS.tipText);
        ctx.fillText(line, bx + 8, by + 6 + i * 14);
      });
    }
  }

  function updateLegend() {
    if (!legendEl) return;
    legendEl.innerHTML = '';
    const lbl = document.createElement('span');
    lbl.className = 'plot-slider-label';
    lbl.style.alignSelf = 'center';
    lbl.textContent = 'Input jack:';
    legendEl.appendChild(lbl);
    for (const t of traces) {
      const span = document.createElement('span');
      span.className = 'plot-legend-item';
      span.style.cursor = 'default';
      span.style.setProperty('--trace-color', t.color);
      span.innerHTML = `<span class="plot-legend-swatch${t.dash ? ' is-dashed' : ''}" aria-hidden="true"></span><span>${t.label}</span>`;
      if (t.mode === heard && !t.dash) {
        span.classList.add('is-active');
        span.firstElementChild.outerHTML = SPEAKER_ICON;   // as wide as the dash it replaces: nothing moves
      }
      legendEl.appendChild(span);
    }
  }

  function render() {
    bSlider.value = String(state.vb);
    nSlider.value = String(state.vn);
    tSlider.value = String(state.tn);
    bVal.textContent = state.vb.toFixed(1);
    nVal.textContent = state.vn.toFixed(1);
    tVal.textContent = state.tn.toFixed(1);

    millerBtn.classList.toggle('is-active', state.miller);
    millerBtn.setAttribute('aria-pressed', String(state.miller));
    millerBtn.textContent = `Miller: ${state.miller ? 'ON' : 'OFF'}`;

    const isSmallCcb = state.ccb < 50e-9;
    ccbBtn.classList.toggle('is-active', isSmallCcb);
    ccbBtn.setAttribute('aria-pressed', String(isSmallCcb));
    ccbBtn.textContent = `CCB: ${isSmallCcb ? '2.2 nF' : '0.1 µF'}`;

    splitBtn.classList.toggle('is-active', state.split);
    splitBtn.setAttribute('aria-pressed', String(state.split));
    splitBtn.textContent = `Split ref: ${state.split ? 'ON' : 'OFF'}`;

    normBtn.classList.toggle('is-active', state.norm);
    normBtn.setAttribute('aria-pressed', String(state.norm));
    normBtn.textContent = `Norm @ 1k: ${state.norm ? 'ON' : 'OFF'}`;

    loadBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.loadPreset === state.preset));
    showListenState();

    const mapDb = (d) => (state.norm ? normalizeAt1k(d) : d);
    const bright = eval5e3({ mode: 'bright', ...state });
    const normal = eval5e3({ mode: 'normal', ...state });
    const jumped = eval5e3({ mode: 'jumped', ...state });

    traces = [
      { mode: 'bright', label: 'Bright Only', shortLabel: 'Bright Only', db: mapDb(bright.db), color: COLORS.bright, width: 2.4 },
      { mode: 'normal', label: 'Normal Only', shortLabel: 'Normal Only', db: mapDb(normal.db), color: COLORS.normal, width: 2.4 },
      { mode: 'jumped', label: 'Jumpered', shortLabel: 'Jumpered', db: mapDb(jumped.db), color: COLORS.jumped, width: 2.3 },
    ];
    if (state.split) {
      traces.push(
        { mode: 'bright', label: 'Bright (split)', shortLabel: 'B split', db: mapDb(evalSplitCathodeDb({ mode: 'bright', ...state })), color: COLORS.bright, dash: [5, 4], width: 1.4, alpha: 0.72, skipTip: true },
        { mode: 'normal', label: 'Normal (split)', shortLabel: 'N split', db: mapDb(evalSplitCathodeDb({ mode: 'normal', ...state })), color: COLORS.normal, dash: [5, 4], width: 1.4, alpha: 0.72, skipTip: true }
      );
    }

    yRange = pickYRange(traces, state.norm);
    updateLegend();

    const zB = new LoadProbe(bright.stack.circuit, TWEED5E3.probe(bright.topoOpts)).solve();
    const fcB = couplingCornerHz(bright.params, 'bright');
    if (detailEl) {
      detailEl.innerHTML = `<strong>V1B load @ 1 kHz:</strong> ${(zB / 1000).toFixed(1)}k &middot; <strong>CCB HPF:</strong> ${fcB >= 10 ? fcB.toFixed(0) : fcB.toFixed(1)} Hz`;
    }
    if (labLinkEl) {
      labLinkEl.dataset.listen = settingsTitle(state);
      labLinkEl.href = labHref(state);
    }
    draw();
  }

  function applyPreset(id, shouldScroll) {
    const p = PRESETS[id];
    if (!p) return;
    Object.assign(state, {
      vb: p.vb, vn: p.vn, tn: p.tn, miller: p.miller, ccb: p.ccb, split: p.split, norm: p.norm, labMode: p.labMode ?? state.labMode, preset: id,
    });
    render();
    if (shouldScroll && window.innerWidth <= 1020) {
      root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  bSlider.addEventListener('input', () => { state.vb = Number(bSlider.value); state.preset = ''; render(); });
  nSlider.addEventListener('input', () => { state.vn = Number(nSlider.value); state.preset = ''; render(); });
  tSlider.addEventListener('input', () => { state.tn = Number(tSlider.value); state.preset = ''; render(); });
  millerBtn.addEventListener('click', () => { state.miller = !state.miller; state.preset = ''; render(); });
  ccbBtn.addEventListener('click', () => { state.ccb = state.ccb < 50e-9 ? 100e-9 : 2.2e-9; state.preset = ''; render(); });
  splitBtn.addEventListener('click', () => { state.split = !state.split; state.preset = ''; render(); });
  normBtn.addEventListener('click', () => { state.norm = !state.norm; state.preset = ''; render(); });

  // The article player plays this plot's lab link: an input picked there is picked here too.
  labLinkEl?.addEventListener('listen', ({ detail }) => {
    const mode = detail.query === null ? state.labMode : modeOfQuery(detail.query);
    const now = detail.state === 'playing' ? mode : null;
    playState = detail.state;
    showListenState();
    if (mode === state.labMode && now === heard) return;
    state.labMode = mode;
    heard = now;
    render();
  });

  /** A preset's own Listen button reads Stop while that preset plays. */
  function showListenState() {
    for (const btn of listenBtns) {
      const id = btn.dataset.listenPreset, on = id === state.preset && playState !== 'stopped', text = on ? 'Stop' : 'Listen';
      btn.dataset.state = on ? playState : 'stopped';
      btn.querySelector('[data-text]').textContent = text;
      btn.setAttribute('aria-label', `${text}: ${PRESETS[id].label}`);
    }
  }

  // Heard where the reader is: the preset goes to the player, and the page stays put.
  listenBtns.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const id = btn.dataset.listenPreset, stopping = id === state.preset && playState !== 'stopped';
      if (!stopping) applyPreset(id, false);
      if (stopping || playState === 'stopped') {
        labLinkEl?.dispatchEvent(new CustomEvent('listenrequest', { detail: { opener: btn, fromKeyboard: e.detail === 0 } }));
      }
    });
  });

  loadBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const inExplorer = root.contains(btn);
      applyPreset(btn.dataset.loadPreset, !inExplorer);
    });
  });

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    hoverX = e.clientX - rect.left;
    draw();
  });
  canvas.addEventListener('pointerleave', () => {
    hoverX = null;
    draw();
  });

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => draw()).observe(canvas);
  } else {
    window.addEventListener('resize', draw);
  }

  render();
}

export function initTweed5e3SchematicToggle() {
  const root = document.querySelector('[data-5e3-schematic]');
  if (!root) return;
  const btns = [...root.querySelectorAll('[data-schem-btn]')];
  const layers = [...root.querySelectorAll('[data-schem-input]')];
  const paths = [...root.querySelectorAll('[data-schem-path]')];

  function apply(mode) {
    btns.forEach((b) => {
      const on = b.dataset.schemBtn === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    layers.forEach((g) => {
      g.style.display = g.dataset.schemInput === mode ? '' : 'none';
    });
    paths.forEach((g) => {
      const p = g.dataset.schemPath;
      g.style.opacity = (mode === 'jumped' || p === mode) ? '1' : '0.45';
    });
  }

  btns.forEach((b) => b.addEventListener('click', () => apply(b.dataset.schemBtn)));
  apply('bright');
}
