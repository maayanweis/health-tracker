// IndexedDB storage. Everything the app knows lives here, on the phone.
// Each store is listed in STORES; dated stores get a "date" index ("YYYY-MM-DD").

const DB_NAME = 'health-tracker';
const DB_VERSION = 1;

export const STORES = {
  settings: { keyPath: 'key' },          // profile, targets, app flags
  templates: { keyPath: 'id' },          // strength workout templates
  workouts: { keyPath: 'id', dated: true },  // finished strength sessions
  runs: { keyPath: 'id', dated: true },      // runs with segments
  foods: { keyPath: 'id' },              // "my foods" library
  foodLog: { keyPath: 'id', dated: true },   // eaten items
  weights: { keyPath: 'id', dated: true },   // weigh-ins
  plans: { keyPath: 'id', dated: true },     // planned sessions on the calendar
  goals: { keyPath: 'id' },              // goal progress records
};

let dbPromise;

export function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, def] of Object.entries(STORES)) {
        if (db.objectStoreNames.contains(name)) continue;
        const store = db.createObjectStore(name, { keyPath: def.keyPath });
        if (def.dated) store.createIndex('date', 'date');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function done(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(name, mode = 'readonly') {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

export async function get(name, key) { return done((await store(name)).get(key)); }
export async function all(name) { return done((await store(name)).getAll()); }
export async function count(name) { return done((await store(name)).count()); }
export async function del(name, key, { silent = false } = {}) {
  await done((await store(name, 'readwrite')).delete(key));
  if (!silent) notifyChange();
}

/** Save a record. { silent: true } skips the redraw (used while typing in a workout). */
export async function put(name, value, { silent = false } = {}) {
  if (STORES[name].keyPath === 'id' && !value.id) value.id = newId();
  value.updatedAt = Date.now();
  await done((await store(name, 'readwrite')).put(value));
  if (!silent) notifyChange();
  return value;
}

/** Records of a dated store with from <= date <= to (both "YYYY-MM-DD"). */
export async function between(name, from, to) {
  const idx = (await store(name)).index('date');
  return done(idx.getAll(IDBKeyRange.bound(from, to)));
}

export async function getSetting(key, fallback = null) {
  const row = await get('settings', key);
  return row ? row.value : fallback;
}
export async function setSetting(key, value, opts) {
  return put('settings', { key, value }, opts);
}

export function newId() {
  return (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
}

/** Whole database as one plain object (for backup). */
export async function exportAll() {
  const data = {};
  for (const name of Object.keys(STORES)) data[name] = await all(name);
  return { app: 'health-tracker', version: DB_VERSION, exportedAt: new Date().toISOString(), data };
}

/** Replace everything with a backup made by exportAll(). */
export async function importAll(backup) {
  if (backup?.app !== 'health-tracker' || !backup.data) throw new Error('הקובץ אינו גיבוי של מעקב בריאות');
  const db = await open();
  const names = Object.keys(STORES);
  await new Promise((resolve, reject) => {
    const tx = db.transaction(names, 'readwrite');
    for (const name of names) {
      const s = tx.objectStore(name);
      s.clear();
      for (const row of backup.data[name] || []) s.put(row);
    }
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  notifyChange();
}

/** Ask the browser not to evict our data when the phone runs low on space. */
export async function persist() {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export async function isPersisted() {
  return navigator.storage?.persisted ? navigator.storage.persisted() : false;
}

// Screens re-render when data changes; the backup module listens here too.
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function notifyChange() { for (const fn of listeners) fn(); }
