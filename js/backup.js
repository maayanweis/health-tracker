// Manual backup: the whole database as one JSON file, and restoring from such a file.
import * as db from './db.js';
import { iso } from './dates.js';
import { refreshTargets } from './energy.js';

export const COUNT_LABELS = {
  workouts: 'אימוני כוח', runs: 'ריצות', foodLog: 'פריטי מזון', weights: 'שקילות', plans: 'אימונים מתוכננים', foods: 'המזונות שלי',
};

/** The backup as a File, named by date. */
export async function backupFile() {
  const data = await db.exportAll();
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  return new File([blob], `health-tracker-${iso()}.json`, { type: 'application/json' });
}

export const canShareFiles = () => {
  try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.json', { type: 'application/json' })] }); } catch { return false; }
};

/** Save the backup: 'share' opens Android's share sheet (Drive, WhatsApp, email...), 'download' saves to Downloads. */
export async function exportBackup(how = 'download') {
  const file = await backupFile();
  if (how === 'share' && canShareFiles()) {
    try {
      await navigator.share({ files: [file], title: 'גיבוי מעקב בריאות' });
    } catch (err) {
      if (err.name === 'AbortError') return false; // the user closed the share sheet
      throw err;
    }
  } else {
    const url = URL.createObjectURL(file);
    const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  await db.setSetting('lastExportAt', new Date().toISOString(), { silent: true });
  return true;
}

/** Read and check a backup file. Returns { backup, counts, exportedAt } or throws a Hebrew message. */
export async function readBackup(file) {
  let backup;
  try { backup = JSON.parse(await file.text()); } catch { throw new Error('הקובץ לא נקרא. צריך קובץ גיבוי של מעקב בריאות (json).'); }
  if (backup?.app !== 'health-tracker' || typeof backup.data !== 'object') throw new Error('זה לא קובץ גיבוי של מעקב בריאות.');
  for (const [name, rows] of Object.entries(backup.data)) {
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== 'object')) throw new Error(`הקובץ פגום (${name}).`);
  }
  const counts = Object.entries(COUNT_LABELS).map(([k, label]) => [label, (backup.data[k] || []).length]);
  return { backup, counts, exportedAt: backup.exportedAt };
}

/** Replace everything with the backup. Keeps the date of the last export on this phone. */
export async function restoreBackup(backup) {
  const lastExportAt = await db.getSetting('lastExportAt');
  await db.importAll(backup);
  if (lastExportAt) await db.setSetting('lastExportAt', lastExportAt, { silent: true });
  await refreshTargets({ allowAdapt: false });
  db.notifyChange();
}
