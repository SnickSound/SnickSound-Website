/**
 * Bode plot renderer (magnitude + optional phase) on HTML canvas.
 * Draws analog H(jω) with hover/touch crosshair readout.
 *
 * Optional layers:
 * - Spectrum (`setSpectrum`): output dBFS behind curves, auto-scaled in 10 dB steps (2 s hold).
 * - Ghost (`update`'s `ghost`): dashed trace with volume/master at 10.
 * - Sweep (`update`'s `sweep`): thin labelled traces, one per setting of a knob.
 * - A/B (`update`'s `other`): solid blue trace when the other side differs.
 * - Markers & tuning (`setMarkers`, `setTuning`): test-signal frequencies; click/drag/keys tune.
 */

const F_MIN = 20, F_MAX = 20000;
const COLORS = {
  field: "#0f1d2c",
  border: "rgba(100,125,148,0.45)",
  gridMajor: "rgba(100,125,148,0.42)",
  gridMinor: "rgba(100,125,148,0.16)",
  label: "#8ea3b7",
  trace: "#e68a3e",
  glow: "rgba(230,138,62,0.28)",
  ghost: "rgba(230,138,62,0.45)",
  sweep: "rgba(184,197,209,0.55)",
  other: "#7fb4e0",
  zero: "rgba(237,232,220,0.35)",
  cursor: "rgba(237,232,220,0.55)",
  tipBg: "rgba(9,17,26,0.92)",
  tipText: "#ede8dc",
  fftFill: "rgba(100,125,148,0.20)",
  fftLine: "rgba(142,163,183,0.55)",
  fftLabel: "rgba(142,163,183,0.85)",
};
const FFT_TOP_MARGIN_DB = 2;
const FFT_SCALE_HOLD_S = 2;
const FONT = "500 10.5px 'IBM Plex Mono', ui-monospace, monospace";
const PAD = { left: 48, right: 14, top: 12, bottom: 24 };

const FREQ_LABELS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const fmtHz = (f) => (f >= 1000 ? `${+(f / 1000).toFixed(f >= 10000 ? 1 : 2)}k` : `${Math.round(f)}`);

export function createBodePlot({ magCanvas, phaseCanvas }) {
  let data = null;
  let showPhase = false;
  phaseCanvas.hidden = true;
  Object.assign(magCanvas.dataset, { ghost: "off", sweep: "off", other: "off", spectrum: "off", spectrumProbes: "", markers: "", tuning: "false" });
  let hoverX = null;
  let magRange = { min: -40, max: 6 };
  let spectrum = null;     // { levels: dBFS per analyser bin, binHz } or null
  let fftOffset = null;    // dBFS at the curve's 0 dB line (a multiple of 10)
  let fftQuietSince = 0;   // when the spectrum last fit 10 dB lower (s)
  let markers = null;      // [{ hz, label, hint? }] or null
  let tuning = null;       // { hz: () => number, onTune: (hz) => void } or null
  let tunePress = null;    // the pointer tuning right now: { id, touch, x0, moved }

  const xOf = (f, w) => PAD.left + (Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN)) * (w - PAD.left - PAD.right);
  const fOf = (x, w) => F_MIN * Math.exp(((x - PAD.left) / (w - PAD.left - PAD.right)) * Math.log(F_MAX / F_MIN));

  function prepare(canvas) {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function drawFrame(ctx, w, h, yMin, yMax, yStep, yLabel) {
    const yOf = (v) => PAD.top + ((yMax - v) / (yMax - yMin)) * (h - PAD.top - PAD.bottom);
    ctx.fillStyle = COLORS.field;
    ctx.fillRect(PAD.left, PAD.top, w - PAD.left - PAD.right, h - PAD.top - PAD.bottom);

    ctx.font = FONT;
    ctx.lineWidth = 1;
    // Vertical grid: 1-2-…-9 per decade.
    for (let dec = 10; dec <= 10000; dec *= 10) {
      for (let k = 1; k <= 9; k++) {
        const f = dec * k;
        if (f < F_MIN || f > F_MAX) continue;
        const x = Math.round(xOf(f, w)) + 0.5;
        ctx.strokeStyle = k === 1 ? COLORS.gridMajor : COLORS.gridMinor;
        ctx.beginPath(); ctx.moveTo(x, PAD.top); ctx.lineTo(x, h - PAD.bottom); ctx.stroke();
      }
    }
    ctx.fillStyle = COLORS.label;
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    for (const f of FREQ_LABELS) ctx.fillText(fmtHz(f), xOf(f, w), h - PAD.bottom + 6);

    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    for (let v = Math.ceil(yMin / yStep) * yStep; v <= yMax + 1e-9; v += yStep) {
      const y = Math.round(yOf(v)) + 0.5;
      ctx.strokeStyle = v === 0 ? COLORS.zero : COLORS.gridMinor;
      ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(w - PAD.right, y); ctx.stroke();
      ctx.fillText(`${v}`, PAD.left - 6, y);
    }
    ctx.save();
    ctx.translate(11, PAD.top + (h - PAD.top - PAD.bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();

    ctx.strokeStyle = COLORS.border;
    ctx.strokeRect(PAD.left + 0.5, PAD.top + 0.5, w - PAD.left - PAD.right - 1, h - PAD.top - PAD.bottom - 1);
    return yOf;
  }

  function trace(ctx, w, yOf, freqs, values) {
    ctx.save();
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < freqs.length; i++) {
      if (freqs[i] > F_MAX || !Number.isFinite(values[i])) { started = false; continue; }
      const x = xOf(freqs[i], w), y = yOf(values[i]);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.lineJoin = "round";
    ctx.strokeStyle = COLORS.glow; ctx.lineWidth = 6; ctx.stroke();
    ctx.strokeStyle = COLORS.trace; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.restore();
  }

  function ghostTrace(ctx, w, yOf, freqs, values) {
    ctx.save();
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < freqs.length; i++) {
      if (freqs[i] > F_MAX || !Number.isFinite(values[i])) { started = false; continue; }
      const x = xOf(freqs[i], w), y = yOf(values[i]);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.lineJoin = "round";
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = COLORS.ghost; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.restore();
  }

  function otherTrace(ctx, w, yOf, freqs, values) {
    ctx.save();
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < freqs.length; i++) {
      if (freqs[i] > F_MAX || !Number.isFinite(values[i])) { started = false; continue; }
      const x = xOf(freqs[i], w), y = yOf(values[i]);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.lineJoin = "round";
    ctx.strokeStyle = COLORS.other; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.restore();
  }

  /**
   * The sweep's traces, each labelled on its own line at the left. A label too close to the
   * one under it moves right, so both stay readable.
   */
  function sweepTraces(ctx, w, yOf, freqs, sweep) {
    ctx.save();
    ctx.strokeStyle = COLORS.sweep;
    ctx.lineWidth = 1.1;
    ctx.lineJoin = "round";
    for (const { db } of sweep) {
      ctx.beginPath();
      freqs.forEach((f, i) => { if (i === 0) ctx.moveTo(xOf(f, w), yOf(db[i])); else ctx.lineTo(xOf(f, w), yOf(db[i])); });
      ctx.stroke();
    }
    ctx.font = "500 9.5px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    const placed = [];
    for (const { label, db } of sweep) {
      const width = ctx.measureText(label).width + 6;
      let x = PAD.left + 10, y = yOf(valueAt(freqs, db, fOf(x + width / 2, w)));
      while (placed.some((p) => Math.abs(p.y - y) < 12 && x < p.x + p.width + 4) && x < w / 2) {
        x += 6;
        y = yOf(valueAt(freqs, db, fOf(x + width / 2, w)));
      }
      placed.push({ x, y, width });
      ctx.fillStyle = COLORS.field;
      ctx.fillRect(x, y - 6, width, 12);
      ctx.fillStyle = COLORS.label;
      ctx.fillText(label, x + 3, y);
    }
    ctx.restore();
  }

  /** Bottom-left reference tag (`row` 0 = bottom); `label` is text or `sideLabel`. */
  function drawTag(ctx, w, h, label, { color, dash, row = 0 }) {
    ctx.save();
    ctx.font = "500 10px 'IBM Plex Mono', ui-monospace, monospace";
    if (typeof label !== "string") {
      const room = w - PAD.left - PAD.right - 8 - 26 - 8;
      const fits = (t) => ctx.measureText(t).width <= room;
      let text = [label.label, label.short].find(fits);
      if (!text) {
        // The name gives way, letter by letter; the side and its mods stay.
        let name = label.name;
        while (name.length > 4 && !fits(`${label.side}${name}…${label.mods}`)) name = name.slice(0, -1);
        text = `${label.side}${name.trimEnd()}…${label.mods}`;
      }
      label = text;
    }
    const x = PAD.left + 8, y = h - PAD.bottom - 8 - row * 18;
    ctx.fillStyle = COLORS.tipBg;
    ctx.fillRect(x - 4, y - 11, ctx.measureText(label).width + 34, 14);
    ctx.strokeStyle = color;
    ctx.lineWidth = dash ? 1.4 : 1.6;
    ctx.setLineDash(dash ?? []);
    ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + 20, y - 4); ctx.stroke();
    ctx.fillStyle = COLORS.label;
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(label, x + 26, y - 4);
    ctx.restore();
  }

  function clipRect(ctx, w, h) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.left, PAD.top, w - PAD.left - PAD.right, h - PAD.top - PAD.bottom);
    ctx.clip();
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

  function updateMagRange() {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < data.freqs.length; i++) {
      const f = data.freqs[i], v = data.response.db[i];
      if (f < F_MIN || f > F_MAX || !Number.isFinite(v)) continue;
      lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    // The ghost (louder than the curve) sets the top too, so it stays in view.
    if (data.ghost) {
      for (let i = 0; i < data.freqs.length; i++) {
        const f = data.freqs[i], v = data.ghost.db[i];
        if (f >= F_MIN && f <= F_MAX && Number.isFinite(v)) hi = Math.max(hi, v);
      }
    }
    for (const ref of [...(data.sweep ?? []), ...(data.other ? [data.other] : [])]) {
      for (let i = 0; i < data.freqs.length; i++) {
        const f = data.freqs[i], v = ref.db[i];
        if (f < F_MIN || f > F_MAX || !Number.isFinite(v)) continue;
        lo = Math.min(lo, v); hi = Math.max(hi, v);
      }
    }
    magRange = {
      min: Math.max(-120, Math.min(-40, Math.floor((lo - 3) / 10) * 10)),
      max: Math.max(6, Math.ceil((hi + 2) / 5) * 5),
    };
  }

  /** The spectrum's level (dBFS) at f: between bins, interpolated; over a pixel wider than a bin, its loudest. */
  function levelAt(f0, f1) {
    const { levels, binHz } = spectrum, n = levels.length;
    const a = f0 / binHz, b = f1 / binHz;
    if (b - a < 1) {
      const k = Math.min(n - 2, Math.max(0, Math.floor((a + b) / 2))), t = (a + b) / 2 - k;
      return levels[k] + Math.min(1, Math.max(0, t)) * (levels[k + 1] - levels[k]);
    }
    let m = -Infinity;
    for (let k = Math.max(0, Math.floor(a)); k <= Math.min(n - 1, Math.ceil(b)); k++) if (levels[k] > m) m = levels[k];
    return m;
  }

  function peakNear(f) {
    const { levels, binHz } = spectrum, k = Math.round(f / binHz);
    return Math.max(levels[k - 1] ?? -Infinity, levels[k] ?? -Infinity, levels[k + 1] ?? -Infinity);
  }

  function updateScale(peak) {
    const want = Math.ceil((peak + FFT_TOP_MARGIN_DB - magRange.max) / 10) * 10;
    const now = performance.now() / 1000;
    if (fftOffset === null || want > fftOffset) { fftOffset = want; fftQuietSince = now; return; }
    if (want === fftOffset) { fftQuietSince = now; return; }
    if (now - fftQuietSince > FFT_SCALE_HOLD_S) { fftOffset -= 10; fftQuietSince = now; }
  }

  function drawSpectrum(ctx, w, h, yOf, yStep) {
    if (!spectrum) return;
    const left = PAD.left, right = w - PAD.right, bottom = h - PAD.bottom;
    const pts = [];
    let peak = -Infinity;
    for (let x = left; x <= right; x += 1) {
      const v = levelAt(fOf(x - 0.5, w), fOf(x + 0.5, w));
      pts.push(v);
      if (v > peak) peak = v;
    }
    if (!Number.isFinite(peak)) return;
    updateScale(peak);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(left, bottom);
    pts.forEach((v, i) => ctx.lineTo(left + i, Number.isFinite(v) ? Math.min(bottom, yOf(v - fftOffset)) : bottom));
    ctx.lineTo(right, bottom);
    ctx.closePath();
    ctx.fillStyle = COLORS.fftFill;
    ctx.fill();
    ctx.beginPath();
    pts.forEach((v, i) => {
      const y = Number.isFinite(v) ? Math.min(bottom, yOf(v - fftOffset)) : bottom;
      if (i === 0) ctx.moveTo(left, y); else ctx.lineTo(left + i, y);
    });
    ctx.strokeStyle = COLORS.fftLine;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Its own dBFS scale, labelled inside the right edge on the curve's grid lines.
    ctx.font = "500 9.5px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.fillStyle = COLORS.fftLabel;
    ctx.textAlign = "right"; ctx.textBaseline = "bottom";
    for (let v = Math.ceil(magRange.min / yStep) * yStep; v <= magRange.max + 1e-9; v += yStep) {
      if ((v + fftOffset) % 10 !== 0) continue;
      const y = yOf(v);
      if (y < PAD.top + 34 || y > bottom - 2) continue;   // clear of the tag
      ctx.fillText(`${v + fftOffset}`, right - 4, y - 1);
    }
    ctx.restore();

    ctx.save();
    ctx.font = "500 10px 'IBM Plex Mono', ui-monospace, monospace";
    const tag = "Output spectrum · dBFS scale at right";
    const tagX = w - PAD.right - 8;
    const tagY = PAD.top + 7;
    const tw = ctx.measureText(tag).width;
    const swX = tagX - tw - 13;
    ctx.fillStyle = COLORS.fftFill;
    ctx.strokeStyle = COLORS.fftLine;
    ctx.fillRect(swX, tagY + 1, 8, 8);
    ctx.strokeRect(swX + 0.5, tagY + 1.5, 7, 7);
    ctx.fillStyle = COLORS.label;
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.fillText(tag, tagX, tagY);
    ctx.restore();
  }

  /**
   * Each marker: a dashed amber line, a dot on the curve, a label with the
   * curve's dB. Every line first, then the labels, so no line crosses one.
   */
  function drawMarkers(ctx, w, h, yOf, freqs, db) {
    if (!markers) return;
    ctx.save();
    ctx.font = FONT;
    const shown = markers.filter((m) => m.hz >= F_MIN && m.hz <= F_MAX)
      .map((m) => ({ ...m, x: Math.round(xOf(m.hz, w)) + 0.5, v: valueAt(freqs, db, m.hz) }));
    for (const m of shown) {
      ctx.strokeStyle = COLORS.trace;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(m.x, PAD.top); ctx.lineTo(m.x, h - PAD.bottom); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = COLORS.trace;
      ctx.beginPath(); ctx.arc(m.x, yOf(m.v), 4, 0, 2 * Math.PI); ctx.fill();
    }
    shown.forEach((m, i) => {
      const rows = [`${m.label} · ${m.v.toFixed(1)} dB`];
      const out = spectrum ? peakNear(m.hz) : NaN;
      if (Number.isFinite(out)) rows.push(`output ${out.toFixed(1)} dBFS`);
      if (m.hint) rows.push(m.hint);
      const lineH = 15;
      const width = Math.max(...rows.map((r) => ctx.measureText(r).width)) + 16;
      const boxH = rows.length * lineH + 8;
      let bx = m.x + 8;
      if (bx + width > w - PAD.right) bx = m.x - 8 - width;
      bx = Math.max(PAD.left + 2, Math.min(bx, w - PAD.right - 2 - width));
      const low = yOf(m.v) > (PAD.top + h - PAD.bottom) / 2;
      const by = low ? PAD.top + 26 + i * (boxH + 4) : h - PAD.bottom - 8 - boxH - i * (boxH + 4);
      ctx.fillStyle = COLORS.tipBg;
      ctx.strokeStyle = COLORS.trace;
      ctx.fillRect(bx, by, width, boxH);
      ctx.strokeRect(bx + 0.5, by + 0.5, width - 1, boxH - 1);
      ctx.fillStyle = COLORS.tipText;
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      rows.forEach((r, k) => ctx.fillText(r, bx + 8, by + 5 + k * lineH));
    });
    ctx.restore();
  }

  function drawCursor(ctx, w, h, rows) {
    if (hoverX === null || hoverX < PAD.left || hoverX > w - PAD.right) return;
    const x = Math.round(hoverX) + 0.5;
    ctx.strokeStyle = COLORS.cursor;
    ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(x, PAD.top); ctx.lineTo(x, h - PAD.bottom); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = FONT;
    const text = (r) => (typeof r === "string" ? r : r[0]);
    const lineH = 15;
    const width = Math.max(...rows.map((r) => ctx.measureText(text(r)).width)) + 16;
    const boxH = rows.length * lineH + 8;
    let bx = x + 10;
    if (bx + width > w - PAD.right) bx = x - 10 - width;
    const by = PAD.top + 8;
    ctx.fillStyle = COLORS.tipBg;
    ctx.strokeStyle = COLORS.trace;
    ctx.fillRect(bx, by, width, boxH);
    ctx.strokeRect(bx + 0.5, by + 0.5, width - 1, boxH - 1);
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    rows.forEach((r, i) => {
      ctx.fillStyle = typeof r === "string" ? COLORS.tipText : r[1];
      ctx.fillText(text(r), bx + 8, by + 5 + i * lineH);
    });
  }

  function draw() {
    if (!data) return;
    const { freqs, response, ghost, sweep, other } = data;
    const fmtDb = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)} dB`;

    {
      const { ctx, w, h } = prepare(magCanvas);
      const yStep = magRange.max - magRange.min > 60 ? 10 : 5;
      const yOf = drawFrame(ctx, w, h, magRange.min, magRange.max, yStep, "dB");
      clipRect(ctx, w, h);
      drawSpectrum(ctx, w, h, yOf, yStep);
      if (ghost) drawTag(ctx, w, h, ghost.label, { color: COLORS.ghost, dash: [5, 4] });
      if (other) drawTag(ctx, w, h, other.tag, { color: COLORS.other, row: ghost ? 1 : 0 });
      if (sweep) sweepTraces(ctx, w, yOf, freqs, sweep);
      if (ghost) ghostTrace(ctx, w, yOf, freqs, ghost.db);
      if (other) otherTrace(ctx, w, yOf, freqs, other.db);
      trace(ctx, w, yOf, freqs, response.db);
      ctx.restore();
      drawMarkers(ctx, w, h, yOf, freqs, response.db);
      if (hoverX !== null) {
        const f = fOf(hoverX, w);
        const here = valueAt(freqs, response.db, f);
        const rows = [`${fmtHz(f)} Hz`];
        // With the other side: A's row first, then B's (B's in blue when A
        // is shown), then B − A; the ghost and phase rows say whose they are.
        const sides = other ? [
          { name: data.name, db: here, phase: response.phase, color: COLORS.tipText },
          { name: other.name, db: valueAt(freqs, other.db, f), phase: other.phase, color: COLORS.other },
        ].sort((a, b) => (a.name < b.name ? -1 : 1)) : null;
        if (sides) {
          for (const s of sides) rows.push([`${s.name} ${s.db.toFixed(2)} dB`, s.color]);
          rows.push(`${sides[1].name}−${sides[0].name} ${fmtDb(sides[1].db - sides[0].db)}`);
        } else {
          rows.push(`${here.toFixed(2)} dB`);
        }
        for (const s of sweep ?? []) rows.push([`${s.label}: ${valueAt(freqs, s.db, f).toFixed(2)} dB`, COLORS.label]);
        if (ghost) rows.push(`${other ? `${data.name} ` : ""}at 10: ${valueAt(freqs, ghost.db, f).toFixed(2)} dB`);
        if (showPhase) {
          if (sides) for (const s of sides) rows.push([`${s.name} ${valueAt(freqs, s.phase, f).toFixed(1)}°`, s.color]);
          else rows.push(`${valueAt(freqs, response.phase, f).toFixed(1)}°`);
        }
        drawCursor(ctx, w, h, rows);
      }
      const tone = tuning && markers?.length
        ? `. Tone at ${fmtHz(markers[0].hz)} Hz: tap the plot or use the arrow keys to tune` : "";
      magCanvas.setAttribute("aria-label",
        `Magnitude response of the analog circuit, from ${magRange.min} to ${magRange.max} dB${
          ghost ? `, with a dashed trace for ${ghost.label}` : ""}${
          sweep ? `, with thin traces for ${sweep.map((s) => s.label).join(", ")}` : ""}${
          other ? `, with a blue trace for side ${other.label}` : ""}${tone}`);
    }

    if (showPhase) {
      const { ctx, w, h } = prepare(phaseCanvas);
      let lo = Infinity, hi = -Infinity;
      for (const phase of other ? [response.phase, other.phase] : [response.phase]) {
        for (let i = 0; i < freqs.length; i++) {
          const v = phase[i];
          if (freqs[i] >= F_MIN && freqs[i] <= F_MAX && Number.isFinite(v)) {
            lo = Math.min(lo, v); hi = Math.max(hi, v);
          }
        }
      }
      const pMin = Math.floor((lo - 5) / 45) * 45, pMax = Math.ceil((hi + 5) / 45) * 45;
      const yOf = drawFrame(ctx, w, h, pMin, pMax, pMax - pMin > 180 ? 90 : 45, "deg");
      clipRect(ctx, w, h);
      if (other) otherTrace(ctx, w, yOf, freqs, other.phase);
      trace(ctx, w, yOf, freqs, response.phase);
      ctx.restore();
      if (hoverX !== null) {
        const x = Math.round(hoverX) + 0.5;
        if (x >= PAD.left && x <= w - PAD.right) {
          ctx.strokeStyle = COLORS.cursor; ctx.setLineDash([2, 3]);
          ctx.beginPath(); ctx.moveTo(x, PAD.top); ctx.lineTo(x, h - PAD.bottom); ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      phaseCanvas.setAttribute("aria-label",
        `Phase response of the analog circuit, from ${pMin} to ${pMax} degrees`);
    }
  }

  let frame = 0;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
  };

  let touchPinned = false;
  let activeTouchId = null;
  let touchStartX = 0;
  let touchMoved = false;
  let dismissOnUp = false;
  const tuneAt = (canvas, x) => {
    const w = canvas.clientWidth;
    const f = fOf(Math.min(w - PAD.right, Math.max(PAD.left, x)), w);
    tuning?.onTune(f);
  };
  for (const canvas of [magCanvas, phaseCanvas]) {
    canvas.addEventListener("pointerdown", (e) => {
      const x = e.clientX - canvas.getBoundingClientRect().left;
      if (tuning) {
        // A touch tunes when it ends as a tap or moves sideways (a vertical
        // swipe scrolls the page and cancels it); a mouse tunes at once.
        if (e.pointerType === "touch") {
          tunePress = { id: e.pointerId, touch: true, x0: x, moved: false };
          hoverX = x;
          schedule();
        } else if (e.button === 0) {
          try { canvas.setPointerCapture(e.pointerId); } catch {}   // drags keep tuning outside the canvas
          tunePress = { id: e.pointerId, touch: false };
          tuneAt(canvas, x);
        }
        return;
      }
      if (e.pointerType !== "touch") return;
      dismissOnUp = touchPinned && hoverX !== null && Math.abs(x - hoverX) <= 24;
      activeTouchId = e.pointerId;
      touchStartX = x;
      touchMoved = false;
      if (!dismissOnUp) {
        hoverX = x;
        touchPinned = true;
        schedule();
      }
    });
    canvas.addEventListener("pointermove", (e) => {
      const x = e.clientX - canvas.getBoundingClientRect().left;
      if (tunePress && e.pointerId === tunePress.id) {
        if (tunePress.touch && Math.abs(x - tunePress.x0) > 6) tunePress.moved = true;
        if (!tunePress.touch || tunePress.moved) tuneAt(canvas, x);
        hoverX = x;
        schedule();
        return;
      }
      if (e.pointerType === "touch") {
        if (e.pointerId !== activeTouchId) return;
        if (Math.abs(x - touchStartX) > 6) {
          touchMoved = true;
          dismissOnUp = false;
        }
        hoverX = x;
        touchPinned = true;
        schedule();
        return;
      }
      touchPinned = false;
      hoverX = x;
      schedule();
    });
    canvas.addEventListener("pointerup", (e) => {
      if (tunePress && e.pointerId === tunePress.id) {
        if (tunePress.touch) {
          if (!tunePress.moved) tuneAt(canvas, e.clientX - canvas.getBoundingClientRect().left);
          hoverX = null;
          schedule();
        }
        tunePress = null;
        return;
      }
      if (e.pointerType !== "touch" || e.pointerId !== activeTouchId) return;
      activeTouchId = null;
      if (dismissOnUp && !touchMoved) {
        hoverX = null;
        touchPinned = false;
        schedule();
      }
    });
    canvas.addEventListener("pointercancel", (e) => {
      if (tunePress && e.pointerId === tunePress.id) {
        tunePress = null;
        hoverX = null;
        schedule();
        return;
      }
      if (e.pointerType !== "touch" || (activeTouchId !== null && e.pointerId !== activeTouchId)) return;
      activeTouchId = null;
      hoverX = null;
      touchPinned = false;
      schedule();
    });
    canvas.addEventListener("pointerleave", () => {
      if (!touchPinned) {
        hoverX = null;
        schedule();
      }
    });
  }
  document.addEventListener("pointerdown", (e) => {
    if (!touchPinned || hoverX === null) return;
    if (e.target === magCanvas || e.target === phaseCanvas) return;
    hoverX = null;
    touchPinned = false;
    activeTouchId = null;
    schedule();
  });
  magCanvas.addEventListener("keydown", (e) => {
    if (!tuning) return;
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 12, PageDown: -12 }[e.key];
    if (!step) return;
    e.preventDefault();
    tuning.onTune(Math.min(F_MAX, Math.max(F_MIN, tuning.hz() * 2 ** (step / 12))));
  });
  new ResizeObserver(schedule).observe(magCanvas);
  new ResizeObserver(schedule).observe(phaseCanvas);
  // Canvas text doesn't re-render when a web font arrives; redraw once
  // IBM Plex Mono has loaded so axis labels don't stay in the fallback font.
  document.fonts?.ready.then(schedule);
  document.fonts?.addEventListener?.("loadingdone", schedule);

  return {
    /** @param {{freqs:Float64Array, response:{db,phase}, ghost?:{db, label:string}|null, sweep?:{db, label:string}[]|null, name?:string, other?:{db, phase, name:string, label:string, tag:object}|null}} next */
    update(next) {
      data = next;
      // For checks: the ghost's and the other side's level at 1 kHz (dB), or "off".
      magCanvas.dataset.ghost = next.ghost ? valueAt(next.freqs, next.ghost.db, 1000).toFixed(2) : "off";
      magCanvas.dataset.sweep = next.sweep ? next.sweep.map((s) => `${s.label}:${valueAt(next.freqs, s.db, 1000).toFixed(2)}`).join(",") : "off";
      magCanvas.dataset.other = next.other ? valueAt(next.freqs, next.other.db, 1000).toFixed(2) : "off";
      updateMagRange();
      schedule();
    },
    setShowPhase(v) { showPhase = v; phaseCanvas.hidden = !v; schedule(); },
    /** @param {{levels: Float32Array|Float64Array, binHz: number} | null} sp */
    setSpectrum(sp) {
      if (!sp) {
        magCanvas.dataset.spectrum = "off";
        magCanvas.dataset.spectrumProbes = "";
        if (!spectrum) return;
        spectrum = null;
        fftOffset = null;
      } else {
        spectrum = sp;
        magCanvas.dataset.spectrum = "on";
        // For checks: the level at each marker, else at 100 Hz, 1 kHz and 5 kHz (dBFS).
        const at = markers ? markers.map((m) => m.hz) : [100, 1000, 5000];
        magCanvas.dataset.spectrumProbes = at.map((f) => peakNear(f).toFixed(2)).join(",");
      }
      schedule();
    },
    setMarkers(list) {
      markers = list?.length ? list : null;
      magCanvas.dataset.markers = markers ? markers.map((m) => m.hz.toFixed(2)).join(",") : "";
      schedule();
    },
    /** @param {{hz: () => number, onTune: (hz: number) => void} | null} t */
    setTuning(t) {
      tuning = t;
      tunePress = null;
      if (t) magCanvas.tabIndex = 0; else magCanvas.removeAttribute("tabindex");
      magCanvas.dataset.tuning = String(!!t);
      schedule();
    },
  };
}
