/** Polynomials with real coefficients, as arrays from the highest power down. */

export const multiply = (a, b) => { const out = new Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { out[i + j] += x * y; })); return out; };

/** The complex roots of a polynomial, highest power first with a first coefficient of 1 (Aberth's iteration). */
export function rootsOf(p) {
  const n = p.length - 1;
  let z = Array.from({ length: n }, (_, k) => { const r = 0.05 * 200 ** (k / (n - 1)), a = 1.9 + 0.01 * k; return [r * Math.cos(a * (k % 2 ? -1 : 1)), r * Math.sin(a * (k % 2 ? -1 : 1))]; });
  for (let it = 0; it < 200; it++) {
    let step = 0;
    z = z.map(([x, y], k) => {
      let f = [1, 0], d = [0, 0];
      for (let i = 1; i <= n; i++) { d = [d[0] * x - d[1] * y + f[0], d[0] * y + d[1] * x + f[1]]; f = [f[0] * x - f[1] * y + p[i], f[0] * y + f[1] * x]; }
      const m = d[0] ** 2 + d[1] ** 2, q = m ? [(f[0] * d[0] + f[1] * d[1]) / m, (f[1] * d[0] - f[0] * d[1]) / m] : [0, 0];
      let s = [0, 0];
      z.forEach(([u, v], j) => { if (j !== k) { const a = x - u, b = y - v, h = a * a + b * b; s = [s[0] + a / h, s[1] - b / h]; } });
      const e = [1 - (q[0] * s[0] - q[1] * s[1]), -(q[0] * s[1] + q[1] * s[0])], h = e[0] ** 2 + e[1] ** 2;
      const w = [(q[0] * e[0] + q[1] * e[1]) / h, (q[1] * e[0] - q[0] * e[1]) / h];
      step = Math.max(step, Math.hypot(...w) / Math.hypot(x, y));
      return [x - w[0], y - w[1]];
    });
    if (step < 1e-14) break;
  }
  return z;
}
