// Planned sessions on the calendar, and the fixed week they are filled from.
//
// plan = { id, date, kind: 'strength' | 'run', templateId?, runType?, title, note?, source: 'manual' | 'pattern', moved? }
// settings.weekPattern = { 0: [session, ...], ... 6: [...] }  (0 = Sunday)
// settings.patternFilledUntil = last date already filled from the pattern.
import * as db from './db.js';
import { iso, addDays, parse } from './dates.js';
import { getTemplates } from './templates.js';
import { RUN_TYPES, typeLabel } from './run.js';

const FILL_DAYS = 21; // keep three weeks ahead filled

/** Every session you can plan: the strength templates and the run types. */
export async function sessionOptions() {
  const templates = await getTemplates();
  return [
    ...templates.map((t) => ({ kind: 'strength', templateId: t.id, title: t.title })),
    ...RUN_TYPES.map((r) => ({ kind: 'run', runType: r.id, title: `ריצה · ${r.label}` })),
  ];
}

export const sessionKey = (s) => (s.kind === 'run' ? 'run:' + (s.runType || '') : 'strength:' + (s.templateId || ''));

/** Was this plan done? Strength: a workout that day (same template if one was set). Run: any run that day. */
export function isDone(plan, workouts, runs) {
  if (plan.kind === 'run') return runs.some((r) => r.date === plan.date);
  return workouts.some((w) => w.date === plan.date && (!plan.templateId || w.templateId === plan.templateId));
}

/** Where tapping "start" goes. */
export function startPath(plan) {
  return plan.kind === 'run' ? `run${plan.runType ? '?type=' + plan.runType : ''}` : `workout/${plan.templateId || ''}`;
}

export async function addPlan(date, session, note = '') {
  return db.put('plans', {
    date, kind: session.kind, templateId: session.templateId || null, runType: session.runType || null,
    title: session.title || (session.kind === 'run' ? `ריצה · ${typeLabel(session.runType)}` : 'אימון כוח'),
    note, source: 'manual',
  });
}

export async function movePlan(plan, date) {
  return db.put('plans', { ...plan, date, moved: true });
}

/** Push this plan and the rest of the coming week (7 days from it) n days forward. */
export async function shiftFrom(plan, n = 1) {
  const later = (await db.between('plans', plan.date, addDays(plan.date, 6)));
  for (const p of later) await db.put('plans', { ...p, date: addDays(p.date, n), moved: true }, { silent: true });
  db.notifyChange();
  return later.length;
}

// One fill at a time: screens can redraw while a fill is running.
let filling = null;
/** Fill plans from the weekly pattern up to today + FILL_DAYS. Returns how many were added. */
export function fillFromPattern(today = iso()) {
  filling = (filling || Promise.resolve()).then(() => fill(today), () => fill(today));
  return filling;
}

async function fill(today) {
  const pattern = await db.getSetting('weekPattern');
  if (!pattern || !Object.values(pattern).some((l) => l?.length)) return 0;
  let from = await db.getSetting('patternFilledUntil');
  from = from && from >= today ? addDays(from, 1) : today;
  const until = addDays(today, FILL_DAYS);
  if (from > until) return 0;
  const existing = await db.between('plans', from, until);
  let added = 0;
  for (let d = from; d <= until; d = addDays(d, 1)) {
    for (const s of pattern[parse(d).getDay()] || []) {
      if (existing.some((p) => p.date === d && sessionKey(p) === sessionKey(s))) continue;
      await db.put('plans', {
        date: d, kind: s.kind, templateId: s.templateId || null, runType: s.runType || null, title: s.title, note: s.note || '', source: 'pattern',
      }, { silent: true });
      added++;
    }
  }
  await db.setSetting('patternFilledUntil', until, { silent: true });
  return added;
}

/** Save a new week pattern: future pattern plans that were not moved are rebuilt from it. */
export async function savePattern(pattern, today = iso()) {
  await db.setSetting('weekPattern', pattern, { silent: true });
  const future = await db.between('plans', addDays(today, 1), '9999-12-31');
  for (const p of future) if (p.source === 'pattern' && !p.moved) await db.del('plans', p.id, { silent: true });
  // Today is filled too (existing plans of the same session are not duplicated).
  await db.setSetting('patternFilledUntil', addDays(today, -1), { silent: true });
  const added = await fillFromPattern(today);
  db.notifyChange();
  return added;
}
