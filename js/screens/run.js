// Run editor: #/run (new), #/run/<id> (edit), #/run/import (Garmin TCX).
// The run being edited is a draft in settings.runDraft, saved on every change,
// so leaving the screen or closing the app keeps it.

import { h, icon, openSheet, toast } from '../ui.js';
import * as db from '../db.js';
import { iso, dayOf } from '../dates.js';
import {
  RUN_TYPES, SEGMENT_KINDS, typeLabel, kindLabel, parseTime, fmtTime, fmtPace, fmtDist, pace, summarize, parseTcx, guessType,
} from '../run.js';

const DRAFT = 'runDraft';
let D = null;          // the draft
let sumEl = null;      // the summary card of the editor on screen
let saveTimer = null;

function save(now = false) {
  clearTimeout(saveTimer);
  const run = () => db.setSetting(DRAFT, D, { silent: true });
  if (now) return run();
  saveTimer = setTimeout(run, 250);
}

function blankDraft() {
  const now = new Date();
  return {
    editingId: null, date: dayOf(now), startTime: now.toTimeString().slice(0, 5),
    type: null, segments: [], avgHr: null, effort: null, notes: '', source: 'manual',
  };
}

export default async function run(root, ctx) {
  const sub = ctx.params[0];
  if (sub === 'import') return importScreen(root, ctx);
  D = await db.getSetting(DRAFT);
  if (sub) {
    // Editing a saved run: load it unless the draft is already that run.
    if (!D || D.editingId !== sub) {
      const r = await db.get('runs', sub);
      if (!r) { ctx.go('runs'); return; }
      D = {
        editingId: r.id, date: r.date, startTime: r.startTime || '', type: r.type, notes: r.notes || '',
        segments: r.segments.map((s) => ({ ...s })), avgHr: r.manualHr ?? null, effort: r.effort ?? null, source: r.source || 'manual',
      };
      await save(true);
    }
  } else if (!D || D.editingId) {
    D = blankDraft();
    await save(true);
  }
  // From a planned run: preselect its type on a fresh draft.
  const qt = ctx.query?.get('type');
  if (!sub && qt && !D.type && !D.segments.length) { D.type = qt; await save(true); }
  root.append(editor(ctx.go));
}

/* ------------------------------------------------------------------ editor */

function rerender(go) {
  const el = document.getElementById('run-ed');
  if (el) el.replaceWith(editor(go));
}

function editor(go) {
  const isEdit = !!D.editingId;
  const wrap = h('div', { id: 'run-ed', style: { display: 'flex', flexDirection: 'column', gap: '12px' } });

  wrap.append(h('div', { class: 'page-head' },
    h('button', { class: 'icon-btn', 'aria-label': 'סגירה, הטיוטה נשמרת', onClick: () => go(isEdit ? 'runs' : 'home') }, icon('close', 18)),
    h('div', { style: { flex: 1 } },
      h('h1', { style: { fontSize: '22px', display: 'flex', alignItems: 'center', gap: '8px' } }, icon('run', 20), isEdit ? 'עריכת ריצה' : 'ריצה חדשה'),
      D.source === 'tcx' && h('div', { class: 'muted' }, 'יובא מהשעון. אפשר לתקן כל מקטע.')),
    h('a', { class: 'btn ghost small', href: '#/runs' }, 'היסטוריה')));

  // date + time
  const date = h('input', { type: 'date', class: 'field', value: D.date, 'aria-label': 'תאריך' });
  date.addEventListener('change', () => { D.date = date.value || iso(); save(); });
  const time = h('input', { type: 'time', class: 'field', value: D.startTime, 'aria-label': 'שעת התחלה' });
  time.addEventListener('change', () => { D.startTime = time.value; save(); });
  wrap.append(h('div', { style: { display: 'flex', gap: '8px' } }, date, time,
    !isEdit && h('a', { class: 'btn ghost small', href: '#/run/import', style: { height: '44px', flex: 'none' } }, icon('watch', 16), 'מהשעון')));

  // run type
  wrap.append(h('div', { class: 'chips', role: 'group', 'aria-label': 'סוג ריצה' },
    RUN_TYPES.map((t) => h('button', {
      class: `chip ${D.type === t.id ? 'on' : ''}`, 'aria-pressed': D.type === t.id ? 'true' : 'false',
      onClick: () => { D.type = t.id; save(); rerender(go); },
    }, t.label))));

  // segments
  const list = h('div', { class: 'card', style: { padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '6px' } },
    h('div', { class: 'seg-row muted', style: { minHeight: '18px', fontSize: '11px' } },
      h('span', null, 'מקטע'), h('span', null, 'מרחק (מ\')'), h('span', null, 'זמן'), h('span', null, 'קצב'), h('span')));
  if (!D.segments.length) list.append(h('div', { class: 'empty' }, 'עוד אין מקטעים. מתחילים ב"+ מקטע", או מייבאים מהשעון.'));
  D.segments.forEach((s, i) => list.append(segmentRow(s, i, go)));
  wrap.append(list);

  wrap.append(h('div', { style: { display: 'flex', gap: '8px' } },
    h('button', { class: 'btn ghost', style: { flex: 1, borderStyle: 'dashed' }, onClick: () => addSegment(go) }, '+ מקטע'),
    h('button', { class: 'btn ghost', style: { flex: 1, borderStyle: 'dashed' }, disabled: !D.segments.length, onClick: () => repeatSheet(go) }, 'שכפול × N')));

  // summary
  sumEl = h('div', { class: 'card', id: 'run-sum', style: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: '6px' } });
  wrap.append(sumEl);
  updateSummary();

  // heart rate (when the segments have none), effort, notes
  const segHr = D.segments.some((s) => s.hr);
  const hr = h('input', { type: 'number', inputmode: 'numeric', class: 'field', style: { width: '96px' }, placeholder: 'דופק', 'aria-label': 'דופק ממוצע', value: D.avgHr ?? '' });
  hr.addEventListener('input', () => { D.avgHr = hr.value ? Number(hr.value) : null; save(); updateSummary(); });
  wrap.append(h('div', { class: 'card stack' },
    !segHr && h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } }, h('span', null, 'דופק ממוצע'), hr),
    h('div', null, h('div', { style: { marginBottom: '8px' } }, 'תחושת מאמץ'),
      h('div', { class: 'effort', role: 'group', 'aria-label': 'תחושת מאמץ 1 עד 10' },
        Array.from({ length: 10 }, (_, k) => k + 1).map((n) => h('button', {
          class: D.effort === n ? 'on' : '', 'aria-pressed': D.effort === n ? 'true' : 'false',
          onClick: () => { D.effort = D.effort === n ? null : n; save(); rerender(go); },
        }, n)))),
    notesField()));

  wrap.append(h('button', { class: 'btn block', onClick: () => saveRun(go) }, isEdit ? 'שמירת שינויים' : 'שמירת ריצה'));
  if (isEdit) {
    wrap.append(h('button', {
      class: 'btn ghost block', style: { color: 'var(--weight)' },
      onClick: async () => {
        if (!confirm('למחוק את הריצה?')) return;
        await db.del('runs', D.editingId, { silent: true });
        await db.setSetting(DRAFT, null, { silent: true });
        toast('הריצה נמחקה'); go('runs');
      },
    }, 'מחיקת הריצה'));
  } else if (D.segments.length) {
    wrap.append(h('button', {
      class: 'btn ghost block',
      onClick: async () => { if (!confirm('לנקות את כל המקטעים ולהתחיל מחדש?')) return; D = blankDraft(); await save(true); rerender(go); },
    }, 'התחלה מחדש'));
  }
  return wrap;
}

function notesField() {
  const t = h('textarea', { rows: 2, class: 'field', placeholder: 'הערות', 'aria-label': 'הערות לריצה', style: { height: 'auto', padding: '10px 12px', resize: 'vertical' } });
  t.value = D.notes || '';
  t.addEventListener('input', () => { D.notes = t.value; save(); });
  return t;
}

function segmentRow(s, i, go) {
  const rest = s.kind === 'rest';
  const kind = h('select', { class: 'field seg-kind', 'aria-label': `מקטע ${i + 1}, סוג` },
    SEGMENT_KINDS.map((k) => h('option', { value: k.id, selected: k.id === s.kind }, k.label)));
  kind.addEventListener('change', () => { s.kind = kind.value; save(); rerender(go); });

  const dist = h('input', {
    class: 'field num', type: 'number', inputmode: 'numeric', min: '0', step: '1',
    'aria-label': `מקטע ${i + 1}, מרחק במטרים`, placeholder: rest ? '—' : 'מ\'', value: s.distM || '',
  });
  const time = h('input', {
    class: 'field num', type: 'text', inputmode: 'numeric', dir: 'ltr',
    'aria-label': `מקטע ${i + 1}, זמן`, placeholder: 'm:ss', value: s.sec ? fmtTime(s.sec) : '',
  });
  const paceEl = h('span', { class: 'muted num', dir: 'ltr', style: { fontSize: '13px', textAlign: 'center' } });
  const showPace = () => { paceEl.textContent = rest ? '' : fmtPace(pace(s.distM, s.sec)) || '–'; };
  showPace();

  dist.addEventListener('input', () => { s.distM = dist.value ? Number(dist.value) : null; showPace(); updateSummary(); save(); });
  time.addEventListener('input', () => { s.sec = parseTime(time.value); showPace(); updateSummary(); save(); });
  time.addEventListener('blur', () => { if (s.sec) time.value = fmtTime(s.sec); });

  const remove = h('button', {
    class: 'seg-x', 'aria-label': `מחיקת מקטע ${i + 1}`,
    onClick: () => { D.segments.splice(i, 1); save(); rerender(go); },
  }, icon('close', 14));

  return h('div', { class: `seg-row ${s.kind}` }, kind, dist, time, paceEl, remove);
}

function addSegment(go) {
  const last = D.segments.at(-1);
  D.segments.push({ kind: last ? (last.kind === 'warm' ? 'fast' : last.kind === 'fast' ? 'rest' : last.kind === 'rest' ? 'fast' : 'run') : 'warm', distM: null, sec: null });
  save();
  rerender(go);
  // focus the new row's distance (or time for a rest)
  const rows = document.querySelectorAll('#run-ed .seg-row:not(.muted)');
  const lastRow = rows[rows.length - 1];
  lastRow?.querySelector(D.segments.at(-1).kind === 'rest' ? 'input[type="text"]' : 'input[type="number"]')?.focus();
}

function repeatSheet(go) {
  const n = D.segments.length;
  let take = Math.min(2, n), times = 3;
  const body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } });
  const draw = () => {
    const group = D.segments.slice(n - take);
    body.replaceChildren(
      h('div', null, h('div', { class: 'muted', style: { marginBottom: '6px' } }, 'מה לשכפל (המקטעים האחרונים)'),
        h('div', { class: 'chips' }, [1, 2, 3, 4].filter((k) => k <= n).map((k) => h('button', {
          class: `chip ${take === k ? 'on' : ''}`, onClick: () => { take = k; draw(); },
        }, k === 1 ? 'מקטע אחרון' : `${k} אחרונים`)))),
      h('div', null, h('div', { class: 'muted', style: { marginBottom: '6px' } }, 'כמה פעמים להוסיף'),
        h('div', { class: 'chips' }, [1, 2, 3, 4, 5, 6, 7, 8].map((k) => h('button', {
          class: `chip ${times === k ? 'on' : ''}`, dir: 'ltr', onClick: () => { times = k; draw(); },
        }, `× ${k}`)))),
      h('div', { class: 'card', style: { background: 'var(--bg)', fontSize: '14px' } },
        group.map((s) => `${kindLabel(s.kind)}${s.distM ? ` ${fmtDist(s.distM)}` : s.kind === 'rest' && s.sec ? ` ${fmtTime(s.sec)}` : ''}`).join(' + '),
        ` · עוד ${times} פעמים`),
      h('div', { class: 'muted' }, 'המרחקים מועתקים. את הזמן של כל חזרה ממלאים אחר כך (במנוחה גם הזמן מועתק).'),
      h('button', {
        class: 'btn block',
        onClick: () => {
          for (let r = 0; r < times; r++) {
            for (const s of group) D.segments.push({ kind: s.kind, distM: s.distM ?? null, sec: s.kind === 'rest' ? s.sec ?? null : null });
          }
          save(); close(); rerender(go);
        },
      }, 'הוספה'));
  };
  draw();
  const close = openSheet('שכפול מקטעים', body);
}

function updateSummary() {
  const el = sumEl;
  if (!el || !D) return;
  const s = summarize(D.segments);
  const hr = s.avgHr ?? D.avgHr;
  const cell = (label, value) => h('div', null, h('div', { class: 'muted' }, label), h('div', { class: 'num', dir: 'ltr', style: { fontSize: '17px', fontWeight: 700, marginTop: '2px', textAlign: 'right' } }, value || '–'));
  el.replaceChildren(
    cell('מרחק', s.distanceM ? fmtDist(s.distanceM) : ''),
    cell('זמן', s.durationSec ? fmtTime(s.durationSec) : ''),
    cell('קצב ממוצע', fmtPace(s.avgPace)),
    cell('דופק', hr ? String(hr) : ''));
}

async function saveRun(go) {
  const segments = D.segments
    .filter((s) => s.sec || s.distM)
    .map(({ kind, distM, sec, hr }) => ({ kind, distM: distM || 0, sec: sec || 0, ...(hr ? { hr } : {}) }));
  if (!segments.length) { toast('צריך לפחות מקטע אחד עם מרחק או זמן'); return; }
  if (segments.some((s) => s.kind !== 'rest' && !s.sec)) { toast('חסר זמן באחד המקטעים'); return; }
  const sum = summarize(segments);
  const type = D.type || guessType(segments);
  const record = {
    ...(D.editingId ? { id: D.editingId } : {}),
    date: D.date, startTime: D.startTime, type, typeLabel: typeLabel(type), segments,
    distanceM: sum.distanceM, durationSec: sum.durationSec, movingSec: sum.movingSec,
    avgPace: sum.avgPace, avgHr: sum.avgHr ?? D.avgHr ?? null, manualHr: sum.avgHr ? null : D.avgHr,
    effort: D.effort, notes: (D.notes || '').trim(), source: D.source || 'manual',
  };
  await db.put('runs', record, { silent: true });
  clearTimeout(saveTimer);
  await db.setSetting(DRAFT, null, { silent: true });
  D = null;
  toast('הריצה נשמרה');
  go('runs');
}

/* ------------------------------------------------------------------ import */

async function importScreen(root, { go }) {
  const input = h('input', { type: 'file', accept: '.tcx,application/vnd.garmin.tcx+xml,application/xml,text/xml', hidden: true });
  const status = h('div', { class: 'muted', role: 'status' });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const parsed = parseTcx(await file.text());
      const segments = parsed.segments;
      D = {
        ...blankDraft(),
        date: dayOf(parsed.start),
        startTime: parsed.start.toTimeString().slice(0, 5),
        type: guessType(segments),
        segments,
        source: 'tcx',
      };
      await save(true);
      toast(`יובאו ${segments.length} מקטעים`);
      go('run');
    } catch (e) {
      status.textContent = e.message;
      status.style.color = 'var(--weight)';
    }
  });

  root.append(
    h('div', { class: 'page-head' },
      h('button', { class: 'icon-btn', 'aria-label': 'חזרה', onClick: () => go('run') }, icon('chevR', 20)),
      h('h1', { style: { flex: 1, fontSize: '22px' } }, 'ייבוא ריצה מהשעון')),
    h('div', { class: 'card stack' },
      h('div', { style: { fontWeight: 500 } }, 'איך מורידים את הקובץ'),
      h('ol', { style: { margin: 0, paddingInlineStart: '20px', lineHeight: 1.7, fontSize: '14px' } },
        h('li', null, 'ב-Chrome בטלפון נכנסים ל-', h('span', { class: 'ltr' }, 'connect.garmin.com'), ' ופותחים את הריצה'),
        h('li', null, 'לוחצים על גלגל השיניים ובוחרים ', h('span', { class: 'ltr' }, 'Export to TCX')),
        h('li', null, 'חוזרים לכאן ובוחרים את הקובץ שירד')),
      h('div', { class: 'muted' }, 'כל הקפה (Lap) של השעון הופכת למקטע: חימום, חזרות מהירות, מנוחות ושחרור. אחרי הייבוא אפשר לתקן כל מקטע.')),
    h('button', { class: 'btn block', onClick: () => input.click() }, icon('watch', 18), 'בחירת קובץ TCX'),
    status, input);
}
