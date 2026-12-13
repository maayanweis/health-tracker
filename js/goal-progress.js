// Goal progress from what was logged: workouts, runs, weigh-ins, plus the goal's own records.
//
// goals store record: { id, stage, stageLog: [{ date, stage }], tests: [{ id, date, kind, value }] }
//   stage  - current level index in the goal's stages (set by hand: a skill level is a judgment call)
//   tests  - manual measurements: dunk 'touch' (cm), frontLever 'hold' (s), hspu 'reps'
import * as db from './db.js';
import { iso } from './dates.js';
import { GOALS } from './goals.js';
import { historyOf } from './strength.js';

export const IN_TO_CM = 2.54;
export const TEST_KINDS = {
  dunk: { kind: 'touch', label: 'גובה נגיעה', unit: 'ס"מ', hint: 'קפיצה מריצה, הנקודה הכי גבוהה שנגעת בה. בס"מ.' },
  frontLever: { kind: 'hold', label: 'החזקה בשלב הנוכחי', unit: 'שנ׳', hint: 'החזקה נקייה בשלב שמסומן עכשיו. בשניות.' },
  hspu: { kind: 'reps', label: 'מקסימום חזרות', unit: 'חזרות', hint: 'סט מקסימלי בשלב שמסומן עכשיו.' },
};

export async function goalRecord(id) {
  const g = GOALS.find((x) => x.id === id);
  return (await db.get('goals', id)) || { id, stage: g.start?.stage ?? -1, stageLog: [], tests: [] };
}

export async function setStage(id, stage) {
  const r = await goalRecord(id);
  return db.put('goals', { ...r, stage, stageLog: [...(r.stageLog || []), { date: iso(), stage }] });
}

export async function addTest(id, value, date = iso()) {
  const r = await goalRecord(id);
  const t = { id: db.newId(), date, kind: TEST_KINDS[id].kind, value, stage: r.stage };
  return db.put('goals', { ...r, tests: [...(r.tests || []), t].sort((a, b) => a.date.localeCompare(b.date)) });
}

export async function deleteTest(id, testId) {
  const r = await goalRecord(id);
  return db.put('goals', { ...r, tests: r.tests.filter((t) => t.id !== testId) });
}

const n = (v) => (v === '' || v == null ? 0 : Number(v));

/** Best value per session of an exercise: [{ date, value }] oldest first. */
function series(workouts, exId, field) {
  return historyOf(workouts, exId)
    .map((s) => ({ date: s.date, value: Math.max(0, ...s.sets.map((x) => n(x[field]))) }))
    .filter((p) => p.value > 0)
    .reverse();
}
const maxOf = (pts) => (pts.length ? Math.max(...pts.map((p) => p.value)) : null);

/** 5K times: continuous runs (no rest segments) of 4.9–5.4 km, scaled to exactly 5 km. */
export function fiveKTimes(runs) {
  const out = [];
  for (const r of runs) {
    const segs = r.segments || [];
    if (segs.some((s) => s.kind === 'rest')) continue;
    const dist = r.distanceM || 0;
    const sec = r.movingSec || r.durationSec || 0;
    if (dist < 4900 || dist > 5400 || !sec) continue;
    out.push({ date: r.date, value: Math.round((sec * 5000) / dist), runId: r.id });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Everything the goal screens need, computed once.
 * Each goal: { id, stage, frac (0..1 for the bar), headline, rows: [[label, value]], chart?, tests }
 */
export async function computeGoals() {
  const [workouts, runs, weights, records] = await Promise.all([db.all('workouts'), db.all('runs'), db.all('weights'), db.all('goals')]);
  weights.sort((a, b) => a.date.localeCompare(b.date));
  const rec = (id) => records.find((r) => r.id === id) || { id, stage: GOALS.find((g) => g.id === id).start?.stage ?? -1, tests: [] };
  const out = {};

  // ---- weight
  {
    const g = GOALS.find((x) => x.id === 'weight');
    const first = weights[0], last = weights.at(-1);
    out.weight = {
      id: 'weight', empty: !last,
      frac: !last ? 0 : first.kg >= g.target ? 1 : Math.max(0, (last.kg - first.kg) / (g.target - first.kg)),
      headline: last ? `${last.kg.toFixed(1)} ק"ג` : null,
      rows: last ? [['עכשיו', `${last.kg.toFixed(1)} ק"ג`], ['נשאר', `${Math.max(0, g.target - last.kg).toFixed(1)} ק"ג`]] : [],
      chart: weights.length > 1 ? { points: weights.map((w) => ({ date: w.date, value: w.kg })), color: '#FF8A3D', label: 'משקל', fmt: (v) => v.toFixed(1) } : null,
    };
  }

  // ---- dunk: stage + touch height (tests) + jump numbers from workouts
  {
    const g = GOALS.find((x) => x.id === 'dunk');
    const r = rec('dunk');
    const touch = (r.tests || []).filter((t) => t.kind === 'touch').map((t) => ({ date: t.date, value: t.value, id: t.id }));
    const box = series(workouts, 'box-jump', 'w');      // inches
    const vert = series(workouts, 'max-vertical-jump', 'w'); // cm
    const bestTouch = maxOf(touch), bestBox = maxOf(box), bestVert = maxOf(vert);
    const rows = [];
    if (bestTouch) rows.push(['גובה נגיעה', `${bestTouch} / ${g.targetTouchCm} ס"מ`]);
    if (bestBox) rows.push(['Box Jump', `${bestBox} אינץ׳ (${Math.round(bestBox * IN_TO_CM)} ס"מ)`]);
    if (bestVert) rows.push(['Vertical Jump', `${bestVert} ס"מ`]);
    out.dunk = {
      id: 'dunk', stage: r.stage, tests: touch,
      empty: r.stage < 0 && !rows.length,
      // Touch height is the real measure; until it exists, the stage is.
      frac: bestTouch ? Math.min(1, bestTouch / g.targetTouchCm) : (r.stage + 1) / g.stages.length,
      headline: [r.stage >= 0 ? g.stages[r.stage] : null, bestTouch ? `נגיעה ${bestTouch}` : bestBox ? `Box ${bestBox}″` : null].filter(Boolean).join(' · ') || null,
      rows,
      chart: touch.length > 1 ? { points: touch, color: '#C8FF3D', label: 'גובה נגיעה (ס"מ)' }
        : box.length > 1 ? { points: box, color: '#C8FF3D', label: 'Box Jump (אינץ׳)' } : null,
    };
  }

  // ---- front lever: stage + hold tests + supporting exercises
  {
    const g = GOALS.find((x) => x.id === 'frontLever');
    const r = rec('frontLever');
    const holds = (r.tests || []).filter((t) => t.kind === 'hold');
    const atStage = holds.filter((t) => t.stage === r.stage).map((t) => ({ date: t.date, value: t.value, id: t.id }));
    const pulls = series(workouts, 'tuck-front-pull-ups', 'r');
    const negs = series(workouts, 'front-lever-negative', 'r');
    const bestHold = maxOf(atStage);
    const rows = [];
    if (bestHold) rows.push([`החזקה ב-${g.stages[r.stage]}`, `${bestHold} שנ׳`]);
    if (pulls.length) rows.push(['Tuck Front Pull Ups', `שיא ${maxOf(pulls)}`]);
    if (negs.length) rows.push(['Front Lever Negative', `שיא ${maxOf(negs)}`]);
    out.frontLever = {
      id: 'frontLever', stage: r.stage, tests: holds.map((t) => ({ date: t.date, value: t.value, id: t.id, stage: t.stage })),
      empty: r.stage < 0 && !rows.length,
      frac: (r.stage + 1) / g.stages.length,
      headline: [r.stage >= 0 ? g.stages[r.stage] : null, bestHold ? `${bestHold} שנ׳` : null].filter(Boolean).join(' · ') || null,
      rows,
      chart: atStage.length > 1 ? { points: atStage, color: '#C8FF3D', label: 'החזקה (שניות)' }
        : pulls.length > 1 ? { points: pulls, color: '#C8FF3D', label: 'Tuck Front Pull Ups (חזרות)' } : null,
    };
  }

  // ---- HSPU: stage + best reps from workouts and tests, handstand hold
  {
    const g = GOALS.find((x) => x.id === 'hspu');
    const r = rec('hspu');
    const fromWork = series(workouts, 'hspu', 'r');
    const tests = (r.tests || []).filter((t) => t.kind === 'reps');
    const all = [...fromWork, ...tests.filter((t) => t.stage === r.stage).map((t) => ({ date: t.date, value: t.value }))].sort((a, b) => a.date.localeCompare(b.date));
    const hold = series(workouts, 'handstand-hold', 's');
    // The known starting point (wall, 7 reps) counts while still on that stage.
    const best = Math.max(maxOf(all) || 0, r.stage === g.start.stage ? g.start.reps : 0) || null;
    const rows = [];
    if (best) rows.push([`שיא חזרות (${g.stages[r.stage] || ''})`, String(best)]);
    if (hold.length) rows.push(['Hand Stand Hold', `${maxOf(hold)} שנ׳`]);
    out.hspu = {
      id: 'hspu', stage: r.stage, tests: tests.map((t) => ({ date: t.date, value: t.value, id: t.id, stage: t.stage })),
      empty: false,
      frac: (r.stage + 1) / g.stages.length,
      headline: [r.stage >= 0 ? g.stages[r.stage] : null, best ? `שיא ${best}` : null].filter(Boolean).join(' · '),
      rows,
      chart: all.length > 1 ? { points: all, color: '#C8FF3D', label: 'חזרות מקסימליות בסט' } : null,
    };
  }

  // ---- 5K
  {
    const g = GOALS.find((x) => x.id === 'fiveK');
    const times = fiveKTimes(runs);
    const best = times.length ? Math.min(...times.map((t) => t.value)) : null;
    const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const rows = [['קצב נדרש', '3:59 לק"מ']];
    if (best) {
      rows.unshift(['שיא', fmt(best)], ['קצב בשיא', `${fmt(Math.round(best / 5))} לק"מ`]);
      if (best > g.targetSec) rows.push(['נשאר להוריד', `${fmt(best - g.targetSec)}`]);
    }
    out.fiveK = {
      id: 'fiveK', empty: !best, best,
      // 25:00 -> 0, 20:00 -> 1
      frac: best ? Math.max(0, Math.min(1, (1500 - best) / (1500 - g.targetSec))) : 0,
      headline: best ? `שיא ${fmt(best)}` : null,
      rows,
      chart: times.length > 1 ? { points: times, color: '#F5F5F5', style: 'ring', invert: true, label: 'זמן 5 ק"מ', fmt: (v) => fmt(Math.round(v)) } : null,
    };
  }
  return out;
}
