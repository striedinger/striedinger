import type { Note, NoteFolder } from "./types";

const databaseName = "ios-notes";
const databaseVersion = 1;
const noteStoreName = "notes";
const folderStoreName = "folders";

export interface StoredNotes {
  readonly folders: NoteFolder[];
  readonly notes: readonly Note[];
}

let databasePromise: Promise<IDBDatabase | null> | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
  databasePromise ??= new Promise(function connect(resolve) {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    let settled = false;
    function settle<DatabaseType extends IDBDatabase>(database: Readonly<DatabaseType> | null) {
      if (settled) {
        database?.close();
        return;
      }
      settled = true;
      if (!database) databasePromise = null;
      resolve(database);
    }
    try {
      const request = indexedDB.open(databaseName, databaseVersion);
      request.addEventListener("upgradeneeded", function createStores() {
        const database = request.result;
        if (!database.objectStoreNames.contains(noteStoreName)) {
          database.createObjectStore(noteStoreName, { keyPath: "id" });
        }
        if (!database.objectStoreNames.contains(folderStoreName)) {
          database.createObjectStore(folderStoreName, { keyPath: "id" });
        }
      });
      request.addEventListener("success", function useDatabase() {
        settle(request.result);
      });
      request.addEventListener("error", function useMemoryOnly() {
        settle(null);
      });
      request.addEventListener("blocked", function useMemoryOnly() {
        settle(null);
      });
    } catch {
      settle(null);
    }
  });
  return databasePromise;
}

function requestToPromise<RequestType extends IDBRequest<unknown[]>>(
  request: Readonly<RequestType>,
): Promise<unknown[]> {
  return new Promise(function waitForRequest(resolve, reject) {
    request.addEventListener("success", function resolveRequest() {
      resolve(request.result);
    });
    request.addEventListener("error", function rejectRequest() {
      reject(request.error ?? new Error("IndexedDB request failed"));
    });
  });
}

export async function readStoredNotes(): Promise<StoredNotes> {
  const database = await openDatabase();
  if (!database) return { folders: [], notes: [] };
  try {
    const transaction = database.transaction([noteStoreName, folderStoreName], "readonly");
    const [notes, folders] = await Promise.all([
      requestToPromise(transaction.objectStore(noteStoreName).getAll() as IDBRequest<unknown[]>),
      requestToPromise(transaction.objectStore(folderStoreName).getAll() as IDBRequest<unknown[]>),
    ]);
    return {
      folders: folders.filter(function filterIsNoteFolder(entryValue) {
        return isNoteFolder(entryValue);
      }),
      notes: notes.filter(function filterIsNote(entryValue) {
        return isNote(entryValue);
      }),
    };
  } catch {
    return { folders: [], notes: [] };
  }
}

async function writeRecords(
  storeName: string,
  records: readonly object[],
  deletedIds: readonly string[],
): Promise<boolean> {
  if (typeof indexedDB === "undefined") return true;
  const database = await openDatabase();
  if (!database) return false;
  try {
    const transaction = database.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    for (const record of records) store.put(record);
    for (const id of deletedIds) store.delete(id);
    return await new Promise<boolean>(function waitForTransaction(resolve) {
      transaction.addEventListener("complete", function completeTransaction() {
        resolve(true);
      });
      transaction.addEventListener("error", function reportFailedWrite() {
        resolve(false);
      });
      transaction.addEventListener("abort", function reportAbortedWrite() {
        resolve(false);
      });
    });
  } catch {
    return false;
  }
}

export function saveNotes(notes: readonly Note[]) {
  return writeRecords(noteStoreName, notes, []);
}

export function deleteNotes(noteIds: readonly string[]) {
  return writeRecords(noteStoreName, [], noteIds);
}

export function saveFolders(folders: readonly NoteFolder[]) {
  return writeRecords(folderStoreName, folders, []);
}

export function deleteFolders(folderIds: readonly string[]) {
  return writeRecords(folderStoreName, [], folderIds);
}

function isNoteFolder(value: unknown): value is NoteFolder {
  if (typeof value !== "object" || value === null) return false;
  const folder = value as Partial<NoteFolder>;
  return (
    typeof folder.id === "string" &&
    typeof folder.name === "string" &&
    typeof folder.createdAt === "number"
  );
}

function isNote(value: unknown): value is Note {
  if (typeof value !== "object" || value === null) return false;
  const note = value as Partial<Note>;
  return (
    typeof note.id === "string" &&
    typeof note.folderId === "string" &&
    typeof note.html === "string" &&
    typeof note.title === "string" &&
    typeof note.preview === "string" &&
    (note.thumbnail === null || typeof note.thumbnail === "string") &&
    typeof note.pinned === "boolean" &&
    typeof note.createdAt === "number" &&
    typeof note.updatedAt === "number" &&
    (note.deletedAt === null || typeof note.deletedAt === "number")
  );
}
