/**
 * In-place float64 row-major dense linear algebra kernels (AudioWorklet-safe,
 * zero-alloc; no DOM/window access).
 */

/**
 * In-place LU factorization with partial pivoting (Doolittle).
 * On return `a` holds L (unit diagonal, below) and U (on/above diagonal);
 * `piv[r]` is the original row now at position r.
 *
 * @param {Float64Array} a   n×n matrix, overwritten with its LU factors
 * @param {number}       n
 * @param {Int32Array}   piv length n, receives the row permutation
 * @returns {boolean} false if the matrix is numerically singular
 */
export function luFactor(a, n, piv) {
  for (let i = 0; i < n; i++) piv[i] = i;
  for (let k = 0; k < n; k++) {
    let p = k;
    let max = Math.abs(a[k * n + k]);
    for (let r = k + 1; r < n; r++) {
      const v = Math.abs(a[r * n + k]);
      if (v > max) { max = v; p = r; }
    }
    if (!(max > 0) || !Number.isFinite(max)) return false;
    if (p !== k) {
      const rk = k * n, rp = p * n;
      for (let c = 0; c < n; c++) {
        const t = a[rk + c]; a[rk + c] = a[rp + c]; a[rp + c] = t;
      }
      const t = piv[k]; piv[k] = piv[p]; piv[p] = t;
    }
    const pivot = a[k * n + k];
    for (let r = k + 1; r < n; r++) {
      const rr = r * n;
      const f = (a[rr + k] /= pivot);
      if (f !== 0) {
        const rk = k * n;
        for (let c = k + 1; c < n; c++) a[rr + c] -= f * a[rk + c];
      }
    }
  }
  return true;
}

/**
 * Solve A·x = b using factors from {@link luFactor}.
 * `b` is read from `rhs` and the solution written to `out`
 * (`out` may not alias `rhs`).
 *
 * @param {Float64Array} lu
 * @param {number}       n
 * @param {Int32Array}   piv
 * @param {Float64Array} rhs  length n
 * @param {Float64Array} out  length n
 */
export function luSolve(lu, n, piv, rhs, out) {
  for (let r = 0; r < n; r++) {
    let s = rhs[piv[r]];
    const rr = r * n;
    for (let c = 0; c < r; c++) s -= lu[rr + c] * out[c];
    out[r] = s;
  }
  for (let r = n - 1; r >= 0; r--) {
    let s = out[r];
    const rr = r * n;
    for (let c = r + 1; c < n; c++) s -= lu[rr + c] * out[c];
    out[r] = s / lu[rr + r];
  }
}

/**
 * Solve the complex system (Ar + j·Ai)·(xr + j·xi) = (br + j·bi) by
 * Gaussian elimination with partial pivoting. All inputs are destroyed;
 * the solution is left in `br`, `bi`.
 *
 * @param {Float64Array} ar n×n real part
 * @param {Float64Array} ai n×n imaginary part
 * @param {number}       n
 * @param {Float64Array} br length n, real RHS → real solution
 * @param {Float64Array} bi length n, imag RHS → imag solution
 * @returns {boolean} false if singular
 */
export function complexSolveInPlace(ar, ai, n, br, bi) {
  for (let k = 0; k < n; k++) {
    let p = k;
    let max = ar[k * n + k] ** 2 + ai[k * n + k] ** 2;
    for (let r = k + 1; r < n; r++) {
      const v = ar[r * n + k] ** 2 + ai[r * n + k] ** 2;
      if (v > max) { max = v; p = r; }
    }
    if (!(max > 0) || !Number.isFinite(max)) return false;
    if (p !== k) {
      const rk = k * n, rp = p * n;
      for (let c = k; c < n; c++) {
        let t = ar[rk + c]; ar[rk + c] = ar[rp + c]; ar[rp + c] = t;
        t = ai[rk + c]; ai[rk + c] = ai[rp + c]; ai[rp + c] = t;
      }
      let t = br[k]; br[k] = br[p]; br[p] = t;
      t = bi[k]; bi[k] = bi[p]; bi[p] = t;
    }
    const pr = ar[k * n + k], pi = ai[k * n + k];
    const d = pr * pr + pi * pi;
    const ir = pr / d, ii = -pi / d;
    for (let r = k + 1; r < n; r++) {
      const rr = r * n, rk = k * n;
      const er = ar[rr + k], ei = ai[rr + k];
      if (er === 0 && ei === 0) continue;
      const fr = er * ir - ei * ii;
      const fi = er * ii + ei * ir;
      for (let c = k + 1; c < n; c++) {
        const xr = ar[rk + c], xi = ai[rk + c];
        ar[rr + c] -= fr * xr - fi * xi;
        ai[rr + c] -= fr * xi + fi * xr;
      }
      const xr = br[k], xi = bi[k];
      br[r] -= fr * xr - fi * xi;
      bi[r] -= fr * xi + fi * xr;
    }
  }
  for (let r = n - 1; r >= 0; r--) {
    let sr = br[r], si = bi[r];
    const rr = r * n;
    for (let c = r + 1; c < n; c++) {
      const mr = ar[rr + c], mi = ai[rr + c];
      sr -= mr * br[c] - mi * bi[c];
      si -= mr * bi[c] + mi * br[c];
    }
    const pr = ar[rr + r], pi = ai[rr + r];
    const d = pr * pr + pi * pi;
    br[r] = (sr * pr + si * pi) / d;
    bi[r] = (si * pr - sr * pi) / d;
  }
  return true;
}
