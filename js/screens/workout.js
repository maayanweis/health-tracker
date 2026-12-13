// Strength workouts: template picker (#/workout) and the live session (#/workout/active).
//
// The live session is kept in settings.activeWorkout and saved on every change,
// so closing the app mid-workout loses nothing. On "finish" it becomes a record
// in the workouts store: { date, templateId, title, startedAt, finishedAt,
// durationSec, notes, exercises: [{ id, name, measure, sets: [{w, r, s}] }] }.

import { h, icon, openSheet, toast, fmt } from '../ui.js';
import * as db from '../db.js';
import { iso, addDays, parse } from '../dates.js';
import { getTemplates, flatten } from '../templates.js';
import { MEASURES, setText, improvement, historyOf, bestSet, score, labelsFor } from '../strength.js';

const ACTIVE = 'activeWorkout';
const HEB = ['א', 'ב', 'ג', 'ד'];

export default async function workout(root, ctx) {
  const sub = ctx.params[0];
  if (!sub) return picker(root, ctx);
  if (sub === 'active') return active(root, ctx);
  return start(sub, ctx); // a template id: start (or resume) it
}

/* ------------------------------------------------------------------ picker */

async function picker(root, { go }) {
  const [templates, workouts, session] = await Promise.all([getTemplates(), db.all('workouts'), db.getSetting(ACTIVE)]);
  const today = iso();

  root.append(h('div', { class: 'page-head' },
    h('button', { class: 'icon-btn', 'aria-label': 'חזרה', onClick: () => go('home') }, icon('chevR', 20)),
    h('h1', { style: { flex: 1 } }, 'אימון כוח')));

  if (session) {
    root.append(h('div', { class: 'card stack', style: { border: '1px solid var(--lime)' } },
      h('div', { class: 'muted' }, 'אימון בתהליך'),
      h('div', { class: 'title ltr', style: { textAlign: 'right' } }, session.title),
      h('button', { class: 'btn', onClick: () => go('workout/active') }, 'המשך אימון')));
  }

  for (const t of templates) {
    const last = workouts.filter((w) => w.templateId === t.id).sort((a, b) => b.date.localeCompare(a.date))[0];
    const count = flatten(t).length;
    const ago = last ? daysAgo(last.date, today) : null;
    root.append(h('div', { class: 'card stack' },
      h('div', { class: 'card-head' },
        h('span', { class: 'title ltr' }, t.title),
        h('span', { class: 'dot strength' })),
      h('div', { class: 'muted' }, `${count} תרגילים · ${last ? `בפעם האחרונה ${ago}` : 'עוד לא בוצע'}`),
      h('button', { class: 'btn ghost', onClick: () => go(`workout/${t.id}`) }, 'התחלה')));
  }

  const exIds = new Map();
  for (const w of workouts) for (const e of w.exercises || []) if (!exIds.has(e.id)) exIds.set(e.id, e.name);
  if (exIds.size) {
    root.append(h('div', { class: 'card' },
      h('div', { style: { fontWeight: 500, marginBottom: '6px' } }, 'היסטוריה וגרפים לפי תרגיל'),
      [...exIds].map(([id, name]) => h('a', { class: 'list-row', href: `#/exercise/${id}`, style: { color: 'var(--text)' } },
        h('span', { class: 'ltr' }, name), icon('chevL', 16)))));
  }
}

function daysAgo(date, today) {
  const n = Math.round((parse(today) - parse(date)) / 86400000);
  return n === 0 ? 'היום' : n === 1 ? 'אתמול' : `לפני ${n} ימים`;
}

/* ------------------------------------------------------------------ start */

async function start(templateId, { go }) {
  const [templates, session] = await Promise.all([getTemplates(), db.getSetting(ACTIVE)]);
  const t = templates.find((x) => x.id === templateId);
  if (!t) { go('workout'); return; }
  if (session && session.templateId === templateId) { go('workout/active'); return; }
  if (session && !confirm(`יש אימון בתהליך (${session.title}). להתחיל אימון חדש? האימון שבתהליך יימחק.`)) { go('workout'); return; }

  const sets = {};
  for (const { exercise } of flatten(t)) {
    for (const e of [exercise, exercise.alt].filter(Boolean)) sets[e.id] = Array.from({ length: e.sets[0] }, () => ({}));
  }
  await db.setSetting(ACTIVE, {
    templateId, title: t.title, date: iso(), startedAt: Date.now(),
    warmupDone: t.warmup.map(() => false), swap: {}, sets, rest: null, reduced: false, runPromptDismissed: false,
  }, { silent: true });
  location.replace('#/workout/active');
}

/* ------------------------------------------------------------------ live session */

let S = null;          // the session being edited
let T = null;          // its template
let HIST = null;       // exId -> history (newest first)
let saveTimer = null;
let ticker = null;

function save(now = false) {
  clearTimeout(saveTimer);
  const run = () => db.setSetting(ACTIVE, S, { silent: true });
  if (now) return run();
  saveTimer = setTimeout(run, 300);
}

async function active(root, { go }) {
  S = await db.getSetting(ACTIVE);
  if (!S) { go('workout'); return; }
  const [templates, workouts, plansTomorrow] = await Promise.all([
    getTemplates(), db.all('workouts'), db.between('plans', addDays(S.date, 1), addDays(S.date, 1)),
  ]);
  T = templates.find((x) => x.id === S.templateId);
  if (!T) { await db.setSetting(ACTIVE, null); go('workout'); return; }
  HIST = {};
  for (const { exercise } of flatten(T)) {
    for (const e of [exercise, exercise.alt].filter(Boolean)) HIST[e.id] = historyOf(workouts, e.id);
  }
  const runTomorrow = plansTomorrow.some((p) => p.kind === 'run');
  root.append(build(runTomorrow, go));
  startTicker();
}

function rerender() {
  const view = document.getElementById('view');
  const wk = document.getElementById('wk');
  if (!wk) return;
  const runTomorrow = wk.dataset.runTomorrow === '1';
  wk.replaceWith(build(runTomorrow, (p) => { location.hash = '#/' + p; }));
  void view;
}

const eff = (exercise) => (S.swap[exercise.id] && exercise.alt ? exercise.alt : exercise);

function build(runTomorrow, go) {
  const items = flatten(T);
  let total = 0, done = 0;
  for (const { exercise } of items) for (const s of S.sets[eff(exercise).id]) { total++; if (s.done) done++; }

  const wk = h('div', { id: 'wk', 'data-run-tomorrow': runTomorrow ? '1' : '0', style: { display: 'flex', flexDirection: 'column', gap: '12px' } });

  wk.append(
    h('div', { class: 'page-head' },
      h('button', { class: 'icon-btn', 'aria-label': 'יציאה, האימון נשמר', onClick: () => go('home') }, icon('chevR', 20)),
      h('div', { style: { flex: 1, minWidth: 0 } },
        h('div', { class: 'title ltr', style: { textAlign: 'right', fontSize: '19px' } }, S.title),
        h('div', { class: 'muted' }, h('span', { id: 'wk-elapsed', class: 'num' }, fmt.dur((Date.now() - S.startedAt) / 1000)), ` · ${done}/${total} סטים`)),
      h('button', { class: 'btn ghost small', onClick: finishSheet }, 'סיום')),
    h('div', { class: 'bar thin', role: 'progressbar', 'aria-valuenow': done, 'aria-valuemax': total, 'aria-label': 'התקדמות באימון' },
      total && done ? h('i', { style: { width: `${(done / total) * 100}%` } }) : null),
  );

  // Run tomorrow -> offer to cut slow-eccentric exercises to 2 sets.
  const slow = items.filter(({ exercise }) => exercise.slow);
  if (runTomorrow && slow.length && !S.reduced && !S.runPromptDismissed) {
    wk.append(h('div', { class: 'card stack', style: { border: '1.5px solid var(--run)' } },
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', fontWeight: 500 } }, icon('run', 18), 'מחר ריצה'),
      h('div', { style: { fontSize: '14px' } }, 'להוריד ל-2 סטים בתרגילים עם ירידה איטית? ', h('span', { class: 'ltr muted' }, slow.map(({ exercise }) => exercise.name).join(', '))),
      h('div', { style: { display: 'flex', gap: '8px' } },
        h('button', { class: 'btn small', onClick: reduceForRun }, 'להוריד ל-2 סטים'),
        h('button', { class: 'btn ghost small', onClick: () => { S.runPromptDismissed = true; save(); rerender(); } }, 'לא הפעם'))));
  }
  if (S.reduced) wk.append(h('div', { class: 'muted' }, 'מחר ריצה: התרגילים האיטיים ירדו ל-2 סטים.'));

  if (T.rules) wk.append(h('div', { class: 'card muted', style: { fontSize: '13px', lineHeight: 1.5 } }, T.rules));

  if (T.warmup.length) wk.append(warmupCard());

  T.blocks.forEach((block, bi) => {
    wk.append(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', marginTop: '6px' } },
      h('span', { style: { fontSize: '12px', fontWeight: 500, background: 'var(--lime)', color: 'var(--bg)', padding: '4px 10px', borderRadius: '10px' } }, T.blocks.length > 1 ? `בלוק ${block.name}` : block.name),
      h('span', { class: 'muted' }, `מנוחה ${restLabel(block.restSec)}`)));
    block.groups.forEach((group, gi) => {
      const ss = group.length > 1;
      const ssNumber = block.groups.slice(0, gi + 1).filter((g) => g.length > 1).length;
      const card = h('div', { class: 'card stack', style: { gap: '14px' } });
      if (ss) card.append(h('div', { class: 'muted' }, `Superset ${ssNumber} · מנוחה ${restLabel(block.restSec)} אחרי הזוג`));
      group.forEach((exercise, ei) => {
        card.append(exerciseView(exercise, ss ? `${ssNumber}${HEB[ei]}` : null, block, ei === group.length - 1));
      });
      wk.append(card);
    });
  });

  wk.append(h('button', { class: 'btn block', style: { marginTop: '8px' }, onClick: finishSheet }, 'סיום ושמירה'));
  wk.append(restBar());
  return wk;
}

function restLabel(sec) {
  return sec % 60 === 0 ? `${sec / 60} דק'` : `${sec} שנ'`;
}

function warmupCard() {
  const all = S.warmupDone.every(Boolean);
  return h('div', { class: 'card stack' },
    h('div', { class: 'card-head' }, h('span', { style: { fontWeight: 500 } }, 'חימום'), h('span', { class: all ? 'ok-text' : 'muted', style: { fontSize: '12px' } }, all ? 'הושלם' : `${S.warmupDone.filter(Boolean).length}/${S.warmupDone.length}`)),
    T.warmup.map((text, i) => h('button', {
      class: 'list-row', style: { width: '100%', background: 'none', border: 0, borderTop: i ? '1px solid #262626' : 0, padding: 0, textAlign: 'start' },
      'aria-pressed': S.warmupDone[i] ? 'true' : 'false',
      onClick: () => { S.warmupDone[i] = !S.warmupDone[i]; save(); rerender(); },
    },
    h('span', { style: { color: S.warmupDone[i] ? 'var(--muted)' : 'var(--text)', textDecoration: S.warmupDone[i] ? 'line-through' : 'none' } }, text),
    h('span', { class: `chk ${S.warmupDone[i] ? 'on' : ''}` }, icon('check', 16)))));
}

function exerciseView(exercise, label, block, lastInGroup) {
  const e = eff(exercise);
  const m = MEASURES[e.measure];
  const labels = labelsFor(e);
  const hist = HIST[e.id] || [];
  const prev = hist[0]?.sets || [];
  const best = bestSet(e.measure, hist);
  const sets = S.sets[e.id] ||= Array.from({ length: e.sets[0] }, () => ({}));
  const firstOpen = sets.findIndex((s) => !s.done);
  const target = `${sets.length}${e.sets[1] > e.sets[0] ? ` (${e.sets[0]}-${e.sets[1]})` : ''} × ${e.reps || 'מקס\''}${e.measure === 'hold' ? '' : ''}`;

  const head = h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' } },
    h('div', { style: { minWidth: 0 } },
      label && h('div', { class: 'muted' }, label),
      h('a', { href: `#/exercise/${e.id}`, class: 'ltr', style: { display: 'block', textAlign: 'right', color: 'var(--text)', fontSize: '19px', fontWeight: 700 } }, e.name),
      h('div', { class: 'muted', style: { marginTop: '2px' } }, `${e.measure === 'hold' ? `${sets.length} סטים · החזקה` : `סטים × חזרות: ${target}`}${e.perLeg ? ' · לכל רגל' : ''}`)),
    exercise.alt && h('button', {
      class: 'btn ghost small', style: { flex: 'none' },
      'aria-label': `החלפה ל-${(S.swap[exercise.id] ? exercise : exercise.alt).name}`,
      onClick: () => { S.swap[exercise.id] = !S.swap[exercise.id]; save(); rerender(); },
    }, icon('swap', 14), S.swap[exercise.id] ? 'למקורי' : 'חלופה'));

  const cols = m.fields.length;
  const rows = sets.map((set, i) => {
    const sug = suggestion(e, sets, prev, i);
    const isCurrent = i === firstOpen;
    const inputs = m.fields.map((f, fi) => h('input', {
      class: `inp num ${isCurrent ? 'current' : ''}`,
      type: 'number', inputmode: f === 'w' ? 'decimal' : 'numeric', step: f === 'w' ? '0.5' : '1', min: '0',
      'aria-label': `סט ${i + 1}, ${labels[fi]}`,
      value: set[f] ?? '',
      placeholder: sug[f] ?? '',
      onInput: (ev) => { set[f] = ev.target.value === '' ? null : Number(ev.target.value); save(); },
    }));
    let badge = null;
    if (set.done) {
      // A record only when it beats history AND every earlier set of this session.
      const earlier = sets.slice(0, i).filter((x) => x.done);
      const bar = Math.max(best ? score(e.measure, best) : -1, ...earlier.map((x) => score(e.measure, x)));
      if (best && score(e.measure, set) > bar) badge = 'שיא!';
      else badge = improvement(e.measure, set, prev[i] || prev.at(-1), e.unit);
    }
    return h('div', { class: 'set-row', style: { '--cols': cols } },
      h('span', { class: 'muted num' }, i + 1),
      h('span', { class: 'muted num', style: { fontSize: '13px' } }, h('span', { dir: 'ltr' }, setText(e.measure, prev[i]) || '–'), badge && h('span', { class: 'up' }, badge)),
      inputs,
      h('button', {
        class: `chk big ${set.done ? 'on' : ''}`,
        'aria-label': set.done ? `סט ${i + 1} הושלם, לחיצה לביטול` : `סיום סט ${i + 1}`,
        onClick: () => toggleSet(e, sets, i, sug, block, lastInGroup),
      }, icon('check', 18)));
  });

  return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
    head,
    e.note && h('div', { style: { fontSize: '13px', color: 'var(--text-2)' } }, e.note),
    h('div', { class: 'set-row muted', style: { '--cols': cols, minHeight: '18px', fontSize: '11px' } },
      h('span', null, 'סט'), h('span', null, 'פעם קודמת'), labels.map((l) => h('span', { style: { textAlign: 'center' } }, l)), h('span')),
    rows,
    h('div', { style: { display: 'flex', gap: '8px' } },
      h('button', { class: 'btn ghost small', onClick: () => { sets.push({}); save(); rerender(); } }, '+ סט'),
      sets.length > 1 && !sets.at(-1).done && h('button', { class: 'btn ghost small', onClick: () => { sets.pop(); save(); rerender(); } }, '− סט')));
}

/** What to prefill: this session's previous set, else last time's same set, else the template's start weight. */
function suggestion(e, sets, prev, i) {
  const out = {};
  const before = sets.slice(0, i).reverse().find((s) => s.done);
  const last = prev[i] || prev.at(-1);
  for (const f of MEASURES[e.measure].fields) {
    out[f] = before?.[f] ?? last?.[f] ?? (f === 'w' ? e.weight : undefined);
  }
  return out;
}

function toggleSet(e, sets, i, sug, block, lastInGroup) {
  const set = sets[i];
  if (set.done) { set.done = false; save(); rerender(); return; }
  for (const f of MEASURES[e.measure].fields) if (set[f] == null && sug[f] != null) set[f] = sug[f];
  const needed = e.measure === 'hold' ? 's' : 'r';
  if (set[needed] == null) { toast(e.measure === 'hold' ? 'כמה שניות?' : 'כמה חזרות?'); return; }
  set.done = true;
  // Superset: no rest between the pair, only after its last exercise.
  if (lastInGroup) S.rest = { endsAt: Date.now() + block.restSec * 1000, total: block.restSec, after: e.name };
  save();
  rerender();
}

function reduceForRun() {
  for (const { exercise } of flatten(T)) {
    if (!exercise.slow) continue;
    for (const e of [exercise, exercise.alt].filter(Boolean)) {
      const sets = S.sets[e.id];
      while (sets.length > 2 && !sets.at(-1).done) sets.pop();
    }
  }
  S.reduced = true;
  save();
  rerender();
}

/* ------------------------------------------------------------------ rest timer */

function restBar() {
  const bar = h('div', { id: 'wk-rest', class: 'rest-bar', hidden: !S.rest },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
      h('div', { style: { minWidth: 0 } },
        h('div', { class: 'muted', style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } },
          'מנוחה · אחרי ', h('span', { class: 'ltr', id: 'wk-rest-after' })),
        h('div', { id: 'wk-rest-left', class: 'num', role: 'timer', 'aria-live': 'off', style: { fontSize: '36px', fontWeight: 700, lineHeight: 1.1 } })),
      h('div', { style: { display: 'flex', gap: '8px', flex: 'none' } },
        h('button', { class: 'rest-btn', dir: 'ltr', 'aria-label': 'פחות 15 שניות', onClick: () => adjustRest(-15) }, '−15'),
        h('button', { class: 'rest-btn', dir: 'ltr', 'aria-label': 'עוד 15 שניות', onClick: () => adjustRest(15) }, '+15'),
        h('button', { class: 'btn', style: { height: '44px' }, onClick: endRest }, 'דלג'))),
    h('div', { class: 'bar', style: { height: '6px' } }, h('i', { id: 'wk-rest-fill' })));
  queueMicrotask(tick);
  return bar;
}

function adjustRest(sec) {
  if (!S.rest) return;
  S.rest.endsAt += sec * 1000;
  S.rest.total = Math.max(1, S.rest.total + sec);
  save();
  tick();
}

function endRest() {
  S.rest = null;
  save();
  const bar = document.getElementById('wk-rest');
  if (bar) bar.hidden = true;
}

function startTicker() {
  clearInterval(ticker);
  ticker = setInterval(() => {
    if (!document.getElementById('wk')) { clearInterval(ticker); ticker = null; return; }
    tick();
  }, 250);
}

function tick() {
  const el = document.getElementById('wk-elapsed');
  if (el && S) el.textContent = fmt.dur((Date.now() - S.startedAt) / 1000);
  const bar = document.getElementById('wk-rest');
  if (!bar || !S) return;
  if (!S.rest) { bar.hidden = true; return; }
  const left = Math.max(0, (S.rest.endsAt - Date.now()) / 1000);
  bar.hidden = false;
  document.getElementById('wk-rest-after').textContent = S.rest.after;
  document.getElementById('wk-rest-left').textContent = fmt.dur(Math.ceil(left));
  document.getElementById('wk-rest-fill').style.width = `${(left / S.rest.total) * 100}%`;
  if (left <= 0) { alarm(); endRest(); }
}

let audio;
function alarm() {
  navigator.vibrate?.([250, 120, 250]);
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25].forEach((t) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; g.gain.value = 0.15;
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.15);
    });
  } catch { /* sound is optional */ }
}

/* ------------------------------------------------------------------ finish */

function finishSheet() {
  const items = flatten(T);
  const doneSets = items.reduce((n, { exercise }) => n + S.sets[eff(exercise).id].filter((s) => s.done).length, 0);
  const notes = h('textarea', {
    rows: 3, placeholder: 'איך היה? (כאב, שינה, תחושה...)', 'aria-label': 'הערות לאימון',
    style: { width: '100%', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: '12px', padding: '10px 12px', fontSize: '16px', resize: 'vertical' },
  });
  notes.value = S.notes || '';
  notes.addEventListener('input', () => { S.notes = notes.value; save(); });

  const close = openSheet('סיום אימון', h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
    h('div', { class: 'muted', style: { fontSize: '14px' } }, `${doneSets} סטים · ${fmt.dur((Date.now() - S.startedAt) / 1000)}`),
    notes,
    h('button', { class: 'btn block', onClick: async () => { await finish(); close(); } }, 'שמירת האימון'),
    h('button', {
      class: 'btn ghost block', style: { color: 'var(--weight)' },
      onClick: async () => {
        if (!confirm('למחוק את האימון בלי לשמור?')) return;
        close(); await clearActive(); location.hash = '#/home';
      },
    }, 'מחיקה בלי שמירה')));
}

async function finish() {
  const exercises = [];
  for (const { exercise } of flatten(T)) {
    const e = eff(exercise);
    const sets = S.sets[e.id].filter((s) => s.done).map(({ w, r, s }) => clean({ w, r, s }));
    if (sets.length) exercises.push({ id: e.id, name: e.name, measure: e.measure, sets });
  }
  if (!exercises.length) { toast('עוד לא סומן אף סט'); return; }
  const finishedAt = Date.now();
  await db.put('workouts', {
    date: S.date, templateId: S.templateId, title: S.title, kind: 'strength',
    startedAt: S.startedAt, finishedAt, durationSec: Math.round((finishedAt - S.startedAt) / 1000),
    notes: (S.notes || '').trim(), exercises,
  }, { silent: true });
  await clearActive();
  toast('האימון נשמר');
  location.hash = '#/home';
}

function clean(o) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ''));
}

async function clearActive() {
  clearTimeout(saveTimer);
  S = null;
  await db.setSetting(ACTIVE, null);
}
