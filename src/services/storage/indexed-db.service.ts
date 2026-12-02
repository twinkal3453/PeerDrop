import type { HistoryRecord, Settings } from '../../types';
const DB_NAME = 'peerdrop';
let database: Promise<IDBDatabase> | undefined;
function openDB(): Promise<IDBDatabase> {
  if (!globalThis.indexedDB)
    return Promise.reject(new Error('Local storage is unavailable in this browser.'));
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('history', { keyPath: 'id' });
      request.result.createObjectStore('preferences');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      database = undefined;
      reject(new Error('Could not open local storage.'));
    };
  });
  return database;
}
async function execute<T>(
  store: string,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = action(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = transaction.onerror = () =>
      reject(new Error('Local storage operation failed. Check available storage.'));
  });
}
export const storage = {
  history: () => execute<HistoryRecord[]>('history', 'readonly', (s) => s.getAll()),
  saveHistory: (record: HistoryRecord) => execute('history', 'readwrite', (s) => s.put(record)),
  clearHistory: () => execute('history', 'readwrite', (s) => s.clear()),
  settings: () =>
    execute<Settings | undefined>('preferences', 'readonly', (s) => s.get('settings')),
  saveSettings: (settings: Settings) =>
    execute('preferences', 'readwrite', (s) => s.put(settings, 'settings')),
  async clearAll() {
    await this.clearHistory();
    await execute('preferences', 'readwrite', (s) => s.clear());
  },
};
