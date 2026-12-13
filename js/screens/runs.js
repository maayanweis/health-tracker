// Run history: weekly km, pace over time per run type, and every run.
import { h, icon } from '../ui.js';
import * as db from '../db.js';
import { iso, addDays, weekStart, parse, longLabel } from '../dates.js';
import { RUN_TYPES, typeLabel, fmtTime, fmtPace, fmtDist } from '../run.js';
import { lineChart, barChart } from '../chart.js';

let paceType = 'all';

export default async function runs(root, { go }) {
  const all = (await db.all('runs')).sort((a, b) => b.date.localeCompare(a.date) || (b.startTime || '').localeCompare(a.startTime || ''));

  root.append(h('div', { class: 'page-head' },
    h('button', { class: 'icon-btn', 'aria-label': 'חזרה', onClick: () => go('home') }, icon('chevR', 20)),
    h('h1', { style: { flex: 1, display: 'flex', alignItems: 'center', gap: '8px' } }, icon('run', 22), 'ריצות'),
    h('a', { class: 'btn small', href: '#/run' }, '+ ריצה')));

  if (!all.length) {
    root.append(h('div', { class: 'card empty' }, 'עוד אין ריצות. אפשר להוסיף ידנית או לייבא מהשעון.'),
      h('a', { class: 'btn ghost block', href: '#/run/import' }, icon('watch', 18), 'ייבוא מהשעון'));
    return;
  }

  // weekly km, last 10 weeks
  const thisWeek = weekStart(iso());
  const weeks = [];
  for (let i = 9; i >= 0; i--) {
    const ws = addDays(thisWeek, -7 * i), we = addDays(ws, 6);
    const km = all.filter((r) => r.date >= ws && r.date <= we).reduce((s, r) => s + (r.distanceM || 0), 0) / 1000;
    const d = parse(ws);
    weeks.push({ label: `${d.getDate()}.${d.getMonth() + 1}`, value: Math.round(km * 10) / 10 });
  }
  root.append(h('div', { class: 'card stack' },
    h('div', { class: 'card-head' }, h('span', { class: 'muted' }, 'ק"מ בשבוע'), h('span', { class: 'muted' }, `השבוע: ${weeks.at(-1).value} ק"מ`)),
    barChart(weeks, { label: 'ק"מ בשבוע' })));

  // pace over time, filtered by type
  const typesUsed = RUN_TYPES.filter((t) => all.some((r) => r.type === t.id));
  const withPace = all.filter((r) => r.avgPace && (paceType === 'all' || r.type === paceType));
  const rerender = () => { const v = document.getElementById('view'); const f = document.createDocumentFragment(); runs(f, { go }).then(() => v.replaceChildren(f)); };
  root.append(h('div', { class: 'card stack' },
    h('span', { class: 'muted' }, 'קצב ממוצע לאורך זמן (למעלה = מהיר יותר)'),
    h('div', { class: 'chips' },
      [{ id: 'all', label: 'הכול' }, ...typesUsed].map((t) => h('button', {
        class: `chip ${paceType === t.id ? 'on' : ''}`, onClick: () => { paceType = t.id; rerender(); },
      }, t.label))),
    lineChart([...withPace].reverse().map((r) => ({ date: r.date, value: r.avgPace })), {
      color: '#F5F5F5', style: 'ring', invert: true, fmt: fmtPace, label: 'קצב ממוצע',
    })));

  root.append(h('div', { class: 'card' },
    h('div', { style: { fontWeight: 500, marginBottom: '6px' } }, `כל הריצות (${all.length})`),
    all.map((r) => h('a', { class: 'list-row', href: `#/run/${r.id}`, style: { color: 'var(--text)' } },
      h('span', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
        h('span', { class: 'dot run' }),
        h('span', null, h('div', null, `${typeLabel(r.type)} · ${fmtDist(r.distanceM)}`), h('div', { class: 'muted' }, longLabel(r.date)))),
      h('span', { class: 'muted num', dir: 'ltr' }, `${fmtTime(r.durationSec)}${r.avgPace ? ` · ${fmtPace(r.avgPace)}/km` : ''}`)))));
}
