import type { AssetSlotId, CustomAsset } from './types';

const DB_NAME = 'kakaotalk-theme-studio-assets-v1';
const DB_VERSION = 1;
const STORE_CROPPED = 'cropped_assets';
const STORE_ORIGINALS = 'original_sources';

interface StoredOriginalRecord {
  slot: AssetSlotId;
  fileName: string;
  dataUrl: string;
  width: number;
  height: number;
  updatedAt: number;
}

function isIdbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CROPPED)) {
        db.createObjectStore(STORE_CROPPED, { keyPath: 'slot' });
      }
      if (!db.objectStoreNames.contains(STORE_ORIGINALS)) {
        db.createObjectStore(STORE_ORIGINALS, { keyPath: 'slot' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCroppedAssetToIdb(asset: CustomAsset): Promise<void> {
  if (!isIdbAvailable()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CROPPED, 'readwrite');
      tx.objectStore(STORE_CROPPED).put(asset);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful no-op in restricted/private storage modes
  }
}

export async function deleteAssetFromIdb(slot: AssetSlotId): Promise<void> {
  if (!isIdbAvailable()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_CROPPED, STORE_ORIGINALS], 'readwrite');
      tx.objectStore(STORE_CROPPED).delete(slot);
      tx.objectStore(STORE_ORIGINALS).delete(slot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function loadAllCroppedAssetsFromIdb(): Promise<
  Partial<Record<AssetSlotId, CustomAsset>>
> {
  if (!isIdbAvailable()) return {};
  try {
    const db = await openDb();
    const list = await new Promise<CustomAsset[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CROPPED, 'readonly');
      const req = tx.objectStore(STORE_CROPPED).getAll();
      req.onsuccess = () => resolve((req.result as CustomAsset[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const out: Partial<Record<AssetSlotId, CustomAsset>> = {};
    for (const item of list) {
      if (item?.slot && item.dataUrl) {
        out[item.slot] = item;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function saveOriginalSourceToIdb(record: Omit<StoredOriginalRecord, 'updatedAt'>): Promise<boolean> {
  if (!isIdbAvailable()) return false;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ORIGINALS, 'readwrite');
      tx.objectStore(STORE_ORIGINALS).put({ ...record, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function loadOriginalSourceFromIdb(
  slot: AssetSlotId,
): Promise<StoredOriginalRecord | null> {
  if (!isIdbAvailable()) return null;
  try {
    const db = await openDb();
    const res = await new Promise<StoredOriginalRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_ORIGINALS, 'readonly');
      const req = tx.objectStore(STORE_ORIGINALS).get(slot);
      req.onsuccess = () => resolve((req.result as StoredOriginalRecord) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}
