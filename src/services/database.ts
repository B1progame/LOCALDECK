import Dexie, { type Table } from 'dexie';
import type { AppSettings, Collection, ImportJob, LibraryAsset, LibraryItem, Subject, UsageRecord } from '../types';

class LocalDeckDatabase extends Dexie {
  items!: Table<LibraryItem, string>;
  assets!: Table<LibraryAsset, string>;
  collections!: Table<Collection, string>;
  subjects!: Table<Subject, string>;
  usage!: Table<UsageRecord, string>;
  settings!: Table<AppSettings, string>;
  importJobs!: Table<ImportJob, string>;

  constructor() {
    super('localdeck-library-v2');
    this.version(1).stores({
      items: '&id,type,subject,topic,importedAt,lastOpenedAt,favorite,*tags,*collectionIds',
      assets: '&id,itemId,[itemId+normalizedPath],contentHash',
      collections: '&id,name,updatedAt',
      subjects: '&id,name,parentId,updatedAt',
      usage: '&id,itemId,openedAt',
      settings: '&id,updatedAt',
      importJobs: '&id,status,createdAt',
    });
    // Where the browser cannot store Blobs, the files are kept as bytes. They are Blobs again for everything else.
    this.assets.hook('reading', row => row.bytes ? { ...row, blob: new Blob([row.bytes], { type: row.mimeType }), bytes: undefined } : row);
  }
}

export const db = new LocalDeckDatabase();

/* Safari in a private window refuses Blobs in IndexedDB ("Error preparing Blob/File data to be stored in object
   store"). Files are then stored as bytes. Found out once by trying, and again when a write fails like that. */
let bytesOnly = false;
let blobProbe: Promise<boolean> | undefined;
function probeBlobs(): Promise<boolean> {
  return new Promise(resolve => {
    try {
      const name = 'localdeck-blob-probe', request = indexedDB.open(name, 1);
      const done = (ok: boolean) => { try { request.result?.close(); indexedDB.deleteDatabase(name); } catch { /* nothing to clean */ } resolve(ok); };
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onerror = () => done(false);
      request.onsuccess = () => {
        try {
          const tx = request.result.transaction('files', 'readwrite');
          tx.objectStore('files').put(new Blob(['x']), 'probe');
          tx.oncomplete = () => done(true); tx.onerror = () => done(false); tx.onabort = () => done(false);
        } catch { done(false); }
      };
    } catch { resolve(false); }
  });
}
export const storesBlobs = async () => !bytesOnly && await (blobProbe ??= probeBlobs());
export const useByteStorage = () => { bytesOnly = true; };
/** Call before a write, outside of a transaction. */
export async function storable<T extends { blob: Blob }>(assets: T[]): Promise<T[]> {
  if (await storesBlobs()) return assets;
  return Promise.all(assets.map(async asset => { const { blob: _blob, ...rest } = asset; return { ...rest, bytes: await asset.blob.arrayBuffer() } as unknown as T; }));
}
const isBlobError = (error: unknown) => /preparing Blob|Blob\/File data/i.test(error instanceof Error ? `${error.message} ${(error as { failures?: unknown[] }).failures?.map(String).join(' ') ?? ''}` : '');
/** Runs a write that needs `storable`. If the browser refuses Blobs anyway, it runs again with bytes. */
export async function withByteFallback<T>(run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch (error) { if (bytesOnly || !isBlobError(error)) throw error; bytesOnly = true; return run(); }
}

type LegacyProject = {
  id?: string; title?: string; type?: string; description?: string; subject?: string;
  tags?: string[]; collections?: string[]; favorite?: boolean; entry?: string;
  files?: Array<{ path?: string; blob?: Blob }>; created?: number; lastPlayed?: number;
};

function legacyType(value: string | undefined): LibraryItem['type'] {
  return value === 'learning' || value === 'game' || value === 'app' || value === 'tool' || value === 'simulation' || value === 'presentation' || value === 'document' || value === 'quiz' ? value : 'other';
}

async function readLegacyProjects(): Promise<LegacyProject[]> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('localdeck-library-v1', 1);
    request.onupgradeneeded = () => { request.transaction?.abort(); };
    request.onerror = () => request.error?.name === 'AbortError' ? resolve([]) : reject(request.error);
    request.onsuccess = () => {
      const old = request.result;
      if (!old.objectStoreNames.contains('projects')) { old.close(); resolve([]); return; }
      const get = old.transaction('projects', 'readonly').objectStore('projects').getAll();
      get.onsuccess = () => { old.close(); resolve((get.result ?? []) as LegacyProject[]); };
      get.onerror = () => { old.close(); reject(get.error); };
    };
  });
}

export async function openLibrary(): Promise<void> {
  await db.open();
  await db.items.filter(item => item.offlineCompatibility?.score === 'partial' && item.offlineCompatibility.findings.length === 1 && item.offlineCompatibility.findings[0]!.startsWith('No common remote-resource'))
    .modify(item => { item.offlineCompatibility = { ...item.offlineCompatibility, score: 'likely' }; }).catch(() => undefined);
  // Ratings that came from the AI alone are not trusted any more.
  await db.items.filter(item => item.contentCheck?.reasons.length === 1 && item.contentCheck.reasons[0] === 'ai')
    .modify(item => { item.contentCheck = { ...item.contentCheck!, rating: 'ok', reasons: [] }; }).catch(() => undefined);
  // The check used to flag text in scripts and plain links as files. Projects it flagged are checked once more.
  if (!await db.settings.get('compatibility-v2')) {
    try {
      const { diagnoseCompatibility } = await import('./importer');
      for (const item of await db.items.filter(entry => entry.offlineCompatibility?.score === 'partial' && /\.html?$/i.test(entry.entryFile)).toArray()) {
        const assets = await db.assets.where('itemId').equals(item.id).toArray();
        const entry = assets.find(asset => asset.normalizedPath === item.entryFile);
        if (!entry) continue;
        await db.items.update(item.id, { offlineCompatibility: diagnoseCompatibility(await entry.blob.text(), assets.map(asset => asset.normalizedPath), item.entryFile) });
      }
      await db.settings.put({ id: 'compatibility-v2', value: true, updatedAt: Date.now() });
    } catch { /* tried again next time */ }
  }
  const migrated = await db.settings.get('migration-v1-complete');
  if (migrated) return;
  const oldProjects = await readLegacyProjects();
  await db.transaction('rw', db.items, db.assets, db.settings, async () => {
    for (const old of oldProjects) {
      if (!old.id || !old.files?.length || await db.items.get(old.id)) continue;
      const validFiles = old.files.filter((file): file is { path: string; blob: Blob } => typeof file.path === 'string' && file.blob instanceof Blob);
      if (!validFiles.length) continue;
      const now = Date.now();
      const item: LibraryItem = {
        id: old.id, title: old.title || 'Untitled project', type: legacyType(old.type), description: old.description || '',
        subject: old.subject || '', topic: '', genre: '', tags: Array.isArray(old.tags) ? old.tags : [],
        collectionIds: [], favorite: Boolean(old.favorite), artworkReferences: {}, entryFile: old.entry || validFiles[0].path,
        originalFilename: old.title || 'Imported project', storageSize: validFiles.reduce((sum, file) => sum + file.blob.size, 0),
        manifestVersion: 1, createdAt: old.created || now, updatedAt: now, importedAt: old.created || now,
        lastOpenedAt: old.lastPlayed || null, openCount: 0, runtimeSettings: {},
        offlineCompatibility: { score: 'unknown', findings: ['Migrated from an earlier LocalDeck version; compatibility has not been re-scanned.'], checkedAt: now },
        packageId: old.id, fileCount: validFiles.length,
      };
      await db.items.add(item);
      await db.assets.bulkAdd(validFiles.map((file, index) => ({
        id: `${item.id}:${index}`, itemId: item.id, normalizedPath: file.path,
        mimeType: file.blob.type || 'application/octet-stream', fileSize: file.blob.size, contentHash: '', blob: file.blob,
      })));
    }
    await db.settings.put({ id: 'migration-v1-complete', value: true, updatedAt: Date.now() });
  });
  await db.open();
}

