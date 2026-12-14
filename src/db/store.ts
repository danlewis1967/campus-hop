/** Tiny IndexedDB wrapper. It only ever sees the sealed (encrypted) record. */
import type { Sealed } from '../crypto/vault';

function db(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open('campus-hop', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('vault');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((ok, no) => {
    const tx = d.transaction('vault', mode);
    const req = fn(tx.objectStore('vault'));
    tx.oncomplete = () => { d.close(); ok(req.result); };
    tx.onerror = tx.onabort = () => { d.close(); no(tx.error); };
  });
}

export const loadSealed = () => run<Sealed | undefined>('readonly', (s) => s.get('state'));
export const saveSealed = (v: Sealed) => run('readwrite', (s) => s.put(v, 'state'));
export const wipe = () => run('readwrite', (s) => s.clear());
