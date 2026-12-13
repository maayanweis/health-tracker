// Nutrition: what's left today and today's meals. Adding food comes in task 5.
import { h, icon, bar, fmt } from '../ui.js';
import * as db from '../db.js';
import { iso, longLabel } from '../dates.js';

const MEALS = [
  { id: 'breakfast', label: 'בוקר' },
  { id: 'lunch', label: 'צהריים' },
  { id: 'dinner', label: 'ערב' },
  { id: 'snack', label: 'ביניים' },
];

export default async function nutrition(root, { go }) {
  const today = iso();
  const [targets, items] = await Promise.all([db.getSetting('targets'), db.between('foodLog', today, today)]);
  const sum = (k) => items.reduce((s, it) => s + (it[k] || 0), 0);

  const summary = targets
    ? h('div', { class: 'card' },
      h('div', { class: 'muted' }, 'חסר עד סוף היום'),
      h('div', { class: 'big num', style: { color: 'var(--food)', margin: '2px 0 10px' } }, fmt.int(Math.max(0, targets.kcal - sum('kcal'))), ' ', h('small', null, 'קק"ל')),
      bar(sum('kcal') / targets.kcal, 'food'))
    : h('div', { class: 'card stack' },
      h('div', { class: 'muted' }, 'חסר עד סוף היום'),
      h('div', { class: 'empty' }, 'היעד היומי יחושב אחרי שתמלא/י פרופיל בהגדרות.'));

  root.append(
    h('div', { class: 'page-head' }, h('h1', null, 'תזונה'), h('span', { class: 'sub' }, longLabel(today))),
    summary,
    h('div', { style: { display: 'flex', gap: '8px' } },
      h('button', { class: 'btn ghost', style: { flex: 1, justifyContent: 'flex-start', color: 'var(--muted)' }, onClick: () => go('food') }, icon('search', 18), 'חיפוש מזון או מוצר'),
      h('button', { class: 'btn ghost', onClick: () => go('food/manual') }, 'ידני')),
    MEALS.map((meal) => {
      const list = items.filter((it) => it.meal === meal.id);
      return h('div', { class: 'card stack' },
        h('div', { class: 'card-head' },
          h('span', { style: { fontWeight: 500 } }, meal.label),
          list.length
            ? h('span', { class: 'muted' }, `${fmt.int(list.reduce((s, x) => s + x.kcal, 0))} קק"ל`)
            : h('button', { class: 'btn small', style: { background: 'var(--food)' }, onClick: () => go(`food?meal=${meal.id}`) }, '+ הוספה')),
        list.map((it) => h('div', { class: 'list-row' }, h('span', null, it.name), h('span', { class: 'muted' }, `${fmt.int(it.kcal)} · ${fmt.int(it.protein || 0)} ח'`))));
    }),
  );
}
