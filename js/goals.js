// The five goals. Progress is computed from logged data in later tasks;
// until there is data each goal reports `empty: true`.

export const GOALS = [
  {
    id: 'weight',
    title: 'משקל גוף 75 ק"ג',
    kind: 'weight',
    target: 75,
  },
  {
    id: 'dunk',
    title: 'הטבעה, כדור 7',
    kind: 'strength',
    stages: ['רשת', 'טבעת', 'טניס', 'כדור 5', 'כדור 7'],
    // Touch height needed to dunk a size-7 ball on a 3.05 m rim (approx.).
    targetTouchCm: 322,
  },
  {
    id: 'frontLever',
    title: 'Front Lever',
    ltr: true,
    kind: 'strength',
    stages: ['Tuck', 'Adv Tuck', 'One Leg', 'Straddle', 'Full'],
  },
  {
    id: 'hspu',
    title: 'Handstand Push Up',
    ltr: true,
    kind: 'strength',
    stages: ['Pike', 'Elevated', 'Wall', 'Free'],
    // Known starting point from the spec: wall-supported, 7 reps.
    start: { stage: 2, reps: 7 },
  },
  {
    id: 'fiveK',
    title: '5 ק"מ מתחת ל-20 דק\'',
    kind: 'run',
    targetSec: 20 * 60 - 1,
  },
];
