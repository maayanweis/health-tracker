// The fixed week: which sessions usually go on which day. The calendar is filled from it
// three weeks ahead; single days can still be moved or deleted there.
import { h, icon, dot, toast } from '../ui.js';
import * as db from '../db.js';
import { WEEKDAYS } from '../dates.js';
import { savePattern } from '../plans.js';
import { pickSession } from './calendar.js';

export default async function weekPlan(root, { go }) {
  const saved = await db.getSetting('weekPattern', {});
  const pattern = {};
  for (let d = 0; d < 7; d++) pattern[d] = [...(saved[d] || [])];

  const list = h('div', { class: 'card' });
  function draw() {
    list.replaceChildren(...WEEKDAYS.map((name, d) => h('div', { class: 'wp-row' },
      h('span', { class: 'wp-day' }, name),
      h('div', { class: 'wp-items' },
        pattern[d].length ? pattern[d].map((s, i) => h('span', { class: 'wp-item' },
          dot(s.kind === 'run' ? 'run' : 'strength'),
          h('span', { class: s.kind === 'run' ? null : 'ltr' }, s.title), s.note ? h('small', { class: 'muted', dir: 'ltr' }, s.note) : null,
          h('button', { class: 'seg-x', 'aria-label': `הסרת ${s.title} מיום ${name}`, onClick: () => { pattern[d].splice(i, 1); draw(); } }, icon('close', 14))))
          : h('span', { class: 'muted', style: { fontSize: '13px' } }, 'מנוחה')),
      h('button', {
        class: 'icon-btn', 'aria-label': `הוספה ליום ${name}`,
        onClick: () => pickSession(`יום ${name}`, (s, note) => { pattern[d].push({ ...s, note }); draw(); }),
      }, icon('plus', 18)))));
  }
  draw();

  root.append(
    h('div', { class: 'page-head' },
      h('button', { class: 'icon-btn', 'aria-label': 'חזרה', onClick: () => go('calendar') }, icon('chevR', 20)),
      h('h1', { style: { flex: 1 } }, 'השבוע הקבוע')),
    h('div', { class: 'muted', style: { padding: '0 4px' } },
      'הלוח מתמלא מהשבוע הזה שלושה שבועות קדימה. בלוח עצמו אפשר להזיז או למחוק אימון ביום מסוים, וזה לא משנה את השבוע הקבוע.'),
    list,
    h('button', {
      class: 'btn block',
      onClick: async () => {
        const n = await savePattern(pattern);
        toast(n ? `נוספו ${n} אימונים מתוכננים ללוח` : 'נשמר');
        go('calendar');
      },
    }, 'שמירה ומילוי הלוח'),
  );
}
