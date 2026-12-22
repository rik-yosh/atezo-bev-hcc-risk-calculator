import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { preprocess, pysrEta, survival, validateBundle } from "./docs/model-engine.js";
import { kernelShap } from "./docs/kernel-shap.js";

const bundle = validateBundle(JSON.parse(readFileSync(new URL("./docs/model-bundle.json", import.meta.url), "utf8")));
const score = (albi, nlr, afp) => 1.41 * albi + 1.46 * Math.log1p(nlr) + 0.205 * Math.log1p(afp) - 0.12;
const day18 = 18 * 365.25 / 12;
for (const albi of [-3.5, -2.45, -1.6]) for (const nlr of [0.5, 2.6, 20]) for (const afp of [1, 20, 100000]) {
  const x = preprocess(bundle, { ALBI_score00W: albi, N_L_ratio00W: nlr, AFP00W: afp });
  const eta = score(albi, nlr, afp);
  assert.ok(Math.abs(pysrEta(bundle, x) - eta) < 1e-9);
  const risk = 1 - 0.65586 ** Math.exp(bundle.pysr.coefficient * (eta - bundle.pysr.meanEta));
  assert.ok(Math.abs(1 - survival(bundle, "pysr", x, day18) - risk) < 1e-6);
  const e = kernelShap(v => 1 - survival(bundle, "pysr", v, day18), x, bundle.background);
  assert.ok(Math.abs(e.baseValue + e.values.reduce((a, b) => a + b, 0) - e.prediction) < 1e-9);
}
console.log("ok");
