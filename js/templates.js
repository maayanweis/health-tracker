// The built-in strength templates, copied from the training plan.
// They are written to the "templates" store on first run; after that the
// stored copy is the one used, so later edits in the app are kept.
//
// Exercise fields:
//   id       stable key: history and "last time" are tracked per id
//   measure  'weightReps' (kg + reps) | 'reps' | 'hold' (seconds) | 'heightReps' (cm + reps)
//   sets     [min, max]; the session starts with min sets, "+ סט" adds more
//   reps     target text shown under the name ('' = as many as possible)
//   perLeg   reps are counted per leg (one number for both legs)
//   slow     slow-eccentric exercise: cut to 2 sets when a run is planned tomorrow
//   weight   starting weight (kg) or height before there is any history
//   unit     heightReps only: 'in' (inches) instead of the default cm
//   alt      alternative exercise, same fields; swapping keeps separate history
//   goal     goal id this exercise feeds (see goals.js)
//
// Blocks: { name, restSec, note, groups: [[exercise], [ex, ex] = superset] }.
// In a superset the rest timer starts only after the last exercise of the pair.

import * as db from './db.js';

export const TEMPLATES_VERSION = 2;

const ex = (id, name, o = {}) => ({ id, name, measure: 'reps', sets: [3, 3], reps: '', note: '', ...o });

const legsWarmup = (first) => [
  first,
  'Ankle mobility · 10 לכל רגל',
  'Glute Bridge · 10 חזרות',
  'Bodyweight Squat עם עצירה למטה · 8 חזרות',
  '2-3 קפיצות אנכיות ב-70% מאמץ',
];

const LEGS_RULES = 'בלוק A: לא מגיעים לעייפות. אם הקפיצות מאטות, מפסיקים. בלוק B: עוצרים 2-3 חזרות לפני כישלון.';

export const DEFAULT_TEMPLATES = [
  {
    id: 'push-bw',
    title: 'Push · Calisthenics',
    split: 'push',
    variant: 'bw',
    warmup: [],
    blocks: [{
      name: 'תרגילים',
      restSec: 60,
      groups: [
        [ex('handstand-hold', 'Hand Stand Hold', { measure: 'hold', sets: [2, 2], goal: 'hspu' })],
        [ex('hspu', 'Handstand Push Up', { sets: [4, 4], goal: 'hspu', note: 'צמוד לקיר' })],
        [ex('explosive-push-ups', 'Explosive Push Ups', { sets: [3, 3] })],
        [ex('decline-push-ups', 'Decline Push Ups', { sets: [3, 3] })],
        [ex('close-grip-push-ups', 'Close Grip Push Ups', { sets: [2, 2] })],
      ],
    }],
  },
  {
    id: 'pull-bw',
    title: 'Pull · Calisthenics',
    split: 'pull',
    variant: 'bw',
    warmup: [],
    blocks: [{
      name: 'תרגילים',
      restSec: 60,
      groups: [
        [ex('tuck-front-pull-ups', 'Tuck Front Pull Ups – On Dips', { sets: [3, 3], goal: 'frontLever' })],
        [ex('front-lever-negative', 'Front Lever Negative', { sets: [2, 2], goal: 'frontLever' })],
        [ex('pull-ups', 'Pull Ups – Body Weight', { sets: [4, 4] })],
        [ex('chin-up', 'Chin Up', { sets: [2, 2] })],
      ],
    }],
  },
  {
    id: 'legs-gym',
    title: 'Legs · Gym',
    split: 'legs',
    variant: 'gym',
    rules: LEGS_RULES,
    warmup: legsWarmup('חבל קפיצה · 2 דקות'),
    blocks: [
      {
        name: 'A · כוח מתפרץ',
        restSec: 120,
        groups: [
          [ex('box-jump', 'Box Jump', { measure: 'heightReps', unit: 'in', sets: [3, 4], reps: '3-5', weight: 24, goal: 'dunk', note: 'קפיצה מקסימלית עם תנופת ידיים, נחיתה בכפיפת ברכיים, ירידה בצעד' })],
          [ex('explosive-bss', 'Explosive Bulgarian Split Squat', { measure: 'weightReps', sets: [3, 3], reps: '5', perLeg: true, note: 'עלייה מהירה, נחיתה רכה. להקשות: עצירה של 2 שניות בתחתית' })],
        ],
      },
      {
        name: 'B · כוח',
        restSec: 90,
        groups: [
          [
            ex('bss', 'Bulgarian Split Squat', { measure: 'weightReps', sets: [3, 3], reps: '8-10', perLeg: true, slow: true, weight: 12, note: 'ירידה 3 שניות, עצירה שנייה. משקל סה"כ' }),
            ex('sl-rdl', 'Single-Leg RDL', { measure: 'weightReps', sets: [3, 3], reps: '8', perLeg: true, slow: true, weight: 8, note: 'ירידה 3 שניות, גב ישר. משקל סה"כ' }),
          ],
          [
            ex('sl-hip-thrust', 'Single-Leg Hip Thrust', { measure: 'weightReps', sets: [3, 3], reps: '10', perLeg: true, note: 'עצירה שנייה למעלה. בלי משקל עד עכשיו, אפשר 6 ק"ג' }),
            ex('step-up', 'Step-Up', { measure: 'weightReps', sets: [3, 3], reps: '8', perLeg: true, note: 'להקשות: טמפו (ירידה 3 שניות) או Explosive Step-Up' }),
          ],
        ],
      },
      {
        name: 'C · שוקיים וחיזוק',
        restSec: 60,
        groups: [
          [ex('sl-calf-raise', 'Single-Leg Calf Raise', { measure: 'weightReps', sets: [3, 3], reps: '10-12', perLeg: true, note: 'ירידה 2 שניות, עצירה שנייה למטה' })],
          [ex('pogo-hops', 'Pogo Hops', { sets: [2, 2], reps: '15' })],
        ],
      },
    ],
  },
  {
    id: 'legs-bw',
    title: 'Legs · Body Weight',
    split: 'legs',
    variant: 'bw',
    rules: LEGS_RULES,
    warmup: legsWarmup('קפיצות קטנות במקום · 2 דקות'),
    blocks: [
      {
        name: 'A · כוח מתפרץ',
        restSec: 120,
        groups: [
          [ex('max-vertical-jump', 'Max Vertical Jump', { measure: 'heightReps', sets: [4, 4], reps: '3', goal: 'dunk', note: 'עם תנופת ידיים. נחיתה שקטה ובכפיפת ברכיים. גובה בס"מ אם מדדת' })],
          [ex('explosive-bss', 'Explosive Bulgarian Split Squat', { measure: 'weightReps', sets: [3, 3], reps: '5', perLeg: true, note: 'רגל אחורית על כיסא. עצירה של 2 שניות בתחתית ואז קפיצה' })],
          [ex('pogo-hops', 'Pogo Hops', { sets: [2, 2], reps: '15', note: 'מגע קצר מאוד עם הקרקע' })],
        ],
      },
      {
        name: 'B · כוח',
        restSec: 90,
        groups: [
          [
            ex('deficit-bss', 'Deficit Bulgarian Split Squat', { sets: [3, 3], reps: '8', perLeg: true, slow: true, note: 'רגל קדמית על ספר, ירידה 4 שניות, עצירה 2 שניות למטה' }),
            ex('sl-rdl-bw', 'Single-Leg RDL · Body Weight', {
              sets: [3, 3], reps: '8', perLeg: true, slow: true, note: 'ירידה 4 שניות, עצירה 2 שניות. להקשות: תיק עם ספרים',
              alt: ex('sl-hamstring-bridge', 'Single-Leg Hamstring Bridge', { sets: [3, 3], reps: '8', perLeg: true, note: 'עקב על הכיסא, עצירה 3 שניות למעלה' }),
            }),
          ],
          [
            ex('sl-hip-thrust', 'Single-Leg Hip Thrust', { measure: 'weightReps', sets: [3, 3], reps: '10', perLeg: true, note: 'כתפיים על כיסא. עצירה 3 שניות למעלה, ירידה 3 שניות' }),
            ex('skater-squat', 'Skater Squat', { sets: [3, 3], reps: '5', perLeg: true, slow: true, note: 'ירידה 3 שניות עד נגיעה בכרית' }),
          ],
        ],
      },
      {
        name: 'C · שוקיים',
        restSec: 60,
        groups: [
          [ex('sl-calf-raise', 'Single-Leg Calf Raise', { measure: 'weightReps', sets: [3, 3], reps: '12', perLeg: true, note: 'על מדרגה. ירידה 3 שניות, עצירה 2 שניות למטה' })],
        ],
      },
    ],
  },
];

/** Write the defaults on first run. Existing (possibly edited) templates are left alone. */
export async function seedTemplates() {
  const seeded = await db.getSetting('templatesVersion', 0);
  if (seeded >= TEMPLATES_VERSION) return;
  const existing = new Set((await db.all('templates')).map((t) => t.id));
  for (const t of DEFAULT_TEMPLATES) {
    if (!existing.has(t.id)) await db.put('templates', structuredClone(t), { silent: true });
  }
  // v2: Box Jump is measured in inches (the gym's boxes are marked in inches).
  if (seeded < 2 && existing.has('legs-gym')) {
    const t = await db.get('templates', 'legs-gym');
    for (const b of t.blocks) for (const g of b.groups) for (const e of g) {
      if (e.id === 'box-jump') { e.unit = 'in'; e.weight = 24; e.note = e.note.replace(/^קופסה 24 אינץ'\. /, ''); }
    }
    await db.put('templates', t, { silent: true });
  }
  await db.setSetting('templatesVersion', TEMPLATES_VERSION, { silent: true });
}

export async function getTemplates() {
  const order = DEFAULT_TEMPLATES.map((t) => t.id);
  const list = await db.all('templates');
  return list.sort((a, b) => {
    const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
}

/** Every exercise of a template in order, with its block, group and alt resolved. */
export function flatten(template) {
  const out = [];
  template.blocks.forEach((block, bi) => {
    block.groups.forEach((group, gi) => {
      group.forEach((exercise, ei) => out.push({ exercise, block, bi, gi, ei, groupSize: group.length }));
    });
  });
  return out;
}
