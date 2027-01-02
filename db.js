// Local IndexedDB storage engine for MyFiskal (supports 7-year receipt vault!)

import { getDefaultProfile } from './tax-data.js';

const DB_NAME = 'MyFiskalDB';
const DB_VERSION = 1;

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('profiles')) {
        db.createObjectStore('profiles', { keyPath: 'year' });
      }
      if (!db.objectStoreNames.contains('entries')) {
        const store = db.createObjectStore('entries', { keyPath: 'id' });
        store.createIndex('byYear', 'year', { unique: false });
        store.createIndex('byCategory', 'categoryId', { unique: false });
      }
      if (!db.objectStoreNames.contains('receipts')) {
        db.createObjectStore('receipts', { keyPath: 'entryId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getProfile(year) {
  const db = await openDB();
  const tx = db.transaction('profiles', 'readonly');
  const data = await reqPromise(tx.objectStore('profiles').get(Number(year)));
  return data ? { ...getDefaultProfile(year), ...data } : getDefaultProfile(year);
}

export async function saveProfile(profile) {
  const db = await openDB();
  const record = { ...profile, year: Number(profile.year), updatedAt: Date.now() };
  const tx = db.transaction('profiles', 'readwrite');
  tx.objectStore('profiles').put(record);
  await txDone(tx);
  return record;
}

export async function getAllProfiles() {
  const db = await openDB();
  const tx = db.transaction('profiles', 'readonly');
  return reqPromise(tx.objectStore('profiles').getAll());
}

export async function getAllEntries() {
  const db = await openDB();
  const tx = db.transaction('entries', 'readonly');
  const items = await reqPromise(tx.objectStore('entries').getAll());
  return items.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
}

export async function saveEntry(entry, receiptRecord = undefined) {
  const db = await openDB();
  const now = Date.now();
  const id = entry.id || `ent_${now}_${Math.random().toString(36).slice(2, 8)}`;
  const year = Number(entry.year);
  const fullEntry = {
    id,
    year,
    categoryId: entry.categoryId,
    amount: Number(entry.amount) || 0,
    date: entry.date || `${year}-01-01`,
    merchant: (entry.merchant || '').trim(),
    description: (entry.description || '').trim(),
    ocrText: entry.ocrText || '',
    hasReceipt: Boolean(entry.hasReceipt),
    retainUntilYear: year + 7,
    createdAt: entry.createdAt || now,
    updatedAt: now,
  };

  const stores = receiptRecord !== undefined ? ['entries', 'receipts'] : ['entries'];
  const tx = db.transaction(stores, 'readwrite');
  tx.objectStore('entries').put(fullEntry);
  if (receiptRecord === null) {
    tx.objectStore('receipts').delete(id);
  } else if (receiptRecord && receiptRecord.dataUrl) {
    tx.objectStore('receipts').put({
      entryId: id,
      dataUrl: receiptRecord.dataUrl,
      mimeType: receiptRecord.mimeType || 'image/jpeg',
      fileName: receiptRecord.fileName || 'receipt.jpg',
      sizeBytes: receiptRecord.sizeBytes || 0,
      retainUntilYear: year + 7,
      savedAt: now,
    });
  }
  await txDone(tx);
  return fullEntry;
}

export async function deleteEntry(id) {
  const db = await openDB();
  const tx = db.transaction(['entries', 'receipts'], 'readwrite');
  tx.objectStore('entries').delete(id);
  tx.objectStore('receipts').delete(id);
  await txDone(tx);
}

export async function getReceipt(entryId) {
  const db = await openDB();
  const tx = db.transaction('receipts', 'readonly');
  return reqPromise(tx.objectStore('receipts').get(entryId));
}

export async function getAllReceipts() {
  const db = await openDB();
  const tx = db.transaction('receipts', 'readonly');
  return reqPromise(tx.objectStore('receipts').getAll());
}

export async function getAllReceiptKeys() {
  const db = await openDB();
  const tx = db.transaction('receipts', 'readonly');
  return reqPromise(tx.objectStore('receipts').getAllKeys());
}

export async function putRawProfile(profile) {
  const db = await openDB();
  const tx = db.transaction('profiles', 'readwrite');
  tx.objectStore('profiles').put({ ...getDefaultProfile(profile.year), ...profile, year: Number(profile.year) });
  await txDone(tx);
}

export async function putRawEntry(entry) {
  const db = await openDB();
  const tx = db.transaction('entries', 'readwrite');
  tx.objectStore('entries').put({ ...entry, year: Number(entry.year) });
  await txDone(tx);
}

export async function putRawReceipt(receiptRecord) {
  const db = await openDB();
  const tx = db.transaction('receipts', 'readwrite');
  tx.objectStore('receipts').put(receiptRecord);
  await txDone(tx);
}

export async function exportBackup(includeImages = true) {
  const [profiles, entries, receipts] = await Promise.all([
    getAllProfiles(),
    getAllEntries(),
    includeImages ? getAllReceipts() : Promise.resolve([]),
  ]);
  return {
    app: 'MyFiskal',
    version: 1,
    exportedAt: new Date().toISOString(),
    profiles,
    entries,
    receipts,
  };
}

export async function importBackup(payload) {
  if (!payload || payload.app !== 'MyFiskal') {
    throw new Error('Invalid MyFiskal backup file.');
  }
  const db = await openDB();
  const tx = db.transaction(['profiles', 'entries', 'receipts'], 'readwrite');
  const pStore = tx.objectStore('profiles');
  const eStore = tx.objectStore('entries');
  const rStore = tx.objectStore('receipts');

  for (const p of payload.profiles || []) {
    pStore.put({ ...getDefaultProfile(p.year), ...p, year: Number(p.year) });
  }
  for (const e of payload.entries || []) {
    eStore.put({ ...e, year: Number(e.year) });
  }
  for (const r of payload.receipts || []) {
    rStore.put(r);
  }
  await txDone(tx);
  return {
    profiles: (payload.profiles || []).length,
    entries: (payload.entries || []).length,
    receipts: (payload.receipts || []).length,
  };
}

export async function clearAllData() {
  const db = await openDB();
  const tx = db.transaction(['profiles', 'entries', 'receipts'], 'readwrite');
  tx.objectStore('profiles').clear();
  tx.objectStore('entries').clear();
  tx.objectStore('receipts').clear();
  await txDone(tx);
}

export async function getStorageEstimate() {
  if (navigator.storage && navigator.storage.estimate) {
    const est = await navigator.storage.estimate();
    return {
      usageBytes: est.usage || 0,
      quotaBytes: est.quota || 0,
    };
  }
  return null;
}
