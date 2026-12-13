// Weight trend and the daily calorie target.
//
// Target = BMR (Mifflin–St Jeor, from the latest weigh-in) × activity + surplus for the chosen
// gain rate + an automatic adjustment. Every 14 days or more, if the weight trend since the last
// change is clearly slower or faster than planned, the adjustment moves by 150 kcal.
import * as db from './db.js';
import { iso, parse } from './dates.js';
import { GOALS } from './goals.js';

export const GOAL_KG = GOALS.find((g) => g.id === 'weight').target;

export const ACTIVITY = [
  { id: 'light', f: 1.375, label: 'קל', sub: '2 עד 3 אימונים בשבוע' },
  { id: 'moderate', f: 1.55, label: 'בינוני', sub: '4 עד 5 אימונים בשבוע' },
  { id: 'high', f: 1.725, label: 'גבוה', sub: '6 אימונים ומעלה, כולל ריצות' },
  { id: 'very', f: 1.9, label: 'גבוה מאוד', sub: 'אימון כמעט כל יום + עבודה פיזית' },
];
export const RATES = [
  { kg: 0.25, label: 'איטי', sub: '0.25 ק"ג בשבוע · פחות שומן' },
  { kg: 0.4, label: 'מהיר יותר', sub: '0.4 ק"ג בשבוע' },
];

// ~7700 kcal per kg of body mass; a gain is partly muscle, so ~1100 kcal/day per kg/week.
const KCAL_PER_KG_WEEK = 1100;
const STEP = 150, MIN_DAYS = 14, ADJ_MIN = -450, ADJ_MAX = 750;
export const PROTEIN_PER_KG = 2.0;
export const FAT_PER_KG = 0.9;

export function ageOf(profile, now = new Date()) {
  return profile.birthYear ? now.getFullYear() - profile.birthYear : profile.age;
}

export function bmr(profile, kg) {
  const base = 10 * kg + 6.25 * profile.heightCm - 5 * ageOf(profile);
  return profile.sex === 'f' ? base - 161 : base + 5;
}

/** Sorted weigh-ins, oldest first. */
export async function weighIns() {
  return (await db.all('weights')).sort((a, b) => a.date.localeCompare(b.date));
}

const days = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);

/**
 * Trend in kg/week by least squares over weigh-ins from `from` (inclusive) up to the last one.
 * Needs 3+ weigh-ins over 14+ days, so one salty dinner does not move the target.
 */
export function trend(weights, from) {
  const pts = weights.filter((w) => !from || w.date >= from);
  if (pts.length < 3) return null;
  const span = days(pts[0].date, pts.at(-1).date);
  if (span < MIN_DAYS) return null;
  const xs = pts.map((w) => days(pts[0].date, w.date)), ys = pts.map((w) => w.kg);
  const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  return { perWeek: (num / den) * 7, from: pts[0].date, to: pts.at(-1).date, n: pts.length, days: span };
}

/** Planned rate: the chosen one until the goal weight is reached, then hold (0). */
export function plannedRate(profile, kg) {
  return kg >= (profile.goalKg || GOAL_KG) ? 0 : profile.rate ?? 0.25;
}

/**
 * Decide whether the automatic adjustment should move. Pure: returns the new adapt state.
 * adapt = { adjust, since: 'YYYY-MM-DD' | null, log: [{ date, perWeek, planned, change }] }
 */
export function adapt(state, weights, profile, today = iso()) {
  const s = { adjust: 0, since: null, log: [], ...state };
  const last = weights.at(-1);
  if (!last) return s;
  if (s.since && days(s.since, today) < MIN_DAYS) return s;
  const t = trend(weights, s.since);
  if (!t) return s;
  const planned = plannedRate(profile, last.kg);
  const diff = t.perWeek - planned;
  // Slower than planned by 0.1+ kg/week -> eat more; faster by 0.15+ -> eat less.
  let change = 0;
  if (diff < -0.1) change = STEP;
  else if (diff > 0.15) change = -STEP;
  if (!change) return s;
  const adjust = Math.max(ADJ_MIN, Math.min(ADJ_MAX, s.adjust + change));
  if (adjust === s.adjust) return s;
  return {
    adjust, since: last.date,
    log: [...s.log, { date: today, perWeek: Math.round(t.perWeek * 100) / 100, planned, change: adjust - s.adjust }].slice(-20),
  };
}

/** Daily targets from the profile, latest weight and adjustment. */
export function computeTargets(profile, kg, adjust = 0) {
  const act = ACTIVITY.find((a) => a.id === profile.activity) || ACTIVITY[1];
  const b = bmr(profile, kg);
  const tdee = b * act.f;
  const rate = plannedRate(profile, kg);
  const surplus = rate * KCAL_PER_KG_WEEK;
  const kcal = Math.round((tdee + surplus + adjust) / 10) * 10;
  const protein = Math.round(kg * PROTEIN_PER_KG);
  const fat = Math.round(kg * FAT_PER_KG);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, protein, carbs, fat, parts: { bmr: Math.round(b), tdee: Math.round(tdee), factor: act.f, surplus: Math.round(surplus), adjust, rate, kg } };
}

/**
 * Recompute and store settings 'targets' (and 'adapt'). Call after a weigh-in or profile change.
 * Returns { targets, change } where change is the kcal moved by the automatic adjustment now.
 */
export async function refreshTargets({ allowAdapt = true } = {}) {
  const profile = await db.getSetting('profile');
  const weights = await weighIns();
  const last = weights.at(-1);
  if (!profile || !last) { await db.setSetting('targets', null, { silent: true }); return { targets: null, change: 0 }; }
  const before = await db.getSetting('adapt', { adjust: 0, since: null, log: [] });
  const state = before.since || !allowAdapt ? before : { ...before, since: profile.since || weights[0].date };
  const after = allowAdapt ? adapt(state, weights, profile) : state;
  if (after !== before) await db.setSetting('adapt', after, { silent: true });
  const targets = { ...computeTargets(profile, last.kg, after.adjust), computedAt: new Date().toISOString() };
  await db.setSetting('targets', targets, { silent: true });
  return { targets, change: after.adjust - before.adjust };
}
