/**
 * A heat map of where a moving point spends its time, fading as it goes. Its colours are shares of that time: the brightest
 * places are the fewest that hold the first quarter of it, and the last few percent only just show, so a steady tone's line and
 * a chord's cloud both read.
 */

/** Its fade, to 1/e (s): a place left is gone in a second or so. */
const FADE = 0.4;
/** A place's size (px): the smaller, the grainier a cloud. */
const PLACE = 3;
/** Between two points this near (px) the time is spread along the way. Further apart, what was between them isn't known: they stay two points, dimmed so that they don't pass for stops. */
const JOINED = 60;
/** Its colours, by the share of the time spent in brighter places: [share, red, green, blue, opacity]. */
const RAMP = [[0, 255, 255, 255, 1], [0.25, 190, 224, 248, 0.95], [0.5, 112, 174, 222, 0.85], [0.75, 62, 122, 176, 0.65], [0.9, 44, 98, 148, 0.4], [0.97, 44, 98, 148, 0.24], [0.99, 44, 98, 148, 0.18], [1, 44, 98, 148, 0]];

const SHADES = Uint32Array.from({ length: 256 }, (_, n) => {
  const x = n / 255, k = Math.max(1, RAMP.findIndex(([share]) => share >= x)), [a, b] = [RAMP[k - 1], RAMP[k]], t = (x - a[0]) / (b[0] - a[0]);
  const [r, g, bl, o] = [1, 2, 3, 4].map((c) => a[c] + t * (b[c] - a[c]));
  return ((Math.round(255 * o) << 24) | (Math.round(bl) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0;
});
/** A time's class: a float's exponent and the top of its fraction, eight to an octave. */
const CLASS = 20, CLASSES = 1 << (31 - CLASS);

export function createDwellMap() {
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d"), held = new Float64Array(CLASSES), shadeOf = new Uint32Array(CLASSES);
  let w = 0, h = 0, time = null, classes = null, image = null, shades = null, lastX = NaN, lastY = NaN;

  /** `t` seconds at (x, y) px, shared by the four places around it. */
  function leave(x, y, t) {
    x = x / PLACE - 0.5;
    y = y / PLACE - 0.5;
    const a = Math.floor(x), b = Math.floor(y);
    if (a < 0 || b < 0 || a >= w - 1 || b >= h - 1) return;
    const u = x - a, v = y - b, k = b * w + a;
    time[k] += t * (1 - u) * (1 - v);
    time[k + 1] += t * u * (1 - v);
    time[k + w] += t * (1 - u) * v;
    time[k + w + 1] += t * u * v;
  }

  return {
    /** Its size (px). Another one starts it empty. */
    size(wide, high) {
      const across = Math.ceil(wide / PLACE), down = Math.ceil(high / PLACE);
      if (across === w && down === h) return;
      canvas.width = w = across;
      canvas.height = h = down;
      time = new Float32Array(w * h);
      classes = new Int32Array(time.buffer);
      image = ctx.createImageData(w, h);
      shades = new Uint32Array(image.data.buffer);
      lastX = NaN;
    },
    clear() { time?.fill(0); lastX = NaN; },
    /** @param {Float32Array} points  two numbers each, all since the last ones  @param {number} each  a point's time (s)  @param {(a: number) => number} X  to px  @param {(b: number) => number} Y */
    add(points, each, X, Y) {
      const n = points.length >> 1, fade = Math.exp((-n * each) / FADE);
      for (let k = 0; k < time.length; k++) time[k] = time[k] > 1e-12 ? time[k] * fade : 0;
      for (let k = 0; k < n; k++) {
        const x = X(points[2 * k]), y = Y(points[2 * k + 1]), far = Math.hypot(x - lastX, y - lastY), steps = Math.ceil(far / PLACE) || 1;
        if (far < JOINED) for (let s = 1; s <= steps; s++) leave(lastX + ((x - lastX) * s) / steps, lastY + ((y - lastY) * s) / steps, each / steps);
        else leave(x, y, each / (Math.sqrt(steps) || 1));
        lastX = x;
        lastY = y;
      }
    },
    /** Onto `to`, from its corner at (0, 0) px. The time under `rest` px down isn't counted in the shares, which would go to it. */
    draw(to, rest) {
      if (!time) return;
      const counted = Math.min(h, Math.floor(rest / PLACE)) * w;
      held.fill(0);
      let all = 0, brighter = 0;
      for (let k = 0; k < counted; k++) if (time[k] > 0) { held[classes[k] >> CLASS] += time[k]; all += time[k]; }
      for (let c = CLASSES - 1; c >= 0; c--) { shadeOf[c] = SHADES[all ? Math.round((255 * brighter) / all) : 255]; brighter += held[c]; }
      for (let k = 0; k < time.length; k++) shades[k] = time[k] > 0 ? shadeOf[classes[k] >> CLASS] : 0;
      ctx.putImageData(image, 0, 0);
      to.imageSmoothingQuality = "high";
      to.drawImage(canvas, 0, 0, w * PLACE, h * PLACE);
    },
  };
}
