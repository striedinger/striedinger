import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "../../../messages/notes/en";

export type NotesMessages = TranslationCatalog<typeof englishMessages>;

export interface NoteFolder {
  readonly createdAt: number;
  readonly id: string;
  readonly name: string;
}

export interface Note {
  readonly createdAt: number;
  readonly deletedAt: number | null;
  readonly folderId: string;
  readonly html: string;
  readonly id: string;
  readonly pinned: boolean;
  readonly preview: string;
  readonly thumbnail: string | null;
  readonly title: string;
  readonly updatedAt: number;
}

export type NotesSortOrder = "edited" | "created" | "title";

type NotesViewMode = "list" | "gallery";

export interface NotesPreferences {
  readonly groupByDate: boolean;
  readonly sortOrder: NotesSortOrder;
  readonly viewMode: NotesViewMode;
}

export interface NotesRoute {
  readonly folderId: string | null;
  readonly noteId: string | null;
}
