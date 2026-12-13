// Calendar: month grid with a marker per session, plus the selected day's details.
import { h, icon, dot, fmt } from '../ui.js';
import * as db from '../db.js';
import { iso, parse, longLabel, MONTHS, WEEKDAYS_SHORT } from '../dates.js';

// Kept between renders so data changes don't jump back to today.
const state = { month: null, selected: null };

export default async function calendar(root) {
  const today = iso();
  state.month ??= today.slice(0, 7);
  state.selected ??= today;

  const [y, m] = state.month.split('-').map(Number);
  const first = `${state.month}-01`;
  const daysInMonth = new Date(y, m, 0).getDate();
  const last = `${state.month}-${String(daysInMonth).padStart(2, '0')}`;

  const [workouts, runs, plans, food] = await Promise.all([
    db.between('workouts', first, last),
    db.between('runs', first, last),
    db.between('plans', first, last),
    db.between('foodLog', first, last),
  ]);

  const rerender = () => { const view = document.getElementById('view'); const f = document.createDocumentFragment(); calendar(f).then(() => view.replaceChildren(f)); };
  const shift = (n) => {
    const d = new Date(y, m - 1 + n, 1);
    state.month = iso(d).slice(0, 7);
    rerender();
  };

  const cells = [];
  const lead = parse(first).getDay();
  for (let i = 0; i < lead; i++) cells.push(h('div', { class: 'cal-cell out', 'aria-hidden': 'true' }));
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${state.month}-${String(d).padStart(2, '0')}`;
    const marks = [];
    if (workouts.some((w) => w.date === date)) marks.push(dot('strength'));
    if (runs.some((r) => r.date === date)) marks.push(dot('run'));
    if (!marks.length) for (const p of plans.filter((p) => p.date === date)) marks.push(dot(`planned ${p.kind === 'run' ? 'run' : 'strength'}`));
    const cls = ['cal-cell', date > today && 'future', date === today && 'today', date === state.selected && 'sel'].filter(Boolean).join(' ');
    cells.push(h('button', {
      class: cls,
      'aria-label': longLabel(date),
      'aria-pressed': date === state.selected ? 'true' : 'false',
      onClick: () => { state.selected = date; rerender(); },
    }, h('span', { class: 'num' }, d), h('span', { class: 'dots' }, marks)));
  }

  root.append(
    h('div', { class: 'page-head' },
      h('h1', null, `${MONTHS[m - 1]} ${y}`),
      h('div', { style: { display: 'flex', gap: '8px' } },
        h('button', { class: 'icon-btn', 'aria-label': 'חודש קודם', onClick: () => shift(-1) }, icon('chevR', 18)),
        h('button', { class: 'icon-btn', 'aria-label': 'חודש הבא', onClick: () => shift(1) }, icon('chevL', 18)))),
    h('div', { class: 'card', style: { padding: '12px 10px' } },
      h('div', { class: 'cal-wd' }, WEEKDAYS_SHORT.map((w) => h('div', { class: 'muted' }, w))),
      h('div', { class: 'cal-grid' }, cells)),
    h('div', { class: 'legend' },
      h('span', null, dot('strength'), 'כוח'),
      h('span', null, dot('run'), 'ריצה'),
      h('span', null, dot('planned'), 'מתוכנן')),
    dayCard(state.selected, workouts, runs, plans, food),
  );
}

function dayCard(date, workouts, runs, plans, food) {
  const rows = [];
  for (const w of workouts.filter((x) => x.date === date)) {
    rows.push(row(dot('strength'), h('span', { class: 'ltr' }, w.title), w.durationSec ? fmt.dur(w.durationSec) : ''));
  }
  for (const r of runs.filter((x) => x.date === date)) {
    rows.push(h('a', { href: `#/run/${r.id}`, style: { color: 'var(--text)' } },
      row(dot('run'), `${r.typeLabel || 'ריצה'} · ${((r.distanceM || 0) / 1000).toFixed(1)} ק"מ`, r.durationSec ? fmt.dur(r.durationSec) : '')));
  }
  for (const p of plans.filter((x) => x.date === date)) {
    rows.push(row(dot(`planned ${p.kind === 'run' ? 'run' : 'strength'}`), h('span', null, 'מתוכנן: ', h('span', { class: 'ltr' }, p.title)), ''));
  }
  const eaten = food.filter((x) => x.date === date);
  if (eaten.length) {
    const kcal = eaten.reduce((s, x) => s + (x.kcal || 0), 0);
    const protein = eaten.reduce((s, x) => s + (x.protein || 0), 0);
    rows.push(row(dot('food'), `תזונה · ${fmt.int(kcal)} קק"ל`, `${fmt.int(protein)} ג' חלבון`));
  }
  return h('div', { class: 'card stack' },
    h('div', { style: { fontWeight: 500 } }, longLabel(date)),
    rows.length ? rows : h('div', { class: 'empty' }, 'לא נרשם כלום ביום הזה.'));
}

function row(marker, text, side) {
  return h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px' } },
    marker, h('span', { style: { flex: 1 } }, text), h('span', { class: 'muted' }, side));
}
