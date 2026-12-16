// IndexedDB local: análise das faixas e, se você quiser, o próprio arquivo de áudio.
// Nada disso sai do computador: não existe servidor neste app.
const DB_NAME = 'flx2-trainer';
const VERSION = 2; // 2: pasta de músicas (guarda o acesso à pasta)
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('Este navegador não tem IndexedDB.'));
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const st = t.objectStore(store);
    let result;
    const req = fn(st);
    if (req) req.onsuccess = () => (result = req.result);
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const db = {
  listTracks: () => tx('tracks', 'readonly', (s) => s.getAll()),
  getTrack: (id) => tx('tracks', 'readonly', (s) => s.get(id)),
  putTrack: (t) => tx('tracks', 'readwrite', (s) => s.put(t)),
  deleteTrack: async (id) => {
    await tx('tracks', 'readwrite', (s) => s.delete(id));
    await tx('files', 'readwrite', (s) => s.delete(id));
  },
  getFile: (id) => tx('files', 'readonly', (s) => s.get(id)),
  putFile: (id, blob) => tx('files', 'readwrite', (s) => s.put({ id, blob })),
  getHandle: (id) => tx('handles', 'readonly', (s) => s.get(id)),
  putHandle: (id, handle, extra = {}) => tx('handles', 'readwrite', (s) => s.put({ id, handle, ...extra })),
  deleteHandle: (id) => tx('handles', 'readwrite', (s) => s.delete(id)),
  /** Grava várias faixas de uma vez (uma transação só). */
  putTracks: async (list) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction('tracks', 'readwrite');
      const st = t.objectStore('tracks');
      for (const x of list) st.put(x);
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  },
  deleteTracks: async (ids) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction('tracks', 'readwrite');
      const st = t.objectStore('tracks');
      for (const id of ids) st.delete(id);
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  },
};
