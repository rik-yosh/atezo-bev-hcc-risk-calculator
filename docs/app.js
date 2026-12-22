const $ = id => document.getElementById(id);
const worker = new Worker('./model-worker.js?v=20261222b', { type: 'module' });
const kind = 'pysr';
let features = [], requestId = 0, ready = false, timer, lastInputs = {}, riskGroups = null;
const pct = v => `${(v * 100).toFixed(1)}%`;
const fmt = v => Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : Number(v.toPrecision(3)).toString();
const status = text => { $('status').textContent = text; $('status').hidden = !text; };
const BLUE = '#337cb0', RED = '#cd4f49';
function svg(tag, attrs = {}, text) { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; return e; }
const val = id => { const s = $(id).value.trim(); if (s === '') return null; const v = Number(s); return Number.isFinite(v) ? v : null; };

// ALBI as defined in the development data (matches ALBI_score00W within 1e-9 in all 932 cases):
// 0.66 x log10(total bilirubin, umol/L) - 0.085 x albumin (g/L); 1 mg/dL bilirubin = 17.1 umol/L.
function albi() {
  if (document.querySelector('input[name="albi-mode"]:checked').value === 'direct') return val('albi');
  const alb = val('alb'), tb = val('tbil');
  if (alb === null || tb === null || tb <= 0) return null;
  return 0.66 * Math.log10(tb * 17.1) - 0.085 * alb * 10;
}
function nlr() {
  if (document.querySelector('input[name="nlr-mode"]:checked').value === 'direct') return val('nlr');
  const n = val('neut'), l = val('lymph');
  return n === null || l === null || l <= 0 ? null : n / l;
}
function inputs() {
  return { ALBI_score00W: albi(), N_L_ratio00W: nlr(), AFP00W: val('afp') };
}
function showDerived(v) {
  $('albi-out').textContent = v.ALBI_score00W === null ? '未入力' : v.ALBI_score00W.toFixed(2);
  $('nlr-out').textContent = v.N_L_ratio00W === null ? '未入力' : fmt(v.N_L_ratio00W);
  const target = { ALBI_score00W: 'albi', N_L_ratio00W: 'nlr', AFP00W: 'afp' };
  for (const f of features) {
    const x = v[f.key], el = document.querySelector(`.warn[data-for="${target[f.key]}"]`);
    el.textContent = x !== null && (x < f.min || x > f.max) ? `開発データの範囲外（${fmt(f.min)}〜${fmt(f.max)}）` : '';
  }
}
function update() {
  if (!ready) return;
  const v = inputs(); showDerived(v); lastInputs = v;
  requestId++;
  worker.postMessage({ type: 'predict', id: requestId, kind, month: Number($('horizon').value), values: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === null ? '' : x])) });
}
const schedule = () => { clearTimeout(timer); timer = setTimeout(update, 250); };

function radar(e) {
  const chart = svg('svg', { viewBox: '0 0 500 420', role: 'img', 'aria-label': '各項目の寄与（レーダーチャート）' });
  const cx = 250, cy = 205, r = 130, p = features.length, max = Math.max(.01, ...e.values.map(Math.abs)) * 1.1;
  const point = (i, level) => { const a = -Math.PI / 2 + i * Math.PI * 2 / p; return [cx + Math.cos(a) * r * level, cy + Math.sin(a) * r * level]; };
  for (const level of [.25, .5, .75, 1]) chart.append(svg('circle', { cx, cy, r: r * level, fill: 'none', stroke: level === .5 ? '#687d78' : '#dce5e3', 'stroke-dasharray': level === .5 ? '5 4' : '' }));
  const pts = e.values.map((v, i) => point(i, .5 + v / (2 * max)));
  chart.append(svg('polygon', { points: pts.map(a => a.join(',')).join(' '), fill: '#008c8617', stroke: '#008c86', 'stroke-width': 2 }));
  features.forEach((f, i) => {
    const end = point(i, 1), zero = point(i, .5), label = point(i, 1.3), v = e.values[i];
    chart.append(svg('line', { x1: cx, y1: cy, x2: end[0], y2: end[1], stroke: '#dce5e3' }));
    chart.append(svg('line', { x1: zero[0], y1: zero[1], x2: pts[i][0], y2: pts[i][1], stroke: v >= 0 ? RED : BLUE, 'stroke-width': 5 }));
    chart.append(svg('circle', { cx: pts[i][0], cy: pts[i][1], r: 5, fill: v >= 0 ? RED : BLUE }));
    chart.append(svg('text', { x: label[0], y: label[1], 'text-anchor': 'middle', 'font-size': 14 }, f.label));
    chart.append(svg('text', { x: label[0], y: label[1] + 18, 'text-anchor': 'middle', 'font-size': 13, fill: v >= 0 ? RED : BLUE }, `${v >= 0 ? '+' : ''}${(100 * v).toFixed(1)}`));
  });
  chart.append(svg('text', { x: cx, y: 412, 'text-anchor': 'middle', 'font-size': 12, fill: '#63777b' }, '破線の円＝寄与0'));
  $('radar').replaceChildren(chart);
}

// Waterfall: start at the base value, add each contribution, end at this patient's prediction. Fixed 0-100% axis.
function waterfall(e) {
  const W = 620, H = 400, L = 52, R = 90, T = 24, B = 70, n = features.length;
  const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': '基準から各項目の寄与を積み上げた図' });
  const y = v => T + (1 - v) * (H - T - B), step = (W - L - R) / n, x = i => L + step * (i + .5), bw = step * .58;
  for (const t of [0, .2, .4, .6, .8, 1]) {
    chart.append(svg('line', { x1: L, x2: W - R + 40, y1: y(t), y2: y(t), stroke: '#eef3f2' }));
    chart.append(svg('text', { x: L - 8, y: y(t) + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#63777b' }, `${t * 100}`));
  }
  chart.append(svg('text', { x: 14, y: (T + H - B) / 2, 'font-size': 12, fill: '#63777b', transform: `rotate(-90 14 ${(T + H - B) / 2})`, 'text-anchor': 'middle' }, '死亡リスク（%）'));
  chart.append(svg('line', { x1: L, x2: W - R + 10, y1: y(e.baseValue), y2: y(e.baseValue), stroke: '#999', 'stroke-dasharray': '4 4' }));
  chart.append(svg('text', { x: W - R + 14, y: y(e.baseValue) + 4, 'font-size': 12, fill: '#63777b' }, `基準 ${pct(e.baseValue)}`));
  let cur = e.baseValue;
  features.forEach((f, i) => {
    const v = e.values[i], nxt = cur + v, top = Math.max(cur, nxt), color = v >= 0 ? RED : BLUE;
    if (i > 0) chart.append(svg('line', { x1: x(i - 1) + bw / 2, x2: x(i) - bw / 2, y1: y(cur), y2: y(cur), stroke: '#aaa' }));
    chart.append(svg('rect', { x: x(i) - bw / 2, y: y(top), width: bw, height: Math.max(1, Math.abs(y(cur) - y(nxt))), fill: color }));
    chart.append(svg('text', { x: x(i), y: y(top) - 6, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, fill: color }, `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}`));
    chart.append(svg('text', { x: x(i), y: H - B + 20, 'text-anchor': 'middle', 'font-size': 14 }, f.label));
    const raw = lastInputs[f.key];
    chart.append(svg('text', { x: x(i), y: H - B + 40, 'text-anchor': 'middle', 'font-size': 12, fill: raw === null ? '#b5532f' : '#63777b' }, raw === null ? `中央値 ${fmt(f.median)}` : fmt(raw)));
    cur = nxt;
  });
  chart.append(svg('line', { x1: L, x2: W - R + 10, y1: H - B, y2: H - B, stroke: '#63777b' }));
  chart.append(svg('line', { x1: x(n - 1) + bw / 2, x2: W - R + 4, y1: y(cur), y2: y(cur), stroke: '#333', 'stroke-dasharray': '2 3' }));
  chart.append(svg('circle', { cx: W - R + 8, cy: y(cur), r: 5, fill: '#17272b' }));
  chart.append(svg('text', { x: W - R + 16, y: y(cur) - 8, 'font-size': 18, 'font-weight': 700 }, pct(cur)));
  $('waterfall').replaceChildren(chart);
}

function curve(points, month) {
  const chart = svg('svg', { viewBox: '0 0 600 330', role: 'img', 'aria-label': '予測生存曲線' });
  const maxMonth = points.at(-1)[0] * 12 / 365.25, x = m => 55 + m / maxMonth * 520, y = s => 280 - s * 250;
  for (const v of [0, .25, .5, .75, 1]) { chart.append(svg('line', { x1: 55, x2: 575, y1: y(v), y2: y(v), stroke: '#dce5e3' })); chart.append(svg('text', { x: 45, y: y(v) + 4, 'text-anchor': 'end', 'font-size': 12 }, `${100 * v}%`)); }
  for (let m = 0; m <= maxMonth; m += 12) chart.append(svg('text', { x: x(m), y: 302, 'text-anchor': 'middle', 'font-size': 12 }, m));
  chart.append(svg('text', { x: 315, y: 326, 'text-anchor': 'middle', 'font-size': 12 }, '治療開始からの月数'));
  let path = `M${x(0)},${y(1)}`; for (const [day, s] of points) path += `H${x(day * 12 / 365.25)}V${y(s)}`;
  chart.append(svg('path', { d: path, fill: 'none', stroke: '#008c86', 'stroke-width': 2.5 }));
  chart.append(svg('line', { x1: x(month), x2: x(month), y1: 30, y2: 280, stroke: RED, 'stroke-dasharray': '5 4' }));
  $('curve').replaceChildren(chart);
}

worker.onmessage = ({ data }) => {
  if (data.type === 'error') { if (data.id !== undefined && data.id !== requestId) return; status(`計算できません：${data.message}`); $('results').hidden = true; return; }
  if (data.type === 'ready') {
    features = data.features; riskGroups = data.riskGroups || null; ready = true; $('inputs').disabled = false;
    $('formula').textContent = `ANAFITY score = ${data.formula}\nAFPはng/mL、lnは自然対数`;
    for (const o of [...$('horizon').options]) if (Number(o.value) * 365.25 / 12 > data.maxDay) o.remove();
    status(''); update(); return;
  }
  if (data.id !== requestId) return;
  const e = data.explanation; $('results').hidden = false;
  $('risk-label').textContent = `${data.month}か月以内の死亡リスク`; $('risk').textContent = pct(e.prediction); $('survival').textContent = pct(1 - e.prediction);
  $('base-note').textContent = `基準 ${pct(e.baseValue)}：開発症例の平均的な${data.month}か月死亡リスク。ここに各項目の寄与を足すと、この患者の予測（${pct(e.prediction)}）になります。`;
  $('formula-block').hidden = kind !== 'pysr';
  const showGroup = kind === 'pysr' && riskGroups && Number.isFinite(data.eta);
  $('group-box').hidden = !showGroup; $('group-note').hidden = !showGroup;
  if (showGroup) {
    const g = data.eta < riskGroups.lowMid ? 'Low' : data.eta < riskGroups.midHigh ? 'Mid' : 'High';
    $('group').textContent = g; $('group').className = g.toLowerCase();
    $('score').textContent = data.eta.toFixed(2).replace('-', '−');
    $('group-note').textContent = `ANAFITY score が ${riskGroups.lowMid.toFixed(3).replace('-', '−')} 未満で Low、${riskGroups.midHigh.toFixed(3)} 以上で High、その間が Mid です。`;
  }
  radar(e); waterfall(e); curve(data.curve, data.month);
};
worker.onerror = () => status('計算を開始できません。ページを読み込み直してください。');
$('patient-form').addEventListener('input', schedule);
$('patient-form').addEventListener('change', () => {
  const direct = document.querySelector('input[name="nlr-mode"]:checked').value === 'direct';
  $('nlr-direct').hidden = !direct; $('nlr-counts').hidden = direct;
  const albiDirect = document.querySelector('input[name="albi-mode"]:checked').value === 'direct';
  $('albi-direct').hidden = !albiDirect; $('albi-labs').hidden = albiDirect; schedule();
});
$('patient-form').addEventListener('submit', ev => ev.preventDefault());
$('reset').addEventListener('click', () => { $('patient-form').reset(); $('nlr-direct').hidden = true; $('nlr-counts').hidden = false; $('albi-direct').hidden = true; $('albi-labs').hidden = false; update(); });
worker.postMessage({ type: 'load' });
