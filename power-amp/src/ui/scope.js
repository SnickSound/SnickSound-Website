/** The scope: the speaker's volts over time as the amp plays (models/sweep.js), on a canvas, with its spans and its readings, and the power amp's input behind them, drawn as high.
 * Once it stops, the last screen stays. */

import { segmented, toggleButton } from "../../../src/lab/ui/controls.js";
import { COLORS, FONT, PAD } from "../../../src/lab/ui/plate-plot.js";
import { Sweep } from "../models/sweep.js";

/** What the screen is wide (ms). */
const SPANS = [2, 5, 20, 50];
/** What it is high, up and down (V). */
const RANGES = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];
/** It takes a smaller one once the peaks have fitted that for so long (s): a note dying away doesn't pull it up. */
const PATIENCE = 4;
/** After a change to something else its volts take this long to be that alone (s): until then nothing is held. */
const SETTLING = 0.1;
/** A tone turned to another frequency is steady again, and alone in what is kept, after this long (s). */
const RETUNED = 0.3;
/** Its readings change this often (ms). */
const READ_EVERY = 250;
/** Cycles of a tone the screen has room for. */
const CYCLES = 2;
const INKS = { output: [COLORS.live, 1.6], input: [COLORS.line, 1.1] };

/** The shortest span with a couple of a tone's cycles, or one that suits a guitar. */
const spanFor = (hz) => (hz ? SPANS.find((ms) => (ms * hz) / 1e3 >= CYCLES - 1e-9) ?? SPANS.at(-1) : 20);

const volts = (v) => (v < 1 ? `${(1e3 * v).toFixed(0)} mV` : `${v.toFixed(1)} V`);

/**
 * @param {{ canvas: HTMLCanvasElement, spans: HTMLElement, input: HTMLButtonElement, readings: HTMLElement }} el  `input` shows it or not
 */
export function createScope({ canvas, spans, input, readings }) {
  const sweep = new Sweep();
  let span = 20, range = 50, fits = 0, frame = 0, live = false, readAt = 0, load = { amp: "", ohms: 8, resistive: false, into: "", direct: false };
  /** Whether the input shows, and the sine's frequency where it is one. */
  let both = false, sine = null;
  /** The steady tone heard (Hz), and how long until its last turn is over. */
  let toneHz = null, retuning = 0;
  /** What is heard, and how long until it is that alone. */
  let heard = "", settling = 0;

  const showSpan = segmented(spans, SPANS.map((ms) => ({ id: ms, label: `${ms} ms` })), (ms) => ms === span, setSpan);
  showSpan();
  function setSpan(ms) { span = ms; showSpan(); later(); }
  const showBoth = toggleButton(input, both, setBoth);
  function setBoth(on) { both = on; read(); later(); }
  const lines = Object.entries(INKS).map(([id, [color, width]]) => {
    const p = document.createElement("p");
    p.innerHTML = `<svg width="18" height="8" viewBox="0 0 18 8" aria-hidden="true"><path d="M1 4h16" stroke="${color}" stroke-width="${width}"/></svg><span></span>`;
    readings.append(p);
    return { id, p, swatch: p.firstChild, text: p.lastChild };
  });
  function later() { frame ||= requestAnimationFrame(() => { frame = 0; draw(); }); }

  function read() {
    const { ohms, resistive, into } = load, { rms, peak, inputPeak, filled } = sweep, two = both && filled > 0;
    const distorted = (of) => { const d = sine && retuning <= 0 && sweep.distortion(of, sine); return typeof d === "number" ? ` · ${(100 * d).toFixed(1)} % distortion` : ""; };
    const says = {
      output: filled ? `${live ? "" : "Stopped · "}${two ? "Output " : ""}${peak.toFixed(1)} V peak · ${rms.toFixed(1)} V RMS · ${(rms ** 2 / ohms).toFixed(1)} W into ${resistive ? "" : "a nominal "}${ohms} Ω${distorted("volts")}` : "Press PLAY to see the speaker's voltage.",
      input: two ? `Input ${volts(inputPeak)} peak ${into}${distorted("input")}` : "",
    };
    for (const { id, p, swatch, text } of lines) {
      p.hidden = !says[id];
      swatch.toggleAttribute("hidden", !two);
      text.textContent = says[id];
    }
  }

  /** The screen that stayed goes. */
  function wipe() { if (!live) { sweep.clear(); read(); later(); } }

  function rangeFor(peak, seconds) {
    const wanted = RANGES.find((v) => v >= 1.05 * peak) ?? RANGES.at(-1);
    fits = wanted < range ? fits + seconds : 0;
    if (wanted > range || fits > PATIENCE) { range = wanted; fits = 0; }
  }

  /** The scale starts over too. */
  function rescale() { settling = 0; range = RANGES[0]; rangeFor(sweep.peak, 0); }

  function draw() {
    const dpr = Math.max(1, window.devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d"), right = w - PAD.right, bottom = h - PAD.bottom, wide = right - PAD.left, high = bottom - PAD.top;
    const X = (ms) => PAD.left + (ms / span) * wide, Y = (v) => PAD.top + high * (0.5 - v / (2 * range));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = FONT;
    ctx.fillStyle = COLORS.field;
    ctx.fillRect(PAD.left, PAD.top, wide, high);

    ctx.lineWidth = 1;
    ctx.fillStyle = COLORS.label;
    ctx.textBaseline = "top";
    ctx.textAlign = "center";
    const line = (x0, y0, x1, y1, color) => { ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
    for (let k = 0; k <= 10; k++) {
      const x = Math.round(X((k / 10) * span)) + 0.5;
      line(x, PAD.top, x, bottom, COLORS.grid);
      if (k % 2 === 0) ctx.fillText(String(+((k / 10) * span).toFixed(1)), x, bottom + 5);
    }
    ctx.fillText("Time (ms)", (PAD.left + right) / 2, bottom + 19);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let k = -4; k <= 4; k++) {
      const v = (k / 4) * range, y = Math.round(Y(v)) + 0.5;
      line(PAD.left, y, right, y, k ? COLORS.grid : COLORS.border);
      if (k % 2 === 0) ctx.fillText(String(v).replace("-", "−"), PAD.left - 6, y);
    }
    ctx.save();
    ctx.translate(11, (PAD.top + bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText("Speaker (V)", 0, 0);
    ctx.restore();

    const shown = sweep.stretch(span / 1e3);
    if (shown) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD.left, PAD.top, wide, high);
      ctx.clip();
      ctx.lineJoin = "round";
      const scale = highest(shown.volts, shown) / highest(shown.input, shown);
      if (both && Number.isFinite(scale)) trace(ctx, shown.input, shown, wide, (v) => Y(scale * v), INKS.input);
      trace(ctx, shown.volts, shown, wide, Y, INKS.output);
      ctx.restore();
    }
    ctx.strokeStyle = COLORS.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(PAD.left + 0.5, PAD.top + 0.5, wide - 1, high - 1);
  }

  const ends = (volts, { at, n }) => [Math.floor(at), Math.min(volts.length - 1, Math.ceil(at + n))];
  function highest(volts, shown) {
    const [first, last] = ends(volts, shown);
    let most = 0;
    for (let k = first; k <= last; k++) most = Math.max(most, Math.abs(volts[k]));
    return most;
  }

  /** Every sample, or where there are several to a pixel their lowest and highest, in the order they came. */
  function trace(ctx, volts, shown, wide, Y, [color, width]) {
    const [first, last] = ends(volts, shown), { at, n } = shown, px = wide / n, x = (k) => PAD.left + (k - at) * px;
    ctx.beginPath();
    ctx.moveTo(x(first), Y(volts[first]));
    for (let k = first + 1; k <= last;) {
      let lo = k, hi = k;
      const until = Math.floor((k - at) * px) + 1;
      for (k++; k <= last && (k - at) * px < until; k++) { if (volts[k] < volts[lo]) lo = k; if (volts[k] > volts[hi]) hi = k; }
      ctx.lineTo(x(Math.min(lo, hi)), Y(volts[Math.min(lo, hi)]));
      if (lo !== hi) ctx.lineTo(x(Math.max(lo, hi)), Y(volts[Math.max(lo, hi)]));
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  new ResizeObserver(later).observe(canvas);
  document.fonts?.load(FONT).then(later);
  read();

  return {
    /** What the speaker gets since the last time, volts at `rate` a second, and the `fed` ones into the power amp that made them. Null once it stops. `of`: another one for another input, amp or load. */
    take(volts, rate, fed, of) {
      const was = live, now = performance.now();
      live = Boolean(volts);
      if (live && !was) { sweep.clear(); range = RANGES[0]; settling = 0; heard = of; }
      if (live) {
        const seconds = volts.length / rate;
        sweep.take(volts, rate, fed);
        retuning -= seconds;
        if (of !== heard) { heard = of; settling = SETTLING; }
        if (settling > 0) {
          sweep.restart();
          settling -= seconds;
          if (settling <= 0) rescale();
        }
        rangeFor(sweep.peak, seconds);
      } else if (settling > 0) rescale();
      if (live !== was || now - readAt > READ_EVERY) { readAt = now; read(); }
      later();
    },
    /** @param {{ amp: string, ohms: number, resistive: boolean, into: string, direct: boolean }} next  the amp, what its volts are across, and where its input is: in words, and whether a sine goes `direct` to it */
    setLoad(next) {
      if (Object.keys(next).every((k) => next[k] === load[k])) return;
      wipe();
      load = next;
      read();
    },
    /**
     * Another input, { key, hz } if it is a steady tone (lab/audio/generators.js, `toneKey`), and the span that suits it. A
     * sine shows with the power amp's input, and its distortion is read.
     */
    suit(tone) {
      sine = tone?.key === "sine" ? tone.hz : null;
      toneHz = tone?.hz ?? null;
      retuning = 0;
      wipe();
      showBoth(!!sine);
      setBoth(!!sine);
      setSpan(spanFor(toneHz));
    },
    /** The tone turned to another frequency. The span goes with it, unless it was set to another by hand. */
    tune(hz) {
      const followed = span === spanFor(toneHz);
      if (sine) sine = hz;
      toneHz = hz;
      retuning = RETUNED;
      read();
      wipe();
      if (followed && span !== spanFor(hz)) setSpan(spanFor(hz));
    },
  };
}
