/**
 * Interactive Bode plots for the Bright Cap & Miller Capacitance Bench Note.
 * Evaluates Gain Control Lab circuits live via GainCircuit and analogDirect.
 */

import {
  configFromPreset,
  resolveParams,
  topologyOptions,
} from '../../gain-control/src/models/config.js';
import { GainCircuit } from '../../gain-control/src/models/topologies.js';
import { logFrequencies, analogDirect, toDb } from '../lab/dsp/response.js';
import { followListen, markLegend, setListen, stockHref, strokeCurve, testBedHref } from './bright-cap-listen.js';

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
};

const FONT = "500 10.5px 'IBM Plex Mono', ui-monospace, monospace";
const PAD = { left: 48, right: 14, top: 14, bottom: 26 };
const FREQ_LABELS = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

const PLOT_DEFS = Object.freeze({
  'miller-testbed': Object.freeze({
    preset: 'jcm800',
    defaultGain: 5,
    jumps: Object.freeze([2, 5, 7.22, 8, 10]),
    brightLabel: '100 pF bright cap on',
    cmValuePf: 100,
    labHref: ({ gain, miller }) => testBedHref({ gain, cm: miller ? 100e-12 : 0, parts: 'cb=100p', b: 'bs=0' }),
    listenTitle: '100 pF on a flat test bed',
    capOnNote: 'With 100 pF bright cap',
    capOffNote: 'Bright cap off',
    configure(cfg) {
      cfg.parts.RK = 1.5e3;
      cfg.branches.cathodeCap = false;
      cfg.peaker = 'off';
      cfg.parts.CB = 100e-12;
      cfg.parts.CM = 100e-12;
    },
  }),
  'jcm800-stock': Object.freeze({
    preset: 'jcm800',
    defaultGain: 7,
    jumps: Object.freeze([2, 5, 6, 7, 8, 10]),
    brightLabel: '1 nF bright cap on',
    cmValuePf: 20,
    labHref: ({ gain, miller }) => stockHref({ preset: 'jcm800', gain, miller }),
    listenTitle: 'Stock JCM800 2203',
    capOnNote: 'With 1 nF bright cap',
    capOffNote: 'Bright cap off',
    configure() {},   // the lab's default JCM800, peaker and cathode cap included
  }),
});

function fmtHz(f) {
  return f >= 1000 ? `${+(f / 1000).toFixed(f >= 10000 ? 1 : 2)}k` : `${Math.round(f)}`;
}

function fmtDb(v) {
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} dB`;
}

function fmtGain(g) {
  return Number.isInteger(g) ? String(g) : g.toFixed(2).replace(/0$/, '');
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

function evalTrace(def, freqs, gain, brightOn, millerOn, norm1k) {
  const cfg = configFromPreset(def.preset);
  def.configure(cfg);
  cfg.knobs.gain = gain;
  cfg.brightOn = brightOn;
  cfg.branches.miller = millerOn;
  const params = resolveParams(cfg);
  const gc = new GainCircuit('gain', topologyOptions(cfg));
  gc.apply(params);
  const rawDb = toDb(analogDirect(gc.circuit, freqs));
  const rawAt1k = valueAt(freqs, rawDb, 1000);
  const ref = norm1k ? rawAt1k : 0;
  const db = new Float64Array(rawDb.length);
  for (let i = 0; i < rawDb.length; i++) db[i] = rawDb[i] - ref;
  const rTotal = params.RGP;
  const rBot = params.gain * rTotal;
  const rTop = rTotal - rBot;
  return { db, rawAt1k, rTop, rBot };
}

function fmtOhms(ohms) {
  if (ohms >= 1e6) return `${(ohms / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
  if (ohms >= 1e3) return `${Math.round(ohms / 1e3)}k`;
  return `${Math.round(ohms)} Ω`;
}

function mountComparisonPlot(root, def) {
  const canvas = root.querySelector('[data-plot-canvas]');
  const detailEl = root.querySelector('[data-plot-detail]');
  const slider = root.querySelector('[data-gain-slider]');
  const valueEl = root.querySelector('[data-gain-value]');
  const jumpBtns = Array.from(root.querySelectorAll('[data-gain-jump]'));
  const cmBtn = root.querySelector('[data-toggle-cm]');
  const normBtn = root.querySelector('[data-toggle-norm]');
  if (!canvas) return null;

  const freqs = logFrequencies(F_MIN, F_MAX, POINT_COUNT);
  const state = {
    gain: def.defaultGain,
    millerOn: true,
    norm1k: false,
    showOn: true,
    showOff: true,
    hoverFreq: null,
  };

  let traceOn = null;
  let traceOff = null;
  const legendBtns = Array.from(root.querySelectorAll('[data-trace-toggle]'));
  const normNoteEl = root.querySelector('[data-norm-note]');
  const linkEl = root.querySelector('[data-plot-listen]');
  const listening = followListen(linkEl, ['on', 'off'], () => { updateUi(); draw(); });

  function recompute() {
    traceOn = evalTrace(def, freqs, state.gain, true, state.millerOn, state.norm1k);
    traceOff = evalTrace(def, freqs, state.gain, false, state.millerOn, state.norm1k);
    updateUi();
    draw();
  }

  function updateUi() {
    if (slider) slider.value = String(state.gain);
    if (valueEl) valueEl.textContent = fmtGain(state.gain);
    for (const btn of jumpBtns) {
      const target = Number(btn.dataset.gainJump);
      btn.classList.toggle('is-active', Math.abs(target - state.gain) < 0.03);
    }
    if (cmBtn) {
      cmBtn.classList.toggle('is-active', state.millerOn);
      cmBtn.setAttribute('aria-pressed', String(state.millerOn));
      cmBtn.textContent = `C_miller (${def.cmValuePf} pF): ${state.millerOn ? 'ON' : 'OFF'}`;
    }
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
    for (const btn of legendBtns) {
      const key = btn.dataset.traceToggle;
      const active = key === 'on' ? state.showOn : state.showOff;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-dimmed', !active && listening.heard !== key);
      markLegend(btn, listening.heard === key);
    }
    setListen(
      linkEl,
      def.labHref({ gain: state.gain, miller: state.millerOn }),
      `${def.listenTitle}, Gain ${fmtGain(state.gain)}`,
    );
    if (detailEl && traceOn && traceOff) {
      const on10k = valueAt(freqs, traceOn.db, 10000);
      const off10k = valueAt(freqs, traceOff.db, 10000);
      const diff10k = on10k - off10k;
      const cmText = state.millerOn ? `C_miller ${def.cmValuePf} pF` : 'C_miller off';
      detailEl.innerHTML =
        `<strong>Gain ${fmtGain(state.gain)}</strong> · ${fmtOhms(traceOn.rTop)} above / ${fmtOhms(traceOn.rBot)} below · ${cmText} · ` +
        `10 kHz: <span style="color:${COLORS.capOn}">cap on ${fmtDb(on10k)}</span>, ` +
        `<span style="color:${COLORS.capOff}">off ${fmtDb(off10k)}</span> ` +
        `(Δ ${fmtDb(diff10k)})`;
    }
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
      if (f === 20 && w < 420) continue;
      if (f === 200 && w < 420) continue;
      if (f === 2000 && w < 420) continue;
      ctx.fillText(fmtHz(f), xOf(f), PAD.top + ph + 8);
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.left, PAD.top, pw, ph);
    ctx.clip();

    const { heard } = listening;
    function strokeTrace(id, db, color, dash) {
      const path = new Path2D();
      for (let i = 0; i < freqs.length; i++) {
        const y = PAD.top + ((yMax - db[i]) / (yMax - yMin)) * ph;
        path.lineTo(xOf(freqs[i]), y);
      }
      strokeCurve(ctx, path, { id, heard, color, width: 2.4, dash });
    }

    if ((state.showOff || heard === 'off') && traceOff) strokeTrace('off', traceOff.db, COLORS.capOff, [6, 4]);
    if ((state.showOn || heard === 'on') && traceOn) strokeTrace('on', traceOn.db, COLORS.capOn, []);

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

  if (slider) {
    slider.addEventListener('input', () => {
      state.gain = Number(slider.value);
      recompute();
    });
  }
  for (const btn of jumpBtns) {
    btn.addEventListener('click', () => {
      state.gain = Number(btn.dataset.gainJump);
      recompute();
    });
  }
  if (cmBtn) {
    cmBtn.addEventListener('click', () => {
      state.millerOn = !state.millerOn;
      recompute();
    });
  }
  if (normBtn) {
    normBtn.addEventListener('click', () => {
      state.norm1k = !state.norm1k;
      recompute();
    });
  }
  for (const btn of legendBtns) {
    btn.addEventListener('click', () => {
      const key = btn.dataset.traceToggle;
      if (key === 'on') state.showOn = !state.showOn;
      else state.showOff = !state.showOff;
      if (!state.showOn && !state.showOff) {
        state.showOn = true;
        state.showOff = true;
      }
      updateUi();
      draw();
    });
  }

  function freqFromPointer(e) {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const pw = rect.width - PAD.left - PAD.right;
    if (x < PAD.left || x > PAD.left + pw) return null;
    const t = (x - PAD.left) / pw;
    return F_MIN * Math.pow(F_MAX / F_MIN, t);
  }

  canvas.addEventListener('pointermove', (e) => {
    state.hoverFreq = freqFromPointer(e);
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
  return { recompute };
}

export function initBrightCapPlots() {
  for (const el of document.querySelectorAll('[data-bright-cap-plot]')) {
    const id = el.dataset.brightCapPlot;
    const def = PLOT_DEFS[id];
    if (def) mountComparisonPlot(el, def);
  }
}
