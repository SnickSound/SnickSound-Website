/**
 * Output stage: smoothed Output Level followed by a lookahead min-then-average
 * safety peak limiter, plus peak and gain-reduction metering (AudioWorklet-safe).
 *
 * Auto-reduction: peaks exceeding the ceiling lower the Output Level target by
 * the needed gain reduction (idempotently from the target level); only `setLevel`
 * raises it again.
 *
 * Limiter: (1) required gain g[n] = min(1, ceiling/|x[n]|), (2) L-sample sliding
 * minimum via monotonic deque, (3) one-pole release, (4) L-sample moving average
 * applied to the signal delayed by L − 1 samples. Bit-exact unity when unclipped.
 */

export const OUTPUT_DEFAULTS = Object.freeze({
  ceilingDb: -1,
  lookaheadMs: 1.5,
  releaseMs: 150,
  levelSmoothingMs: 20,
  level: 1,
  autoReduce: true,
});

export class OutputStage {
  /**
   * @param {number} fs
   * @param {Partial<typeof OUTPUT_DEFAULTS>} [options]
   */
  constructor(fs, options = {}) {
    const o = { ...OUTPUT_DEFAULTS, ...options };
    this.fs = fs;
    this.ceiling = 10 ** (o.ceilingDb / 20);
    const L = Math.max(1, Math.round(o.lookaheadMs * 1e-3 * fs));
    this.lookahead = L;
    this.latency = L - 1;
    this.releaseCoef = Math.exp(-1 / (o.releaseMs * 1e-3 * fs));
    this.levelCoef = 1 - Math.exp(-1 / (o.levelSmoothingMs * 1e-3 * fs));

    this._delay = new Float64Array(L);
    this._dPos = 0;
    this._qVal = new Float64Array(L + 1);
    this._qIdx = new Float64Array(L + 1);
    this._qHead = 0;
    this._qLen = 0;
    this._avg = new Float64Array(L).fill(1);
    this._aPos = 0;
    this._aSum = L;
    this._n = 0;
    this._release = 1;
    this._target = Math.max(0, o.level);
    this._level = this._target;
    this.autoReduce = !!o.autoReduce;
    this._autoReduced = false;

    this._peak = 0;
    this._minGain = 1;
  }

  setLevel(gain) {
    this._target = gain > 0 && Number.isFinite(gain) ? gain : 0;
  }

  get level() { return this._target; }

  takeMeters() {
    const m = { peak: this._peak, gain: this._minGain, level: this._target, autoReduced: this._autoReduced };
    this._peak = 0;
    this._minGain = 1;
    this._autoReduced = false;
    return m;
  }

  /**
   * @param {Float32Array|Float64Array|null} input  null = silence
   * @param {Float32Array|Float64Array} output
   * @param {number} n
   */
  process(input, output, n) {
    const L = this.lookahead, ceil = this.ceiling;
    const delay = this._delay, qVal = this._qVal, qIdx = this._qIdx, avg = this._avg;
    const qCap = qVal.length;
    const auto = this.autoReduce;
    let target = this._target, reduced = this._autoReduced;
    let lv = this._level, rel = this._release, sum = this._aSum;
    let dPos = this._dPos, aPos = this._aPos, head = this._qHead, len = this._qLen, idx = this._n;
    let peak = this._peak, minGain = this._minGain;
    const relCoef = this.releaseCoef, lvCoef = this.levelCoef;

    for (let s = 0; s < n; s++) {
      let u = input ? input[s] : 0;
      if (!Number.isFinite(u)) u = 0;
      if (auto) {
        const au = u < 0 ? -u : u;
        if (au * target > ceil) { target = ceil / au; reduced = true; }
      }
      lv += lvCoef * (target - lv);
      const x = u * lv;

      const ax = x < 0 ? -x : x;
      const g = ax > ceil ? ceil / ax : 1;
      while (len > 0 && qVal[(head + len - 1) % qCap] >= g) len--;
      const tail = (head + len) % qCap;
      qVal[tail] = g;
      qIdx[tail] = idx;
      len++;
      if (qIdx[head] <= idx - L) { head = (head + 1) % qCap; len--; }
      const gMin = qVal[head];
      rel = gMin < rel ? gMin : gMin - (gMin - rel) * relCoef;
      sum += rel - avg[aPos];
      avg[aPos] = rel;
      if (++aPos === L) aPos = 0;
      const gain = sum / L;
      // 5. Delayed signal x[idx − (L − 1)].
      delay[dPos] = x;
      if (++dPos === L) dPos = 0;
      const y = delay[dPos] * (gain < 1 ? gain : 1);
      output[s] = y;

      const ay = y < 0 ? -y : y;
      if (ay > peak) peak = ay;
      if (gain < minGain) minGain = gain;
      idx++;
    }

    // Re-sum the average now and then so rounding can't drift.
    if (idx % 65536 < n) {
      let t = 0;
      for (let i = 0; i < L; i++) t += avg[i];
      sum = t;
    }
    this._target = target; this._autoReduced = reduced;
    this._level = lv; this._release = rel; this._aSum = sum;
    this._dPos = dPos; this._aPos = aPos; this._qHead = head; this._qLen = len; this._n = idx;
    this._peak = peak; this._minGain = minGain;
  }
}
