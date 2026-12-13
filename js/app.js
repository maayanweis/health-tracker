// App shell: hash router, pill navigation, the "+" sheet and service worker.
import { h, icon, openSheet } from './ui.js';
import * as db from './db.js';
import home from './screens/home.js';
import calendar from './screens/calendar.js';
import nutrition from './screens/nutrition.js';
import goals from './screens/goals.js';
import settings from './screens/settings.js';
import soon from './screens/soon.js';
import workout from './screens/workout.js';
import exercise from './screens/exercise.js';
import run from './screens/run.js';
import runs from './screens/runs.js';
import food from './screens/food.js';
import weight from './screens/weight.js';
import profile from './screens/profile.js';
import weekPlan from './screens/week-plan.js';
import { seedTemplates } from './templates.js';
import { initSwipe, slideIn } from './swipe.js';

// nav: true = the pill bar is shown; tab = which pill is active.
const ROUTES = {
  home: { render: home, nav: true, tab: 'home' },
  calendar: { render: calendar, nav: true, tab: 'calendar' },
  nutrition: { render: nutrition, nav: true, tab: 'nutrition' },
  goals: { render: goals, nav: true, tab: 'goals' },
  settings: { render: settings, nav: true },
  // Filled in by later tasks; full-screen flows hide the bar to keep focus.
  // #/workout = choose a template (bar shown); #/workout/active = live session (bar hidden)
  workout: { render: workout, nav: (params) => !params[0] },
  exercise: { render: exercise, nav: false },
  run: { render: run, nav: false },
  runs: { render: runs, nav: false },
  food: { render: food, nav: false },
  weigh: { render: weight, nav: false },
  profile: { render: profile, nav: false },
  'week-plan': { render: weekPlan, nav: false },
};

const TABS = [
  { id: 'home', label: 'בית', icon: 'home' },
  { id: 'calendar', label: 'לוח שנה', icon: 'calendar' },
  { id: 'plus' },
  { id: 'nutrition', label: 'תזונה', icon: 'food' },
  { id: 'goals', label: 'מטרות', icon: 'target' },
];

// The main tabs in bar order (right to left on screen); swiping moves along this list.
const TAB_ORDER = TABS.map((t) => t.id).filter((id) => id !== 'plus');
const tabIndex = (name) => (ROUTES[name]?.tab === name ? TAB_ORDER.indexOf(name) : -1);

/** "#/run/import?x=1" -> { name: 'run', params: ['import'], query } */
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const [name, ...params] = path.split('/').filter(Boolean);
  return { name: ROUTES[name] ? name : 'home', params, query: new URLSearchParams(qs || '') };
}

export function go(path) { location.hash = '#/' + path; }

let renderSeq = 0;
let lastPath = null;
let shownTab = -1; // tab index of the screen on display (-1 = not a main tab)
async function render() {
  const seq = ++renderSeq;
  const { name, params, query } = parseHash();
  const route = ROUTES[name];
  const showNav = typeof route.nav === 'function' ? route.nav(params) : route.nav;
  document.body.classList.toggle('no-nav', !showNav);
  renderNav(route.tab);
  const view = document.getElementById('view');
  const frag = document.createDocumentFragment();
  try {
    await route.render(frag, { params, query, go });
  } catch (err) {
    console.error(err);
    frag.replaceChildren(h('div', { class: 'card' }, 'משהו השתבש בטעינת המסך. ', h('span', { class: 'muted' }, String(err.message || err))));
  }
  if (seq !== renderSeq) return; // a newer navigation already started
  view.replaceChildren(frag);
  // Tab to tab: slide the new screen in from the side it lives on.
  const idx = params.length ? -1 : tabIndex(name);
  const dir = idx >= 0 && shownTab >= 0 && idx !== shownTab ? Math.sign(idx - shownTab) : 0;
  shownTab = idx;
  slideIn(view, dir);
  // New screen -> start at the top; a redraw of the same screen keeps the scroll.
  const path = location.hash.split('?')[0];
  if (path !== lastPath) { window.scrollTo(0, 0); lastPath = path; }
}

function renderNav(active) {
  const nav = document.getElementById('nav');
  nav.replaceChildren(...TABS.map((t) => {
    if (t.id === 'plus') {
      return h('button', { class: 'nav-i plus', 'aria-label': 'הוספה', onClick: openAddSheet }, icon('plus', 26));
    }
    const on = t.id === active;
    return h('button', {
      class: `nav-i ${on ? 'active' : ''}`,
      'aria-label': t.label,
      'aria-current': on ? 'page' : null,
      onClick: () => go(t.id),
    }, icon(t.icon, on ? 20 : 22), h('span', { class: 'lbl' }, t.label));
  }));
}

function openAddSheet() {
  const item = (ic, title, sub, path, style) => h('button', {
    class: 'sheet-item',
    onClick: () => { close(); go(path); },
  }, h('span', { class: 'ic', style }, icon(ic, 22)), h('span', { class: 'txt' }, title, h('small', null, sub)));

  const close = openSheet('מה להוסיף?', h('div', null,
    item('dumbbell', 'אימון כוח', 'Push · Pull · Legs', 'workout', { color: 'var(--lime)' }),
    item('run', 'ריצה', 'מקטעים ידניים', 'run', { color: 'var(--run)' }),
    item('watch', 'ייבוא ריצה מהשעון', 'קובץ TCX מ-Garmin Connect', 'run/import', { color: 'var(--run)' }),
    item('food', 'ארוחה', 'חיפוש, ברקוד או הקלדה ידנית', 'food', { color: 'var(--food)' }),
    item('scale', 'שקילה', 'פעם בשבוע', 'weigh', { color: 'var(--weight)' }),
  ));
}

async function start() {
  await db.open();
  await seedTemplates();
  db.persist().catch(() => {}); // best effort; status is shown in settings
  window.addEventListener('hashchange', render);
  initSwipe(document.getElementById('view'), {
    canSwipe: () => shownTab >= 0,
    hasNeighbor: (dir) => TAB_ORDER[shownTab + dir] !== undefined,
    commit: (dir) => go(TAB_ORDER[shownTab + dir]),
  });
  // Open past midnight (or back after a while): redraw so "today" is today.
  let day = new Date().toDateString();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const now = new Date().toDateString();
    if (now !== day && !document.querySelector('.sheet')) { day = now; render(); }
  });
  db.onChange(() => { if (!document.querySelector('.sheet')) render(); });
  await render();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // A new version takes over -> reload once so it shows right away (not on the
    // very first install, and not in the middle of filling something in).
    let hadController = !!navigator.serviceWorker.controller;
    let reloadPending = false;
    const busy = () => document.querySelector('.sheet') || document.activeElement?.matches('input, textarea, select');
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) { hadController = true; return; }
      if (busy()) reloadPending = true; else location.reload();
    });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      // Phones keep the app open for days: look for a new version on every return.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        if (reloadPending) { location.reload(); return; }
        reg.update().catch(() => {});
      });
    }).catch((e) => console.warn('SW registration failed', e));
  }
}

start();
