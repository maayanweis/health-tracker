// Service worker: keeps the app working with no connection.
// Bump VERSION whenever any file below changes so phones pick up the new copy.
const VERSION = 'v0.11.1';
const CACHE = `health-tracker-${VERSION}`;

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'fonts/rubik-hebrew.woff2',
  'fonts/rubik-latin.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/icon-180.png',
  'js/app.js',
  'js/ui.js',
  'js/db.js',
  'js/dates.js',
  'js/goals.js',
  'js/templates.js',
  'js/strength.js',
  'js/chart.js',
  'js/run.js',
  'js/food.js',
  'js/energy.js',
  'js/plans.js',
  'js/backup.js',
  'js/swipe.js',
  'js/goal-progress.js',
  'js/screens/week-plan.js',
  'js/screens/weight.js',
  'js/screens/profile.js',
  'js/screens/food.js',
  'js/screens/run.js',
  'js/screens/runs.js',
  'js/screens/workout.js',
  'js/screens/exercise.js',
  'js/screens/home.js',
  'js/screens/calendar.js',
  'js/screens/nutrition.js',
  'js/screens/goals.js',
  'js/screens/settings.js',
  'js/screens/soon.js',
];

// cache: 'reload' skips the browser's HTTP cache, so a new version never stores old files.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('health-tracker-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// App files: cache first. Anything else (food search, Google Drive): network only.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)),
  );
});
