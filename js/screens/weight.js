// Weight: weekly weigh-in, trend toward the goal, the daily target and how it was built.
import { h, icon, bar, toast, openSheet, fmt } from '../ui.js';
import * as db from '../db.js';
import { iso, addDays, parse, longLabel, WEEKDAYS } from '../dates.js';
import { lineChart } from '../chart.js';
import { ACTIVITY, GOAL_KG, weighIns, trend, refreshTargets } from '../energy.js';

const signed = (n, d = 1) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(d)}`;
const ltr = (t) => h('span', { dir: 'ltr' }, t);

/** Save a weigh-in (one per date), recompute targets and say if the target moved. */
export async function saveWeighIn(date, kg) {
  await db.put('weights', { id: 'w-' + date, date, kg }, { silent: true });
  const { change, targets } = await refreshTargets();
  db.notifyChange();
  if (change) toast(`היעד היומי ${change > 0 ? 'עלה' : 'ירד'} ב-${Math.abs(change)} קק"ל, ל-${fmt.int(targets.kcal)}`);
  else toast('נשמר');
}

export default async function weight(root, { go }) {
  const [weights, profile, targets, adaptState] = await Promise.all([
    weighIns(), db.getSetting('profile'), db.getSetting('targets'), db.getSetting('adapt', { adjust: 0, log: [] }),
  ]);
  const today = iso();
  const last = weights.at(-1), first = weights[0];
  const todays = weights.find((w) => w.date === today);

  // ---- weigh-in ----
  const kgInp = h('input', {
    class: 'inp', type: 'number', inputmode: 'decimal', step: '0.1', min: '30', max: '250',
    placeholder: last ? fmt.kg(last.kg) : 'ק"ג', value: todays ? todays.kg : null, 'aria-label': 'משקל בק"ג',
    style: { height: '56px', fontSize: '24px', flex: 1 },
  });
  const dateInp = h('input', { class: 'field', type: 'date', value: today, max: today, 'aria-label': 'תאריך', style: { flex: 'none', width: '150px' } });
  const save = async () => {
    const kg = parseFloat(kgInp.value);
    if (!(kg >= 30 && kg <= 250)) { toast('משקל לא תקין'); kgInp.focus(); return; }
    await saveWeighIn(dateInp.value || today, Math.round(kg * 10) / 10);
  };
  kgInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });

  const sinceLast = last ? Math.round((parse(today) - parse(last.date)) / 86400000) : null;
  const nextHint = !last ? 'שקילה ראשונה קובעת את נקודת ההתחלה.'
    : todays ? 'נשקלת היום. אפשר לתקן ולשמור שוב.'
      : sinceLast < 7 ? `השקילה הבאה: יום ${WEEKDAYS[parse(addDays(last.date, 7)).getDay()]}`
        : 'הגיע הזמן לשקילה השבועית.';

  const weighCard = h('div', { class: 'card stack' },
    h('div', { class: 'card-head' }, h('span', { style: { fontWeight: 500 } }, 'שקילה'), h('span', { class: 'muted', style: { fontSize: '13px' } }, nextHint)),
    h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, kgInp, dateInp),
    h('button', { class: 'btn block', style: { background: 'var(--weight)' }, onClick: save }, todays ? 'עדכון' : 'שמירה'),
    h('div', { class: 'muted', style: { fontSize: '12px' } }, 'פעם בשבוע, באותו יום, בבוקר לפני אוכל ושתייה.'));

  // ---- progress ----
  let progress = null;
  if (last) {
    const goal = profile?.goalKg || GOAL_KG;
    const t = trend(weights, addDays(today, -35)) || trend(weights);
    const left = goal - last.kg;
    const frac = first.kg >= goal ? 1 : (last.kg - first.kg) / (goal - first.kg);
    let eta = null;
    if (left > 0 && t && t.perWeek > 0.05) {
      const weeks = Math.ceil(left / t.perWeek);
      const d = parse(addDays(today, weeks * 7));
      if (weeks <= 104) eta = `בקצב הזה: בערך בעוד ${weeks} שבועות (${d.getMonth() + 1}/${d.getFullYear()})`;
    }
    progress = h('div', { class: 'card stack' },
      h('div', { class: 'card-head' },
        h('div', null,
          h('div', { class: 'big num', style: { color: 'var(--weight)' } }, fmt.kg(last.kg), ' ', h('small', null, 'ק"ג')),
          h('div', { class: 'muted' }, longLabel(last.date))),
        h('div', { style: { textAlign: 'left' } },
          h('div', { class: 'muted' }, 'יעד'),
          h('div', { class: 'num', style: { fontSize: '20px', fontWeight: 700 } }, goal))),
      bar(frac, 'weight'),
      h('div', { class: 'list-row' }, h('span', null, 'מההתחלה'), h('span', { class: 'num' }, ltr(signed(last.kg - first.kg)), ' ק"ג', h('span', { class: 'muted' }, ` מאז ${parse(first.date).getDate()}.${parse(first.date).getMonth() + 1}`))),
      h('div', { class: 'list-row' }, h('span', null, 'קצב'),
        t ? h('span', { class: 'num' }, ltr(signed(t.perWeek, 2)), ' ק"ג/שבוע')
          : h('span', { class: 'muted' }, 'יחושב אחרי 3 שקילות על פני שבועיים')),
      left > 0 ? h('div', { class: 'list-row' }, h('span', null, 'נשאר'), h('span', { class: 'num' }, `${fmt.kg(left)} ק"ג`)) : h('div', { class: 'ok-text' }, 'הגעת ליעד. היעד הקלורי עבר לשמירה.'),
      eta && h('div', { class: 'muted', style: { fontSize: '13px' } }, eta));
  }

  // ---- target ----
  let targetCard;
  if (!profile) {
    targetCard = h('div', { class: 'card stack' },
      h('div', { style: { fontWeight: 500 } }, 'יעד קלורי יומי'),
      h('div', { class: 'empty' }, 'כדי לחשב יעד צריך גובה, גיל ורמת פעילות. זה לוקח חצי דקה.'),
      h('button', { class: 'btn', style: { background: 'var(--food)', alignSelf: 'flex-start' }, onClick: () => go('profile') }, 'מילוי פרופיל'));
  } else if (!targets) {
    targetCard = h('div', { class: 'card stack' }, h('div', { style: { fontWeight: 500 } }, 'יעד קלורי יומי'), h('div', { class: 'empty' }, 'היעד יחושב אחרי השקילה הראשונה.'));
  } else {
    const p = targets.parts;
    const act = ACTIVITY.find((a) => a.f === p.factor);
    const row = (label, val, muted) => h('div', { class: 'list-row' }, h('span', { class: muted ? 'muted' : null }, label), h('span', { class: 'num' }, val));
    const log = (adaptState.log || []).slice(-3).reverse();
    targetCard = h('div', { class: 'card stack' },
      h('div', { class: 'card-head' },
        h('span', { style: { fontWeight: 500 } }, 'יעד קלורי יומי'),
        h('button', { class: 'btn ghost small', onClick: () => go('profile') }, 'עריכת פרופיל')),
      h('div', { class: 'big num', style: { color: 'var(--food)' } }, fmt.int(targets.kcal), ' ', h('small', null, 'קק"ל')),
      h('div', { class: 'macro-mini' },
        h('span', null, h('b', null, targets.protein), ' חלבון'), h('span', null, h('b', null, targets.carbs), ' פחמימה'), h('span', null, h('b', null, targets.fat), ' שומן')),
      h('div', null,
        row('שריפה במנוחה', fmt.int(p.bmr), true),
        row(`פעילות: ${act?.label || ''} (×${p.factor})`, fmt.int(p.tdee), true),
        row(p.rate ? `עודף לעלייה של ${p.rate} ק"ג בשבוע` : 'שמירה על המשקל', ltr(signed(p.surplus, 0)), true),
        row('התאמה אוטומטית', ltr(signed(p.adjust, 0)), true)),
      h('div', { class: 'muted', style: { fontSize: '12px' } },
        `חלבון ${targets.protein} ג׳ = 2 ג׳ לכל ק"ג גוף. כל שבועיים, לפי קצב השקילות, היעד זז ב-150 קק"ל אם העלייה איטית או מהירה מהמתוכנן.`),
      log.length && h('div', null, log.map((l) => h('div', { class: 'list-row', style: { fontSize: '13px' } },
        h('span', { class: 'muted' }, `${parse(l.date).getDate()}.${parse(l.date).getMonth() + 1} · קצב ${l.perWeek} מול ${l.planned}`),
        h('span', { class: 'num' }, ltr(signed(l.change, 0)), ' קק"ל')))));
  }

  // ---- history ----
  const hist = [...weights].reverse();
  const historyCard = weights.length ? h('div', { class: 'card' },
    h('div', { style: { fontWeight: 500, marginBottom: '6px' } }, 'היסטוריה'),
    hist.map((w, i) => {
      const prev = hist[i + 1];
      return h('button', { class: 'list-row entry', onClick: () => editWeighIn(w) },
        h('span', null, longLabel(w.date)),
        h('span', { class: 'num' }, fmt.kg(w.kg), prev ? h('span', { class: 'muted' }, ' ', ltr(signed(w.kg - prev.kg))) : null));
    })) : null;

  root.append(
    h('div', { class: 'page-head' },
      h('button', { class: 'icon-btn', 'aria-label': 'חזרה', onClick: () => go('home') }, icon('chevR', 20)),
      h('h1', { style: { flex: 1 } }, 'משקל')),
    weighCard,
    progress || '',
    weights.length > 1 ? h('div', { class: 'card' }, lineChart(weights.map((w) => ({ date: w.date, value: w.kg })), { color: '#FF8A3D', label: 'משקל', unit: ' ק"ג', fmt: (v) => v.toFixed(1) })) : '',
    targetCard,
    historyCard || '',
  );
  if (!todays && (!last || sinceLast >= 6)) setTimeout(() => kgInp.focus(), 50);
}

function editWeighIn(w) {
  const inp = h('input', { class: 'inp', type: 'number', inputmode: 'decimal', step: '0.1', value: w.kg, 'aria-label': 'משקל', style: { height: '56px', fontSize: '22px' } });
  const close = openSheet(longLabel(w.date), h('div', { class: 'stack' }, inp,
    h('div', { style: { display: 'flex', gap: '8px' } },
      h('button', {
        class: 'btn ghost', style: { color: 'var(--weight)' },
        onClick: async () => { close(); await db.del('weights', w.id, { silent: true }); await refreshTargets({ allowAdapt: false }); db.notifyChange(); toast('נמחק'); },
      }, 'מחיקה'),
      h('button', {
        class: 'btn', style: { flex: 1, background: 'var(--weight)' },
        onClick: async () => {
          const kg = parseFloat(inp.value);
          if (!(kg >= 30 && kg <= 250)) { toast('משקל לא תקין'); return; }
          close(); await saveWeighIn(w.date, Math.round(kg * 10) / 10);
        },
      }, 'שמירה'))));
  setTimeout(() => inp.select(), 60);
}
