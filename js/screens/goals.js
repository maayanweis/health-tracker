// Goals: the five goals with stages / progress. Live numbers arrive with tasks 3, 4 and 6.
import { h, icon, bar } from '../ui.js';
import { GOALS } from '../goals.js';

export default async function goals(root) {
  root.append(h('div', { class: 'page-head' }, h('h1', null, 'מטרות')));

  for (const g of GOALS) {
    const card = h('div', { class: 'card stack' },
      h('div', { class: 'card-head' },
        h('span', { class: g.ltr ? 'ltr' : '', style: { fontSize: '16px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '6px' } },
          g.kind === 'run' ? icon('run', 16) : null, g.title),
        h('span', { class: 'muted' }, g.start ? [h('span', { class: 'ltr' }, g.stages[g.start.stage]), ` · שיא ${g.start.reps}`] : 'עוד אין נתונים')));

    if (g.stages) {
      const current = g.start ? g.start.stage : -1;
      card.append(h('div', { style: { display: 'flex', gap: '4px' }, dir: g.ltr ? 'ltr' : null },
        g.stages.map((s, i) => h('div', {
          style: {
            flex: 1, height: '28px', borderRadius: '8px', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            whiteSpace: 'nowrap', overflow: 'hidden',
            background: i < current ? 'var(--lime)' : i === current ? 'transparent' : 'var(--card-2)',
            color: i < current ? 'var(--bg)' : i === current ? 'var(--lime)' : 'var(--faint)',
            border: i === current ? '1.5px solid var(--lime)' : '0',
          },
        }, s))));
    } else {
      card.append(bar(0, g.kind === 'run' ? 'run' : g.kind, false));
    }
    root.append(card);
  }
}
