// All inference is local. Features are standardized only after log1p and imputation.
export function preprocess(bundle, values) {
  return bundle.features.map(f => {
    const raw = values[f.key];
    let value = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(value)) value = f.impute;
    else if (f.log1p) value = Math.log1p(Math.max(0, value));
    return (value - f.mean) / f.scale;
  });
}
export function stepIndex(times, day) {
  let left = 0, right = times.length;
  while (left < right) { const middle = (left + right) >>> 1; if (times[middle] <= day) left = middle + 1; else right = middle; }
  return left - 1;
}
function astValue(ast, values) {
  if (ast.op === 'constant') return ast.value;
  if (ast.op === 'feature') return values[ast.index];
  const args = ast.args.map(a => astValue(a, values));
  if (ast.op === 'add') return args.reduce((a, b) => a + b, 0);
  if (ast.op === 'multiply') return args.reduce((a, b) => a * b, 1);
  if (ast.op === 'power') return args[0] ** args[1];
  throw new Error('Unsupported symbolic expression');
}
export function pysrEta(bundle, standardized) {
  return astValue(bundle.pysr.expression, standardized.map((z, i) => z * bundle.features[i].scale + bundle.features[i].mean));
}
export function leafIndex(tree, x) {
  let node = 0;
  while (tree.left[node] !== -1) node = x[tree.feature[node]] <= tree.threshold[node] ? tree.left[node] : tree.right[node];
  return tree.leaf[node];
}
function leafSurvival(leaf, timeIndex) {
  const index = stepIndex(leaf.indices, timeIndex);
  return index < 0 ? 1 : leaf.values[index];
}
export function survival(bundle, kind, standardized, day) {
  if (!Number.isFinite(day) || day < 0 || day > bundle.maxDay) throw new Error('Prediction time outside exported support');
  if (kind === 'pysr') {
    const i = stepIndex(bundle.pysr.times, day);
    const baseline = i < 0 ? 1 : bundle.pysr.baseline[i];
    return baseline ** Math.exp(bundle.pysr.coefficient * (pysrEta(bundle, standardized) - bundle.pysr.meanEta));
  }
  if (kind !== 'rsf') throw new Error('Unknown model');
  const i = stepIndex(bundle.rsf.times, day);
  if (i < 0) return 1;
  // sklearn/scikit-survival traverses trees with float32 model inputs.
  const x = standardized.map(Math.fround);
  return bundle.rsf.trees.reduce((sum, tree) => sum + leafSurvival(tree.survival[leafIndex(tree, x)], i), 0) / bundle.rsf.trees.length;
}
export function survivalCurve(bundle, kind, standardized) {
  const times = kind === 'rsf' ? bundle.rsf.times : bundle.pysr.times;
  if (kind === 'rsf') {
    const x = standardized.map(Math.fround);
    const leaves = bundle.rsf.trees.map(t => t.survival[leafIndex(t, x)]);
    return [[0, 1], ...times.flatMap((t, i) => t <= bundle.maxDay ? [[t, leaves.reduce((s, l) => s + leafSurvival(l, i), 0) / leaves.length]] : [])];
  }
  return [[0, 1], ...times.filter(t => t <= bundle.maxDay).map(t => [t, survival(bundle, kind, standardized, t)])];
}
export function validateModelContent(bundle) {
  if (bundle.schemaVersion !== 1) throw new Error('Unsupported model schema');
  const p = bundle.features.length;
  if (!p || p > 21 || !bundle.background.centroids.length) throw new Error('Invalid model dimensions');
  if (bundle.background.centroids.some(c => c.length !== p || c.some(v => !Number.isFinite(v)))) throw new Error('Invalid SHAP background');
  if (bundle.features.some(f => !(f.scale > 0) || !Number.isFinite(f.impute))) throw new Error('Invalid preprocessing');
  const weights = bundle.background.weights;
  if (weights.length !== bundle.background.centroids.length || weights.some(w => !(w > 0)) || Math.abs(weights.reduce((a, b) => a + b, 0) - 1) > 1e-9) throw new Error('Invalid background weights');
  return bundle;
}

export function validateBundle(bundle) {
  if (bundle.status !== 'validated') throw new Error('Validated model bundle unavailable');
  return validateModelContent(bundle);
}
