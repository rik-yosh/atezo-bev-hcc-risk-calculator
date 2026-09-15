import assert from "node:assert/strict";
import { MODEL, calculateEta, calculatePrediction, classifyGmm, whatIfSeries } from "./docs/model.js";

const medians = Object.fromEntries(MODEL.features.map(feature => [feature.key, feature.median]));
const eta = calculateEta(medians);
assert.ok(Number.isFinite(eta));
const prediction = calculatePrediction(medians);
assert.ok(prediction.cumulativeHazard5y > 0);
assert.ok(prediction.eventRisk5y > 0 && prediction.eventRisk5y < 1);
assert.equal(classifyGmm(-3), "Low risk");
assert.equal(classifyGmm(3), "High risk");

for (const feature of MODEL.features) {
  const series = whatIfSeries(medians, feature);
  assert.equal(series.length, 70);
  assert.ok(series.every(point => Number.isFinite(point.value) && Number.isFinite(point.risk)));
  const direction = feature.coefficient > 0 ? 1 : -1;
  assert.ok(direction * (series.at(-1).risk - series[0].risk) >= 0);
}

console.log(JSON.stringify({ eta, cumulativeHazard5y: prediction.cumulativeHazard5y, eventRisk5y: prediction.eventRisk5y, riskGroup: prediction.riskGroup }, null, 2));
