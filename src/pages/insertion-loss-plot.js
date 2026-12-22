/**
 * Interactive multi-trace Bode plots for the Bench Notes article.
 * Evaluates Tone Stack Lab presets live via the MNA solver.
 */

import {
  configFromPreset,
  topologyOf,
  topologyOptions,
  resolveParams,
} from '../../tone-stack/src/models/config.js';
import { ToneStackCircuit } from '../../tone-stack/src/models/topologies.js';
import { logFrequencies, analogDirect, toDb } from '../lab/dsp/response.js';
import { SPEAKER_ICON } from './speaker-icon.js';

const F_MIN = 20;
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
};

const FONT = "500 10.5px 'IBM Plex Mono', ui-monospace, monospace";
const PAD = { left: 48, right: 14, top: 14, bottom: 26 };
const FREQ_LABELS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

const INSERTION_LOSS_SERIES = [
  {
    id: '5f6a',
    label: '5F6-A Bassman',
    color: '#e68a3e',
    driver: 'Cathode follower (1.3k)',
    after: 'RL = 2.2M, CM = 50 pF',
  },
  {
    id: '1959',
    label: '1959 Super Lead',
    color: '#f0d05c',
    driver: 'Cathode follower (1.3k)',
    after: 'RL = 2.2M, CM = 50 pF',
  },
  {
    id: 'jcm800',
    label: 'JCM800 2203',
    color: '#4fd18b',
    driver: 'Cathode follower (1.3k)',
    after: '1M Master at 10 (RW = 2.2M, CM = 50 pF)',
  },
  {
    id: 'slo100',
    label: 'SLO-100',
    color: '#45d1d8',
    driver: 'Cathode follower (1.3k)',
    after: '1M OD Master at 10 + 1M parallel (RL2)',
  },
  {
    id: 'ac30tb',
    presetId: 'ac30tb',
    label: 'AC30/6 Top Boost',
    color: '#7fb4e0',
    driver: 'Cathode follower (324 Ω)',
    after: 'RX = 220k into RL = 197k, CM = 30 pF',
  },
  {
    id: 'ac30tb-nomix',
    presetId: 'ac30tb',
    parts: { RX: 1, RL: 1.91e6 },
    dash: [6, 4],
    label: 'AC30/6 (no mixing R)',
    color: '#38bdf8',
    driver: 'Cathode follower (324 Ω)',
    after: 'RX bypassed (0 Ω), RL = 1.91M (PI only), CM = 30 pF',
  },
  {
    id: 'ods124',
    presetId: 'ods124',
    label: 'ODS #124 (Skyliner)',
    color: '#9d86f5',
    driver: 'Plate V1A (34k)',
    after: '1M Vol at 10 + 220k // 500pF',
  },
  {
    id: 'ods124-pab',
    presetId: 'ods124',
    pab: true,
    dash: [6, 4],
    label: 'ODS #124 (PAB on)',
    color: '#e879f9',
    driver: 'Plate V1A (34k)',
    after: 'PAB relay open, 1M Vol at 10 + 220k // 500pF',
  },
  {
    id: 'ab763',
    presetId: 'ab763',
    label: 'AB763 Twin Reverb',
    color: '#f26b6b',
    driver: 'Plate-driven (38k)',
    after: '1M Vol at 10, CM = 100 pF',
  },
];

const SOURCE_IMPEDANCE_SERIES = [
  {
    id: 'cf',
    presetId: '5f6a',
    rs: 1.3e3,
    label: 'Cathode follower (1.3k)',
    shortLabel: 'CF (1.3k)',
    color: '#e68a3e',
    driver: '5F6-A Bassman stack',
    after: 'R_src = 1.3k Ω, RL = 2.2M, CM = 50 pF',
  },
  {
    id: 'plate',
    presetId: '5f6a',
    rs: 38e3,
    label: 'Plate-driven (38k)',
    shortLabel: 'Plate (38k)',
    color: '#7fb4e0',
    driver: '5F6-A Bassman stack',
    after: 'R_src = 38k Ω, RL = 2.2M, CM = 50 pF',
  },
];

const MILLER_SERIES_META = [
  {
    id: 'ab763',
    label: 'AB763 Twin Reverb',
    color: '#f26b6b',
    hasBright: true,
    driver: 'Plate-driven (38k)',
    after: '1M Vol, CM = 100 pF',
  },
  {
    id: 'ods124',
    label: 'ODS #124 (Skyliner)',
    color: '#9d86f5',
    hasBright: true,
    driver: 'Plate V1A (34k)',
    after: '1M Vol, CM = 103.8 pF + 220k // 500pF',
  },
  {
    id: 'jcm800',
    label: 'JCM800 2203',
    color: '#4fd18b',
    hasBright: false,
    driver: 'Cathode follower (1.3k)',
    after: '1M Master, RW = 2.2M, CM = 50 pF',
  },
];

function fmtHz(f) {
  return f >= 1000 ? `${+(f / 1000).toFixed(f >= 10000 ? 1 : 2)}k` : `${Math.round(f)}`;
}

function fmtDb(v) {
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)} dB`;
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

function computeSeries(metaList, freqs) {
  return metaList.map((meta) => {
    const cfg = configFromPreset(meta.presetId || meta.id);
    if (cfg.knobs.volume !== undefined) cfg.knobs.volume = 10;
    if (meta.pab) cfg.pab = true;
    if (meta.rs !== undefined) cfg.rs = meta.rs;
    if (meta.parts) Object.assign(cfg.parts, meta.parts);
    const stack = new ToneStackCircuit(topologyOf(cfg), topologyOptions(cfg));
    stack.apply(resolveParams(cfg));
    const db = toDb(analogDirect(stack.circuit, freqs));
    return { ...meta, db };
  });
}

function computeYRange(series, minFloor) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of series) {
    for (let i = 0; i < s.db.length; i++) {
      const v = s.db[i];
      if (!Number.isFinite(v)) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const min = Math.min(minFloor, Math.floor((lo - 2) / 5) * 5);
  const max = Math.max(0, Math.ceil((hi + 2) / 5) * 5);
  return { min, max };
}

function hexToRgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function mountMultiTracePlot(root, {
  freqs = logFrequencies(F_MIN, F_MAX, POINT_COUNT),
  series: initialSeries,
  metaList,
  defaultDetail,
  minFloor = -35,
  fixedYRange = null,
  yStepOverride = null,
  pairCompare = false,
}) {
  const canvas = root.querySelector('[data-plot-canvas]');
  const legendEl = root.querySelector('[data-plot-legend]');
  const detailEl = root.querySelector('[data-plot-detail]');
  if (!canvas || !legendEl) return null;

  let series = initialSeries || computeSeries(metaList, freqs);
  let byId = new Map(series.map((s) => [s.id, s]));
  let yRange = fixedYRange || computeYRange(series, minFloor);

  let pinnedId = null;
  let legendHoverId = null;
  let canvasHoverId = null;
  let hoverX = null;
  let heard = null;   // what the article player plays: { id, pair }, its curve and the ones compared with it

  const legendButtons = new Map();
  for (const s of series) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'plot-legend-item';
    btn.dataset.presetId = s.id;
    btn.setAttribute('aria-pressed', 'false');
    btn.style.setProperty('--trace-color', s.color);
    btn.innerHTML = `${swatchOf(s)}<span>${s.label}</span>`;

    btn.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') {
        legendHoverId = s.id;
        syncState();
      }
    });
    btn.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && legendHoverId === s.id) {
        legendHoverId = null;
        syncState();
      }
    });
    btn.addEventListener('focus', () => {
      legendHoverId = s.id;
      syncState();
    });
    btn.addEventListener('blur', () => {
      if (legendHoverId === s.id) {
        legendHoverId = null;
        syncState();
      }
    });
    btn.addEventListener('click', () => {
      pinnedId = pinnedId === s.id ? null : s.id;
      syncState();
    });

    legendEl.appendChild(btn);
    legendButtons.set(s.id, btn);
  }

  /** The curve the reader points at or has pinned. */
  const pickedId = () => legendHoverId || canvasHoverId || pinnedId;

  function activeId() {
    return pickedId() || heard?.id;
  }

  function swatchOf(s) {
    return `<span class="plot-legend-swatch${s.dash ? ' is-dashed' : ''}" aria-hidden="true"></span>`;
  }

  /** The curve heard stands out as a pinned one does, until the reader points at another. */
  function setHeard(next) {
    if (heard?.id === next?.id) return;
    for (const [id, mark] of [[heard?.id, (s) => swatchOf(s)], [next?.id, () => SPEAKER_ICON]]) {
      if (id) legendButtons.get(id).firstElementChild.outerHTML = mark(byId.get(id));
    }
    heard = next;
    syncState();
  }

  function xOf(f, w) {
    return PAD.left + (Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN)) * (w - PAD.left - PAD.right);
  }

  function fOf(x, w) {
    const span = w - PAD.left - PAD.right;
    const t = Math.min(1, Math.max(0, (x - PAD.left) / span));
    return F_MIN * Math.exp(t * Math.log(F_MAX / F_MIN));
  }

  function yOf(v, h) {
    return PAD.top + ((yRange.max - v) / (yRange.max - yRange.min)) * (h - PAD.top - PAD.bottom);
  }

  function nearestSeries(x, y, w, h) {
    const f = fOf(x, w);
    let best = null;
    let bestDist = Infinity;
    for (const s of series) {
      const sy = yOf(valueAt(freqs, s.db, f), h);
      const d = Math.abs(sy - y);
      if (d < bestDist) {
        bestDist = d;
        best = s.id;
      }
    }
    return best;
  }

  function syncState() {
    const current = activeId();
    for (const [id, btn] of legendButtons) {
      const isPinned = pinnedId === id;
      const isActive = current === id;
      btn.setAttribute('aria-pressed', String(isPinned));
      btn.classList.toggle('is-active', isActive);
      btn.classList.toggle('is-dimmed', Boolean(current && !isActive && !heard?.pair.includes(id)));
    }

    if (detailEl) {
      const s = current ? byId.get(current) : null;
      if (s) {
        detailEl.innerHTML = `<span class="plot-detail-dot" style="background:${s.color}"></span><strong>${s.label}</strong> &middot; ${s.driver} &middot; ${s.after}`;
      } else {
        detailEl.textContent = defaultDetail;
      }
    }
    draw();
  }

  function drawFrame(ctx, w, h) {
    const yStep = yStepOverride || (yRange.max - yRange.min > 60 ? 10 : 5);
    ctx.fillStyle = COLORS.field;
    ctx.fillRect(PAD.left, PAD.top, w - PAD.left - PAD.right, h - PAD.top - PAD.bottom);

    ctx.font = FONT;
    ctx.lineWidth = 1;
    for (let dec = 10; dec <= 10000; dec *= 10) {
      for (let k = 1; k <= 9; k++) {
        const f = dec * k;
        if (f < F_MIN || f > F_MAX) continue;
        const x = Math.round(xOf(f, w)) + 0.5;
        ctx.strokeStyle = k === 1 ? COLORS.gridMajor : COLORS.gridMinor;
        ctx.beginPath();
        ctx.moveTo(x, PAD.top);
        ctx.lineTo(x, h - PAD.bottom);
        ctx.stroke();
      }
    }

    ctx.fillStyle = COLORS.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const f of FREQ_LABELS) {
      ctx.fillText(fmtHz(f), xOf(f, w), h - PAD.bottom + 7);
    }

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let v = Math.ceil(yRange.min / yStep) * yStep; v <= yRange.max + 1e-9; v += yStep) {
      const y = Math.round(yOf(v, h)) + 0.5;
      ctx.strokeStyle = v === 0 ? COLORS.zero : COLORS.gridMinor;
      ctx.beginPath();
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(w - PAD.right, y);
      ctx.stroke();
      ctx.fillText(`${v}`, PAD.left - 6, y);
    }

    ctx.save();
    ctx.translate(11, PAD.top + (h - PAD.top - PAD.bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText('dB', 0, 0);
    ctx.restore();

    ctx.strokeStyle = COLORS.border;
    ctx.strokeRect(PAD.left + 0.5, PAD.top + 0.5, w - PAD.left - PAD.right - 1, h - PAD.top - PAD.bottom - 1);
  }

  function tracePath(ctx, w, h, values) {
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < freqs.length; i++) {
      const v = values[i];
      if (!Number.isFinite(v)) {
        started = false;
        continue;
      }
      const x = xOf(freqs[i], w);
      const y = yOf(v, h);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
  }

  function drawTooltip(ctx, w, x, rows, borderColor) {
    ctx.font = FONT;
    const lineH = 16;
    const width = Math.max(...rows.map((r) => ctx.measureText(r[0]).width)) + 16;
    const boxH = rows.length * lineH + 8;
    let bx = x + 10;
    if (bx + width > w - PAD.right) bx = x - 10 - width;
    const by = PAD.top + 8;
    ctx.fillStyle = COLORS.tipBg;
    ctx.strokeStyle = borderColor;
    ctx.fillRect(bx, by, width, boxH);
    ctx.strokeRect(bx + 0.5, by + 0.5, width - 1, boxH - 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    rows.forEach((r, i) => {
      ctx.fillStyle = r[1];
      ctx.fillText(r[0], bx + 8, by + 5 + i * lineH);
    });
  }

  function draw() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    drawFrame(ctx, w, h);

    const current = activeId();
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.left, PAD.top, w - PAD.left - PAD.right, h - PAD.top - PAD.bottom);
    ctx.clip();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const idleAlpha = pairCompare ? 0.85 : 0.48;
    const idleWidth = pairCompare ? 2.1 : 1.8;

    for (const s of series) {
      if (s.id === current) continue;
      tracePath(ctx, w, h, s.db);
      ctx.setLineDash(s.dash ?? []);
      const faded = current && !heard?.pair.includes(s.id);
      ctx.strokeStyle = hexToRgba(s.color, faded ? 0.18 : idleAlpha);
      ctx.lineWidth = faded ? 1.3 : idleWidth;
      ctx.stroke();
    }

    if (current) {
      const s = byId.get(current);
      if (s) {
        tracePath(ctx, w, h, s.db);
        ctx.setLineDash(s.dash ?? []);
        ctx.strokeStyle = hexToRgba(s.color, 0.28);
        ctx.lineWidth = 6.5;
        ctx.stroke();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    ctx.restore();

    if (hoverX !== null && hoverX >= PAD.left && hoverX <= w - PAD.right) {
      const f = fOf(hoverX, w);
      const x = Math.round(hoverX) + 0.5;
      ctx.strokeStyle = COLORS.cursor;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, h - PAD.bottom);
      ctx.stroke();
      ctx.setLineDash([]);

      if (pairCompare && !pickedId() && series.length === 2) {
        const [a, b] = series;
        const va = valueAt(freqs, a.db, f);
        const vb = valueAt(freqs, b.db, f);
        for (const [s, v] of [[a, va], [b, vb]]) {
          const dotY = yOf(v, h);
          if (dotY >= PAD.top && dotY <= h - PAD.bottom) {
            ctx.fillStyle = s.color;
            ctx.beginPath();
            ctx.arc(hoverX, dotY, 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        drawTooltip(
          ctx,
          w,
          x,
          [
            [`${fmtHz(f)} Hz`, COLORS.tipText],
            [`${a.shortLabel || a.label}: ${fmtDb(va)}`, a.color],
            [`${b.shortLabel || b.label}: ${fmtDb(vb)}`, b.color],
            [`Diff: ${fmtDb(vb - va)}`, COLORS.tipText],
          ],
          COLORS.border
        );
      } else if (current) {
        const target = byId.get(current);
        if (target) {
          const val = valueAt(freqs, target.db, f);
          const dotY = yOf(val, h);
          if (dotY >= PAD.top && dotY <= h - PAD.bottom) {
            ctx.fillStyle = target.color;
            ctx.beginPath();
            ctx.arc(hoverX, dotY, 4, 0, Math.PI * 2);
            ctx.fill();
          }
          drawTooltip(
            ctx,
            w,
            x,
            [
              [`${fmtHz(f)} Hz`, COLORS.tipText],
              [`${target.label}: ${fmtDb(val)}`, target.color],
            ],
            target.color
          );
        }
      }
    }
  }

  function updatePointer(e) {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < PAD.left || x > rect.width - PAD.right || y < PAD.top || y > rect.height - PAD.bottom) {
      hoverX = null;
      canvasHoverId = null;
      syncState();
      return;
    }
    hoverX = x;
    canvasHoverId = pairCompare || pinnedId ? null : nearestSeries(x, y, rect.width, rect.height);
    syncState();
  }

  canvas.addEventListener('pointermove', updatePointer);
  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < PAD.left || x > rect.width - PAD.right || y < PAD.top || y > rect.height - PAD.bottom) return;
    if (!pairCompare && e.pointerType !== 'mouse') {
      const hit = nearestSeries(x, y, rect.width, rect.height);
      if (hit) pinnedId = hit;
    }
    updatePointer(e);
  });
  canvas.addEventListener('pointerleave', () => {
    hoverX = null;
    canvasHoverId = null;
    syncState();
  });

  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pinnedId) {
      pinnedId = null;
      syncState();
    }
  });

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => draw()).observe(canvas);
  } else {
    window.addEventListener('resize', draw);
  }

  syncState();

  // Examples of this graph's own curves (`data-listen-traces`: one per slot) mark the one playing.
  for (const link of document.querySelectorAll('a[data-listen-traces]')) {
    const pair = JSON.parse(link.dataset.listenTraces);
    if (!pair.every((id) => legendButtons.has(id))) continue;
    link.addEventListener('listen', ({ detail: { state, slot } }) => {
      if (state === 'playing') setHeard({ id: pair[slot], pair });
      else if (heard?.pair.join() === pair.join()) setHeard(null);
    });
  }

  return {
    setSeries(nextSeries) {
      series = nextSeries;
      byId = new Map(series.map((s) => [s.id, s]));
      if (!fixedYRange) yRange = computeYRange(series, minFloor);
      syncState();
    },
  };
}

export function initInsertionLossPlot() {
  const root = document.querySelector('[data-insertion-loss-plot]');
  if (!root) return;
  mountMultiTracePlot(root, {
    metaList: INSERTION_LOSS_SERIES,
    defaultDetail: 'Hover or tap a legend button to highlight an amp.',
    minFloor: -35,
  });
}

export function initSourceImpedancePlot() {
  const root = document.querySelector('[data-source-impedance-plot]');
  if (!root) return;
  mountMultiTracePlot(root, {
    metaList: SOURCE_IMPEDANCE_SERIES,
    defaultDetail: 'Hover the graph to read both levels and the difference, or tap a legend button to isolate one trace.',
    minFloor: -20,
    pairCompare: true,
  });
}

export function initMillerPlot() {
  const root = document.querySelector('[data-miller-plot]');
  if (!root) return;

  const slider = root.querySelector('[data-miller-volume]');
  const readout = root.querySelector('[data-miller-volume-value]');
  const jumpButtons = Array.from(root.querySelectorAll('[data-miller-jump]'));
  const brightToggle = root.querySelector('[data-miller-bright]');
  const freqs = logFrequencies(F_MIN, F_MAX, 160);

  let brightOn = false;

  const circuitCache = new Map();
  function getPair(meta, bright) {
    const key = `${meta.id}:${bright ? '1' : '0'}`;
    let entry = circuitCache.get(key);
    if (!entry) {
      const cfgOn = configFromPreset(meta.id);
      cfgOn.bright = bright;
      cfgOn.miller = true;
      const cfgOff = configFromPreset(meta.id);
      cfgOff.bright = bright;
      cfgOff.miller = false;
      entry = {
        cfgOn,
        cfgOff,
        stackOn: new ToneStackCircuit(topologyOf(cfgOn), topologyOptions(cfgOn)),
        stackOff: new ToneStackCircuit(topologyOf(cfgOff), topologyOptions(cfgOff)),
      };
      circuitCache.set(key, entry);
    }
    return entry;
  }

  function computeAt(vol) {
    return MILLER_SERIES_META.map((meta) => {
      const useBright = meta.hasBright && brightOn;
      const { cfgOn, cfgOff, stackOn, stackOff } = getPair(meta, useBright);
      cfgOn.knobs.volume = vol;
      cfgOff.knobs.volume = vol;
      stackOn.apply(resolveParams(cfgOn));
      stackOff.apply(resolveParams(cfgOff));
      const dbOn = toDb(analogDirect(stackOn.circuit, freqs));
      const dbOff = toDb(analogDirect(stackOff.circuit, freqs));
      const db = new Float64Array(freqs.length);
      for (let i = 0; i < freqs.length; i++) db[i] = dbOn[i] - dbOff[i];
      const brightLabel = meta.hasBright ? (useBright ? ', Bright ON' : ', Bright OFF') : '';
      return { ...meta, after: `${meta.after}${brightLabel}`, db };
    });
  }

  const initialVol = slider ? Number(slider.value) : 7;
  const plot = mountMultiTracePlot(root, {
    freqs,
    series: computeAt(initialVol),
    defaultDetail: 'Drag Volume / Master from 1 to 10 to see Miller loss peak near the middle of the track.',
    fixedYRange: { min: -12, max: 0 },
    yStepOverride: 2,
  });
  if (!plot || !slider) return;

  function render(vol) {
    const clamped = Math.min(10, Math.max(1, vol));
    slider.value = String(clamped);
    if (readout) readout.textContent = Number.isInteger(clamped) ? `${clamped}.0` : clamped.toFixed(1);
    for (const btn of jumpButtons) {
      btn.classList.toggle('is-active', Math.abs(Number(btn.dataset.millerJump) - clamped) < 0.05);
    }
    if (brightToggle) {
      brightToggle.setAttribute('aria-pressed', String(brightOn));
      brightToggle.classList.toggle('is-active', brightOn);
      brightToggle.textContent = brightOn ? 'Bright: ON' : 'Bright: OFF';
    }
    plot.setSeries(computeAt(clamped));
  }

  slider.addEventListener('input', () => render(Number(slider.value)));
  for (const btn of jumpButtons) {
    btn.addEventListener('click', () => render(Number(btn.dataset.millerJump)));
  }
  if (brightToggle) {
    brightToggle.addEventListener('click', () => {
      brightOn = !brightOn;
      render(Number(slider.value));
    });
  }
  render(initialVol);
}
