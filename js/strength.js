// Strength helpers: what a set means per measure, "last time", and records.

export const MEASURES = {
  weightReps: { fields: ['w', 'r'], labels: ['ק"ג', 'חזרות'], primary: 'w', chartLabel: 'משקל מקסימלי (ק"ג)' },
  heightReps: { fields: ['w', 'r'], labels: ['ס"מ', 'חזרות'], primary: 'w', chartLabel: 'גובה מקסימלי (ס"מ)' },
  reps: { fields: ['r'], labels: ['חזרות'], primary: 'r', chartLabel: 'חזרות מקסימליות בסט' },
  hold: { fields: ['s'], labels: ['שניות'], primary: 's', chartLabel: 'החזקה מקסימלית (שניות)' },
};

const UNIT_LABEL = { in: 'אינץ\'', cm: 'ס"מ' };

/** Column labels for an exercise, honouring a heightReps unit. */
export function labelsFor(e) {
  const m = MEASURES[e.measure];
  return e.measure === 'heightReps' ? [UNIT_LABEL[e.unit || 'cm'], 'חזרות'] : m.labels;
}

/** Chart title for an exercise. */
export function chartLabelFor(e) {
  return e.measure === 'heightReps' ? `גובה מקסימלי (${UNIT_LABEL[e.unit || 'cm']})` : MEASURES[e.measure].chartLabel;
}

/** Short text for a logged set, e.g. "12 × 9", "9", "20 שנ'". */
export function setText(measure, set) {
  if (!set) return '';
  if (measure === 'hold') return set.s != null ? `${set.s} שנ'` : '';
  if (measure === 'reps') return set.r != null ? String(set.r) : '';
  if (set.w == null || set.w === '') return set.r != null ? String(set.r) : '';
  return `${set.w} × ${set.r ?? '?'}`;
}

/** Compare two sets of the same measure: how much better is `a` than `b`? */
export function improvement(measure, a, b, unit = 'cm') {
  if (!a || !b) return null;
  if (measure === 'hold') return diff(a.s, b.s, ' שנ\'');
  if (measure === 'reps') return diff(a.r, b.r, '');
  const dw = num(a.w) - num(b.w);
  if (dw > 0) return `+${round(dw)} ${measure === 'heightReps' ? UNIT_LABEL[unit] : 'ק"ג'}`;
  if (dw < 0) return null;
  return diff(a.r, b.r, '');
}

function diff(x, y, unit) {
  const d = num(x) - num(y);
  return d > 0 ? `+${round(d)}${unit}` : null;
}

const num = (v) => (v === '' || v == null ? 0 : Number(v));
const round = (v) => Math.round(v * 10) / 10;

/** Best single value of a set by the measure's primary field (weight before reps). */
export function score(measure, set) {
  if (measure === 'hold') return num(set.s);
  if (measure === 'reps') return num(set.r);
  return num(set.w) * 1000 + num(set.r); // heavier wins; reps break ties
}

/** All past sessions of one exercise, newest first: [{ date, sets }] */
export function historyOf(workouts, exId) {
  const out = [];
  for (const w of workouts) {
    const e = w.exercises?.find((x) => x.id === exId);
    if (e && e.sets.length) out.push({ date: w.date, finishedAt: w.finishedAt, sets: e.sets, workoutId: w.id });
  }
  return out.sort((a, b) => (b.date.localeCompare(a.date)) || (b.finishedAt - a.finishedAt));
}

/** Best set ever for an exercise (by score), or null. */
export function bestSet(measure, history) {
  let best = null;
  for (const h of history) for (const s of h.sets) if (!best || score(measure, s) > score(measure, best)) best = s;
  return best;
}

/** Per-session value for the progress chart. */
export function sessionValue(measure, sets) {
  const key = MEASURES[measure].primary;
  const vals = sets.map((s) => num(s[key])).filter((v) => v > 0);
  if (!vals.length && measure !== 'reps' && measure !== 'hold') {
    // weighted exercise done at body weight: fall back to reps
    return Math.max(0, ...sets.map((s) => num(s.r)));
  }
  return vals.length ? Math.max(...vals) : 0;
}

/** Total volume (kg × reps) of a weighted session. */
export function volume(sets) {
  return sets.reduce((sum, s) => sum + num(s.w) * num(s.r), 0);
}
