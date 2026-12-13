// Placeholder for flows that later tasks build.
import { h, icon } from '../ui.js';

export default function soon(title, task) {
  return (root, { go }) => {
    root.append(
      h('div', { class: 'page-head' },
        h('button', { class: 'icon-btn', 'aria-label': 'חזרה', onClick: () => history.length > 1 ? history.back() : go('home') }, icon('chevR', 20)),
        h('h1', { style: { flex: 1 } }, title)),
      h('div', { class: 'card stack' },
        h('div', null, 'המסך הזה ייבנה ב', task, '.'),
        h('span', { class: 'soon' }, 'בבנייה')),
    );
  };
}
