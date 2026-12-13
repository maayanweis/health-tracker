// Home: today at a glance — calories left, today's session, the week, weight, goals.
import { h, icon, bar, dot, fmt } from '../ui.js';
import * as db from '../db.js';
import { iso, addDays, weekStart, longLabel, greeting, WEEKDAYS_SHORT } from '../dates.js';
import { GOALS } from '../goals.js';
import { GOAL_KG } from '../energy.js';
import { isDone, startPath, fillFromPattern } from '../plans.js';
import { computeGoals } from '../goal-progress.js';

export default async function home(root, { go }) {
  const today = iso();
  const ws = weekStart(today);
  const we = addDays(ws, 6);

  await fillFromPattern(today);
  const goalData = await computeGoals();
  const [targets, foodToday, workouts, runs, plans2, weights, activeWorkout] = await Promise.all([
    db.getSetting('targets'),
    db.between('foodLog', today, today),
    db.between('workouts', ws, we),
    db.between('runs', ws, we),
    db.between('plans', today, addDays(today, 1)),
    db.all('weights'),
    db.getSetting('activeWorkout'),
  ]);

  root.append(
    h('div', { class: 'page-head' },
      h('div', null, h('div', { class: 'sub' }, longLabel(today)), h('h1', null, greeting())),
      h('button', { class: 'icon-btn', 'aria-label': 'הגדרות', onClick: () => go('settings') }, icon('settings', 20))),
    activeWorkout ? h('div', { class: 'card stack', style: { border: '1px solid var(--lime)' } },
      h('div', { class: 'muted' }, 'אימון בתהליך'),
      h('div', { class: 'title ltr', style: { textAlign: 'right' } }, activeWorkout.title),
      h('button', { class: 'btn', onClick: () => go('workout/active') }, 'המשך אימון')) : '',
    caloriesCard(targets, foodToday, go),
    todayCard(plans2.filter((p) => p.date === today), workouts.filter((w) => w.date === today), runs.filter((r) => r.date === today), plans2.filter((p) => p.date === addDays(today, 1)), go),
    weekCard(ws, today, workouts, runs),
    weightCard(weights, go),
    goalsCard(go, goalData),
  );
}

function caloriesCard(targets, items, go) {
  const sum = (k) => items.reduce((s, it) => s + (it[k] || 0), 0);
  const eaten = { kcal: sum('kcal'), protein: sum('protein'), carbs: sum('carbs'), fat: sum('fat') };

  if (!targets) {
    return h('div', { class: 'card stack' },
      h('span', { class: 'muted' }, 'חסר להיום'),
      h('div', { class: 'empty' }, 'עוד אין יעד קלורי. הוא יחושב מהמשקל, הגובה והגיל שלך.'),
      h('button', { class: 'btn ghost small', onClick: () => go('profile?back=home') }, 'להגדרת פרופיל'));
  }
  const left = Math.max(0, targets.kcal - eaten.kcal);
  const macro = (label, key) => h('div', null,
    h('div', { class: 'muted' }, label),
    h('div', { class: 'num', style: { fontSize: '14px', fontWeight: 500, margin: '2px 0 5px' } }, `${fmt.int(eaten[key])}/${fmt.int(targets[key])} ג'`),
    bar(eaten[key] / targets[key], 'food', true));

  return h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('span', { class: 'muted' }, 'חסר להיום'), h('span', { class: 'muted num' }, `${fmt.int(eaten.kcal)} / ${fmt.int(targets.kcal)}`)),
    h('div', { class: 'big num', style: { margin: '4px 0 10px' } }, fmt.int(left), ' ', h('small', null, 'קק"ל')),
    bar(eaten.kcal / targets.kcal, 'food'),
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: '12px', marginTop: '14px' } },
      macro('חלבון', 'protein'), macro('פחמימות', 'carbs'), macro('שומן', 'fat')));
}

function todayCard(plans, doneToday, runsToday, tomorrow, go) {
  const items = plans.map((p) => ({ p, done: isDone(p, doneToday, runsToday) }));
  // Sessions done today that were not planned still count.
  const extra = [
    ...doneToday.filter((w) => !plans.some((p) => p.kind === 'strength' && (!p.templateId || p.templateId === w.templateId))).map((w) => w.title),
    ...(plans.some((p) => p.kind === 'run') ? [] : runsToday.map((r) => `ריצה · ${r.typeLabel || ''}`)),
  ];
  const next = items.find((x) => !x.done);
  const tomorrowLine = tomorrow.length
    ? h('div', { class: 'muted', style: { fontSize: '13px' } }, 'מחר: ', tomorrow.map((p, i) => [i ? ' + ' : '', h('span', { class: p.kind === 'run' ? null : 'ltr' }, p.title)]))
    : null;

  if (!items.length && !extra.length) {
    return h('div', { class: 'card stack' },
      h('span', { class: 'muted' }, 'האימון של היום'),
      h('div', { class: 'empty' }, 'אין אימון מתוכנן להיום.'),
      h('div', { style: { display: 'flex', gap: '8px' } },
        h('button', { class: 'btn small', onClick: () => go('workout') }, 'אימון כוח'),
        h('button', { class: 'btn ghost small', onClick: () => go('run') }, 'ריצה')),
      tomorrowLine);
  }
  return h('div', { class: 'card stack' },
    h('div', { class: 'card-head' }, h('span', { class: 'muted' }, 'האימון של היום'),
      !next && h('span', { class: 'ok-text', style: { fontSize: '12px' } }, 'בוצע')),
    items.map(({ p, done }) => h('div', { class: 'today-row' },
      dot(p.kind === 'run' ? 'run' : 'strength'),
      h('span', { class: `title ${p.kind === 'run' ? '' : 'ltr'}`, style: { flex: 1, textAlign: 'right', opacity: done ? 0.55 : 1 } }, p.title),
      done ? h('span', { class: 'ok-text', style: { fontSize: '12px' } }, '✓') : p.note ? h('span', { class: 'muted', dir: 'ltr', style: { fontSize: '12px' } }, p.note) : null)),
    extra.map((t) => h('div', { class: 'today-row' }, h('span', { class: 'ok-text' }, '✓'), h('span', { class: 'title ltr', style: { flex: 1, textAlign: 'right' } }, t))),
    next && h('button', { class: 'btn', style: next.p.kind === 'run' ? { background: 'var(--run)' } : null, onClick: () => go(startPath(next.p)) },
      next.p.kind === 'run' ? 'רישום ריצה' : 'התחלת אימון'),
    tomorrowLine);
}

function weekCard(ws, today, workouts, runs) {
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    const hasW = workouts.some((w) => w.date === d);
    const hasR = runs.some((r) => r.date === d);
    const marks = [hasW && dot('strength'), hasR && dot('run')].filter(Boolean);
    days.push(h('div', { class: d === today ? 'today' : '' },
      WEEKDAYS_SHORT[i],
      h('div', { style: { display: 'flex', gap: '3px', height: '12px' } }, marks.length ? marks : dot('none'))));
  }
  const km = runs.reduce((s, r) => s + (r.distanceM || 0), 0) / 1000;
  return h('div', { class: 'card' },
    h('div', { class: 'card-head', style: { marginBottom: '10px' } },
      h('span', { class: 'muted' }, 'השבוע'),
      h('a', { href: '#/runs', class: 'muted', style: { color: 'var(--muted)' } }, `${workouts.length} כוח · ${km.toFixed(1)} ק"מ ›`)),
    h('div', { class: 'week' }, days));
}

function weightCard(weights, go) {
  weights.sort((a, b) => a.date.localeCompare(b.date));
  const last = weights.at(-1);
  if (!last) {
    return h('div', { class: 'card stack' },
      h('span', { class: 'muted' }, 'משקל'),
      h('div', { class: 'empty' }, 'עוד לא נשקלת. שקילה ראשונה קובעת את נקודת ההתחלה.'),
      h('button', { class: 'btn ghost small', onClick: () => go('weigh') }, 'שקילה ראשונה'));
  }
  const prev = weights.at(-2);
  const delta = prev ? last.kg - prev.kg : 0;
  return h('button', { class: 'card tap', 'aria-label': 'משקל: פתיחה', onClick: () => go('weigh'), style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', textAlign: 'start' } },
    h('div', null,
      h('div', { class: 'muted' }, 'משקל'),
      h('div', { class: 'num', style: { fontSize: '22px', fontWeight: 700, color: 'var(--weight)' } }, fmt.kg(last.kg), ' ', h('small', { style: { fontSize: '13px' } }, 'ק"ג')),
      h('div', { class: 'muted' }, h('bdi', { dir: 'ltr' }, `${delta >= 0 ? '+' : ''}${fmt.kg(delta)}`), ` מהשקילה הקודמת · יעד ${GOAL_KG}`)),
    sparkline(weights.slice(-8).map((w) => w.kg)));
}

function sparkline(values) {
  if (values.length < 2) return h('span');
  const W = 110, H = 44, min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * W},${H - 6 - ((v - min) / span) * (H - 12)}`).join(' ');
  return h('span', {
    html: `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" aria-hidden="true"><polyline points="${pts}" stroke="#FF8A3D" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  });
}

function goalsCard(go, data) {
  const rows = GOALS.filter((g) => g.id !== 'weight').map((g) => {
    const d = data[g.id];
    return h('button', { class: 'goal-row', onClick: () => go('goals') },
      h('div', { class: 'goal-line' },
        h('span', { class: g.ltr ? 'ltr' : '' }, g.title),
        h('span', { class: 'muted', dir: g.ltr ? 'ltr' : null }, d.headline || 'עוד אין נתונים')),
      bar(d.frac, g.kind === 'run' ? 'run' : '', true));
  });
  return h('div', { class: 'card stack', style: { gap: '12px' } },
    h('div', { class: 'card-head' }, h('span', { class: 'muted' }, 'המטרות שלי'),
      h('a', { href: '#/goals', style: { fontSize: '12px' } }, 'הכול ›')),
    rows);
}
