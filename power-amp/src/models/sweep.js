/**
 * What the scope (ui/scope.js) shows of the volts coming in: the stretch that starts on a rising crossing of 0 V, picked
 * among the late ones to look the most like the last one shown, so that a note stands still; the input over the same
 * stretch; and the readings beside them.
 */

/** What the scope keeps (s): its longest span, and as much again to look for a start in. */
const KEPT = 0.1;
/** A crossing counts once the wave has been this far under 0, as a share of its peak: noise around 0 starts nothing. */
const UNDER = 0.1;
/** Points a stretch is compared at. */
const COMPARED = 128;
/** Cycles it takes to tell a sine's distortion. */
const CYCLES = 5;
/** The readings' average, and how long their peak is held (s). */
const AVERAGE = 0.4, HELD = 1;

const highest = (volts) => { let most = 0; for (const v of volts) most = Math.max(most, Math.abs(v)); return most; };

export class Sweep {
  constructor() { this.clear(); }

  clear() {
    this.rate = 0;
    this.volts = this.input = new Float32Array(0);
    this.filled = 0;
    this.last = null;
    this.at = null;
    this.square = null;
    this.peaks = [];
  }

  /** @param {Float32Array} volts  all since the last ones  @param {number} rate  @param {Float32Array} input  what made them, as many */
  take(volts, rate, input) {
    if (rate !== this.rate) {
      this.clear();
      this.rate = rate;
      this.volts = new Float32Array(Math.ceil(KEPT * rate));
      this.input = this.volts.slice();
    }
    const n = Math.min(volts.length, this.volts.length);
    for (const [kept, more] of [[this.volts, volts], [this.input, input]]) {
      kept.copyWithin(0, n);
      kept.set(more.subarray(more.length - n), kept.length - n);
    }
    this.filled = Math.min(this.volts.length, this.filled + n);
    this.at = null;

    let sum = 0;
    for (const v of volts) sum += v * v;
    const seconds = volts.length / rate, square = sum / volts.length;
    this.square = this.square === null ? square : square + Math.exp(-seconds / AVERAGE) * (this.square - square);
    this.peaks.push([highest(volts), seconds, highest(input), square]);
    for (let held = this.peaks.reduce((s, [, t]) => s + t, 0); this.peaks.length > 1 && held - this.peaks[0][1] >= HELD;) held -= this.peaks.shift()[1];
  }

  /** The readings start over, from the last volts taken. */
  restart() {
    this.peaks = this.peaks.slice(-1);
    this.square = this.peaks[0]?.[3] ?? null;
  }

  get peak() { return Math.max(0, ...this.peaks.map(([v]) => v)); }
  get inputPeak() { return Math.max(0, ...this.peaks.map(([, , v]) => v)); }
  get rms() { return Math.sqrt(this.square ?? 0); }

  /**
   * What a sine of `hz` has picked up: all that isn't it, over it, as the readouts' distortion.
   * @param {"volts" | "input"} of  @returns null until there is enough of it, or with none
   */
  distortion(of, hz) {
    const { rate, filled, [of]: kept } = this, per = rate / hz, cycles = Math.floor(filled / per), n = Math.round(cycles * per), w = (2 * Math.PI) / per;
    if (!(cycles >= CYCLES)) return null;
    let sum = 0, all = 0, a = 0, b = 0;
    for (let k = 0, j = kept.length - n; k < n; k++, j++) {
      const v = kept[j];
      sum += v;
      all += v * v;
      a += v * Math.cos(w * k);
      b += v * Math.sin(w * k);
    }
    const own = (2 * (a * a + b * b)) / n ** 2;
    return own > 1e-12 ? Math.sqrt(Math.max(0, all / n - (sum / n) ** 2 - own) / own) : null;
  }

  /**
   * The stretch to show, `span` seconds of it: `volts` and `input` from the place `at`, a fraction of a sample in so that it doesn't
   * jitter by one, or null until there is enough. With nothing to start on, the latest. Until more volts come it keeps its
   * start, for any span there is room for from there.
   */
  stretch(span) {
    const { volts, input, rate, filled } = this, n = span * rate, end = volts.length - n - 1, from = Math.max(1, volts.length - filled + 1);
    if (!rate || end <= from) return null;
    if (this.at !== null && this.at <= end) return { volts, input, at: this.at, n };
    let most = 0;
    for (let k = from; k < volts.length; k++) most = Math.max(most, Math.abs(volts[k]));
    const starts = [];
    for (let k = from, armed = false; k < end; k++) {
      if (volts[k] < -UNDER * most) armed = true;
      else if (armed && volts[k] >= 0) { starts.push(k - volts[k] / (volts[k] - volts[k - 1])); armed = false; }
    }
    const step = n / COMPARED, look = (at) => Float32Array.from({ length: COMPARED }, (_, k) => volts[Math.round(at + k * step)]);
    let at = starts.at(-1) ?? end, shown = look(at);
    if (this.last?.span === span && starts.length > 1) {
      let best = Infinity;
      // Of those that look the same, the latest.
      for (const start of starts.reverse()) {
        const wave = look(start);
        let off = 0, all = 0;
        for (let k = 0; k < COMPARED; k++) { off += (wave[k] - this.last.wave[k]) ** 2; all += wave[k] ** 2; }
        if (off < best - 0.01 * all) { best = off; at = start; shown = wave; }
      }
    }
    this.last = { span, wave: shown };
    this.at ??= at;
    return { volts, input, at, n };
  }
}
