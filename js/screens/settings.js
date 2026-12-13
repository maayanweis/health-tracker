// Settings: storage status, data counts, profile, and backup (manual export / restore).
import { h, icon, toast, openSheet } from '../ui.js';
import { exportBackup, readBackup, restoreBackup, canShareFiles } from '../backup.js';
import * as db from '../db.js';

const LABELS = {
  workouts: 'אימוני כוח', runs: 'ריצות', foodLog: 'פריטי מזון שנרשמו', foods: 'המזונות שלי',
  weights: 'שקילות', plans: 'אימונים מתוכננים', templates: 'תבניות אימון',
};

export const APP_VERSION = '0.11.0';

export default async function settings(root, { go }) {
  const persisted = await db.isPersisted();
  const targets = await db.getSetting('targets');
  const lastExportAt = await db.getSetting('lastExportAt');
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

    backupCard(lastExportAt, go),

    h('div', { class: 'card' },
      h('div', { style: { fontWeight: 500, marginBottom: '6px' } }, 'מה שמור עכשיו'),
      counts.map(([k, n]) => h('div', { class: 'list-row' }, h('span', null, LABELS[k]), h('span', { class: 'muted num' }, n)))),

    h('button', { class: 'card tap', onClick: () => go('profile?back=settings'), style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', textAlign: 'start' } },
      h('span', null, h('div', { style: { fontWeight: 500 } }, 'פרופיל ויעד קלורי'),
        h('div', { class: 'muted' }, targets ? `${targets.kcal.toLocaleString('he-IL')} קק"ל · ${targets.protein} ג׳ חלבון` : 'עוד לא מולא')),
      icon('chevL', 18)),

    h('div', { class: 'muted', style: { textAlign: 'center' } }, `מעקב בריאות · גרסה ${APP_VERSION}`),
  );
}

function ago(isoTime) {
  const days = Math.floor((Date.now() - new Date(isoTime)) / 86400000);
  return days <= 0 ? 'היום' : days === 1 ? 'אתמול' : `לפני ${days} ימים`;
}

function backupCard(lastExportAt, go) {
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'קובץ גיבוי' });
  file.addEventListener('change', async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    try {
      const { backup, counts, exportedAt } = await readBackup(f);
      const close = openSheet('שחזור מגיבוי', h('div', { class: 'stack' },
        exportedAt && h('div', { class: 'muted' }, `הגיבוי נוצר ב-${new Date(exportedAt).toLocaleString('he-IL', { dateStyle: 'medium', timeStyle: 'short' })}`),
        h('div', null, counts.map(([label, n]) => h('div', { class: 'list-row' }, h('span', null, label), h('span', { class: 'num' }, n)))),
        h('div', { class: 'warn-text' }, 'השחזור מחליף את כל מה שיש עכשיו בטלפון בתוכן הגיבוי.'),
        h('button', {
          class: 'btn block', style: { background: 'var(--weight)' },
          onClick: async () => { close(); await restoreBackup(backup); toast('השחזור הושלם'); go('home'); },
        }, 'כן, לשחזר')));
    } catch (err) {
      toast(err.message);
    }
  });
  const old = !lastExportAt || Date.now() - new Date(lastExportAt) > 14 * 86400000;
  const share = canShareFiles();
  return h('div', { class: 'card stack' },
    h('div', { style: { fontWeight: 500 } }, 'גיבוי'),
    h('div', { class: old ? 'warn-text' : 'muted' }, lastExportAt ? `גיבוי אחרון: ${ago(lastExportAt)}` : 'עוד לא נעשה גיבוי.'),
    h('div', { class: 'muted', style: { fontSize: '13px' } },
      share ? '"שיתוף" פותח את תפריט השיתוף של הטלפון: אפשר לשמור ישר ל-Google Drive או לשלוח לעצמך.' : 'הקובץ יישמר בתיקיית ההורדות.'),
    h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
      share && h('button', { class: 'btn small', onClick: async () => { try { if (await exportBackup('share')) { toast('הגיבוי נשמר'); db.notifyChange(); } } catch { toast('השיתוף נכשל. אפשר לנסות "שמירה לקובץ".'); } } }, 'שיתוף / שמירה ל-Drive'),
      h('button', { class: `btn ${share ? 'ghost ' : ''}small`, onClick: async () => { await exportBackup('download'); toast('הקובץ נשמר בהורדות'); db.notifyChange(); } }, 'שמירה לקובץ'),
      h('button', { class: 'btn ghost small', onClick: () => file.click() }, 'שחזור מקובץ')),
    file,
    h('div', { class: 'muted', style: { fontSize: '12px' } }, 'גיבוי אוטומטי ל-Google Drive יחובר אחרי ההעלאה לאינטרנט.'));
}
