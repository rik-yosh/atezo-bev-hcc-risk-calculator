export const MODEL = {
  intercept: 5.83465887140327,
  coxCoefficient: 0.3486055094307508,
  meanEta: -0.7441971,
  baselineSurvival5y: 0.23015667187363226,
  features: [
    { key: "GNRI", label: "GNRI", unit: "", coefficient: -0.0574756708266635, log1p: false, median: 100.8083969, meanTransformed: 100.72299057226395, q01: 80.474536915, q05: 85.03056771, q25: 94.289336795, q50: 100.8083969, q75: 106.9159115, q95: 116.25845455, q99: 122.04204461, min: 68.55728301, max: 144.6956468 },
    { key: "NLR", label: "NLR", unit: "", coefficient: 0.667274417436076, log1p: true, median: 2.639066148, meanTransformed: 1.3229774006392507, q01: 0.71273199273, q05: 1.1062323329, q25: 1.89080097075, q50: 2.639066148, q75: 3.6967161465, q95: 6.6701353952, q99: 10.7729166643, min: 0.352112676, max: 28.33333333 },
    { key: "AFP", label: "AFP", unit: "ng/mL", coefficient: 0.137339874251074, log1p: true, median: 20.1, meanTransformed: 4.142991139095704, q01: 1.3, q05: 2, q25: 4.9, q50: 20.1, q75: 426, q95: 28000.5, q99: 228736.13, min: 0.9, max: 656984 },
    { key: "ALBI", label: "ALBI score", unit: "", coefficient: 1.35133311429705, log1p: false, median: -2.4456624375, meanTransformed: -2.4497456837607294, q01: -3.2924034695, q05: -3.1025245513, q25: -2.732642742, q50: -2.4456624375, q75: -2.16566850825, q95: -1.800183176, q99: -1.6408835116, min: -3.776222567, max: -1.491019955 },
    { key: "DCP", label: "DCP", unit: "mAU/mL", coefficient: 0.177255032003549, log1p: true, median: 276.9, meanTransformed: 6.030300381524208, q01: 12, q05: 17, q25: 45.45, q50: 276.9, q75: 2597, q95: 38295.5, q99: 172120.04, min: 5, max: 3637900 }
  ],
  gmm: [
    { label: "High risk", weight: 0.4106127875652352, mean: 0.35954264614835224, variance: 1.2741861896811901 },
    { label: "Low risk", weight: 0.5893872124347649, mean: -1.5131477055625204, variance: 0.9186898705522643 }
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
  const cumulativeHazard5y = -Math.log(MODEL.baselineSurvival5y) * relativeHazard;
  const survival5y = Math.exp(-cumulativeHazard5y);
  return { eta, relativeHazard, cumulativeHazard5y, survival5y, eventRisk5y: 1 - survival5y, riskGroup: classifyGmm(eta) };
}

function gaussianLogProbability(component, value) {
  return Math.log(component.weight) - 0.5 * Math.log(2 * Math.PI * component.variance) - ((value - component.mean) ** 2) / (2 * component.variance);
}

export function classifyGmm(eta) {
  return MODEL.gmm.reduce((best, component) =>
    gaussianLogProbability(component, eta) > gaussianLogProbability(best, eta) ? component : best
  ).label;
}

export function approximateRiskPercentile(feature, value) {
  const knots = [
    [feature.min, 0], [feature.q01, 1], [feature.q05, 5], [feature.q25, 25],
    [feature.q50, 50], [feature.q75, 75], [feature.q95, 95], [feature.q99, 99], [feature.max, 100]
  ];
  let percentile = value <= knots[0][0] ? 0 : 100;
  for (let index = 1; index < knots.length; index += 1) {
    if (value <= knots[index][0]) {
      const [x0, p0] = knots[index - 1];
      const [x1, p1] = knots[index];
      percentile = p0 + ((value - x0) / (x1 - x0 || 1)) * (p1 - p0);
      break;
    }
  }
  return feature.coefficient < 0 ? 100 - percentile : percentile;
}

export function whatIfSeries(values, feature, points = 70) {
  const logGrid = feature.log1p && feature.q95 / Math.max(feature.q05, 1e-9) > 30;
  return Array.from({ length: points }, (_, index) => {
    const fraction = index / (points - 1);
    const value = logGrid
      ? Math.expm1(Math.log1p(feature.q05) + fraction * (Math.log1p(feature.q95) - Math.log1p(feature.q05)))
      : feature.q05 + fraction * (feature.q95 - feature.q05);
    const scenario = { ...values, [feature.key]: value };
    return { value, risk: calculatePrediction(scenario).eventRisk5y };
  });
}
