// One exercise: progress chart, best set and every past session.
import { h, icon } from '../ui.js';
import * as db from '../db.js';
import { longLabel } from '../dates.js';
import { DEFAULT_TEMPLATES, flatten } from '../templates.js';
import { MEASURES, setText, historyOf, bestSet, sessionValue, volume, chartLabelFor } from '../strength.js';
import { lineChart } from '../chart.js';

export default async function exercise(root, { params }) {
  const id = params[0];
  const workouts = await db.all('workouts');
  const hist = historyOf(workouts, id);

  // Name and measure: from the templates, else from the history itself.
  let def = null;
  for (const t of [...await db.all('templates'), ...DEFAULT_TEMPLATES]) {
    for (const { exercise: e } of flatten(t)) {
      if (e.id === id) def = e;
      else if (e.alt?.id === id) def = e.alt;
    }
    if (def) break;
  }
  const fromHist = workouts.flatMap((w) => w.exercises || []).find((e) => e.id === id);
  const name = def?.name || fromHist?.name || id;
  const measure = def?.measure || fromHist?.measure || 'reps';
  const m = MEASURES[measure];
  const chartLabel = chartLabelFor(def || { measure });

  root.append(h('div', { class: 'page-head' },
    h('button', { class: 'icon-btn', 'aria-label': 'חזרה', onClick: () => history.back() }, icon('chevR', 20)),
    h('h1', { class: 'ltr', style: { flex: 1, fontSize: '22px', textAlign: 'right' } }, name)));

  if (!hist.length) {
    root.append(h('div', { class: 'card empty' }, 'עוד אין אימונים עם התרגיל הזה. הגרף יופיע אחרי האימון הראשון.'));
    return;
  }

  const best = bestSet(measure, hist);
  const points = [...hist].reverse().map((s) => ({ date: s.date, value: sessionValue(measure, s.sets) }));
  root.append(
    h('div', { class: 'card stack' },
      h('div', { class: 'card-head' }, h('span', { class: 'muted' }, chartLabel), h('span', { class: 'muted' }, `שיא: ${setText(measure, best)}`)),
      lineChart(points, { label: chartLabel })),
  );

  if (measure === 'weightReps' && hist.some((s) => volume(s.sets) > 0)) {
    root.append(h('div', { class: 'card stack' },
      h('span', { class: 'muted' }, 'נפח כולל (סטים × חזרות × ק"ג)'),
      lineChart([...hist].reverse().map((s) => ({ date: s.date, value: volume(s.sets) })), { label: 'נפח כולל' })));
  }

  root.append(h('div', { class: 'card' },
    h('div', { style: { fontWeight: 500, marginBottom: '6px' } }, `כל האימונים (${hist.length})`),
    hist.map((s) => h('div', { class: 'list-row' },
      h('span', null, longLabel(s.date)),
      h('span', { class: 'muted num', dir: 'ltr' }, s.sets.map((x) => setText(measure, x)).join(' · '))))));
}
