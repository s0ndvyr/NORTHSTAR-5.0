export const MAX_ASSIGNMENT_ARTIFACT_BYTES = 25 * 1024 * 1024;

const DATABASE_NAME = "northstar-5-assignment-artifacts";
const STORE_NAME = "files";
const DATABASE_VERSION = 1;

interface StoredArtifact {
  id: string;
  blob: Blob;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  addedAt: string;
}

export interface StoredArtifactMetadata {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB is unavailable in this browser."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local artifact storage."));
    request.onblocked = () => reject(new Error("Local artifact storage is blocked by another open NORTHSTAR tab."));
  });
}

export async function saveAssignmentArtifactFile(file: File): Promise<StoredArtifactMetadata> {
  if (file.size > MAX_ASSIGNMENT_ARTIFACT_BYTES) throw new Error("Files must be 25 MB or smaller.");
  // 5.0.2 quota handling: refuse before writing when the browser reports too little space (bytes plus a margin).
  const estimate = await estimateBrowserStorage();
  if (estimate && estimate.quota - estimate.usage < file.size * 1.1 + 65536) throw Object.assign(new Error("Browser storage is too full for this file (about " + Math.max(0, Math.floor((estimate.quota - estimate.usage) / 1048576)) + " MB free). Nothing was stored."), { name: "QuotaExceededError" });
  const id = "artifact-" + (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2));
  const record: StoredArtifact = {
    id, blob: file, fileName: file.name, mimeType: file.type || "application/octet-stream",
    sizeBytes: file.size, addedAt: new Date().toISOString(),
  };
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the file locally."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Local file save was interrupted."));
    });
  } finally {
    database.close();
  }
  return { id, fileName: record.fileName, mimeType: record.mimeType, sizeBytes: record.sizeBytes };
}

export interface StoredArtifactInfo extends StoredArtifactMetadata {
  addedAt: string;
}

/** Lists what is stored (metadata only; file bytes are not read into memory). */
export async function listAssignmentArtifactFiles(): Promise<StoredArtifactInfo[]> {
  const database = await openDatabase();
  try {
    return await new Promise<StoredArtifactInfo[]>((resolve, reject) => {
      const found: StoredArtifactInfo[] = [];
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) { resolve(found); return; }
        const value = cursor.value as Partial<StoredArtifact>;
        found.push({
          id: String(cursor.key),
          fileName: typeof value.fileName === "string" ? value.fileName : "(unnamed file)",
          mimeType: typeof value.mimeType === "string" ? value.mimeType : "application/octet-stream",
          sizeBytes: typeof value.sizeBytes === "number" && Number.isFinite(value.sizeBytes) ? value.sizeBytes : 0,
          addedAt: typeof value.addedAt === "string" ? value.addedAt : "",
        });
        cursor.continue();
      };
      request.onerror = () => reject(request.error ?? new Error("Could not list local files."));
    });
  } finally {
    database.close();
  }
}

export async function readAssignmentArtifactFile(id: string): Promise<StoredArtifact | null> {
  const database = await openDatabase();
  try {
    return await new Promise<StoredArtifact | null>((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve((request.result as StoredArtifact | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error("Could not read the local file."));
    });
  } finally {
    database.close();
  }
}

export async function deleteAssignmentArtifactFile(id: string): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not delete the local file."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Local file deletion was interrupted."));
    });
  } finally {
    database.close();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Phase 5.0.2 (NSX-029): bytes for the workspace archive, batch restore in one transaction, space estimate.
// ---------------------------------------------------------------------------------------------------------------

export interface StoredArtifactBytes extends StoredArtifactInfo { bytes: Uint8Array }

/** Reads one file's bytes for the archive; null when no bytes are stored under this id. */
export async function readAssignmentArtifactBytes(id: string): Promise<StoredArtifactBytes | null> {
  const stored = await readAssignmentArtifactFile(id);
  if (!stored) return null;
  return { id, fileName: stored.fileName, mimeType: stored.mimeType, sizeBytes: stored.sizeBytes, addedAt: stored.addedAt, bytes: new Uint8Array(await stored.blob.arrayBuffer()) };
}

export interface ArtifactRecordInput { id: string; bytes: Uint8Array; fileName: string; mimeType: string; sizeBytes: number; addedAt: string }

/**
 * Stores several files in ONE IndexedDB transaction (all or nothing within IndexedDB). Never replaces existing bytes:
 * `add` fails the whole transaction if an id is already present, so a restore cannot overwrite a file.
 */
export async function putAssignmentArtifactRecords(records: ArtifactRecordInput[]): Promise<void> {
  if (!records.length) return;
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      for (const record of records) {
        const value: StoredArtifact = { id: record.id, blob: new Blob([record.bytes], { type: record.mimeType }), fileName: record.fileName, mimeType: record.mimeType, sizeBytes: record.sizeBytes, addedAt: record.addedAt };
        store.add(value);
      }
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not store the restored files."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Storing the restored files was interrupted."));
    });
  } finally {
    database.close();
  }
}

/** Browser storage estimate for space checks; null when the browser does not report one. */
export async function estimateBrowserStorage(): Promise<{ quota: number; usage: number } | null> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
    const estimate = await navigator.storage.estimate();
    return typeof estimate.quota === "number" && typeof estimate.usage === "number" ? { quota: estimate.quota, usage: estimate.usage } : null;
  } catch {
    return null;
  }
}

/** True for a storage-full failure from IndexedDB or localStorage (names differ between browsers). */
export function isQuotaError(error: unknown): boolean {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED";
}
