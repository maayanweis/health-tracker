// Calendar: month grid with a marker per session, plus the selected day's details.
import { h, icon, dot, fmt, toast, openSheet } from '../ui.js';
import * as db from '../db.js';
import { iso, addDays, parse, longLabel, MONTHS, WEEKDAYS_SHORT, WEEKDAYS } from '../dates.js';
import { sessionOptions, isDone, startPath, addPlan, movePlan, shiftFrom, fillFromPattern } from '../plans.js';

// Kept between renders so data changes don't jump back to today.
// moving = a plan waiting for its new day to be tapped.
const state = { month: null, selected: null, moving: null };
let goRef = null;

export default async function calendar(root, ctx) {
  if (ctx?.go) goRef = ctx.go;
  const today = iso();
  const want = ctx?.query?.get('d');
  if (want && /^\d{4}-\d{2}-\d{2}$/.test(want)) { state.selected = want; state.month = want.slice(0, 7); history.replaceState(null, '', '#/calendar'); }
  state.month ??= today.slice(0, 7);
  state.selected ??= today;
  await fillFromPattern(today);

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
    for (const p of plans.filter((p) => p.date === date && !isDone(p, workouts, runs))) {
      if (marks.length < 3) marks.push(dot(`planned ${p.kind === 'run' ? 'run' : 'strength'}${date < today ? ' missed' : ''}`));
    }
    const cls = ['cal-cell', date > today && 'future', date === today && 'today', date === state.selected && 'sel', state.moving && 'target'].filter(Boolean).join(' ');
    cells.push(h('button', {
      class: cls,
      'aria-label': longLabel(date),
      'aria-pressed': date === state.selected ? 'true' : 'false',
      onClick: async () => {
        if (state.moving) {
          const p = state.moving; state.moving = null;
          if (p.date !== date) { await movePlan(p, date); toast(`הועבר ל${longLabel(date)}`); }
        }
        state.selected = date; rerender();
      },
    }, h('span', { class: 'num' }, d), h('span', { class: 'dots' }, marks)));
  }

  const movingBar = state.moving && h('div', { class: 'card move-bar' },
    h('span', null, 'בוחרים יום חדש ל', h('b', { class: 'ltr' }, state.moving.title)),
    h('button', { class: 'btn ghost small', onClick: () => { state.moving = null; rerender(); } }, 'ביטול'));

  root.append(
    h('div', { class: 'page-head' },
      h('h1', null, `${MONTHS[m - 1]} ${y}`),
      h('div', { style: { display: 'flex', gap: '8px' } },
        h('button', { class: 'icon-btn', 'aria-label': 'חודש קודם', onClick: () => shift(-1) }, icon('chevR', 18)),
        h('button', { class: 'icon-btn', 'aria-label': 'חודש הבא', onClick: () => shift(1) }, icon('chevL', 18)))),
    movingBar || '',
    h('div', { class: 'card', style: { padding: '12px 10px' } },
      h('div', { class: 'cal-wd' }, WEEKDAYS_SHORT.map((w) => h('div', { class: 'muted' }, w))),
      h('div', { class: 'cal-grid' }, cells)),
    h('div', { class: 'legend' },
      h('span', null, dot('strength'), 'כוח'),
      h('span', null, dot('run'), 'ריצה'),
      h('span', null, dot('planned'), 'מתוכנן'),
      h('a', { href: '#/week-plan', class: 'legend-link' }, 'השבוע הקבוע ›')),
    dayCard(state.selected, today, workouts, runs, plans, food, rerender),
  );
}

function dayCard(date, today, workouts, runs, plans, food, rerender) {
  const rows = [];
  for (const w of workouts.filter((x) => x.date === date)) {
    rows.push(row(dot('strength'), h('span', { class: 'ltr' }, w.title), w.durationSec ? fmt.dur(w.durationSec) : ''));
  }
  for (const r of runs.filter((x) => x.date === date)) {
    rows.push(h('a', { href: `#/run/${r.id}`, style: { color: 'var(--text)' } },
      row(dot('run'), `${r.typeLabel || 'ריצה'} · ${((r.distanceM || 0) / 1000).toFixed(1)} ק"מ`, r.durationSec ? fmt.dur(r.durationSec) : '')));
  }
  for (const p of plans.filter((x) => x.date === date)) {
    const done = isDone(p, workouts, runs);
    const status = done ? h('span', { class: 'ok-text' }, 'בוצע') : date < today ? h('span', { class: 'warn-text' }, 'לא בוצע') : '';
    rows.push(h('button', { class: 'plan-row', onClick: () => planSheet(p, today, rerender) },
      row(dot(`planned ${p.kind === 'run' ? 'run' : 'strength'}`),
        h('span', null, h('span', { class: 'ltr' }, p.title), p.note ? h('small', { class: 'muted' }, ' · ', h('bdi', { dir: 'ltr' }, p.note)) : ''), status)));
  }
  const eaten = food.filter((x) => x.date === date);
  if (eaten.length) {
    const kcal = eaten.reduce((s, x) => s + (x.kcal || 0), 0);
    const protein = eaten.reduce((s, x) => s + (x.protein || 0), 0);
    rows.push(row(dot('food'), `תזונה · ${fmt.int(kcal)} קק"ל`, `${fmt.int(protein)} ג' חלבון`));
  }
  return h('div', { class: 'card stack' },
    h('div', { class: 'card-head', style: { alignItems: 'center' } },
      h('span', { style: { fontWeight: 500 } }, longLabel(date)),
      h('button', {
        class: 'btn small', 'aria-label': `תכנון אימון ל${longLabel(date)}`,
        onClick: () => pickSession(`תכנון ל${longLabel(date)}`, async (s, note) => { await addPlan(date, s, note); toast('נוסף ללוח'); }),
      }, '+ תכנון')),
    rows.length ? rows : h('div', { class: 'empty' }, date >= today ? 'אין כלום מתוכנן.' : 'לא נרשם כלום ביום הזה.'));
}

/** Actions for a planned session: start, move, push everything a day, delete. */
function planSheet(p, today, rerender) {
  const item = (ic, title, sub, fn, color) => h('button', { class: 'sheet-item', onClick: () => { close(); fn(); } },
    h('span', { class: 'ic', style: { color } }, icon(ic, 20)), h('span', { class: 'txt' }, title, sub && h('small', null, sub)));
  const tomorrowOf = addDays(p.date, 1);
  const close = openSheet(p.title, h('div', null,
    p.date <= today && item(p.kind === 'run' ? 'run' : 'dumbbell', p.kind === 'run' ? 'רישום הריצה' : 'התחלת האימון', null, () => goRef?.(startPath(p)), p.kind === 'run' ? 'var(--run)' : 'var(--lime)'),
    item('calendar', 'העברה ליום אחר', 'אחר כך לוחצים על היום בלוח', () => {
      state.moving = p; state.selected = p.date; state.month = p.date.slice(0, 7); rerender();
    }),
    item('chevL', `העברה למחר (${WEEKDAYS[parse(tomorrowOf).getDay()]})`, null, async () => { await movePlan(p, tomorrowOf); toast('הועבר למחר'); }),
    item('swap', 'לדחות ביום את זה ואת שאר השבוע', 'כל מה שמתוכנן ב-7 הימים מכאן זז ביום', async () => {
      const n = await shiftFrom(p, 1); toast(n === 1 ? 'אימון אחד זז ביום' : `${n} אימונים זזו ביום`);
    }),
    item('close', 'מחיקה', null, async () => { await db.del('plans', p.id); toast('נמחק'); }, 'var(--weight)'),
  ));
}

/** Choose a session (strength template or run type) and an optional note. */
export async function pickSession(title, onPick, { withNote = true } = {}) {
  const opts = await sessionOptions();
  const note = h('input', { class: 'field', placeholder: 'הערה (לא חובה), למשל 6×800', 'aria-label': 'הערה', style: { width: '100%', background: 'var(--bg)' } });
  const btn = (s) => h('button', {
    class: `chip ${s.kind === 'run' ? '' : 'strength'}`, dir: s.kind === 'run' ? null : 'ltr',
    onClick: async () => { close(); await onPick(s, note.value.trim()); },
  }, s.kind === 'run' ? s.title.replace('ריצה · ', '') : s.title);
  const close = openSheet(title, h('div', { class: 'stack' },
    h('div', { class: 'muted' }, 'כוח'), h('div', { class: 'chips' }, opts.filter((o) => o.kind === 'strength').map(btn)),
    h('div', { class: 'muted' }, 'ריצה'), h('div', { class: 'chips' }, opts.filter((o) => o.kind === 'run').map(btn)),
    withNote && note));
}

function row(marker, text, side) {
  return h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px' } },
    marker, h('span', { style: { flex: 1 } }, text), h('span', { class: 'muted' }, side));
}
