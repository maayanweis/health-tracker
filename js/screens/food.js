// Adding food: search (my foods, basics, Open Food Facts), barcode, manual entry,
// and the amount sheet that is also used to edit an eaten item.
import { h, icon, toast, openSheet, fmt } from '../ui.js';
import * as db from '../db.js';
import { iso } from '../dates.js';
import {
  MEALS, MACROS, mealLabel, mealNow, BASICS, unitsOf, calc, myFoods, rememberFood, logFood,
  matches, searchOff, barcodeOff, isBarcode,
} from '../food.js';

export default async function food(root, ctx) {
  if (ctx.params[0] === 'manual') return manual(root, ctx);
  return search(root, ctx);
}

const ctxOf = (query) => ({ meal: query.get('meal') || mealNow(), date: query.get('date') || iso() });
const backTo = (go, date) => go(date === iso() ? 'nutrition' : `nutrition?date=${date}`);

function head(title, sub, go, date) {
  return h('div', { class: 'page-head' },
    h('button', { class: 'icon-btn', 'aria-label': 'חזרה', onClick: () => backTo(go, date) }, icon('chevR', 20)),
    h('h1', { style: { flex: 1 } }, title),
    sub && h('span', { class: 'sub' }, sub));
}

/* ---------- search ---------- */

async function search(root, { query, go }) {
  const { meal, date } = ctxOf(query);
  const mine = await myFoods();
  const mineIds = new Set(mine.map((f) => f.id));
  const local = [...mine, ...BASICS.filter((b) => !mineIds.has(b.id))];

  const pick = (f) => openAmountSheet({ food: f, meal, date, onDone: () => backTo(go, date) });

  const input = h('input', {
    class: 'field', type: 'search', placeholder: 'חיפוש: קוטג׳, טונה, שם מוצר או ברקוד', enterkeyhint: 'search',
    'aria-label': 'חיפוש מזון', autocomplete: 'off',
  });
  const localEl = h('div');
  const onlineEl = h('div');

  let timer, ctrl, lastOnline = '';
  function update(now = false) {
    const q = input.value.trim();
    // Instant: my foods and basics.
    const hits = q ? local.filter((f) => matches(f, q)).slice(0, 20) : (mine.length ? mine.slice(0, 30) : BASICS);
    const title = q ? 'אצלי' : mine.length ? 'המזונות שלי' : 'מזונות בסיסיים';
    localEl.replaceChildren(hits.length
      ? h('div', { class: 'card stack' }, h('div', { class: 'muted' }, title), hits.map((f) => foodRow(f, () => pick(f))))
      : '');
    // Online: after a pause (the database limits how often we may search).
    clearTimeout(timer);
    if (q.length < 2) { ctrl?.abort(); lastOnline = ''; onlineEl.replaceChildren(); return; }
    if (q === lastOnline) return;
    timer = setTimeout(() => online(q), now ? 0 : 700);
  }

  async function online(q) {
    lastOnline = q;
    ctrl?.abort();
    ctrl = new AbortController();
    const signal = ctrl.signal;
    onlineEl.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'muted' }, 'מחפש במאגר המוצרים…')));
    try {
      const res = isBarcode(q) ? [await barcodeOff(q.trim(), signal)].filter(Boolean) : await searchOff(q, signal);
      if (signal.aborted) return;
      onlineEl.replaceChildren(h('div', { class: 'card stack' },
        h('div', { class: 'card-head' }, h('span', { class: 'muted' }, 'מאגר המוצרים'), h('span', { class: 'faint', style: { fontSize: '12px' } }, 'Open Food Facts')),
        res.length ? res.map((f) => foodRow(f, () => pick(f)))
          : h('div', { class: 'empty' }, 'לא נמצא. אפשר לנסות שם אחר, באנגלית, או להקליד ידנית.')));
    } catch (err) {
      if (signal.aborted) return;
      lastOnline = '';
      onlineEl.replaceChildren(h('div', { class: 'card stack' },
        h('div', { class: 'empty' }, navigator.onLine ? 'המאגר לא ענה כרגע.' : 'אין חיבור לאינטרנט. המזונות שלי זמינים גם בלי.'),
        h('button', { class: 'btn ghost small', style: { alignSelf: 'flex-start' }, onClick: () => online(q) }, 'לנסות שוב')));
    }
  }

  input.addEventListener('input', () => update());
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); update(true); } });

  const canScan = 'BarcodeDetector' in window && navigator.mediaDevices?.getUserMedia;
  root.append(
    head('הוספת מזון', mealLabel(meal) + (date !== iso() ? ` · ${date.slice(8)}/${date.slice(5, 7)}` : ''), go, date),
    h('div', { class: 'search-row' },
      h('span', { class: 'search-ic' }, icon('search', 18)), input,
      canScan && h('button', { class: 'icon-btn', 'aria-label': 'סריקת ברקוד', onClick: () => scan((f) => pick(f)) }, icon('barcode', 22))),
    h('button', { class: 'btn ghost block', onClick: () => go(`food/manual?meal=${meal}&date=${date}`) }, '+ הקלדה ידנית'),
    localEl, onlineEl,
  );
  update();
  setTimeout(() => input.focus(), 50);
}

function foodRow(f, onClick) {
  const per = f.basis === 'portion' ? 'למנה' : 'ל-100 ג׳';
  return h('button', { class: 'food-row', onClick },
    h('span', { class: 'fr-name' }, f.name, f.brand && h('small', null, f.brand)),
    h('span', { class: 'fr-num' }, h('span', null, h('b', null, fmt.int(f.per.kcal)), ' קק"ל'), h('small', null, `${fmt.int(f.per.protein)} ח' · ${per}`)));
}

/* ---------- barcode ---------- */

async function scan(onFound) {
  const video = h('video', { class: 'scan-video', playsinline: true, muted: true, autoplay: true });
  const status = h('div', { class: 'muted', style: { textAlign: 'center', margin: '10px 0 4px' } }, 'מכוונים את המצלמה לברקוד');
  const close = openSheet('סריקת ברקוד', h('div', null, video, status));
  let stream;
  const stop = () => stream?.getTracks().forEach((t) => t.stop());
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = stream;
    await video.play();
    const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    while (video.isConnected) {
      const codes = await det.detect(video).catch(() => []);
      if (codes.length) {
        const code = codes[0].rawValue;
        stop();
        status.textContent = `ברקוד ${code}, מחפש…`;
        try {
          const f = await barcodeOff(code);
          close();
          if (f) onFound(f); else toast('המוצר לא נמצא במאגר. אפשר להקליד ידנית.');
        } catch { close(); toast('אין חיבור למאגר כרגע'); }
        return;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  } catch (err) {
    status.textContent = 'אין גישה למצלמה. אפשר להקליד את מספר הברקוד בחיפוש.';
  } finally {
    if (!video.isConnected) stop();
  }
}

/* ---------- amount sheet (add or edit) ---------- */

/** food: the food; entry: an existing foodLog item to edit. */
export function openAmountSheet({ food, meal, date, entry, onDone }) {
  const units = unitsOf(food);
  let unitIdx = entry ? Math.min(entry.unitIdx || 0, units.length - 1) : (food.lastUnit ?? (units.length > 1 ? 1 : 0));
  if (unitIdx >= units.length) unitIdx = 0;
  let qty = entry ? entry.qty : food.lastQty?.[unitIdx] ?? (units[unitIdx].g === 1 ? 100 : 1);
  let curMeal = entry?.meal || meal;

  const qtyInp = h('input', { class: 'inp qty', type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: qty, 'aria-label': 'כמות' });
  const result = h('div', { class: 'amount-result' });
  const unitChips = h('div', { class: 'chips' });
  const mealChips = h('div', { class: 'chips' });

  function drawUnits() {
    unitChips.replaceChildren(...units.map((u, i) => h('button', {
      class: `chip ${i === unitIdx ? 'on food' : ''}`,
      onClick: () => {
        // Keep the same amount of food when switching between grams and a unit.
        const g = units[unitIdx].g && qty ? qty * units[unitIdx].g : null;
        unitIdx = i;
        if (g && u.g) qty = Math.round((g / u.g) * 10) / 10;
        qtyInp.value = qty;
        drawUnits(); drawResult();
      },
    }, u.g && u.g !== 1 ? `${u.label} (${fmt.int(u.g)} ג׳)` : u.label)));
  }
  function drawMeals() {
    mealChips.replaceChildren(...MEALS.map((m) => h('button', {
      class: `chip ${m.id === curMeal ? 'on food' : ''}`, onClick: () => { curMeal = m.id; drawMeals(); },
    }, m.label)));
  }
  function drawResult() {
    const n = calc(food, qty || 0, unitIdx);
    result.replaceChildren(
      h('div', null, h('span', { class: 'big num', style: { color: 'var(--food)' } }, fmt.int(n.kcal)), ' קק"ל',
        n.grams != null && units[unitIdx].g !== 1 && h('span', { class: 'muted' }, ` · ${fmt.int(n.grams)} ג׳`)),
      h('div', { class: 'macro-mini' }, MACROS.map((m) => h('span', null, h('b', null, fmt.int(n[m.id])), ' ', m.label))));
  }
  qtyInp.addEventListener('input', () => { qty = parseFloat(qtyInp.value) || 0; drawResult(); });
  qtyInp.addEventListener('focus', () => qtyInp.select());

  async function save() {
    if (!(qty > 0)) { toast('צריך כמות'); return; }
    close();
    // Remember the last amount per unit, so next time it is one tap.
    food.lastUnit = unitIdx;
    food.lastQty = { ...(food.lastQty || {}), [unitIdx]: qty };
    if (entry) {
      const n = calc(food, qty, unitIdx);
      await rememberFood(food, { use: false });
      await db.put('foodLog', { ...entry, meal: curMeal, qty, unitIdx, unitLabel: units[unitIdx].label, ...n });
      toast('עודכן');
    } else {
      await logFood(food, { qty, unitIdx, meal: curMeal, date });
      toast(`נוסף ל${mealLabel(curMeal)}`);
    }
    onDone?.();
  }

  drawUnits(); drawMeals(); drawResult();
  const close = openSheet(food.name, h('div', { class: 'stack' },
    food.brand && h('div', { class: 'muted', style: { marginTop: '-8px' } }, food.brand),
    unitChips,
    h('div', { class: 'qty-row' }, qtyInp, result),
    h('div', { class: 'muted' }, 'ארוחה'), mealChips,
    h('div', { style: { display: 'flex', gap: '8px', marginTop: '6px' } },
      entry && h('button', {
        class: 'btn ghost', style: { color: 'var(--weight)' },
        onClick: async () => { close(); await db.del('foodLog', entry.id); toast('נמחק'); onDone?.(); },
      }, 'מחיקה'),
      h('button', { class: 'btn', style: { flex: 1, background: 'var(--food)' }, onClick: save }, entry ? 'שמירה' : 'הוספה')),
  ));
  setTimeout(() => qtyInp.focus(), 60);
}

/** Open the edit sheet for an eaten item (from the nutrition screen). */
export async function editEntry(entry) {
  let f = await db.get('foods', entry.foodId) || BASICS.find((b) => b.id === entry.foodId);
  if (!f) {
    // The food was removed from "my foods": edit by scaling the stored numbers.
    const per = {};
    for (const k of ['kcal', 'protein', 'carbs', 'fat']) per[k] = (entry[k] || 0) / (entry.qty || 1);
    f = { id: entry.foodId, name: entry.name, basis: 'portion', per };
    entry = { ...entry, unitIdx: 0 };
  }
  openAmountSheet({ food: f, entry, meal: entry.meal, date: entry.date });
}

/* ---------- manual entry ---------- */

function manual(root, { query, go }) {
  const { meal, date } = ctxOf(query);
  let basis = 'portion';
  const num = (label, id) => h('label', { class: 'mf' }, h('span', null, label),
    h('input', { class: 'field', id: 'mf-' + id, type: 'number', inputmode: 'decimal', min: '0', step: 'any', placeholder: '0' }));
  const name = h('input', { class: 'field', placeholder: 'למשל: שקשוקה של אמא', 'aria-label': 'שם' });
  const brand = h('input', { class: 'field', placeholder: 'מותג (לא חובה)', 'aria-label': 'מותג' });
  const unitLabel = h('input', { class: 'field', placeholder: 'למשל: חטיף', 'aria-label': 'שם יחידה' });
  const unitG = h('input', { class: 'field', type: 'number', inputmode: 'decimal', placeholder: 'גרם', 'aria-label': 'גרם ליחידה' });
  const unitRow = h('div', { class: 'stack', style: { display: 'none' } },
    h('div', { class: 'muted' }, 'יחידה (לא חובה): כמה גרם ביחידה אחת'),
    h('div', { style: { display: 'flex', gap: '8px' } }, unitLabel, unitG));
  const keep = h('input', { type: 'checkbox', checked: true, id: 'mf-keep' });
  const basisChips = h('div', { class: 'chips' });
  const perTitle = h('div', { class: 'muted' });

  function drawBasis() {
    basisChips.replaceChildren(...[['portion', 'למנה'], ['g', 'ל-100 גרם']].map(([id, l]) =>
      h('button', { class: `chip ${basis === id ? 'on food' : ''}`, onClick: () => { basis = id; drawBasis(); } }, l)));
    perTitle.textContent = basis === 'g' ? 'ערכים ל-100 גרם (מהתווית)' : 'ערכים למנה אחת';
    unitRow.style.display = basis === 'g' ? '' : 'none';
  }
  drawBasis();

  root.append(
    head('הקלדה ידנית', mealLabel(meal), go, date),
    h('div', { class: 'card stack' }, name, brand, h('div', { class: 'muted' }, 'הערכים הם'), basisChips),
    h('div', { class: 'card stack' }, perTitle,
      h('div', { class: 'mf-grid' }, num('קלוריות', 'kcal'), num('חלבון (ג׳)', 'protein'), num('פחמימה (ג׳)', 'carbs'), num('שומן (ג׳)', 'fat')),
      unitRow),
    h('label', { class: 'check-row', for: 'mf-keep' }, keep, 'לשמור ב"המזונות שלי"'),
    h('button', {
      class: 'btn block', style: { background: 'var(--food)' },
      onClick: async () => {
        const v = (id) => parseFloat(document.getElementById('mf-' + id).value) || 0;
        if (!name.value.trim()) { toast('צריך שם'); name.focus(); return; }
        const per = { kcal: v('kcal'), protein: v('protein'), carbs: v('carbs'), fat: v('fat') };
        if (!per.kcal && !per.protein) { toast('צריך לפחות קלוריות'); return; }
        const food = {
          id: 'my-' + db.newId(), source: 'manual', basis, name: name.value.trim(), brand: brand.value.trim(), per,
          units: basis === 'g' && parseFloat(unitG.value) > 0 ? [{ label: unitLabel.value.trim() || 'יחידה', g: parseFloat(unitG.value) }] : [],
        };
        if (keep.checked) await rememberFood(food, { use: false });
        else food.temp = true;
        openAmountSheet({
          food, meal, date,
          onDone: async () => { if (food.temp) await db.del('foods', food.id, { silent: true }); backTo(go, date); },
        });
      },
    }, 'המשך לכמות'),
  );
  setTimeout(() => name.focus(), 50);
}
