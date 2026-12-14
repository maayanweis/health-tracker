// Food model: nutrition math, the built-in basics list, "my foods" and Open Food Facts.
//
// A food stores values per 100 g (basis 'g') or per one portion (basis 'portion'),
// plus optional household units, e.g. { label: 'ביצה', g: 55 }.
// A log entry keeps its own copy of the numbers, so editing a food never rewrites history.
import * as db from './db.js';
import { DAY_START_HOUR } from './dates.js';

export const MEALS = [
  { id: 'breakfast', label: 'בוקר' },
  { id: 'lunch', label: 'צהריים' },
  { id: 'dinner', label: 'ערב' },
  { id: 'snack', label: 'ביניים' },
];
export const mealLabel = (id) => MEALS.find((m) => m.id === id)?.label || '';

/** Meal that fits the clock: before 11 breakfast, before 16 lunch, before 22 dinner, late night snack. */
export function mealNow(d = new Date()) {
  const hr = d.getHours();
  return hr < DAY_START_HOUR ? 'snack' : hr < 11 ? 'breakfast' : hr < 16 ? 'lunch' : hr < 22 ? 'dinner' : 'snack';
}

export const MACROS = [
  { id: 'protein', label: 'חלבון', short: "ח'" },
  { id: 'carbs', label: 'פחמימה', short: "פ'" },
  { id: 'fat', label: 'שומן', short: "ש'" },
];

// Approximate values per 100 g (cooked where it says so). Units are typical sizes.
const B = (id, name, kcal, protein, carbs, fat, units = []) =>
  ({ id: 'basic-' + id, name, basis: 'g', per: { kcal, protein, carbs, fat }, units, source: 'basic' });
export const BASICS = [
  B('egg', 'ביצה', 143, 12.6, 0.7, 9.5, [{ label: 'ביצה', g: 55 }]),
  B('chicken-cooked', 'חזה עוף מבושל', 165, 31, 0, 3.6),
  B('chicken-raw', 'חזה עוף נא', 120, 22.5, 0, 2.6),
  B('beef-15', 'בקר טחון 15% מבושל', 250, 26, 0, 15),
  B('salmon', 'סלמון', 208, 20, 0, 13),
  B('tuna', 'טונה במים מסוננת', 116, 25.5, 0, 0.8, [{ label: 'קופסה', g: 112 }]),
  B('tofu', 'טופו', 76, 8, 1.9, 4.8),
  B('whey', 'אבקת חלבון', 400, 80, 8, 6, [{ label: 'סקופ', g: 30 }]),
  B('rice', 'אורז לבן מבושל', 130, 2.7, 28, 0.3, [{ label: 'כוס', g: 160 }]),
  B('pasta', 'פסטה מבושלת', 158, 5.8, 31, 0.9, [{ label: 'כוס', g: 140 }]),
  B('oats', 'שיבולת שועל', 389, 16.9, 66, 6.9, [{ label: 'חצי כוס', g: 40 }]),
  B('bread', 'לחם מלא', 247, 13, 41, 3.4, [{ label: 'פרוסה', g: 30 }]),
  B('pita', 'פיתה', 275, 9, 55.7, 1.2, [{ label: 'פיתה', g: 90 }]),
  B('potato', 'תפוח אדמה אפוי', 93, 2.5, 21, 0.1),
  B('sweet-potato', 'בטטה אפויה', 90, 2, 20.7, 0.2),
  B('lentils', 'עדשים מבושלות', 116, 9, 20, 0.4, [{ label: 'כוס', g: 200 }]),
  B('chickpeas', 'גרגירי חומוס מבושלים', 164, 8.9, 27.4, 2.6),
  B('hummus', 'חומוס (ממרח)', 166, 7.9, 14.3, 9.6, [{ label: 'כף', g: 30 }]),
  B('cottage', "קוטג' 5%", 98, 11, 1.5, 5, [{ label: 'גביע', g: 250 }, { label: 'כף', g: 25 }]),
  B('white-cheese', 'גבינה לבנה 5%', 97, 9, 4, 5, [{ label: 'כף', g: 20 }]),
  B('yellow-cheese', 'גבינה צהובה 28%', 350, 25, 1, 28, [{ label: 'פרוסה', g: 20 }]),
  B('greek-yogurt', 'יוגורט יווני 2%', 73, 10, 3.6, 2, [{ label: 'גביע', g: 150 }]),
  B('milk', 'חלב 3%', 60, 3.3, 4.7, 3, [{ label: 'כוס', g: 240 }]),
  B('tahini', 'טחינה גולמית', 595, 17, 21, 54, [{ label: 'כף', g: 15 }]),
  B('peanut-butter', 'חמאת בוטנים', 588, 25, 20, 50, [{ label: 'כף', g: 16 }]),
  B('olive-oil', 'שמן זית', 884, 0, 0, 100, [{ label: 'כף', g: 13 }]),
  B('almonds', 'שקדים', 579, 21, 21.6, 49.9, [{ label: 'חופן', g: 30 }]),
  B('walnuts', 'אגוזי מלך', 654, 15, 14, 65, [{ label: 'חופן', g: 30 }]),
  B('avocado', 'אבוקדו', 160, 2, 8.5, 14.7, [{ label: 'חצי', g: 70 }]),
  B('banana', 'בננה', 89, 1.1, 22.8, 0.3, [{ label: 'בננה', g: 120 }]),
  B('apple', 'תפוח', 52, 0.3, 13.8, 0.2, [{ label: 'תפוח', g: 180 }]),
  B('dates', "תמר מג'הול", 277, 1.8, 75, 0.2, [{ label: 'תמר', g: 24 }]),
  B('honey', 'דבש', 304, 0.3, 82, 0, [{ label: 'כף', g: 21 }]),
  B('cucumber', 'מלפפון', 15, 0.7, 3.6, 0.1, [{ label: 'מלפפון', g: 120 }]),
  B('tomato', 'עגבנייה', 18, 0.9, 3.9, 0.2, [{ label: 'עגבנייה', g: 120 }]),
  B('cornflakes', 'קורנפלקס', 357, 7.5, 84, 0.4, [{ label: 'כוס', g: 30 }]),
];

/** Units offered in the amount sheet: grams first unless the food is per portion. */
export function unitsOf(food) {
  if (food.basis === 'portion') return [{ label: 'מנה', g: null }];
  return [{ label: 'גרם', g: 1 }, ...(food.units || [])];
}

/** Numbers for qty of unit (index into unitsOf). */
export function calc(food, qty, unitIdx = 0) {
  const u = unitsOf(food)[unitIdx] || unitsOf(food)[0];
  const factor = food.basis === 'portion' ? qty : (qty * u.g) / 100;
  const grams = food.basis === 'portion' ? null : qty * u.g;
  const out = { grams };
  for (const k of ['kcal', 'protein', 'carbs', 'fat']) out[k] = (food.per[k] || 0) * factor;
  return out;
}

/** Text for an amount: "150 גרם", "2 ביצה", "1 מנה". */
export function amountText(qty, unitLabel) {
  const q = Math.round(qty * 100) / 100;
  return `${q} ${unitLabel}`;
}

export function sumItems(items) {
  const s = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const it of items) for (const k in s) s[k] += it[k] || 0;
  return s;
}

/* ---------- "my foods": everything ever logged or typed in, most used first ---------- */

export async function myFoods() {
  const list = await db.all('foods');
  return list.sort((a, b) => (b.lastUsed || '').localeCompare(a.lastUsed || '') || (b.uses || 0) - (a.uses || 0));
}

/** Save a food to "my foods" and count a use. */
export async function rememberFood(food, { use = true } = {}) {
  const old = await db.get('foods', food.id);
  const rec = { ...old, ...food, uses: (old?.uses || 0) + (use ? 1 : 0), lastUsed: use ? new Date().toISOString() : old?.lastUsed };
  await db.put('foods', rec, { silent: true });
  return rec;
}

/** Add an eaten item to the day. */
export async function logFood(food, { qty, unitIdx, meal, date }) {
  const u = unitsOf(food)[unitIdx] || unitsOf(food)[0];
  const n = calc(food, qty, unitIdx);
  await rememberFood(food);
  return db.put('foodLog', {
    date, meal, time: new Date().toTimeString().slice(0, 5),
    foodId: food.id, name: food.name, brand: food.brand || '',
    qty, unitLabel: u.label, unitIdx, ...n,
  });
}

/** Case- and niqqud-insensitive contains match on name/brand. */
export function matches(food, q) {
  const norm = (s) => (s || '').toLowerCase().replace(/[֑-ׇ'"׳״]/g, '');
  const words = norm(q).split(/\s+/).filter(Boolean);
  const hay = norm(food.name + ' ' + (food.brand || ''));
  return words.every((w) => hay.includes(w));
}

/* ---------- Open Food Facts ---------- */

const OFF_FIELDS = 'code,product_name,product_name_he,brands,nutriments,serving_quantity,serving_size';

/** OFF product -> our food, or null when it has no usable nutrition. */
export function fromOff(p) {
  const n = p.nutriments || {};
  const num = (v) => (v == null || v === '' || isNaN(+v) ? null : +v);
  let kcal = num(n['energy-kcal_100g']);
  if (kcal == null && num(n.energy_100g) != null) kcal = num(n.energy_100g) / 4.184; // kJ -> kcal
  const protein = num(n.proteins_100g), carbs = num(n.carbohydrates_100g), fat = num(n.fat_100g);
  if (kcal == null && protein == null) return null;
  const name = (p.product_name_he || p.product_name || '').trim();
  if (!name) return null;
  const sq = num(p.serving_quantity);
  return {
    id: 'off-' + p.code, code: p.code, source: 'off', basis: 'g', name,
    brand: (p.brands || '').split(',')[0].trim(),
    per: { kcal: kcal || 0, protein: protein || 0, carbs: carbs || 0, fat: fat || 0 },
    units: sq > 0 ? [{ label: 'מנה', g: sq }] : [],
  };
}

async function getJson(url, signal) {
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

/** Text search. Tries the classic API, then the newer search service. */
export async function searchOff(q, signal) {
  const enc = encodeURIComponent(q);
  let products;
  try {
    const j = await getJson(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${enc}&search_simple=1&action=process&json=1&page_size=24&fields=${OFF_FIELDS}`, signal);
    products = j.products || [];
  } catch (err) {
    if (signal?.aborted) throw err;
    const j = await getJson(`https://search.openfoodfacts.org/search?q=${enc}&page_size=24&fields=${OFF_FIELDS}`, signal);
    products = j.hits || [];
  }
  const seen = new Set();
  return products.map(fromOff).filter((f) => f && !seen.has(f.id) && seen.add(f.id));
}

/** Product by barcode, or null when it is not in the database. */
export async function barcodeOff(code, signal) {
  const j = await getJson(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=${OFF_FIELDS}`, signal);
  if (j.status !== 1 && !j.product) return null;
  return fromOff({ ...j.product, code });
}

export const isBarcode = (q) => /^\d{8,14}$/.test(q.trim());
