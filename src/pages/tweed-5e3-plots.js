/**
 * Interactive Bode plots for the 5E3 Tweed Deluxe Bench Note.
 * Evaluates live curves from Tone Stack Lab's MNA solver.
 */

import {
  configFromPreset,
  topologyOf,
  topologyOptions,
  resolveParams,
} from '../../tone-stack/src/models/config.js';
import { ToneStackCircuit } from '../../tone-stack/src/models/topologies.js';
import { TWEED5E3 } from '../../tone-stack/src/models/topology-5e3.js';
import { analogDirect, logFrequencies, toDb } from '../../tone-stack/src/dsp/response.js';
import { LoadProbe } from '../../tone-stack/src/dsp/load-probe.js';
import { complexSolveInPlace } from '../../tone-stack/src/dsp/linalg.js';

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
  jumped: '#c49a5e',
  ref: '#9eb0c0',
  refDim: 'rgba(158,176,192,0.55)',
  muted: '#647d94',
};

const FONT = "500 10.5px 'IBM Plex Mono', ui-monospace, monospace";
const PAD = { left: 48, right: 14, top: 14, bottom: 26 };
const FREQ_LABELS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const FREQS = logFrequencies(F_MIN, F_MAX, POINT_COUNT);

function modeColor(mode) {
  if (mode === 'normal') return COLORS.normal;
  if (mode === 'jumped') return COLORS.jumped;
  return COLORS.bright;
}

function fmtDb(v, signed = false) {
  const s = v.toFixed(2);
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

function eval5e3({ mode = 'bright', vb = 5, vn = 5, tn = 5, miller = true, freqs = FREQS }) {
  const cfg = configFromPreset('5e3');
  cfg.normalInput = mode === 'normal';
  cfg.jumper = mode === 'jumped';
  cfg.miller = miller;
  cfg.knobs.brightVolume = vb;
  cfg.knobs.normalVolume = vn;
  cfg.knobs.tone = tn;
  const p = resolveParams(cfg);
  const opts = TWEED5E3.normalize(topologyOptions(cfg));
  const stack = new ToneStackCircuit(topologyOf(cfg), opts);
  stack.apply(p);
  const db = toDb(analogDirect(stack.circuit, freqs));
  return { db, stack, params: p, opts };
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
 * Split-cathode reference for Plot #4: ideal Thevenin plates (no shared-cathode
 * grounded-grid path) multiplied by the single-triode cathode-bypass shelf.
 */
function evalSplitCathodeDb({ mode, vb, vn, tn, freqs = FREQS }) {
  const cfg = configFromPreset('5e3');
  cfg.normalInput = mode === 'normal';
  cfg.jumper = mode === 'jumped';
  cfg.miller = true;
  cfg.knobs.brightVolume = vb;
  cfg.knobs.normalVolume = vn;
  cfg.knobs.tone = tn;
  const p = resolveParams(cfg);
  const g0 = (p.MU1 * p.RA1) / (p.RP1 + p.RA1);

  const n = mode === 'jumped' ? 10 : 7;
  const ar = new Float64Array(n * n);
  const ai = new Float64Array(n * n);
  const br = new Float64Array(n);
  const bi = new Float64Array(n);
  const out = new Float64Array(freqs.length);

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
  const rpParRa = p.RP1 + p.RA1;

  for (let k = 0; k < freqs.length; k++) {
    const w = 2 * Math.PI * freqs[k];
    ar.fill(0); ai.fill(0); br.fill(0); bi.fill(0);

    stampR(pB, -1, p.RA1); stampR(pB, -1, p.RP1);
    stampR(pA, -1, p.RA1); stampR(pA, -1, p.RP1);
    stampC(pB, xB, w, p.CCB); stampC(pA, xA, w, p.CCN);
    stampR(xB, -1, rB_low); stampR(xB, g, rB_up);
    stampR(xA, -1, rN_low); stampR(xA, g, rN_up);
    stampC(xB, tt, w, p.CB); stampR(tt, g, rT_up); stampR(g, tb, rT_low); stampC(tb, -1, w, p.CT);
    stampC(g, -1, w, p.CM);

    if (mode === 'jumped') {
      // Exact input jack divider (Bright Hi -> Bright Lo -> Normal Hi) matching topology-5e3.js
      stampR(gB, -1, p.RG1);
      stampR(gB, nj, p.RG1);
      stampR(nj, -1, p.RI1);
      stampC(nj, -1, w, p.CJP);
      stampR(nj, gA, p.RG1 / 2);
      stampC(gB, -1, w, p.CG1);
      stampC(gA, -1, w, p.CG1);
      br[gB] += (1 / p.RG1) * (-1 / g0);
      // VCCS: plate current = gm * vg (driven by gB and gA)
      ar[pB * n + gB] += gm;
      ar[pA * n + gA] += gm;
    } else if (mode === 'normal') {
      br[pA] = gm / g0;
    } else {
      br[pB] = gm / g0;
    }

    complexSolveInPlace(ar, ai, n, br, bi);
    const vMag = Math.hypot(br[g], bi[g]);

    // Single-triode cathode bypass shelf: G(zk) / G(0)
    const yc = w * ckEff;
    const gzk = 1 / rkEff;
    const denom = gzk * gzk + yc * yc;
    const zkr = gzk / denom;
    const zki = -yc / denom;
    const m = p.MU1 + 1;
    const dr = rpParRa + m * zkr;
    const di = m * zki;
    const shelfMag = rpParRa / Math.hypot(dr, di);

    out[k] = 20 * Math.log10(Math.max(vMag * shelfMag, 1e-12));
  }
  return out;
}

function createCanvasPlot(root, { yRange, yStep = 5, freqs = FREQS, renderLegend }) {
  const canvas = root.querySelector('[data-plot-canvas]');
  const legendEl = root.querySelector('[data-plot-legend]');
  const detailEl = root.querySelector('[data-plot-detail]');
  if (!canvas) return null;

  let traces = [];
  let range = yRange;
  let hoverX = null;

  function xOf(f, w) {
    return PAD.left + (Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN)) * (w - PAD.left - PAD.right);
  }
  function fOf(x, w) {
    const span = w - PAD.left - PAD.right;
    const t = Math.min(1, Math.max(0, (x - PAD.left) / span));
    return F_MIN * Math.exp(t * Math.log(F_MAX / F_MIN));
  }
  function yOf(v, h) {
    return PAD.top + ((range.max - v) / (range.max - range.min)) * (h - PAD.top - PAD.bottom);
  }

  function updateLegend() {
    if (!legendEl) return;
    if (renderLegend) {
      renderLegend(legendEl, traces);
      return;
    }
    legendEl.innerHTML = '';
    for (const t of traces) {
      const span = document.createElement('span');
      span.className = 'plot-legend-item';
      span.style.cursor = 'default';
      span.style.setProperty('--trace-color', t.color);
      span.innerHTML = `<span class="plot-legend-swatch${t.dash ? ' is-dashed' : ''}" aria-hidden="true"></span><span>${t.label}</span>`;
      legendEl.appendChild(span);
    }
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

    // Frequency grid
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

    // Horizontal dB grid
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const step = yStep;
    const start = Math.ceil(range.min / step) * step;
    for (let v = start; v <= range.max; v += step) {
      const y = Math.round(yOf(v, h)) + 0.5;
      ctx.strokeStyle = v === 0 ? COLORS.zero : COLORS.gridMinor;
      ctx.beginPath();
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(w - PAD.right, y);
      ctx.stroke();
      ctx.fillStyle = COLORS.label;
      ctx.fillText(`${v > 0 ? '+' : ''}${v}`, PAD.left - 8, y);
    }

    // Frequency axis labels
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = COLORS.label;
    for (const f of FREQ_LABELS) {
      if (w < 420 && (f === 200 || f === 2000 || f === 20000)) continue;
      const x = xOf(f, w);
      ctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x, h - PAD.bottom + 8);
    }

    // Plot border
    ctx.strokeStyle = COLORS.border;
    ctx.strokeRect(PAD.left + 0.5, PAD.top + 0.5, w - PAD.left - PAD.right - 1, h - PAD.top - PAD.bottom - 1);

    // Clip and draw traces
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.left, PAD.top, w - PAD.left - PAD.right, h - PAD.top - PAD.bottom);
    ctx.clip();

    for (const t of traces) {
      ctx.strokeStyle = t.color;
      ctx.lineWidth = t.width ?? 2.2;
      ctx.globalAlpha = t.alpha ?? 1;
      ctx.setLineDash(t.dash || []);
      ctx.beginPath();
      for (let i = 0; i < freqs.length; i++) {
        const x = xOf(freqs[i], w);
        const y = yOf(t.db[i], h);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.restore();

    // Hover cursor and compact readout
    if (hoverX !== null && hoverX >= PAD.left && hoverX <= w - PAD.right) {
      const f = fOf(hoverX, w);
      const x = xOf(f, w);
      ctx.strokeStyle = COLORS.cursor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, h - PAD.bottom);
      ctx.stroke();

      const lines = [fmtFreq(f)];
      for (const t of traces) {
        if (t.skipTip) continue;
        const v = valueAt(freqs, t.db, f);
        lines.push(`${t.shortLabel || t.label}: ${fmtDb(v, t.signed)} dB`);
        const y = yOf(v, h);
        if (y >= PAD.top && y <= h - PAD.bottom) {
          ctx.fillStyle = t.color;
          ctx.beginPath();
          ctx.arc(x, y, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.font = FONT;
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
        ctx.fillStyle = i === 0 ? COLORS.tipText : (traces.filter((t) => !t.skipTip)[i - 1]?.color || COLORS.tipText);
        ctx.fillText(line, bx + 8, by + 6 + i * 14);
      });
    }
  }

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

  return {
    setData(nextTraces, nextRange, detailHtml) {
      traces = nextTraces;
      if (nextRange) range = nextRange;
      updateLegend();
      if (detailEl && detailHtml !== undefined) detailEl.innerHTML = detailHtml;
      draw();
    },
  };
}

function wireButtonGroup(buttons, onSelect) {
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      buttons.forEach((b) => {
        b.classList.toggle('is-active', b === btn);
        b.setAttribute('aria-pressed', String(b === btn));
      });
      onSelect(btn);
    });
  });
}

function normalizeAt1k(db) {
  const ref = valueAt(FREQS, db, 1000);
  const out = new Float64Array(db.length);
  for (let i = 0; i < db.length; i++) out[i] = db[i] - ref;
  return out;
}

export function initTweed5e3ActiveVolumePlot() {
  const root = document.querySelector('[data-5e3-plot="active-volume"]');
  if (!root) return;
  const plot = createCanvasPlot(root, { yRange: { min: -25, max: 0 }, yStep: 5 });
  if (!plot) return;

  const slider = root.querySelector('[data-vol-slider]');
  const valEl = root.querySelector('[data-vol-value]');
  const normBtn = root.querySelector('[data-norm-toggle]');
  const jumpBtns = [...root.querySelectorAll('[data-vol-jump]')];

  let vol = 5;
  let norm = false;

  function render() {
    valEl.textContent = vol.toFixed(1);
    slider.value = String(vol);
    jumpBtns.forEach((b) => b.classList.toggle('is-active', Math.abs(Number(b.dataset.volJump) - vol) < 0.05));
    normBtn.classList.toggle('is-active', norm);
    normBtn.setAttribute('aria-pressed', String(norm));
    normBtn.textContent = `Normalize @ 1 kHz: ${norm ? 'ON' : 'OFF'}`;

    const bright = eval5e3({ mode: 'bright', vb: vol, vn: 5, tn: 5 });
    const normal = eval5e3({ mode: 'normal', vb: 5, vn: vol, tn: 5 });
    const zB = new LoadProbe(bright.stack.circuit, TWEED5E3.probe(bright.opts)).solve();
    const zN = new LoadProbe(normal.stack.circuit, TWEED5E3.probe(normal.opts)).solve();
    const fc = couplingCornerHz(bright.params, 'bright');
    const mapDb = (d) => (norm ? normalizeAt1k(d) : d);
    const b1k = valueAt(FREQS, bright.db, 1000);
    const n1k = valueAt(FREQS, normal.db, 1000);

    plot.setData(
      [
        { label: `Bright Only @ ${vol.toFixed(1)}`, shortLabel: 'Bright Only', db: mapDb(bright.db), color: COLORS.bright, width: 2.5, signed: norm },
        { label: `Normal Only @ ${vol.toFixed(1)}`, shortLabel: 'Normal Only', db: mapDb(normal.db), color: COLORS.normal, width: 2.5, signed: norm },
      ],
      norm ? { min: -6, max: 6 } : { min: -25, max: 0 },
      `<strong>AC load @ 1 kHz:</strong> V1B ${(zB / 1000).toFixed(1)}k / V1A ${(zN / 1000).toFixed(1)}k &middot; <strong>0.1 µF HPF:</strong> ${fc.toFixed(1)} Hz &middot; <strong>@ 1 kHz:</strong> Bright ${fmtDb(b1k)} / Normal ${fmtDb(n1k)} dB`
    );
  }

  wireButtonGroup(jumpBtns, (b) => { vol = Number(b.dataset.volJump); render(); });
  slider.addEventListener('input', () => { vol = Number(slider.value); render(); });
  normBtn.addEventListener('click', () => { norm = !norm; render(); });
  render();
}

export function initTweed5e3UnusedJumpedPlot() {
  const root = document.querySelector('[data-5e3-plot="unused-jumped"]');
  if (!root) return;
  const plot = createCanvasPlot(root, { yRange: { min: -35, max: 0 }, yStep: 5 });
  if (!plot) return;

  const modeBtns = [...root.querySelectorAll('[data-mode]')];
  const bSlider = root.querySelector('[data-jb-slider]');
  const bVal = root.querySelector('[data-jb-value]');
  const nSlider = root.querySelector('[data-jn-slider]');
  const nVal = root.querySelector('[data-jn-value]');
  const jPresets = [...root.querySelectorAll('[data-j-preset]')];

  let mode = 'bright';
  let vb = 5;
  let vn = 5;

  function render() {
    bVal.textContent = vb.toFixed(1);
    nVal.textContent = vn.toFixed(1);
    bSlider.value = String(vb);
    nSlider.value = String(vn);
    jPresets.forEach((b) => {
      const [pb, pn] = b.dataset.jPreset.split('/').map(Number);
      b.classList.toggle('is-active', Math.abs(pb - vb) < 0.05 && Math.abs(pn - vn) < 0.05);
    });

    if (mode !== 'jumped') {
      const live = eval5e3({ mode, vb, vn, tn: 5 });
      const ref0 = eval5e3({
        mode,
        vb: mode === 'bright' ? vb : 0,
        vn: mode === 'normal' ? vn : 0,
        tn: 5,
      });
      const d1k = valueAt(FREQS, live.db, 1000);
      const d0 = valueAt(FREQS, ref0.db, 1000);
      const d80 = valueAt(FREQS, live.db, 80);

      plot.setData(
        [
          { label: 'Unused @ 0 (ref)', shortLabel: 'Unused 0', db: ref0.db, color: COLORS.refDim, dash: [5, 4], width: 1.5 },
          { label: `${mode === 'bright' ? 'Bright Only' : 'Normal Only'} B ${vb.toFixed(1)} / N ${vn.toFixed(1)}`, shortLabel: 'Live', db: live.db, color: modeColor(mode), width: 2.5 },
        ],
        { min: -35, max: 0 },
        `<strong>@ 1 kHz:</strong> ${fmtDb(d1k)} dB (${fmtDb(d1k - d0, true)} dB vs. unused 0) &middot; <strong>@ 80 Hz:</strong> ${fmtDb(d80)} dB`
      );
    } else {
      const live = eval5e3({ mode: 'jumped', vb, vn, tn: 5 });
      const refB = eval5e3({ mode: 'bright', vb, vn: 0, tn: 5 });
      const refN = eval5e3({ mode: 'normal', vb: 0, vn, tn: 5 });
      const d1k = valueAt(FREQS, live.db, 1000);
      const d80 = valueAt(FREQS, live.db, 80);
      const d5k = valueAt(FREQS, live.db, 5000);

      plot.setData(
        [
          { label: `Bright Only ${vb.toFixed(1)}/0`, shortLabel: 'Bright Only', db: refB.db, color: COLORS.bright, dash: [5, 4], width: 1.4, alpha: 0.75 },
          { label: `Normal Only 0/${vn.toFixed(1)}`, shortLabel: 'Normal Only', db: refN.db, color: COLORS.normal, dash: [5, 4], width: 1.4, alpha: 0.75 },
          { label: `Jumped B ${vb.toFixed(1)} / N ${vn.toFixed(1)}`, shortLabel: 'Jumped', db: live.db, color: COLORS.jumped, width: 2.6 },
        ],
        { min: -35, max: 0 },
        `<strong>Jumped @ 80 Hz:</strong> ${fmtDb(d80)} dB &middot; <strong>1 kHz:</strong> ${fmtDb(d1k)} dB &middot; <strong>5 kHz:</strong> ${fmtDb(d5k)} dB`
      );
    }
  }

  wireButtonGroup(modeBtns, (b) => { mode = b.dataset.mode; render(); });
  bSlider.addEventListener('input', () => { vb = Number(bSlider.value); render(); });
  nSlider.addEventListener('input', () => { vn = Number(nSlider.value); render(); });
  wireButtonGroup(jPresets, (b) => {
    const [pb, pn] = b.dataset.jPreset.split('/').map(Number);
    vb = pb; vn = pn; render();
  });
  render();
}

export function initTweed5e3ToneMillerPlot() {
  const root = document.querySelector('[data-5e3-plot="tone-miller"]');
  if (!root) return;
  const plot = createCanvasPlot(root, { yRange: { min: -50, max: 0 }, yStep: 10 });
  if (!plot) return;

  const snapBtns = [...root.querySelectorAll('[data-vol-snap]')];
  const toneSlider = root.querySelector('[data-tone-slider]');
  const toneVal = root.querySelector('[data-tone-value]');
  const toneJumps = [...root.querySelectorAll('[data-tone-jump]')];
  const millerBtn = root.querySelector('[data-miller-toggle]');

  let snap = '5';
  let tn = 5;
  let miller = true;

  function volsFor(mode) {
    if (snap === 'b9n5') return { vb: 9, vn: 5 };
    const v = Number(snap);
    if (mode === 'jumped') return { vb: v, vn: v };
    return { vb: mode === 'bright' ? v : 5, vn: mode === 'normal' ? v : 5 };
  }

  function render() {
    snapBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.volSnap === snap));
    toneVal.textContent = tn.toFixed(1);
    toneSlider.value = String(tn);
    toneJumps.forEach((b) => b.classList.toggle('is-active', Math.abs(Number(b.dataset.toneJump) - tn) < 0.05));
    millerBtn.classList.toggle('is-active', miller);
    millerBtn.setAttribute('aria-pressed', String(miller));
    millerBtn.textContent = `Miller (106 pF): ${miller ? 'ON' : 'OFF'}`;

    const vbB = volsFor('bright').vb, vnB = volsFor('bright').vn;
    const vbN = volsFor('normal').vb, vnN = volsFor('normal').vn;
    const vbJ = volsFor('jumped').vb, vnJ = volsFor('jumped').vn;

    const bright = eval5e3({ mode: 'bright', vb: vbB, vn: vnB, tn, miller });
    const normal = eval5e3({ mode: 'normal', vb: vbN, vn: vnN, tn, miller });
    const jumped = eval5e3({ mode: 'jumped', vb: vbJ, vn: vnJ, tn, miller });

    const dm10 =
      valueAt(FREQS, eval5e3({ mode: 'bright', vb: vbB, vn: vnB, tn, miller: true }).db, 10000) -
      valueAt(FREQS, eval5e3({ mode: 'bright', vb: vbB, vn: vnB, tn, miller: false }).db, 10000);

    const tag = snap === 'b9n5' ? 'B9/N5' : `vol ${snap}`;
    plot.setData(
      [
        { label: `Bright Only (${tag})`, shortLabel: 'Bright Only', db: bright.db, color: COLORS.bright, width: 2.4 },
        { label: `Normal Only (${tag})`, shortLabel: 'Normal Only', db: normal.db, color: COLORS.normal, width: 2.4 },
        { label: `Jumped (${tag})`, shortLabel: 'Jumped', db: jumped.db, color: COLORS.jumped, width: 2.4 },
      ],
      { min: -50, max: 0 },
      `<strong>@ 5 kHz:</strong> Bright ${fmtDb(valueAt(FREQS, bright.db, 5000))} / Normal ${fmtDb(valueAt(FREQS, normal.db, 5000))} / Jumped ${fmtDb(valueAt(FREQS, jumped.db, 5000))} dB &middot; <strong>&Delta;M @ 10 kHz:</strong> ${fmtDb(dm10, true)} dB`
    );
  }

  wireButtonGroup(snapBtns, (b) => { snap = b.dataset.volSnap; render(); });
  wireButtonGroup(toneJumps, (b) => { tn = Number(b.dataset.toneJump); render(); });
  toneSlider.addEventListener('input', () => { tn = Number(toneSlider.value); render(); });
  millerBtn.addEventListener('click', () => { miller = !miller; render(); });
  render();
}

export function initTweed5e3SharedCathodePlot() {
  const root = document.querySelector('[data-5e3-plot="shared-cathode"]');
  if (!root) return;
  const plot = createCanvasPlot(root, { yRange: { min: -20, max: 15 }, yStep: 5 });
  if (!plot) return;

  const slider = root.querySelector('[data-played-slider]');
  const valEl = root.querySelector('[data-played-value]');
  const presetBtns = [...root.querySelectorAll('[data-cathode-preset]')];

  let played = 5;
  let idle = 10;

  function deltaCurve(m, pVol, iVol) {
    const vb = m === 'normal' ? iVol : pVol;
    const vn = m === 'normal' ? pVol : iVol;
    const full = eval5e3({ mode: m, vb, vn, tn: 5, miller: true }).db;
    const split = evalSplitCathodeDb({ mode: m, vb, vn, tn: 5 });
    const out = new Float64Array(FREQS.length);
    for (let i = 0; i < FREQS.length; i++) out[i] = full[i] - split[i];
    return out;
  }

  function render() {
    valEl.textContent = `${played.toFixed(1)} / ${idle}`;
    slider.value = String(played);
    presetBtns.forEach((b) => {
      const [pp, pi] = b.dataset.cathodePreset.split('/').map(Number);
      b.classList.toggle('is-active', Math.abs(pp - played) < 0.05 && pi === idle);
    });

    const bright = deltaCurve('bright', played, idle);
    const normal = deltaCurve('normal', played, idle);
    const jumped = deltaCurve('jumped', played, idle);

    plot.setData(
      [
        { label: `Bright Only ${played.toFixed(1)}/${idle}`, shortLabel: 'Bright Only', db: bright, color: COLORS.bright, width: 2.4, signed: true },
        { label: `Normal Only ${played.toFixed(1)}/${idle}`, shortLabel: 'Normal Only', db: normal, color: COLORS.normal, width: 2.4, signed: true },
        { label: `Jumped ${played.toFixed(1)}/${idle}`, shortLabel: 'Jumped', db: jumped, color: COLORS.jumped, width: 2.4, signed: true },
      ],
      { min: -20, max: 15 },
      `<strong>@ 40 Hz:</strong> Bright ${fmtDb(valueAt(FREQS, bright, 40), true)} / Normal ${fmtDb(valueAt(FREQS, normal, 40), true)} / Jumped ${fmtDb(valueAt(FREQS, jumped, 40), true)} dB &middot; <strong>@ 80 Hz:</strong> Bright ${fmtDb(valueAt(FREQS, bright, 80), true)} / Normal ${fmtDb(valueAt(FREQS, normal, 80), true)} / Jumped ${fmtDb(valueAt(FREQS, jumped, 80), true)} dB`
    );
  }

  wireButtonGroup(presetBtns, (b) => {
    const [pp, pi] = b.dataset.cathodePreset.split('/').map(Number);
    played = pp; idle = pi; render();
  });
  slider.addEventListener('input', () => { played = Number(slider.value); idle = 10; render(); });
  render();
}
