export const MODEL = {
  name: "ANAFITY score",
  intercept: -0.12,
  coxCoefficient: 0.4182090953079848,
  meanEta: -0.793281225654703,
  baselineSurvival18m: 0.65586,
  cutLowMid: -0.8958090485639224,
  cutMidHigh: 0.221977001788902,
  features: [
    { key: "ALBI", label: "ALBI score", unit: "", coefficient: 1.41, log1p: false, median: -2.4456624375, meanTransformed: -2.4497456837607294, q05: -3.1025245513, q50: -2.4456624375, q95: -1.800183176, min: -3.8, max: -1.5 },
    { key: "NLR", label: "NLR", unit: "", coefficient: 1.46, log1p: true, median: 2.639066148, meanTransformed: 1.3229774006392507, q05: 1.1062323329, q50: 2.639066148, q95: 6.6701353952, min: 0.35, max: 28 },
    { key: "AFP", label: "AFP", unit: "ng/mL", coefficient: 0.205, log1p: true, median: 20.1, meanTransformed: 4.142991139095704, q05: 2, q50: 20.1, q95: 28000.5, min: 0.9, max: 660000 }
  ]
};

export function transformValue(feature, value) {
  return feature.log1p ? Math.log1p(Math.max(0, value)) : value;
}

export function calculateEta(values) {
  return MODEL.intercept + MODEL.features.reduce(
    (sum, feature) => sum + feature.coefficient * transformValue(feature, values[feature.key]),
    0
  );
}

export function calculatePrediction(values) {
  const eta = calculateEta(values);
  const relativeHazard = Math.exp(MODEL.coxCoefficient * (eta - MODEL.meanEta));
  const cumulativeHazard18m = -Math.log(MODEL.baselineSurvival18m) * relativeHazard;
  const survival18m = Math.exp(-cumulativeHazard18m);
  return { eta, relativeHazard, cumulativeHazard18m, survival18m, eventRisk18m: 1 - survival18m, riskGroup: classifyGroup(eta) };
}

export function classifyGroup(eta) {
  if (eta < MODEL.cutLowMid) return "Low";
  return eta < MODEL.cutMidHigh ? "Mid" : "High";
}

export function whatIfSeries(values, feature, points = 70) {
  const logGrid = feature.log1p && feature.q95 / Math.max(feature.q05, 1e-9) > 30;
  return Array.from({ length: points }, (_, index) => {
    const fraction = index / (points - 1);
    const value = logGrid
      ? Math.expm1(Math.log1p(feature.q05) + fraction * (Math.log1p(feature.q95) - Math.log1p(feature.q05)))
      : feature.q05 + fraction * (feature.q95 - feature.q05);
    const scenario = { ...values, [feature.key]: value };
    return { value, risk: calculatePrediction(scenario).eventRisk18m };
  });
}
