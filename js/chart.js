// Minimal line chart as inline SVG: one series, dates on x, values on y.
import { h } from './ui.js';
import { parse } from './dates.js';

/**
 * points: [{ date: 'YYYY-MM-DD', value }] oldest first.
 * style: 'fill' (solid line + dots) or 'ring' (white hollow dots, for runs).
 */
export function lineChart(points, { color = '#C8FF3D', style = 'fill', unit = '', height = 170, label = '', invert = false, fmt = fmtNum } = {}) {
  if (points.length === 0) return h('div', { class: 'empty' }, 'עוד אין נתונים לגרף.');
  const W = 340, H = height, padL = 34, padR = 10, padT = 12, padB = 24;
  const vals = points.map((p) => p.value);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  min -= span * 0.1; max += span * 0.1;

  const t0 = parse(points[0].date).getTime();
  const t1 = parse(points.at(-1).date).getTime();
  const tx = (d) => points.length === 1 || t1 === t0 ? (padL + W - padR) / 2 : padL + ((parse(d).getTime() - t0) / (t1 - t0)) * (W - padL - padR);
  // invert: smaller is better (pace), so it is drawn higher.
  const ty = (v) => padT + (invert ? (v - min) / (max - min) : 1 - (v - min) / (max - min)) * (H - padT - padB);

  const grid = [0, 0.5, 1].map((f) => {
    const v = min + f * (max - min);
    const y = ty(v);
    return `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" stroke="#2A2A2A"/><text x="${padL - 6}" y="${y + 4}" fill="#8A8A8A" font-size="10" text-anchor="end">${fmt(v)}</text>`;
  }).join('');

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${tx(p.date).toFixed(1)},${ty(p.value).toFixed(1)}`).join(' ');
  const dots = points.map((p) => style === 'ring'
    ? `<circle cx="${tx(p.date)}" cy="${ty(p.value)}" r="3.5" fill="#0C0C0C" stroke="${color}" stroke-width="2"/>`
    : `<circle cx="${tx(p.date)}" cy="${ty(p.value)}" r="3.5" fill="${color}"/>`).join('');

  const first = parse(points[0].date), last = parse(points.at(-1).date);
  const dl = (d) => `${d.getDate()}.${d.getMonth() + 1}`;
  const xLabels = `<text x="${padL}" y="${H - 6}" fill="#8A8A8A" font-size="10" text-anchor="start">${dl(first)}</text>`
    + (points.length > 1 ? `<text x="${W - padR}" y="${H - 6}" fill="#8A8A8A" font-size="10" text-anchor="end">${dl(last)}</text>` : '');

  const summary = `${label}: ${points.length} נקודות, מ-${fmt(vals[0])} עד ${fmt(vals.at(-1))}${unit}`;
  return h('div', {
    dir: 'ltr',
    html: `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${summary}">${grid}<path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${dots}${xLabels}</svg>`,
  });
}

/**
 * Bars, e.g. weekly km. bars: [{ label, value }] oldest first.
 * style 'ring' draws outlined bars (runs are white rings in this app).
 */
export function barChart(bars, { color = '#F5F5F5', style = 'ring', height = 150, label = '', fmt = fmtNum } = {}) {
  if (!bars.length) return h('div', { class: 'empty' }, 'עוד אין נתונים לגרף.');
  const W = 340, H = height, padT = 18, padB = 22, gap = 6;
  const max = Math.max(...bars.map((b) => b.value), 1);
  const bw = (W - gap * (bars.length - 1)) / bars.length;
  const rects = bars.map((b, i) => {
    const x = i * (bw + gap);
    const bh = (b.value / max) * (H - padT - padB);
    const y = H - padB - bh;
    const shape = b.value <= 0 ? ''
      : style === 'ring'
        ? `<rect x="${x + 1}" y="${y + 1}" width="${bw - 2}" height="${Math.max(bh - 2, 1)}" rx="3" fill="none" stroke="${color}" stroke-width="1.6"/>`
        : `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="3" fill="${color}"/>`;
    const val = b.value > 0 ? `<text x="${x + bw / 2}" y="${y - 4}" fill="#A3A3A3" font-size="9" text-anchor="middle">${fmt(b.value)}</text>` : '';
    return `${shape}${val}<text x="${x + bw / 2}" y="${H - 6}" fill="#8A8A8A" font-size="9" text-anchor="middle">${b.label}</text>`;
  }).join('');
  const summary = `${label}: ${bars.map((b) => `${b.label} ${fmt(b.value)}`).join(', ')}`;
  return h('div', { dir: 'ltr', html: `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${summary}">${rects}</svg>` });
}

function fmtNum(v) {
  return Math.abs(v) >= 100 ? Math.round(v).toString() : (Math.round(v * 10) / 10).toString();
}
