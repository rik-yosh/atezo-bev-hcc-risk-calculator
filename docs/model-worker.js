const modelKind = 'pysr';
import { preprocess, survival, survivalCurve, pysrEta, validateBundle } from './model-engine.js?v=20261222b';
import { kernelShap } from './kernel-shap.js';
let bundle;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      const response = await fetch('./model-bundle.json?v=20261222b', { cache: 'no-store' });
      if (!response.ok) throw new Error('モデルを読み込めませんでした。');
      bundle = validateBundle(await response.json());
      self.postMessage({ type: 'ready', features: bundle.features, version: bundle.version, maxDay: bundle.maxDay, formula: bundle.pysr.formula, riskGroups: bundle.riskGroups });
      return;
    }
    if (!bundle) throw new Error('モデルを読み込んでください。');
    const x = preprocess(bundle, data.values), day = data.month * 365.25 / 12;
    const started = performance.now();
    const explanation = kernelShap(v => 1 - survival(bundle, modelKind, v, day), x, bundle.background);
    if (![explanation.prediction, explanation.baseValue, ...explanation.values].every(Number.isFinite)) throw new Error('入力値から有限の予測値を計算できません。入力範囲を確認してください。');
    self.postMessage({ type: 'result', id: data.id, kind: modelKind, month: data.month, explanation, curve: survivalCurve(bundle, modelKind, x), eta: modelKind === 'pysr' ? pysrEta(bundle, x) : null, milliseconds: performance.now() - started });
  } catch (error) { self.postMessage({ type: 'error', id: data.id, message: error.message }); }
};
