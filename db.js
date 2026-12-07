/**
 * TheLedgerDB — IndexedDB Persistence Layer
 * Stores: transactions, people, payments, categories, settings
 */

export const DB_NAME = 'TheLedgerDB';
export const DB_VERSION = 1;
export const BACKUP_VERSION = 1;

export const DEFAULT_CATEGORIES = [
  { id: 'cat_food', name: 'Food', color: '#EA580C' },
  { id: 'cat_transport', name: 'Transport', color: '#2563EB' },
  { id: 'cat_shopping', name: 'Shopping', color: '#7C3AED' },
  { id: 'cat_bills', name: 'Bills', color: '#0D9488' },
  { id: 'cat_health', name: 'Health', color: '#DC2626' },
  { id: 'cat_other', name: 'Other', color: '#64748B' }
];

export const DEFAULT_SETTINGS = {
  currencySymbol: '₹',
  initialized: true
};

let dbPromise = null;

export function generateId(prefix) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

function txToPromise(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export function openDatabase() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains('transactions')) {
        const txStore = db.createObjectStore('transactions', { keyPath: 'id' });
        txStore.createIndex('type', 'type', { unique: false });
        txStore.createIndex('date', 'date', { unique: false });
        txStore.createIndex('dueDate', 'dueDate', { unique: false });
        txStore.createIndex('personId', 'personId', { unique: false });
        txStore.createIndex('categoryId', 'categoryId', { unique: false });
        txStore.createIndex('createdAt', 'createdAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('people')) {
        const peopleStore = db.createObjectStore('people', { keyPath: 'id' });
        peopleStore.createIndex('name', 'name', { unique: false });
        peopleStore.createIndex('nameLower', 'nameLower', { unique: true });
      }

      if (!db.objectStoreNames.contains('payments')) {
        const payStore = db.createObjectStore('payments', { keyPath: 'id' });
        payStore.createIndex('transactionId', 'transactionId', { unique: false });
        payStore.createIndex('personId', 'personId', { unique: false });
        payStore.createIndex('date', 'date', { unique: false });
      }

      if (!db.objectStoreNames.contains('categories')) {
        const catStore = db.createObjectStore('categories', { keyPath: 'id' });
        catStore.createIndex('nameLower', 'nameLower', { unique: true });
      }

      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };

    request.onsuccess = async (event) => {
      const db = event.target.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      try {
        await ensureInitialSeed(db);
        resolve(db);
      } catch (err) {
        reject(err);
      }
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open TheLedgerDB'));
    };
  });

  return dbPromise;
}

async function ensureInitialSeed(db) {
  const tx = db.transaction(['settings', 'categories'], 'readwrite');
  const settingsStore = tx.objectStore('settings');
  const catStore = tx.objectStore('categories');

  const initializedRecord = await requestToPromise(settingsStore.get('initialized'));
  if (!initializedRecord) {
    const now = new Date().toISOString();
    settingsStore.put({ key: 'initialized', value: true });
    const currencyRecord = await requestToPromise(settingsStore.get('currencySymbol'));
    if (!currencyRecord) {
      settingsStore.put({ key: 'currencySymbol', value: DEFAULT_SETTINGS.currencySymbol });
    }

    const existingCats = await requestToPromise(catStore.count());
    if (existingCats === 0) {
      for (const cat of DEFAULT_CATEGORIES) {
        catStore.put({
          id: cat.id,
          name: cat.name,
          nameLower: cat.name.toLowerCase(),
          color: cat.color,
          createdAt: now
        });
      }
    }
  }

  await txToPromise(tx);
}

export async function getAll(storeName) {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  return requestToPromise(store.getAll());
}

export async function getById(storeName, id) {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  return requestToPromise(store.get(id));
}

export async function loadAllData() {
  const db = await openDatabase();
  const tx = db.transaction(['transactions', 'people', 'payments', 'categories', 'settings'], 'readonly');
  const [transactions, people, payments, categories, settingsRows] = await Promise.all([
    requestToPromise(tx.objectStore('transactions').getAll()),
    requestToPromise(tx.objectStore('people').getAll()),
    requestToPromise(tx.objectStore('payments').getAll()),
    requestToPromise(tx.objectStore('categories').getAll()),
    requestToPromise(tx.objectStore('settings').getAll())
  ]);

  const settings = { ...DEFAULT_SETTINGS };
  for (const row of settingsRows) {
    settings[row.key] = row.value;
  }

  return { transactions, people, payments, categories, settings };
}

/* ==================== PEOPLE ==================== */

export async function findOrCreatePersonByName(rawName) {
  const name = (rawName || '').trim();
  if (!name) return null;

  const db = await openDatabase();
  const nameLower = name.toLowerCase();

  const readTx = db.transaction('people', 'readonly');
  const existing = await requestToPromise(readTx.objectStore('people').index('nameLower').get(nameLower));
  if (existing) return existing;

  const now = new Date().toISOString();
  const person = {
    id: generateId('per'),
    name,
    nameLower,
    notes: '',
    createdAt: now,
    updatedAt: now
  };

  const writeTx = db.transaction('people', 'readwrite');
  writeTx.objectStore('people').put(person);
  await txToPromise(writeTx);
  return person;
}

export async function savePerson(personInput) {
  const name = (personInput.name || '').trim();
  if (!name) throw new Error('Person name is required.');

  const db = await openDatabase();
  const nameLower = name.toLowerCase();

  const checkTx = db.transaction('people', 'readonly');
  const existingByName = await requestToPromise(checkTx.objectStore('people').index('nameLower').get(nameLower));
  if (existingByName && existingByName.id !== personInput.id) {
    throw new Error(`A person named "${existingByName.name}" already exists.`);
  }

  const now = new Date().toISOString();
  let existing = null;
  if (personInput.id) {
    existing = await getById('people', personInput.id);
  }

  const record = {
    id: existing ? existing.id : generateId('per'),
    name,
    nameLower,
    notes: (personInput.notes || '').trim(),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now
  };

  const tx = db.transaction('people', 'readwrite');
  tx.objectStore('people').put(record);
  await txToPromise(tx);
  return record;
}

export async function deletePersonSafely(personId) {
  const db = await openDatabase();
  const readTx = db.transaction(['transactions', 'payments'], 'readonly');
  const linkedTxs = await requestToPromise(readTx.objectStore('transactions').index('personId').getAll(personId));

  if (linkedTxs.length > 0) {
    throw new Error(`Cannot delete person with ${linkedTxs.length} linked transaction(s). Delete or reassign those transactions first.`);
  }

  const writeTx = db.transaction('people', 'readwrite');
  writeTx.objectStore('people').delete(personId);
  await txToPromise(writeTx);
}

/* ==================== TRANSACTIONS ==================== */

const VALID_TYPES = new Set(['spend', 'give', 'take']);

export async function saveTransaction(txInput) {
  const type = String(txInput.type || '').toLowerCase();
  if (!VALID_TYPES.has(type)) {
    throw new Error('Transaction type must be Spend, Give, or Take.');
  }

  const amount = Math.round(Number(txInput.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be greater than 0.');
  }

  const date = (txInput.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Please enter a valid date.');
  }

  const dueDate = type === 'spend' ? null : ((txInput.dueDate || '').trim() || null);
  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    throw new Error('Please enter a valid due date.');
  }

  let personId = txInput.personId || null;
  const placeName = (txInput.placeName || '').trim();

  if (type === 'give' || type === 'take') {
    if (!placeName && !personId) {
      throw new Error('Please enter a person name for Give or Take.');
    }
    if (!personId && placeName) {
      const person = await findOrCreatePersonByName(placeName);
      personId = person.id;
    } else if (personId && placeName) {
      // Check if user changed the name to a different person
      const existingPerson = await getById('people', personId);
      if (!existingPerson || existingPerson.name.toLowerCase() !== placeName.toLowerCase()) {
        const person = await findOrCreatePersonByName(placeName);
        personId = person.id;
      }
    }
  } else {
    // Spend: link to existing person only if name matches an existing person, else keep as placeName
    if (placeName) {
      const db = await openDatabase();
      const checkTx = db.transaction('people', 'readonly');
      const matched = await requestToPromise(checkTx.objectStore('people').index('nameLower').get(placeName.toLowerCase()));
      personId = matched ? matched.id : null;
    } else {
      personId = null;
    }
  }

  const db = await openDatabase();
  let existing = null;
  if (txInput.id) {
    existing = await getById('transactions', txInput.id);
    if (existing) {
      // Ensure new amount is not below already recorded payments
      const payTx = db.transaction('payments', 'readonly');
      const payments = await requestToPromise(payTx.objectStore('payments').index('transactionId').getAll(existing.id));
      const totalPaid = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
      if (type === 'spend' && payments.length > 0) {
        throw new Error('Cannot switch to Spend while payments are recorded against this transaction.');
      }
      if (amount + 0.0001 < totalPaid) {
        throw new Error(`Amount cannot be less than already paid (${totalPaid}).`);
      }
    }
  }

  const now = new Date().toISOString();
  const record = {
    id: existing ? existing.id : generateId('tx'),
    type,
    amount,
    personId,
    placeName: placeName || 'Unspecified',
    purpose: (txInput.purpose || '').trim(),
    categoryId: txInput.categoryId || null,
    date,
    dueDate,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now
  };

  const writeTx = db.transaction(['transactions', 'payments'], 'readwrite');
  writeTx.objectStore('transactions').put(record);

  // Sync personId on existing payments if transaction person changed
  if (existing && existing.personId !== record.personId) {
    const payStore = writeTx.objectStore('payments');
    const linkedPayments = await requestToPromise(payStore.index('transactionId').getAll(record.id));
    for (const p of linkedPayments) {
      payStore.put({ ...p, personId: record.personId, updatedAt: now });
    }
  }

  await txToPromise(writeTx);
  return record;
}

export async function deleteTransactionWithPayments(transactionId) {
  const db = await openDatabase();
  const tx = db.transaction(['transactions', 'payments'], 'readwrite');
  const payStore = tx.objectStore('payments');
  const linkedPayments = await requestToPromise(payStore.index('transactionId').getAll(transactionId));

  for (const payment of linkedPayments) {
    payStore.delete(payment.id);
  }
  tx.objectStore('transactions').delete(transactionId);
  await txToPromise(tx);
}

/* ==================== PAYMENTS ==================== */

export async function savePayment(paymentInput) {
  const transactionId = paymentInput.transactionId;
  if (!transactionId) throw new Error('Please select a transaction.');

  const amount = Math.round(Number(paymentInput.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Payment amount must be greater than 0.');
  }

  const date = (paymentInput.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Please enter a valid payment date.');
  }

  const db = await openDatabase();
  const readTx = db.transaction(['transactions', 'payments'], 'readonly');
  const parentTx = await requestToPromise(readTx.objectStore('transactions').get(transactionId));
  if (!parentTx) throw new Error('Selected transaction does not exist.');
  if (parentTx.type === 'spend') throw new Error('Spend transactions do not accept repayments.');

  const existingPayments = await requestToPromise(
    readTx.objectStore('payments').index('transactionId').getAll(transactionId)
  );
  const existing = paymentInput.id ? existingPayments.find((p) => p.id === paymentInput.id) : null;
  const otherPaid = existingPayments
    .filter((p) => p.id !== (existing ? existing.id : null))
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const maxAllowed = Math.round((Number(parentTx.amount) - otherPaid) * 100) / 100;
  if (amount > maxAllowed + 0.0001) {
    throw new Error(`Payment exceeds remaining balance (${maxAllowed}).`);
  }

  const now = new Date().toISOString();
  const record = {
    id: existing ? existing.id : generateId('pay'),
    transactionId,
    personId: parentTx.personId || null,
    amount,
    date,
    notes: (paymentInput.notes || '').trim(),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now
  };

  const writeTx = db.transaction('payments', 'readwrite');
  writeTx.objectStore('payments').put(record);
  await txToPromise(writeTx);
  return record;
}

export async function deletePayment(paymentId) {
  const db = await openDatabase();
  const tx = db.transaction('payments', 'readwrite');
  tx.objectStore('payments').delete(paymentId);
  await txToPromise(tx);
}

/* ==================== CATEGORIES ==================== */

export async function saveCategory(catInput) {
  const name = (catInput.name || '').trim();
  if (!name) throw new Error('Category name is required.');

  const db = await openDatabase();
  const nameLower = name.toLowerCase();
  const readTx = db.transaction('categories', 'readonly');
  const duplicate = await requestToPromise(readTx.objectStore('categories').index('nameLower').get(nameLower));
  if (duplicate && duplicate.id !== catInput.id) {
    throw new Error(`Category "${duplicate.name}" already exists.`);
  }

  const existing = catInput.id ? await getById('categories', catInput.id) : null;
  const now = new Date().toISOString();
  const record = {
    id: existing ? existing.id : generateId('cat'),
    name,
    nameLower,
    color: catInput.color || '#4F46E5',
    createdAt: existing ? existing.createdAt : now
  };

  const writeTx = db.transaction('categories', 'readwrite');
  writeTx.objectStore('categories').put(record);
  await txToPromise(writeTx);
  return record;
}

export async function deleteCategorySafely(categoryId) {
  const db = await openDatabase();
  const tx = db.transaction(['categories', 'transactions'], 'readwrite');
  const txStore = tx.objectStore('transactions');
  const linkedTxs = await requestToPromise(txStore.index('categoryId').getAll(categoryId));

  for (const item of linkedTxs) {
    txStore.put({ ...item, categoryId: null, updatedAt: new Date().toISOString() });
  }
  tx.objectStore('categories').delete(categoryId);
  await txToPromise(tx);
  return linkedTxs.length;
}

/* ==================== SETTINGS ==================== */

export async function saveSetting(key, value) {
  const db = await openDatabase();
  const tx = db.transaction('settings', 'readwrite');
  tx.objectStore('settings').put({ key, value });
  await txToPromise(tx);
}

/* ==================== BACKUP & RESTORE ==================== */

export async function exportBackup() {
  const data = await loadAllData();
  const settingsArray = Object.entries(data.settings).map(([key, value]) => ({ key, value }));
  return {
    appName: 'The Ledger',
    backupVersion: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      transactions: data.transactions,
      people: data.people,
      payments: data.payments,
      categories: data.categories,
      settings: settingsArray
    }
  };
}

export function validateBackupPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid JSON file: root object missing.');
  }
  if (payload.appName !== 'The Ledger') {
    throw new Error('This file is not a valid The Ledger backup.');
  }
  if (typeof payload.backupVersion !== 'number' || payload.backupVersion > BACKUP_VERSION || payload.backupVersion < 1) {
    throw new Error(`Unsupported backup version: ${payload.backupVersion}`);
  }
  if (!payload.data || typeof payload.data !== 'object') {
    throw new Error('Backup file is missing the "data" section.');
  }

  const { transactions, people, payments, categories, settings } = payload.data;
  if (!Array.isArray(transactions) || !Array.isArray(people) || !Array.isArray(payments) || !Array.isArray(categories) || !Array.isArray(settings)) {
    throw new Error('Backup data collections are corrupted or incomplete.');
  }

  for (const t of transactions) {
    if (!t.id || !VALID_TYPES.has(t.type) || !Number.isFinite(Number(t.amount)) || Number(t.amount) <= 0 || !t.date) {
      throw new Error(`Invalid transaction record found in backup (id: ${t.id || 'unknown'}).`);
    }
  }
  for (const p of people) {
    if (!p.id || !p.name) {
      throw new Error('Invalid person record found in backup.');
    }
  }
  for (const pay of payments) {
    if (!pay.id || !pay.transactionId || !Number.isFinite(Number(pay.amount)) || Number(pay.amount) <= 0 || !pay.date) {
      throw new Error('Invalid payment record found in backup.');
    }
  }
  for (const cat of categories) {
    if (!cat.id || !cat.name) {
      throw new Error('Invalid category record found in backup.');
    }
  }

  return {
    backupVersion: payload.backupVersion,
    exportedAt: payload.exportedAt || null,
    counts: {
      transactions: transactions.length,
      people: people.length,
      payments: payments.length,
      categories: categories.length
    }
  };
}

export async function restoreBackupPayload(payload) {
  validateBackupPayload(payload);
  const { transactions, people, payments, categories, settings } = payload.data;

  const db = await openDatabase();
  const tx = db.transaction(['transactions', 'people', 'payments', 'categories', 'settings'], 'readwrite');

  const storeNames = ['transactions', 'people', 'payments', 'categories', 'settings'];
  for (const name of storeNames) {
    tx.objectStore(name).clear();
  }

  for (const p of people) {
    tx.objectStore('people').put({
      ...p,
      name: String(p.name).trim(),
      nameLower: String(p.name).trim().toLowerCase()
    });
  }

  for (const cat of categories) {
    tx.objectStore('categories').put({
      ...cat,
      name: String(cat.name).trim(),
      nameLower: String(cat.name).trim().toLowerCase(),
      color: cat.color || '#4F46E5'
    });
  }

  for (const t of transactions) {
    tx.objectStore('transactions').put({
      ...t,
      amount: Math.round(Number(t.amount) * 100) / 100
    });
  }

  for (const pay of payments) {
    tx.objectStore('payments').put({
      ...pay,
      amount: Math.round(Number(pay.amount) * 100) / 100
    });
  }

  let hasInit = false;
  let hasCurrency = false;
  for (const s of settings) {
    if (s && s.key) {
      if (s.key === 'initialized') hasInit = true;
      if (s.key === 'currencySymbol') hasCurrency = true;
      tx.objectStore('settings').put({ key: s.key, value: s.value });
    }
  }
  if (!hasInit) tx.objectStore('settings').put({ key: 'initialized', value: true });
  if (!hasCurrency) tx.objectStore('settings').put({ key: 'currencySymbol', value: DEFAULT_SETTINGS.currencySymbol });

  await txToPromise(tx);
}

export async function clearAllData() {
  const db = await openDatabase();
  const tx = db.transaction(['transactions', 'people', 'payments', 'categories', 'settings'], 'readwrite');
  tx.objectStore('transactions').clear();
  tx.objectStore('people').clear();
  tx.objectStore('payments').clear();
  tx.objectStore('categories').clear();
  tx.objectStore('settings').clear();
  await txToPromise(tx);
  await ensureInitialSeed(db);
}
