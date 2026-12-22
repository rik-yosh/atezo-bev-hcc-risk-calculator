import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { MODEL, calculateEta, calculatePrediction, classifyGroup, whatIfSeries } from "./docs/model.js";

const medians = Object.fromEntries(MODEL.features.map(feature => [feature.key, feature.median]));
const eta = calculateEta(medians);
assert.ok(Number.isFinite(eta));
const prediction = calculatePrediction(medians);
assert.ok(prediction.cumulativeHazard18m > 0);
assert.ok(prediction.eventRisk18m > 0 && prediction.eventRisk18m < 1);
assert.equal(classifyGroup(-3), "Low");
assert.equal(classifyGroup(3), "High");

for (const feature of MODEL.features) {
  const series = whatIfSeries(medians, feature);
  assert.equal(series.length, 70);
  assert.ok(series.every(point => Number.isFinite(point.value) && Number.isFinite(point.risk)));
  const direction = feature.coefficient > 0 ? 1 : -1;
  assert.ok(direction * (series.at(-1).risk - series[0].risk) >= 0);
}

assert.equal(classifyGroup(-0.5), "Mid");

// The browser copy (app.js) must hold the same model as model.js.
const appSource = readFileSync(new URL("./docs/app.js", import.meta.url), "utf8");
const appModel = new Function(appSource.match(/const MODEL = \{[\s\S]*?\n\};/)[0] + " return MODEL;")();
assert.deepEqual(appModel, MODEL);

console.log(JSON.stringify({ eta, cumulativeHazard18m: prediction.cumulativeHazard18m, eventRisk18m: prediction.eventRisk18m, riskGroup: prediction.riskGroup }, null, 2));
