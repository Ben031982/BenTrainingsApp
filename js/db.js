// IndexedDB storage. Everything is loaded into memory at start; every change is written through.
const DB_NAME = 'trainingsapp';
const DB_VERSION = 1;
const RECORD_STORES = ['exercises', 'plans', 'sessions'];

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of RECORD_STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Speichern abgebrochen'));
  });
}

export async function loadAll() {
  const db = await open();
  const tx = db.transaction([...RECORD_STORES, 'meta'], 'readonly');
  const state = { exercises: {}, plans: {}, sessions: {}, meta: {} };
  const reads = RECORD_STORES.map((name) => new Promise((resolve, reject) => {
    const r = tx.objectStore(name).getAll();
    r.onsuccess = () => { for (const rec of r.result) state[name][rec.id] = rec; resolve(); };
    r.onerror = () => reject(r.error);
  }));
  reads.push(new Promise((resolve, reject) => {
    const store = tx.objectStore('meta');
    const keys = store.getAllKeys();
    const vals = store.getAll();
    vals.onsuccess = () => {
      keys.result.forEach((k, i) => { state.meta[k] = vals.result[i]; });
      resolve();
    };
    vals.onerror = () => reject(vals.error);
  }));
  await Promise.all(reads);
  return state;
}

/** Writes several records in one transaction: { exercises: [...], plans: [...], sessions: [...] }. */
export async function putRecords(groups) {
  const names = RECORD_STORES.filter((n) => groups[n]?.length);
  if (!names.length) return;
  const db = await open();
  const tx = db.transaction(names, 'readwrite');
  for (const n of names) for (const rec of groups[n]) tx.objectStore(n).put(rec);
  await done(tx);
}

export async function deleteRecord(store, id) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  await done(tx);
}

export async function setMeta(key, value) {
  const db = await open();
  const tx = db.transaction('meta', 'readwrite');
  if (value === undefined || value === null) tx.objectStore('meta').delete(key);
  else tx.objectStore('meta').put(value, key);
  await done(tx);
}

export async function clearAll() {
  const db = await open();
  const tx = db.transaction([...RECORD_STORES, 'meta'], 'readwrite');
  for (const n of [...RECORD_STORES, 'meta']) tx.objectStore(n).clear();
  await done(tx);
}
