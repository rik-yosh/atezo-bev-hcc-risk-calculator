import { MODEL, approximateRiskPercentile, calculatePrediction, whatIfSeries } from "./model.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const form = document.querySelector("#patient-form");
const fields = document.querySelector("#input-fields");
const warning = document.querySelector("#range-warning");

function numberFormat(value) {
  if (Math.abs(value) >= 10000) return value.toExponential(2);
  if (Math.abs(value) >= 100) return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
  return value.toLocaleString("en-US", { maximumFractionDigits: 3 });
}

function createInputs() {
  fields.innerHTML = MODEL.features.map(feature => `
    <label class="field-row" for="${feature.key}">
      <span class="field-label"><span>${feature.label}</span>${feature.unit ? `<small>${feature.unit}</small>` : ""}</span>
      <input id="${feature.key}" name="${feature.key}" type="number" required ${feature.key === "ALBI" ? "" : 'min="0"'} step="any" value="${feature.median}" inputmode="decimal" aria-describedby="${feature.key}-range">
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
  const svg = svgElement("svg", { viewBox: `0 0 ${size} ${size}`, role: "img", "aria-label": "Patient-specific risk percentile radar chart" });
  const pointsAt = level => MODEL.features.map((_, index) => {
    const angle = -Math.PI / 2 + index * (2 * Math.PI / MODEL.features.length);
    return `${center + Math.cos(angle) * radius * level},${center + Math.sin(angle) * radius * level}`;
  }).join(" ");
  [0.25, 0.5, 0.75, 1].forEach(level => svg.append(svgElement("polygon", { points: pointsAt(level), class: level === 0.5 ? "radar-ring reference-ring" : "radar-ring" })));
  const patientPoints = MODEL.features.map((feature, index) => {
    const level = approximateRiskPercentile(feature, values[feature.key]) / 100;
    const angle = -Math.PI / 2 + index * (2 * Math.PI / MODEL.features.length);
    return `${center + Math.cos(angle) * radius * level},${center + Math.sin(angle) * radius * level}`;
  }).join(" ");
  MODEL.features.forEach((feature, index) => {
    const angle = -Math.PI / 2 + index * (2 * Math.PI / MODEL.features.length);
    svg.append(svgElement("line", { x1: center, y1: center, x2: center + Math.cos(angle) * radius, y2: center + Math.sin(angle) * radius, class: "radar-axis" }));
    const text = svgElement("text", { x: center + Math.cos(angle) * (radius + 40), y: center + Math.sin(angle) * (radius + 40), class: "radar-label", "text-anchor": Math.cos(angle) > .25 ? "start" : Math.cos(angle) < -.25 ? "end" : "middle" });
    text.textContent = feature.label;
    svg.append(text);
  });
  svg.append(svgElement("polygon", { points: patientPoints, class: "radar-patient" }));
  host.append(svg);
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
  for (const id of ["hazard-value", "risk-value", "eta-value", "group-value"]) {
    document.getElementById(id).textContent = "—";
  }
  delete document.querySelector("#group-value").dataset.group;
  document.querySelector("#radar-chart").replaceChildren();
  document.querySelector("#what-if-grid").replaceChildren();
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
    clearResults(`入力を確認してください: ${invalid.map(feature => feature.label).join(", ")}。全項目に数値を入力し、ALBI以外は0以上にしてください。`);
    return false;
  }
  const prediction = calculatePrediction(values);
  if (![prediction.eta, prediction.relativeHazard, prediction.cumulativeHazard5y, prediction.eventRisk5y].every(Number.isFinite)) {
    clearResults("計算可能な範囲を超えています。入力値を確認してください。");
    return false;
  }
  document.querySelector("#hazard-value").textContent = prediction.cumulativeHazard5y.toFixed(3);
  document.querySelector("#risk-value").textContent = `${(prediction.eventRisk5y * 100).toFixed(1)}%`;
  document.querySelector("#eta-value").textContent = prediction.eta.toFixed(3);
  const group = document.querySelector("#group-value");
  group.textContent = prediction.riskGroup;
  group.dataset.group = prediction.riskGroup;
  const outside = MODEL.features.filter(feature => values[feature.key] < feature.q05 || values[feature.key] > feature.q95);
  warning.hidden = outside.length === 0;
  warning.textContent = outside.length ? `開発コホートの5–95%範囲外: ${outside.map(feature => feature.label).join(", ")}` : "";
  renderRadar(values);
  renderWhatIf(values);
  return true;
}

createInputs();
form.addEventListener("input", update);
form.addEventListener("submit", event => {
  event.preventDefault();
  if (update()) {
    document.querySelector("#result-title").scrollIntoView({ behavior: "smooth", block: "start" });
  }
});
document.querySelector("#reset-button").addEventListener("click", () => {
  MODEL.features.forEach(feature => { form.elements[feature.key].value = feature.median; });
  update();
});
update();
