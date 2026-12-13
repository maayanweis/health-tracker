// Dates are stored as local "YYYY-MM-DD" strings so a workout logged at 23:30
// stays on the day it happened, whatever the time zone.

export function iso(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function parse(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s, n) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}

/** Sunday of the week that holds date s (Israeli week starts on Sunday). */
export function weekStart(s) {
  const d = parse(s);
  d.setDate(d.getDate() - d.getDay());
  return iso(d);
}

export const WEEKDAYS_SHORT = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
export const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

/** "ראשון, 13 בדצמבר" */
export function longLabel(s) {
  const d = parse(s);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ב${MONTHS[d.getMonth()]}`;
}

export function greeting(now = new Date()) {
  const hr = now.getHours();
  if (hr < 5) return 'לילה טוב';
  if (hr < 12) return 'בוקר טוב';
  if (hr < 17) return 'צהריים טובים';
  if (hr < 21) return 'ערב טוב';
  return 'לילה טוב';
}
