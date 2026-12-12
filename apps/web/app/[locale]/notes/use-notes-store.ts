"use client";
import type { RefObject } from "react";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { Note, NoteFolder, NotesPreferences } from "./types";

import { readStoredValue, writeStoredValue } from "../../../lib/browser-storage";
import { hasText, isRecord } from "../../../lib/values";
import { emptyNoteHtml, summarizeNoteHtml } from "./note-html";
import {
  deleteFolders,
  deleteNotes,
  readStoredNotes,
  saveFolders,
  saveNotes,
} from "./notes-database";

export const defaultFolderId = "notes";
export const allNotesFolderId = "all";
export const recentlyDeletedFolderId = "deleted";

const preferencesStorageKey = "ios-notes:preferences:v1";
const seededStorageKey = "ios-notes:seeded:v1";
const deletedRetentionMilliseconds = 30 * 86_400_000;
const defaultPreferences: NotesPreferences = {
  groupByDate: true,
  sortOrder: "edited",
  viewMode: "list",
};

interface UseNotesStoreOptions {
  readonly welcomeNoteHtml: string;
}

function createNoteId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function isNoteEmpty(note: Note) {
  return !note.title && !note.preview && !hasText(note.thumbnail);
}

export function useNotesStore({ welcomeNoteHtml }: UseNotesStoreOptions) {
  const [isReady, setIsReady] = useState(false);
  const [notes, setNotes] = useState<readonly Note[]>([]);
  const [folders, setFolders] = useState<NoteFolder[]>([]);
  const [preferences, setPreferences] = useState<NotesPreferences>(defaultPreferences);
  const persistedNotesRef = useRef(new Map<string, Note>());
  const persistedFoldersRef = useRef(new Map<string, NoteFolder>());
  const unsavedNoteIdsRef = useRef(new Set<string>());
  const unsavedFolderIdsRef = useRef(new Set<string>());
  const [hasRecordSaveFailure, setHasRecordSaveFailure] = useState(false);
  const [hasPreferencesSaveFailure, setHasPreferencesSaveFailure] = useState(false);

  const hasLoadedNotes = useEffectEvent(function hasLoadedNotes() {
    return isReady;
  });

  useEffect(
    function loadNotes(): (() => void) | undefined {
      if (hasLoadedNotes()) return undefined;
      let cancelled = false;
      async function restoreStoredNotes() {
        const stored = await readStoredNotes();
        if (cancelled) return;
        const now = Date.now();
        const retainedNotes = stored.notes.filter(function isWithinRetention(note) {
          return note.deletedAt === null || now - note.deletedAt < deletedRetentionMilliseconds;
        });
        persistedNotesRef.current = new Map(
          stored.notes.map(function indexNote(note) {
            return [note.id, note];
          }),
        );
        persistedFoldersRef.current = new Map(
          stored.folders.map(function indexFolder(folder) {
            return [folder.id, folder];
          }),
        );
        const shouldSeed =
          stored.notes.length === 0 &&
          stored.folders.length === 0 &&
          !hasText(readStoredValue(seededStorageKey));
        if (shouldSeed && writeStoredValue(seededStorageKey, "1")) {
          retainedNotes.push(createNoteRecord(defaultFolderId, welcomeNoteHtml, now));
        }
        setNotes(retainedNotes);
        setFolders(stored.folders);
        setPreferences(readPreferences());
        setIsReady(true);
      }
      void restoreStoredNotes();
      return function cancelNotesRestore() {
        cancelled = true;
      };
    },
    [welcomeNoteHtml],
  );

  function reportSaveOutcome() {
    setHasRecordSaveFailure(
      unsavedNoteIdsRef.current.size > 0 || unsavedFolderIdsRef.current.size > 0,
    );
  }

  const reportSaveOutcomeFromEffect = useEffectEvent(reportSaveOutcome);

  useEffect(
    function persistChangedNotes() {
      if (!isReady) return;
      persistChanges<Note>({
        deleteRecords: deleteNotes,
        onSettled: reportSaveOutcomeFromEffect,
        persistedRef: persistedNotesRef,
        records: notes,
        saveRecords: saveNotes,
        unsavedIds: unsavedNoteIdsRef.current,
      });
    },
    [isReady, notes],
  );

  useEffect(
    function persistChangedFolders() {
      if (!isReady) return;
      persistChanges<NoteFolder>({
        deleteRecords: deleteFolders,
        onSettled: reportSaveOutcomeFromEffect,
        persistedRef: persistedFoldersRef,
        records: folders,
        saveRecords: saveFolders,
        unsavedIds: unsavedFolderIdsRef.current,
      });
    },
    [isReady, folders],
  );

  function retrySave() {
    persistChanges<Note>({
      deleteRecords: deleteNotes,
      onSettled: reportSaveOutcome,
      persistedRef: persistedNotesRef,
      records: notes,
      saveRecords: saveNotes,
      unsavedIds: unsavedNoteIdsRef.current,
    });
    persistChanges<NoteFolder>({
      deleteRecords: deleteFolders,
      onSettled: reportSaveOutcome,
      persistedRef: persistedFoldersRef,
      records: folders,
      saveRecords: saveFolders,
      unsavedIds: unsavedFolderIdsRef.current,
    });
    if (hasPreferencesSaveFailure) writePreferences(preferences);
  }

  function writePreferences(nextPreferences: NotesPreferences) {
    const saved = writeStoredValue(preferencesStorageKey, JSON.stringify(nextPreferences));
    setHasPreferencesSaveFailure(!saved);
  }

  function updateNote(noteId: string, update: (note: Note) => Note) {
    setNotes(function applyNoteUpdate<Item extends Note>(currentNotes: readonly Readonly<Item>[]) {
      return currentNotes.map(function updateMatchingNote(note) {
        return note.id === noteId ? update(note) : note;
      });
    });
  }

  function createNote(folderId: string) {
    const note = createNoteRecord(folderId, emptyNoteHtml, Date.now());
    setNotes(function addNote<Item extends Note>(currentNotes: readonly Readonly<Item>[]) {
      return [note, ...currentNotes];
    });
    return note;
  }

  function updateNoteHtml(noteId: string, html: string) {
    const summary = summarizeNoteHtml(html);
    const updatedAt = Date.now();
    updateNote(noteId, function applyHtml(note) {
      return note.html === html ? note : { ...note, ...summary, html, updatedAt };
    });
  }

  function discardNoteIfEmpty(noteId: string) {
    setNotes(function removeEmptyNote<Item extends Note>(currentNotes: readonly Readonly<Item>[]) {
      const note = currentNotes.find(function matchesNote(item) {
        return item.id === noteId;
      });
      if (!note || !isNoteEmpty(note)) return currentNotes;
      return currentNotes.filter(function keepOtherNote(item) {
        return item.id !== noteId;
      });
    });
  }

  function togglePinned(noteId: string) {
    updateNote(noteId, function togglePin(note) {
      return { ...note, pinned: !note.pinned };
    });
  }

  function moveNote(noteId: string, folderId: string) {
    updateNote(noteId, function changeFolder(note) {
      return { ...note, folderId, deletedAt: null };
    });
  }

  function deleteNote(noteId: string) {
    const deletedAt = Date.now();
    setNotes(function removeNote<Item extends Note>(currentNotes: readonly Readonly<Item>[]) {
      return currentNotes.flatMap(function deleteMatchingNote(note) {
        if (note.id !== noteId) return [note];
        if (note.deletedAt !== null || isNoteEmpty(note)) return [];
        return [{ ...note, deletedAt, pinned: false }];
      });
    });
  }

  function recoverNote(noteId: string) {
    const folderIds = new Set(
      folders.map(function selectId(folder) {
        return folder.id;
      }),
    );
    updateNote(noteId, function restoreNote(note) {
      return {
        ...note,
        deletedAt: null,
        folderId: folderIds.has(note.folderId) ? note.folderId : defaultFolderId,
      };
    });
  }

  function createFolder(name: string) {
    const folder: NoteFolder = { id: createNoteId(), name, createdAt: Date.now() };
    setFolders(function addFolder<Item extends NoteFolder>(
      currentFolders: readonly Readonly<Item>[],
    ) {
      return [...currentFolders, folder];
    });
    return folder;
  }

  function renameFolder(folderId: string, name: string) {
    setFolders(function applyRename<Item extends NoteFolder>(
      currentFolders: readonly Readonly<Item>[],
    ) {
      return currentFolders.map(function renameMatchingFolder(folder) {
        return folder.id === folderId ? { ...folder, name } : folder;
      });
    });
  }

  function deleteFolder(folderId: string) {
    const deletedAt = Date.now();
    setFolders(function removeFolder<Item extends NoteFolder>(
      currentFolders: readonly Readonly<Item>[],
    ) {
      return currentFolders.filter(function keepOtherFolder(folder) {
        return folder.id !== folderId;
      });
    });
    setNotes(function deleteFolderNotes<Item extends Note>(
      currentNotes: readonly Readonly<Item>[],
    ) {
      return currentNotes.map(function moveToRecentlyDeleted(note) {
        return note.folderId === folderId && note.deletedAt === null
          ? { ...note, deletedAt, pinned: false }
          : note;
      });
    });
  }

  function updatePreferences(update: Partial<NotesPreferences>) {
    const nextPreferences = { ...preferences, ...update };
    setPreferences(nextPreferences);
    writePreferences(nextPreferences);
  }

  return {
    createFolder,
    createNote,
    deleteFolder,
    deleteNote,
    discardNoteIfEmpty,
    folders,
    hasSaveFailure: hasRecordSaveFailure || hasPreferencesSaveFailure,
    isReady,
    moveNote,
    notes,
    preferences,
    recoverNote,
    renameFolder,
    retrySave,
    togglePinned,
    updateNoteHtml,
    updatePreferences,
  };
}

function createNoteRecord(folderId: string, html: string, now: number): Note {
  return {
    id: createNoteId(),
    folderId,
    html,
    ...summarizeNoteHtml(html),
    pinned: false,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

interface PersistChangesOptions<StoredRecord extends { readonly id: string }> {
  readonly deleteRecords: (ids: readonly string[]) => Promise<boolean>;
  readonly onSettled: () => void;
  readonly persistedRef: RefObject<Map<string, StoredRecord>>;
  readonly records: readonly StoredRecord[];
  readonly saveRecords: (records: readonly StoredRecord[]) => Promise<boolean>;
  readonly unsavedIds: Set<string>;
}

function persistChanges<
  StoredRecord extends { readonly id: string },
  Options extends PersistChangesOptions<StoredRecord> = PersistChangesOptions<StoredRecord>,
>({ deleteRecords, onSettled, persistedRef, records, saveRecords, unsavedIds }: Readonly<Options>) {
  const persisted = persistedRef.current;
  const changedRecords = records.filter(function hasChanged(record) {
    return persisted.get(record.id) !== record || unsavedIds.has(record.id);
  });
  const currentIds = new Set(
    records.map(function selectId(record) {
      return record.id;
    }),
  );
  const removedIds = Array.from(new Set([...persisted.keys(), ...unsavedIds])).filter(
    function wasRemoved(id) {
      return !currentIds.has(id);
    },
  );
  async function trackWrite(write: Promise<boolean>, ids: readonly string[]) {
    const saved = await write;
    for (const id of ids) {
      if (saved) unsavedIds.delete(id);
      else unsavedIds.add(id);
    }
    onSettled();
  }
  if (changedRecords.length > 0) {
    void trackWrite(
      saveRecords(changedRecords),
      changedRecords.map(function selectId(record) {
        return record.id;
      }),
    );
  }
  if (removedIds.length > 0) void trackWrite(deleteRecords(removedIds), removedIds);
  persistedRef.current = new Map(
    records.map(function indexRecord(record) {
      return [record.id, record];
    }),
  );
}

function readPreferences(): NotesPreferences {
  try {
    const value = readStoredValue(preferencesStorageKey);
    if (!hasText(value)) return defaultPreferences;
    const stored: unknown = JSON.parse(value);
    if (!isRecord(stored)) return defaultPreferences;
    return {
      groupByDate: typeof stored["groupByDate"] === "boolean" ? stored["groupByDate"] : true,
      sortOrder:
        stored["sortOrder"] === "created" || stored["sortOrder"] === "title"
          ? stored["sortOrder"]
          : "edited",
      viewMode: stored["viewMode"] === "gallery" ? "gallery" : "list",
    };
  } catch {
    return defaultPreferences;
  }
}
