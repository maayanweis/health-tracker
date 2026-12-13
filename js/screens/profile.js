// Profile: what the calorie target is computed from.
import { h, icon, toast } from '../ui.js';
import * as db from '../db.js';
import { iso } from '../dates.js';
import { ACTIVITY, RATES, GOAL_KG, weighIns, refreshTargets, computeTargets, ageOf } from '../energy.js';

export default async function profile(root, { go, query }) {
  const saved = await db.getSetting('profile');
  const weights = await weighIns();
  const p = { sex: 'm', activity: 'high', rate: 0.25, goalKg: GOAL_KG, ...saved };
  const back = query.get('back') || (weights.length ? 'weigh' : 'home');

  const numField = (label, attrs) => {
    const inp = h('input', { class: 'field', type: 'number', inputmode: 'decimal', ...attrs });
    return [inp, h('label', { class: 'mf' }, h('span', null, label), inp)];
  };
  const [ageInp, ageF] = numField('גיל', { min: '14', max: '90', value: saved ? ageOf(saved) : null, placeholder: 'שנים' });
  const [hInp, hF] = numField('גובה (ס"מ)', { min: '120', max: '230', value: p.heightCm, placeholder: 'ס"מ' });
  const [kgInp, kgF] = numField('משקל היום (ק"ג)', { min: '30', max: '250', step: '0.1', placeholder: 'ק"ג' });
  const [goalInp, goalF] = numField('משקל יעד (ק"ג)', { min: '30', max: '250', step: '0.5', value: p.goalKg });

  const chipsOf = (items, key, valOf, labelOf) => {
    const box = h('div', { class: 'chips' });
    const draw = () => box.replaceChildren(...items.map((it) => h('button', {
      class: `chip ${p[key] === valOf(it) ? 'on food' : ''}`, onClick: () => { p[key] = valOf(it); draw(); preview(); },
    }, labelOf(it))));
    draw();
    return box;
  };
  const optList = (items, key, valOf) => {
    const box = h('div', { class: 'stack', style: { gap: '6px' } });
    const draw = () => box.replaceChildren(...items.map((it) => h('button', {
      class: `opt ${p[key] === valOf(it) ? 'on' : ''}`, 'aria-pressed': String(p[key] === valOf(it)),
      onClick: () => { p[key] = valOf(it); draw(); preview(); },
    }, h('b', null, it.label), h('small', null, it.sub))));
    draw();
    return box;
  };

  const previewEl = h('div', { class: 'muted' });
  function read() {
    const age = parseInt(ageInp.value, 10), heightCm = parseFloat(hInp.value), goalKg = parseFloat(goalInp.value) || GOAL_KG;
    return { ...p, age, birthYear: age ? new Date().getFullYear() - age : undefined, heightCm, goalKg };
  }
  function preview() {
    const r = read();
    const kg = parseFloat(kgInp.value) || weights.at(-1)?.kg;
    if (!(r.age > 0 && r.heightCm > 0 && kg)) { previewEl.textContent = 'אחרי מילוי הגיל, הגובה והמשקל יופיע כאן היעד.'; return; }
    const t = computeTargets(r, kg, 0);
    previewEl.replaceChildren('יעד משוער: ', h('b', { style: { color: 'var(--food)' } }, `${t.kcal.toLocaleString('he-IL')} קק"ל`), ` · ${t.protein} ג׳ חלבון`);
  }
  for (const inp of [ageInp, hInp, kgInp, goalInp]) inp.addEventListener('input', preview);

  root.append(
    h('div', { class: 'page-head' },
      h('button', { class: 'icon-btn', 'aria-label': 'חזרה', onClick: () => go(back) }, icon('chevR', 20)),
      h('h1', { style: { flex: 1 } }, 'פרופיל')),
    h('div', { class: 'card stack' },
      chipsOf([{ v: 'm', l: 'גבר' }, { v: 'f', l: 'אישה' }], 'sex', (x) => x.v, (x) => x.l),
      h('div', { class: 'mf-grid' }, ageF, hF, weights.length ? null : kgF, goalF)),
    h('div', { class: 'card stack' }, h('div', { style: { fontWeight: 500 } }, 'רמת פעילות'), optList(ACTIVITY, 'activity', (a) => a.id)),
    h('div', { class: 'card stack' }, h('div', { style: { fontWeight: 500 } }, 'קצב עלייה במסה'), optList(RATES, 'rate', (r) => r.kg)),
    h('div', { class: 'card' }, previewEl),
    h('button', {
      class: 'btn block', style: { background: 'var(--food)' },
      onClick: async () => {
        const r = read();
        if (!(r.age >= 14 && r.age <= 90)) { toast('צריך גיל'); ageInp.focus(); return; }
        if (!(r.heightCm >= 120 && r.heightCm <= 230)) { toast('צריך גובה בס"מ'); hInp.focus(); return; }
        const kg = parseFloat(kgInp.value);
        if (!weights.length && !(kg >= 30 && kg <= 250)) { toast('צריך משקל נוכחי'); kgInp.focus(); return; }
        delete r.age;
        if (!weights.length) await db.put('weights', { id: 'w-' + iso(), date: iso(), kg: Math.round(kg * 10) / 10 }, { silent: true });
        // A new plan restarts the 2-week observation window for the automatic adjustment.
        if (saved && (saved.rate !== r.rate || saved.activity !== r.activity)) {
          const a = await db.getSetting('adapt', { adjust: 0, log: [] });
          await db.setSetting('adapt', { ...a, since: (await weighIns()).at(-1)?.date || iso() }, { silent: true });
        }
        await db.setSetting('profile', r, { silent: true });
        const { targets } = await refreshTargets({ allowAdapt: false });
        db.notifyChange();
        toast(`היעד היומי: ${targets.kcal.toLocaleString('he-IL')} קק"ל`);
        go(back);
      },
    }, 'שמירה'),
  );
  preview();
}
