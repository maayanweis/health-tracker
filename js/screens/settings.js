// Settings: storage status and data counts. Profile (task 6) and backup (task 10) join later.
import { h, icon, toast } from '../ui.js';
import * as db from '../db.js';

const LABELS = {
  workouts: 'אימוני כוח', runs: 'ריצות', foodLog: 'פריטי מזון שנרשמו', foods: 'המזונות שלי',
  weights: 'שקילות', plans: 'אימונים מתוכננים', templates: 'תבניות אימון',
};

export const APP_VERSION = '0.8.0';

export default async function settings(root, { go }) {
  const persisted = await db.isPersisted();
  const targets = await db.getSetting('targets');
  const counts = await Promise.all(Object.keys(LABELS).map(async (k) => [k, await db.count(k)]));

  root.append(
    h('div', { class: 'page-head' },
      h('button', { class: 'icon-btn', 'aria-label': 'חזרה', onClick: () => go('home') }, icon('chevR', 20)),
      h('h1', { style: { flex: 1 } }, 'הגדרות')),

    h('div', { class: 'card stack' },
      h('div', { style: { fontWeight: 500 } }, 'שמירת נתונים בטלפון'),
      persisted
        ? h('div', { class: 'ok-text' }, 'אחסון קבוע פעיל. הדפדפן לא ימחק את הנתונים כשהטלפון מתמלא.')
        : h('div', null,
          h('div', { class: 'warn-text' }, 'אחסון קבוע עוד לא אושר.'),
          h('div', { class: 'muted', style: { marginTop: '4px' } }, 'זה מאושר בדרך כלל אחרי שמתקינים את האפליקציה למסך הבית.')),
      !persisted && h('button', {
        class: 'btn ghost small',
        onClick: async () => { const ok = await db.persist(); toast(ok ? 'אחסון קבוע אושר' : 'הדפדפן עוד לא אישר'); go('settings'); },
      }, 'לבקש שוב')),

    h('div', { class: 'card' },
      h('div', { style: { fontWeight: 500, marginBottom: '6px' } }, 'מה שמור עכשיו'),
      counts.map(([k, n]) => h('div', { class: 'list-row' }, h('span', null, LABELS[k]), h('span', { class: 'muted num' }, n)))),

    h('button', { class: 'card tap', onClick: () => go('profile?back=settings'), style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', textAlign: 'start' } },
      h('span', null, h('div', { style: { fontWeight: 500 } }, 'פרופיל ויעד קלורי'),
        h('div', { class: 'muted' }, targets ? `${targets.kcal.toLocaleString('he-IL')} קק"ל · ${targets.protein} ג׳ חלבון` : 'עוד לא מולא')),
      icon('chevL', 18)),
    h('div', { class: 'card stack' },
      h('div', { style: { fontWeight: 500 } }, 'גיבוי ל-Google Drive וייצוא'),
      h('span', { class: 'soon' }, 'משימה 10')),

    h('div', { class: 'muted', style: { textAlign: 'center' } }, `מעקב בריאות · גרסה ${APP_VERSION}`),
  );
}
