// Browser-ready copy of the fixed model in model.js so index.html also works via file://.
const MODEL = {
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

const POOLED_SURVIVAL = {
  Low: { label: "Low（低リスク群）", n: 474, events: 172, atRisk: [474, 361, 196, 77],
    survival: [1, .9979, .9979, .9936, .9914, .9848, .9759, .9645, .9552, .9364, .9268, .9073, .9024, .8774, .8597, .844, .822, .8049, .7932, .7754, .754, .738, .7121, .7021, .6817, .6535, .6318, .5934, .5775, .5565, .5432, .5383, .5334, .5177, .5177, .506, .4934] },
  Mid: { label: "Mid（中リスク群）", n: 311, events: 165, atRisk: [311, 195, 77, 33],
    survival: [1, .9968, .9935, .9739, .9739, .9498, .9427, .9177, .9067, .8732, .8352, .7965, .7653, .7255, .6642, .6299, .5951, .5774, .559, .5214, .4879, .4829, .473, .437, .4208, .4152, .4094, .3977, .3794, .3731, .3662, .3589, .3432, .3432, .3166, .3166, .3166] },
  High: { label: "High（高リスク群）", n: 147, events: 85, atRisk: [147, 53, 26, 9],
    survival: [1, .9932, .9587, .9234, .8872, .8199, .7647, .7232, .7063, .6633, .628, .5996, .5298, .4798, .4496, .4175, .4068, .3639, .3529, .3411, .3411, .3411, .3411, .3411, .3285, .3159, .3159, .2884, .2884, .2724, .2724, .2554, .2554, .2383, .2383, .2383, .2145] }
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

function classifyGroup(eta) {
  if (eta < MODEL.cutLowMid) return "Low";
  return eta < MODEL.cutMidHigh ? "Mid" : "High";
}

function calculatePrediction(values) {
  const eta = calculateEta(values);
  const relativeHazard = Math.exp(MODEL.coxCoefficient * (eta - MODEL.meanEta));
  const cumulativeHazard18m = -Math.log(MODEL.baselineSurvival18m) * relativeHazard;
  const survival18m = Math.exp(-cumulativeHazard18m);
  return { eta, cumulativeHazard18m, survival18m, eventRisk18m: 1 - survival18m, riskGroup: classifyGroup(eta) };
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
    return { value, risk: calculatePrediction({ ...values, [feature.key]: value }).eventRisk18m };
  });
}

const SVG_NS = "http://www.w3.org/2000/svg";
const form = document.querySelector("#patient-form");
const fields = document.querySelector("#input-fields");
const warning = document.querySelector("#range-warning");

function numberFormat(value) {
  if (Math.abs(value) >= 100) return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function inputFormat(value) {
  return Number(value).toFixed(2);
}

function createInputs() {
  fields.innerHTML = MODEL.features.map(feature => `
    <label class="field-row" for="${feature.key}">
      <span class="field-label"><span>${feature.label}</span>${feature.unit ? `<small>${feature.unit}</small>` : ""}</span>
      <input id="${feature.key}" name="${feature.key}" type="number" step="0.01" required ${feature.key === "ALBI" ? "" : 'min="0"'} value="${inputFormat(feature.median)}" inputmode="decimal" aria-describedby="${feature.key}-range">
      <span id="${feature.key}-range" class="field-range">参考範囲 ${numberFormat(feature.q05)} 〜 ${numberFormat(feature.q95)}</span>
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
  const maxContribution = 3;
  const svg = svgElement("svg", { viewBox: `-90 0 ${size + 180} ${size - 60}`, role: "img", "aria-label": "Patient-specific score contribution radar chart" });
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

  Object.keys(POOLED_SURVIVAL).filter(name => name !== selectedGroup).forEach(name => {
    svg.append(svgElement("path", { d: stepPath(POOLED_SURVIVAL[name].survival, xScale, yScale), class: "km-line km-comparison" }));
    const label = svgElement("text", { x: width - margin.right, y: yScale(POOLED_SURVIVAL[name].survival[36]) + 16, class: "axis-label", "text-anchor": "end" });
    label.textContent = name;
    svg.append(label);
  });
  svg.append(svgElement("path", { d: stepPath(POOLED_SURVIVAL[selectedGroup].survival, xScale, yScale), class: "km-line " + "km-" + selectedGroup.toLowerCase() }));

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
  const groupClass = selectedGroup.toLowerCase();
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
  const current = calculatePrediction(values).eventRisk18m;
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
  if (![prediction.eta, prediction.cumulativeHazard18m, prediction.survival18m, prediction.eventRisk18m].every(Number.isFinite)) {
    clearResults("計算可能な範囲を超えています。入力値を確認してください。");
    return false;
  }
  document.querySelector("#risk-value").textContent = `${(prediction.eventRisk18m * 100).toFixed(1)}%`;
  document.querySelector("#survival-value").textContent = `${(prediction.survival18m * 100).toFixed(1)}%`;
  document.querySelector("#eta-value").textContent = prediction.eta.toFixed(3);
  const group = document.querySelector("#group-value");
  group.textContent = prediction.riskGroup;
  group.dataset.group = prediction.riskGroup;
  const outside = MODEL.features.filter(feature => values[feature.key] < feature.min || values[feature.key] > feature.max);
  MODEL.features.forEach(feature => {
    form.elements[feature.key].setAttribute("aria-invalid", outside.includes(feature) ? "true" : "false");
  });
  warning.hidden = outside.length === 0;
  warning.innerHTML = outside.length
    ? "<strong>入力値を確認してください。</strong> 開発コホートの観測範囲外です: " +
      outside.map(feature => feature.label + "（" + numberFormat(feature.min) + " 〜 " + numberFormat(feature.max) + "）").join("、")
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
