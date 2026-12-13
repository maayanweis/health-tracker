// Runs: segment kinds, run types, time/pace math and the Garmin TCX reader.
//
// A run record (store "runs"):
// { date, startTime 'HH:MM', type, typeLabel, segments: [{ kind, distM, sec, hr }],
//   distanceM, durationSec, movingSec, avgHr, effort, notes, source: 'manual' | 'tcx' }

export const RUN_TYPES = [
  { id: 'volume', label: 'נפח' },
  { id: 'intervals', label: 'אינטרוולים' },
  { id: 'tempo', label: 'מקצבים' },
  { id: 'race', label: 'תחרות' },
  { id: 'distance', label: 'מרחק' },
  { id: 'deload', label: 'הורדת עומס' },
];

export const SEGMENT_KINDS = [
  { id: 'warm', label: 'חימום' },
  { id: 'run', label: 'ריצה' },
  { id: 'fast', label: 'מהיר' },
  { id: 'rest', label: 'מנוחה' },
  { id: 'cool', label: 'שחרור' },
];

export const kindLabel = (id) => SEGMENT_KINDS.find((k) => k.id === id)?.label || id;
export const typeLabel = (id) => RUN_TYPES.find((t) => t.id === id)?.label || 'ריצה';

/**
 * Typed time -> seconds. Accepts "1:31", "11:40", "1:02:30", and digits only:
 * "131" = 1:31, "1140" = 11:40, "45" = 45 s. Returns null when empty or invalid.
 */
export function parseTime(text) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  if (t.includes(':')) {
    const parts = t.split(':').map((x) => Number(x));
    if (parts.some((x) => !Number.isFinite(x) || x < 0)) return null;
    return parts.reduce((acc, x) => acc * 60 + x, 0);
  }
  if (!/^\d+$/.test(t)) return null;
  if (t.length <= 2) return Number(t);
  const sec = Number(t.slice(-2)), min = Number(t.slice(0, -2));
  return sec >= 60 ? null : min * 60 + sec;
}

/** seconds -> "m:ss" or "h:mm:ss" */
export function fmtTime(sec) {
  if (sec == null) return '';
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const p = (x) => String(x).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
}

/** seconds per km -> "m:ss" */
export function fmtPace(secPerKm) {
  if (!secPerKm || !Number.isFinite(secPerKm)) return '';
  return fmtTime(secPerKm);
}

export function pace(distM, sec) {
  return distM > 0 && sec > 0 ? sec / (distM / 1000) : null;
}

/** "800 מ'" / "2 ק"מ" / "5.1 ק"מ" */
export function fmtDist(m) {
  if (!m) return '';
  if (m < 1000) return `${Math.round(m)} מ'`;
  const km = Math.round(m / 10) / 100;
  return `${km} ק"מ`;
}

/** Totals for a list of segments. Rest segments count for time, not for pace. */
export function summarize(segments) {
  let distanceM = 0, durationSec = 0, movingSec = 0, movingDist = 0, hrSum = 0, hrSec = 0;
  for (const s of segments) {
    const sec = s.sec || 0;
    distanceM += s.distM || 0;
    durationSec += sec;
    if (s.kind !== 'rest' && s.distM > 0 && sec > 0) { movingSec += sec; movingDist += s.distM; }
    if (s.hr && sec) { hrSum += s.hr * sec; hrSec += sec; }
  }
  return {
    distanceM, durationSec, movingSec,
    avgPace: pace(movingDist, movingSec),
    avgHr: hrSec ? Math.round(hrSum / hrSec) : null,
  };
}

/* ------------------------------------------------------------------ TCX */

/**
 * Read a Garmin Connect TCX export. Each lap becomes one segment
 * (the watch records one lap per workout step: warm-up, each fast rep, each rest...).
 * Throws a Hebrew message when the file can't be used.
 */
export function parseTcx(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('הקובץ לא נקרא. צריך קובץ TCX מ-Garmin Connect.');
  const byTag = (el, name) => [...el.getElementsByTagName('*')].filter((x) => x.localName === name);
  const child = (el, name) => [...el.children].find((x) => x.localName === name);
  const num = (el, name) => { const c = el && child(el, name); return c ? Number(c.textContent) : null; };

  const activity = byTag(doc, 'Activity')[0];
  if (!activity) {
    if (byTag(doc, 'gpx').length || doc.documentElement.localName === 'gpx') throw new Error('זה קובץ GPX, ואין בו מקטעים. צריך לבחור Export to TCX.');
    throw new Error('לא נמצאה פעילות בקובץ.');
  }
  const sport = activity.getAttribute('Sport') || '';
  const laps = [...activity.children].filter((x) => x.localName === 'Lap');
  if (!laps.length) throw new Error('אין מקטעים בקובץ.');

  const segments = laps.map((lap) => {
    const hrEl = child(lap, 'AverageHeartRateBpm');
    const intensity = child(lap, 'Intensity')?.textContent || 'Active';
    return {
      distM: Math.round(num(lap, 'DistanceMeters') || 0),
      sec: Math.round(num(lap, 'TotalTimeSeconds') || 0),
      hr: hrEl ? Math.round(num(hrEl, 'Value')) : null,
      resting: intensity === 'Resting',
    };
  }).filter((s) => s.sec > 0);

  const start = new Date(laps[0].getAttribute('StartTime') || child(activity, 'Id')?.textContent);
  guessKinds(segments);
  return {
    sport,
    start: Number.isNaN(start.getTime()) ? new Date() : start,
    segments: segments.map(({ resting, ...s }) => s),
  };
}

/**
 * Name the laps from their pace: watch "rest" steps -> מנוחה; laps clearly faster
 * than the run's typical pace -> מהיר; a slower first / last lap around a workout
 * -> חימום / שחרור; everything else -> ריצה. The user can change any of them.
 */
function guessKinds(segs) {
  const paceOf = (s) => (s.distM > 0 ? s.sec / (s.distM / 1000) : Infinity);
  const active = segs.filter((s) => !s.resting && s.distM >= 100);
  const paces = active.map(paceOf);
  const fastest = Math.min(...paces), slowest = Math.max(...paces);
  // Two clear pace groups (fast reps vs easy running): split them halfway.
  const split = paces.length >= 2 && fastest < slowest * 0.88 ? (fastest + slowest) / 2 : null;

  for (const s of segs) {
    if (s.resting || s.distM < 100) s.kind = 'rest';
    else if (split && paceOf(s) < split) s.kind = 'fast';
    else s.kind = 'run';
  }
  const hasWork = segs.some((s) => s.kind === 'fast' || s.kind === 'rest');
  if (hasWork && segs.length >= 3) {
    if (segs[0].kind === 'run') segs[0].kind = 'warm';
    if (segs.at(-1).kind === 'run') segs.at(-1).kind = 'cool';
  }
}

/** Best guess of the run type from its segments. */
export function guessType(segments) {
  const fast = segments.filter((s) => s.kind === 'fast').length;
  if (fast >= 3) return 'intervals';
  if (fast >= 1) return 'tempo';
  return 'volume';
}
