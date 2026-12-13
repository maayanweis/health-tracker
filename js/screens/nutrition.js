// Nutrition: what's left for the day, macros, and the day's meals. Tap an item to edit it.
import { h, icon, bar, fmt } from '../ui.js';
import * as db from '../db.js';
import { iso, addDays, longLabel } from '../dates.js';
import { MEALS, MACROS, sumItems, amountText } from '../food.js';
import { editEntry } from './food.js';

export default async function nutrition(root, { go, query }) {
  const today = iso();
  let date = query.get('date') || today;
  if (date > today) date = today;
  const [targets, items] = await Promise.all([db.getSetting('targets'), db.between('foodLog', date, date)]);
  items.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const eaten = sumItems(items);
  const isToday = date === today;
  const dayLink = (d) => go(d === today ? 'nutrition' : `nutrition?date=${d}`);

  const left = targets ? targets.kcal - eaten.kcal : null;
  const summary = h('div', { class: 'card stack' },
    targets
      ? [
        h('div', { class: 'card-head' },
          h('span', { class: 'muted' }, left >= 0 ? (isToday ? 'חסר עד סוף היום' : 'חסר באותו יום') : 'מעל היעד'),
          h('span', { class: 'muted num' }, `${fmt.int(eaten.kcal)} / ${fmt.int(targets.kcal)}`)),
        h('div', { class: 'big num', style: { color: 'var(--food)' } }, fmt.int(Math.abs(left)), ' ', h('small', null, 'קק"ל')),
        bar(eaten.kcal / targets.kcal, 'food'),
      ]
      : [
        h('div', { class: 'muted' }, 'נאכל היום'),
        h('div', { class: 'big num', style: { color: 'var(--food)' } }, fmt.int(eaten.kcal), ' ', h('small', null, 'קק"ל')),
        h('button', { class: 'btn ghost small', style: { alignSelf: 'flex-start' }, onClick: () => go('profile?back=nutrition') }, 'לחישוב יעד יומי'),
      ],
    h('div', { class: 'macros' }, MACROS.map((m) => {
      const t = targets?.[m.id];
      return h('div', null,
        h('div', { class: 'muted', style: { fontSize: '12px' } }, m.label),
        h('div', { class: 'm-val num' }, fmt.int(eaten[m.id]), t ? h('small', null, ` / ${fmt.int(t)} ג׳`) : h('small', null, ' ג׳')),
        t ? bar(eaten[m.id] / t, 'food', true) : null);
    })));

  root.append(
    h('div', { class: 'page-head' },
      h('h1', null, 'תזונה'),
      h('div', { class: 'day-nav' },
        h('button', { class: 'icon-btn', 'aria-label': 'יום קודם', onClick: () => dayLink(addDays(date, -1)) }, icon('chevR', 18)),
        h('span', { class: 'sub' }, isToday ? 'היום' : longLabel(date)),
        h('button', { class: 'icon-btn', 'aria-label': 'יום הבא', disabled: isToday, style: isToday ? { opacity: 0.3 } : null, onClick: () => dayLink(addDays(date, 1)) }, icon('chevL', 18)))),
    summary,
    h('button', { class: 'btn ghost block', style: { justifyContent: 'flex-start', color: 'var(--muted)' }, onClick: () => go(`food?date=${date}`) }, icon('search', 18), 'חיפוש מזון, מוצר או ברקוד'),
    ...MEALS.map((meal) => {
      const list = items.filter((it) => it.meal === meal.id);
      const s = sumItems(list);
      return h('div', { class: 'card stack' },
        h('div', { class: 'card-head', style: { alignItems: 'center' } },
          h('span', null, h('span', { style: { fontWeight: 500 } }, meal.label),
            list.length ? h('span', { class: 'muted' }, ` · ${fmt.int(s.kcal)} קק"ל · ${fmt.int(s.protein)} ח'`) : null),
          h('button', { class: 'btn small', style: { background: 'var(--food)' }, 'aria-label': `הוספה ל${meal.label}`, onClick: () => go(`food?meal=${meal.id}&date=${date}`) }, '+ הוספה')),
        list.map((it) => h('button', { class: 'list-row entry', onClick: () => editEntry(it) },
          h('span', { class: 'fr-name', style: { display: 'flex', flexDirection: 'column' } }, it.name,
            h('small', { class: 'muted', style: { fontSize: '12px' } }, amountText(it.qty, it.unitLabel))),
          h('span', { class: 'muted num' }, `${fmt.int(it.kcal)} · ${fmt.int(it.protein || 0)} ח'`))));
    }),
  );
}
