// Goals: stage, live numbers from workouts/runs/weigh-ins, manual tests, and a progress chart.
import { h, icon, bar, toast, openSheet } from '../ui.js';
import { GOALS } from '../goals.js';
import { lineChart } from '../chart.js';
import { iso, longLabel } from '../dates.js';
import { computeGoals, setStage, addTest, deleteTest, TEST_KINDS } from '../goal-progress.js';

const LINKS = { weight: ['weigh', 'לשקילה'], fiveK: ['runs', 'כל הריצות'] };

export default async function goals(root, { go }) {
  const data = await computeGoals();
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'מטרות')));

  for (const g of GOALS) {
    const d = data[g.id];
    const card = h('div', { class: 'card stack', id: 'goal-' + g.id });
    card.append(h('div', { class: 'card-head' },
      h('span', { class: g.ltr ? 'ltr' : '', style: { fontSize: '16px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '6px' } },
        g.kind === 'run' ? icon('run', 16) : null, g.title),
      h('span', { class: 'muted', dir: g.ltr ? 'ltr' : null }, d.headline || 'עוד אין נתונים')));

    if (g.stages) {
      const cur = d.stage;
      card.append(h('div', { class: 'stages', dir: g.ltr ? 'ltr' : null },
        g.stages.map((s, i) => h('button', {
          class: `stage ${i < cur ? 'done' : i === cur ? 'cur' : ''}`,
          'aria-label': `${s}${i === cur ? ' (השלב הנוכחי)' : ''}`,
          onClick: () => stageSheet(g, i, cur),
        }, s))),
        h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '-4px' } }, 'לחיצה על שלב מסמנת אותו כשלב הנוכחי.'));
    }
    if (!g.stages || g.id === 'dunk') card.append(bar(d.frac, g.kind === 'run' ? 'run' : g.kind === 'weight' ? 'weight' : '', false));

    if (d.rows.length) {
      card.append(h('div', null, d.rows.map(([k, v]) => h('div', { class: 'list-row' },
        h('span', { class: /^[A-Za-z]/.test(k) ? 'ltr' : null }, k), h('span', { class: 'num' }, h('bdi', null, v))))));
    }
    if (d.chart) {
      const { points, ...opts } = d.chart;
      card.append(h('div', { class: 'muted', style: { fontSize: '12px' } }, opts.label), lineChart(points, opts));
    }
    const actions = [];
    if (TEST_KINDS[g.id]) actions.push(h('button', { class: 'btn ghost small', onClick: () => testSheet(g) }, `+ ${TEST_KINDS[g.id].label}`));
    if (LINKS[g.id]) actions.push(h('button', { class: 'btn ghost small', onClick: () => go(LINKS[g.id][0]) }, LINKS[g.id][1]));
    if (actions.length) card.append(h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, actions));

    if (d.tests?.length) {
      const k = TEST_KINDS[g.id];
      card.append(h('div', null,
        h('div', { class: 'muted', style: { fontSize: '12px' } }, 'בדיקות אחרונות'),
        d.tests.slice(-3).reverse().map((t) => h('button', { class: 'list-row entry', onClick: () => deleteSheet(g, t) },
          h('span', null, longLabel(t.date), t.stage != null && g.stages?.[t.stage] ? h('span', { class: 'muted' }, ' · ', h('bdi', null, g.stages[t.stage])) : ''),
          h('span', { class: 'num' }, `${t.value} ${k.unit}`)))));
    }
    if (g.id === 'fiveK' && d.empty) card.append(h('div', { class: 'empty' }, 'ייחשב לבד מכל ריצה רציפה של 4.9 עד 5.4 ק"מ, בלי מקטעי מנוחה.'));
    root.append(card);
  }
}

function stageSheet(g, i, cur) {
  if (i === cur) return;
  const close = openSheet(g.title, h('div', { class: 'stack' },
    h('div', null, 'לסמן את ', h('b', { dir: 'ltr' }, g.stages[i]), ' כשלב הנוכחי?'),
    g.id === 'frontLever' ? h('div', { class: 'muted' }, 'שיא ההחזקה נספר מחדש לכל שלב.') : null,
    h('button', { class: 'btn block', onClick: async () => { close(); await setStage(g.id, i); toast(i > cur ? 'עלית שלב!' : 'עודכן'); } }, 'כן, לסמן')));
}

function testSheet(g) {
  const k = TEST_KINDS[g.id];
  const inp = h('input', { class: 'inp', type: 'number', inputmode: 'decimal', min: '0', step: 'any', 'aria-label': k.label, placeholder: k.unit, style: { height: '56px', fontSize: '22px' } });
  const date = h('input', { class: 'field', type: 'date', value: iso(), max: iso(), 'aria-label': 'תאריך', style: { background: 'var(--bg)' } });
  const close = openSheet(k.label, h('div', { class: 'stack' },
    h('div', { class: 'muted' }, k.hint),
    h('div', { style: { display: 'flex', gap: '8px' } }, inp, date),
    h('button', {
      class: 'btn block', onClick: async () => {
        const v = parseFloat(inp.value);
        if (!(v > 0)) { toast('צריך מספר'); return; }
        close(); await addTest(g.id, v, date.value || iso()); toast('נשמר');
      },
    }, 'שמירה')));
  setTimeout(() => inp.focus(), 60);
}

function deleteSheet(g, t) {
  const k = TEST_KINDS[g.id];
  const close = openSheet(`${t.value} ${k.unit} · ${longLabel(t.date)}`, h('button', {
    class: 'btn block', style: { background: 'var(--weight)' },
    onClick: async () => { close(); await deleteTest(g.id, t.id); toast('נמחק'); },
  }, 'מחיקת הבדיקה'));
}
