// Kernel SHAP with identity link and hard empty/full-coalition constraints.
// Full enumeration for <= 10 features; deterministic uniform importance sampling otherwise.
function choose(n, k) { let value = 1; for (let i = 1; i <= k; i++) value *= (n - i + 1) / i; return value; }
function bitCount(mask) { let n = 0; while (mask) { n += mask & 1; mask >>>= 1; } return n; }
function solve(matrix, rhs) {
  const a = matrix.map((row, i) => [...row, rhs[i]]), n = rhs.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    if (Math.abs(a[col][col]) < 1e-12) throw new Error('Kernel SHAP regression is singular');
    const scale = a[col][col];
    for (let j = col; j <= n; j++) a[col][j] /= scale;
    for (let row = 0; row < n; row++) if (row !== col) {
      const factor = a[row][col];
      for (let j = col; j <= n; j++) a[row][j] -= factor * a[col][j];
    }
  }
  return a.map(row => row[n]);
}
export function kernelShap(predict, patient, background, { maxCoalitions = 1024, seed = 42 } = {}) {
  const p = patient.length;
  if (!p || p > 21) throw new Error('Supported feature count is 1 to 21');
  const total = 2 ** p, full = total - 1;
  const expectation = mask => background.centroids.reduce((sum, row, i) => sum + background.weights[i] * predict(row.map((v, j) => mask & (1 << j) ? patient[j] : v)), 0);
  const baseValue = expectation(0), prediction = predict(patient), delta = prediction - baseValue;
  if (p === 1) return { values: [delta], baseValue, prediction, coalitions: 2, exhaustive: true, residual: 0 };
  const exhaustive = total - 2 <= maxCoalitions;
  const masks = new Map();
  if (exhaustive) for (let mask = 1; mask < full; mask++) masks.set(mask, 1);
  else {
    // Include singleton and complement coalitions at exact kernel weight for full rank.
    for (let j = 0; j < p; j++) { masks.set(1 << j, 1); masks.set(full ^ (1 << j), 1); }
    const remainingCount = total - 2 - masks.size;
    const target = Math.max(masks.size, maxCoalitions), count = target - masks.size;
    const samples = new Set();
    let state = seed >>> 0;
    while (samples.size < count) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      const mask = 1 + Math.floor((state / 2 ** 32) * (full - 1));
      if (!masks.has(mask)) samples.add(mask);
    }
    for (const mask of samples) masks.set(mask, remainingCount / count);
  }
  const n = p - 1, matrix = Array.from({ length: n }, () => Array(n).fill(0)), rhs = Array(n).fill(0);
  for (const [mask, samplingWeight] of masks) {
    const size = bitCount(mask), weight = samplingWeight * (p - 1) / (choose(p, size) * size * (p - size));
    const last = (mask >>> n) & 1, x = Array.from({ length: n }, (_, j) => ((mask >>> j) & 1) - last);
    const y = expectation(mask) - baseValue - last * delta;
    for (let i = 0; i < n; i++) { rhs[i] += weight * x[i] * y; for (let j = 0; j < n; j++) matrix[i][j] += weight * x[i] * x[j]; }
  }
  const values = solve(matrix, rhs);
  values.push(delta - values.reduce((a, b) => a + b, 0));
  return { values, baseValue, prediction, coalitions: masks.size + 2, exhaustive, residual: prediction - baseValue - values.reduce((a, b) => a + b, 0) };
}
