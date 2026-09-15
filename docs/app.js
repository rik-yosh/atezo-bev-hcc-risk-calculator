// Browser-ready copy of the fixed model in model.js so index.html also works via file://.
const MODEL = {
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

const POOLED_SURVIVAL = {
  "Low risk": {
    label: "予後良好群",
    n: 651,
    events: 264,
    atRisk: [651, 470, 241, 94],
    survival: [1, .9985, .9985, .9922, .9906, .9793, .9728, .956, .9492, .9285, .9055, .8838, .8709, .8356, .8093, .7877, .7632, .7485, .7355, .7133, .6862, .6791, .6578, .6407, .6181, .5973, .5786, .5478, .5273, .5087, .4989, .4919, .481, .4656, .4614, .4527, .4434]
  },
  "High risk": {
    label: "予後不良群",
    n: 281,
    events: 158,
    atRisk: [281, 139, 58, 25],
    survival: [1, .9929, .9713, .9383, .9197, .8732, .8368, .8077, .7864, .7436, .722, .6817, .6361, .6085, .5562, .5265, .5013, .4651, .4495, .4227, .4116, .3946, .3886, .3702, .3639, .3513, .3513, .3306, .3306, .3233, .3154, .3066, .3066, .3066, .288, .288, .277]
  }
};

function transformValue(feature, value) {
  return feature.log1p ? Math.log1p(Math.max(0, value)) : value;
}

function calculateEta(values) {
  return MODEL.intercept + MODEL.features.reduce(
    (sum, feature) => sum + feature.coefficient * transformValue(feature, values[feature.key]),
    0
  );
}

function gaussianLogProbability(component, value) {
  return Math.log(component.weight) - 0.5 * Math.log(2 * Math.PI * component.variance)
    - ((value - component.mean) ** 2) / (2 * component.variance);
}

function classifyGmm(eta) {
  return MODEL.gmm.reduce((best, component) =>
    gaussianLogProbability(component, eta) > gaussianLogProbability(best, eta) ? component : best
  ).label;
}

function calculatePrediction(values) {
  const eta = calculateEta(values);
  const relativeHazard = Math.exp(MODEL.coxCoefficient * (eta - MODEL.meanEta));
  const cumulativeHazard5y = -Math.log(MODEL.baselineSurvival5y) * relativeHazard;
  const survival5y = Math.exp(-cumulativeHazard5y);
  return { eta, cumulativeHazard5y, survival5y, eventRisk5y: 1 - survival5y, riskGroup: classifyGmm(eta) };
}

function scoreContribution(feature, value) {
  return feature.coefficient * (transformValue(feature, value) - feature.meanTransformed);
}

function whatIfSeries(values, feature, points = 70) {
  const logGrid = feature.log1p && feature.q95 / Math.max(feature.q05, 1e-9) > 30;
  return Array.from({ length: points }, (_, index) => {
    const fraction = index / (points - 1);
    const value = logGrid
      ? Math.expm1(Math.log1p(feature.q05) + fraction * (Math.log1p(feature.q95) - Math.log1p(feature.q05)))
      : feature.q05 + fraction * (feature.q95 - feature.q05);
    return { value, risk: calculatePrediction({ ...values, [feature.key]: value }).eventRisk5y };
  });
}

const SVG_NS = "http://www.w3.org/2000/svg";
const form = document.querySelector("#patient-form");
const fields = document.querySelector("#input-fields");
const warning = document.querySelector("#range-warning");

function numberFormat(value) {
  if (Math.abs(value) >= 10000) return value.toExponential(2);
  if (Math.abs(value) >= 100) return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
  return value.toLocaleString("en-US", { maximumFractionDigits: 3 });
}

function inputFormat(value) {
  return Number(value).toFixed(2);
}

function createInputs() {
  fields.innerHTML = MODEL.features.map(feature => `
    <label class="field-row" for="${feature.key}">
      <span class="field-label"><span>${feature.label}</span>${feature.unit ? `<small>${feature.unit}</small>` : ""}</span>
      <input id="${feature.key}" name="${feature.key}" type="number" step="0.01" required ${feature.key === "ALBI" ? "" : 'min="0"'} value="${inputFormat(feature.median)}" inputmode="decimal" aria-describedby="${feature.key}-range">
      <span id="${feature.key}-range" class="field-range">参考範囲 ${numberFormat(feature.q05)}–${numberFormat(feature.q95)}</span>
    </label>
  `).join("");
}

function readValues() {
  return Object.fromEntries(MODEL.features.map(feature => [feature.key, form.elements[feature.key].valueAsNumber]));
}

function svgElement(tag, attributes = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
  return node;
}

function renderRadar(values) {
  const host = document.querySelector("#radar-chart");
  host.innerHTML = "";
  const size = 420, center = size / 2, radius = 138;
  const maxContribution = 2.6;
  const svg = svgElement("svg", { viewBox: `0 0 ${size} ${size}`, role: "img", "aria-label": "Patient-specific score contribution radar chart" });
  const pointsAt = level => MODEL.features.map((_, index) => {
    const angle = -Math.PI / 2 + index * (2 * Math.PI / MODEL.features.length);
    return `${center + Math.cos(angle) * radius * level},${center + Math.sin(angle) * radius * level}`;
  }).join(" ");
  [0.25, 0.5, 0.75, 1].forEach(level => svg.append(svgElement("polygon", { points: pointsAt(level), class: level === 0.5 ? "radar-ring zero-ring" : "radar-ring" })));
  const patientCoordinates = MODEL.features.map((feature, index) => {
    const contribution = scoreContribution(feature, values[feature.key]);
    const level = Math.max(0, Math.min(1, .5 + contribution / (2 * maxContribution)));
    const angle = -Math.PI / 2 + index * (2 * Math.PI / MODEL.features.length);
    return { x: center + Math.cos(angle) * radius * level, y: center + Math.sin(angle) * radius * level, angle, contribution };
  });
  MODEL.features.forEach((feature, index) => {
    const angle = -Math.PI / 2 + index * (2 * Math.PI / MODEL.features.length);
    svg.append(svgElement("line", { x1: center, y1: center, x2: center + Math.cos(angle) * radius, y2: center + Math.sin(angle) * radius, class: "radar-axis" }));
    const anchor = Math.cos(angle) > .25 ? "start" : Math.cos(angle) < -.25 ? "end" : "middle";
    const labelX = center + Math.cos(angle) * (radius + 40);
    const labelY = center + Math.sin(angle) * (radius + 40);
    const text = svgElement("text", { x: labelX, y: labelY, class: "radar-label", "text-anchor": anchor });
    text.textContent = feature.label;
    svg.append(text);
    const valueText = svgElement("text", { x: labelX, y: labelY + 16, class: "radar-value", "text-anchor": anchor });
    const contribution = patientCoordinates[index].contribution;
    valueText.textContent = numberFormat(values[feature.key]) + " / 寄与 " + (contribution >= 0 ? "+" : "") + contribution.toFixed(2);
    svg.append(valueText);
  });
  svg.append(svgElement("polygon", { points: patientCoordinates.map(point => point.x + "," + point.y).join(" "), class: "radar-patient" }));
  patientCoordinates.forEach(point => {
    const zeroX = center + Math.cos(point.angle) * radius * .5;
    const zeroY = center + Math.sin(point.angle) * radius * .5;
    const directionClass = point.contribution >= 0 ? "contribution-positive" : "contribution-negative";
    svg.append(svgElement("line", { x1: zeroX, y1: zeroY, x2: point.x, y2: point.y, class: "contribution-line " + directionClass }));
    svg.append(svgElement("circle", { cx: point.x, cy: point.y, r: 5, class: "radar-point " + directionClass }));
  });
  host.append(svg);
}

function stepPath(series, xScale, yScale) {
  let path = "M" + xScale(0) + "," + yScale(series[0]);
  for (let month = 1; month < series.length; month += 1) {
    path += "H" + xScale(month) + "V" + yScale(series[month]);
  }
  return path;
}

function renderSurvivalCurve(selectedGroup) {
  const host = document.querySelector("#survival-chart");
  host.innerHTML = "";
  const width = 600, height = 390;
  const margin = { top: 34, right: 24, bottom: 105, left: 58 };
  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;
  const xScale = month => margin.left + (month / 36) * innerWidth;
  const yScale = survival => margin.top + (1 - survival) * innerHeight;
  const svg = svgElement("svg", { viewBox: "0 0 " + width + " " + height, role: "img", "aria-label": "LOCO-CV pooled Kaplan-Meier survival curve" });

  [0, .25, .5, .75, 1].forEach(value => {
    const y = yScale(value);
    svg.append(svgElement("line", { x1: margin.left, y1: y, x2: width - margin.right, y2: y, class: "km-grid" }));
    const label = svgElement("text", { x: margin.left - 10, y: y + 4, class: "axis-label", "text-anchor": "end" });
    label.textContent = Math.round(value * 100) + "%";
    svg.append(label);
  });
  [0, 12, 24, 36].forEach(month => {
    const label = svgElement("text", { x: xScale(month), y: height - 79, class: "axis-label", "text-anchor": "middle" });
    label.textContent = month;
    svg.append(label);
  });

  const comparisonGroup = selectedGroup === "Low risk" ? "High risk" : "Low risk";
  svg.append(svgElement("path", { d: stepPath(POOLED_SURVIVAL[comparisonGroup].survival, xScale, yScale), class: "km-line km-comparison" }));
  svg.append(svgElement("path", { d: stepPath(POOLED_SURVIVAL[selectedGroup].survival, xScale, yScale), class: "km-line " + (selectedGroup === "High risk" ? "km-high" : "km-low") }));

  const xTitle = svgElement("text", { x: margin.left + innerWidth / 2, y: height - 59, class: "axis-title", "text-anchor": "middle" });
  xTitle.textContent = "治療開始からの期間（月）";
  svg.append(xTitle);
  const yTitle = svgElement("text", { x: 14, y: margin.top + innerHeight / 2, class: "axis-title", transform: "rotate(-90 14 " + (margin.top + innerHeight / 2) + ")", "text-anchor": "middle" });
  yTitle.textContent = "全生存率";
  svg.append(yTitle);

  const riskLabel = svgElement("text", { x: margin.left, y: height - 34, class: "risk-table-label" });
  riskLabel.textContent = "Number at risk";
  svg.append(riskLabel);
  POOLED_SURVIVAL[selectedGroup].atRisk.forEach((count, index) => {
    const value = svgElement("text", { x: xScale(index * 12), y: height - 12, class: "risk-table-value", "text-anchor": "middle" });
    value.textContent = count;
    svg.append(value);
  });
  host.append(svg);

  const group = POOLED_SURVIVAL[selectedGroup];
  const groupClass = selectedGroup === "High risk" ? "high" : "low";
  document.querySelector("#survival-group-summary").innerHTML =
    '<strong class="' + groupClass + '">' + group.label + "</strong>" +
    "<span>LOCO-CV pooled: n = " + group.n + ", events = " + group.events +
    ", 3年全生存率 " + (group.survival[36] * 100).toFixed(1) + "%</span>";
}

function linePath(series, xScale, yScale) {
  return series.map((point, index) => `${index ? "L" : "M"}${xScale(point.value).toFixed(2)},${yScale(point.risk).toFixed(2)}`).join(" ");
}

function renderWhatIfChart(feature, values) {
  const series = whatIfSeries(values, feature);
  const current = calculatePrediction(values).eventRisk5y;
  const width = 330, height = 220, margin = { top: 20, right: 15, bottom: 46, left: 48 };
  const innerWidth = width - margin.left - margin.right, innerHeight = height - margin.top - margin.bottom;
  const useLog = feature.log1p && feature.q95 / Math.max(feature.q05, 1e-9) > 30;
  const tx = value => useLog ? Math.log1p(value) : value;
  const xMin = tx(feature.q05), xMax = tx(feature.q95);
  const risks = [...series.map(point => point.risk), current];
  const yMin = Math.max(0, Math.min(...risks) - .05), yMax = Math.min(1, Math.max(...risks) + .05);
  const xScale = value => margin.left + ((tx(value) - xMin) / (xMax - xMin)) * innerWidth;
  const yScale = value => margin.top + (1 - (value - yMin) / (yMax - yMin || 1)) * innerHeight;
  const svg = svgElement("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": `${feature.label} what-if curve` });
  [0, .5, 1].forEach(fraction => {
    const y = margin.top + fraction * innerHeight;
    svg.append(svgElement("line", { x1: margin.left, y1: y, x2: width - margin.right, y2: y, class: "grid-line" }));
    const label = svgElement("text", { x: margin.left - 8, y: y + 4, class: "axis-label", "text-anchor": "end" });
    label.textContent = `${Math.round((yMax - fraction * (yMax - yMin)) * 100)}%`;
    svg.append(label);
  });
  svg.append(svgElement("path", { d: linePath(series, xScale, yScale), class: "what-if-line" }));
  const currentX = xScale(Math.min(feature.q95, Math.max(feature.q05, values[feature.key])));
  svg.append(svgElement("line", { x1: currentX, y1: margin.top, x2: currentX, y2: height - margin.bottom, class: "current-line" }));
  if (values[feature.key] >= feature.q05 && values[feature.key] <= feature.q95) svg.append(svgElement("circle", { cx: currentX, cy: yScale(current), r: 5, class: "current-dot" }));
  [[feature.q05, "5th"], [feature.q50, "Median"], [feature.q95, "95th"]].forEach(([value, labelText]) => {
    const label = svgElement("text", { x: xScale(value), y: height - 25, class: "axis-label", "text-anchor": "middle" });
    label.textContent = labelText;
    svg.append(label);
  });
  const xTitle = svgElement("text", { x: margin.left + innerWidth / 2, y: height - 7, class: "axis-title", "text-anchor": "middle" });
  xTitle.textContent = useLog ? `${feature.label} (log-spaced)` : feature.label;
  svg.append(xTitle);
  return svg;
}

function renderWhatIf(values) {
  const host = document.querySelector("#what-if-grid");
  host.innerHTML = "";
  MODEL.features.forEach(feature => {
    const figure = document.createElement("figure");
    figure.className = "mini-chart";
    const title = document.createElement("figcaption");
    title.innerHTML = `<strong>${feature.label}</strong><span>Current ${numberFormat(values[feature.key])}${feature.unit ? ` ${feature.unit}` : ""}</span>`;
    figure.append(title, renderWhatIfChart(feature, values));
    host.append(figure);
  });
}

function clearResults(message) {
  for (const id of ["risk-value", "survival-value", "eta-value", "group-value"]) {
    document.getElementById(id).textContent = "—";
  }
  delete document.querySelector("#group-value").dataset.group;
  for (const id of ["radar-chart", "what-if-grid", "survival-chart", "survival-group-summary"]) {
    document.getElementById(id).replaceChildren();
  }
  warning.hidden = false;
  warning.textContent = message;
}

function update() {
  const values = readValues();
  const invalid = MODEL.features.filter(feature => {
    const input = form.elements[feature.key];
    const bad = !Number.isFinite(values[feature.key]) || !input.validity.valid;
    input.setAttribute("aria-invalid", String(bad));
    return bad;
  });
  if (invalid.length) {
    clearResults("全項目に数値を入力し、ALBI以外は0以上にしてください。");
    return false;
  }
  const prediction = calculatePrediction(values);
  if (![prediction.eta, prediction.cumulativeHazard5y, prediction.survival5y, prediction.eventRisk5y].every(Number.isFinite)) {
    clearResults("計算可能な範囲を超えています。入力値を確認してください。");
    return false;
  }
  document.querySelector("#risk-value").textContent = `${(prediction.eventRisk5y * 100).toFixed(1)}%`;
  document.querySelector("#survival-value").textContent = `${(prediction.survival5y * 100).toFixed(1)}%`;
  document.querySelector("#eta-value").textContent = prediction.eta.toFixed(3);
  const group = document.querySelector("#group-value");
  group.textContent = POOLED_SURVIVAL[prediction.riskGroup].label;
  group.dataset.group = prediction.riskGroup;
  const outside = MODEL.features.filter(feature => values[feature.key] < feature.min || values[feature.key] > feature.max);
  MODEL.features.forEach(feature => {
    form.elements[feature.key].setAttribute("aria-invalid", outside.includes(feature) ? "true" : "false");
  });
  warning.hidden = outside.length === 0;
  warning.innerHTML = outside.length
    ? "<strong>入力値を確認してください。</strong> 開発コホートの観測範囲外です: " +
      outside.map(feature => feature.label + "（" + numberFormat(feature.min) + "–" + numberFormat(feature.max) + "）").join("、")
    : "";
  renderSurvivalCurve(prediction.riskGroup);
  renderRadar(values);
  renderWhatIf(values);
  return true;
}

createInputs();
form.addEventListener("input", update);
form.addEventListener("submit", event => {
  event.preventDefault();
  if (update()) document.querySelector("#result-title").scrollIntoView({ behavior: "smooth", block: "start" });
});
document.querySelector("#reset-button").addEventListener("click", () => {
  MODEL.features.forEach(feature => { form.elements[feature.key].value = inputFormat(feature.median); });
  update();
});
update();
