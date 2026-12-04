import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Note } from "./types";

import { messages } from "../../../messages/notes/en";
import { NotesApp } from "./notes-app";

const database = vi.hoisted(function createDatabaseMock() {
  return {
    deleteFolders: vi.fn<(ids: readonly string[]) => Promise<boolean>>(),
    deleteNotes: vi.fn<(ids: readonly string[]) => Promise<boolean>>(),
    readStoredNotes: vi.fn<() => Promise<{ folders: []; notes: [] }>>(),
    saveFolders: vi.fn<(folders: readonly object[]) => Promise<boolean>>(),
    saveNotes: vi.fn<(notes: readonly Note[]) => Promise<boolean>>(),
  };
});

vi.mock("./notes-database", function mockNotesDatabase() {
  return database;
});

vi.mock("next/navigation", async function mockNavigation() {
  const { useHistoryPathname } = await import("../../../test/history-navigation");
  return { usePathname: useHistoryPathname };
});

const aiLabels = {
  downloading: "Downloading {percent}",
  failed: "Failed",
  onDevice: "On device",
  retry: "Try Again",
  working: "Working",
};

const welcomeNoteHtml = "<h1>Welcome to Notes</h1><p>Start writing</p>";

function renderNotes() {
  return render(
    <NotesApp
      aiLabels={aiLabels}
      locale="en"
      messages={messages}
      welcomeNoteHtml={welcomeNoteHtml}
    />,
  );
}

function failStorageWrites(failingKey: string) {
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation(function failWritingKey(key) {
    if (key === failingKey) throw new DOMException("Storage is full", "QuotaExceededError");
  });
}

describe("NotesApp when saving fails", function () {
  beforeEach(function resetDatabase() {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/notes");
    database.readStoredNotes.mockResolvedValue({ folders: [], notes: [] });
    database.saveFolders.mockResolvedValue(true);
    database.deleteFolders.mockResolvedValue(true);
    database.deleteNotes.mockResolvedValue(true);
    database.saveNotes.mockReset();
  });

  afterEach(function restoreStorage() {
    vi.restoreAllMocks();
  });

  it("warns that changes were not saved and retries with the note kept in memory", async function () {
    database.saveNotes.mockResolvedValueOnce(false).mockResolvedValue(true);
    render(
      <NotesApp
        aiLabels={aiLabels}
        locale="en"
        messages={messages}
        welcomeNoteHtml="<h1>Welcome to Notes</h1><p>Start writing</p>"
      />,
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn’t save changes on this device.");

    fireEvent.click(screen.getByRole("button", { name: "Try Again" }));

    await waitFor(function expectAlertCleared() {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
    expect(database.saveNotes).toHaveBeenCalledTimes(2);
    expect(database.saveNotes).toHaveBeenLastCalledWith([
      expect.objectContaining({ html: "<h1>Welcome to Notes</h1><p>Start writing</p>" }),
    ]);
  });

  it("does not add the welcome note when the device cannot remember adding it", async function () {
    database.saveNotes.mockResolvedValue(true);
    failStorageWrites("ios-notes:seeded:v1");
    renderNotes();

    expect(await screen.findByRole("button", { name: /^Notes\s*0$/ })).toBeInTheDocument();
    expect(database.saveNotes).not.toHaveBeenCalled();
  });

  it("shows one save warning on the note list, where no note is open, and stores the preference again", async function () {
    database.saveNotes.mockResolvedValue(true);
    window.history.replaceState(null, "", "/notes/notes");
    const failingWrite = failStorageWrites("ios-notes:preferences:v1");
    renderNotes();

    const list = await screen.findByRole("region", { name: "Notes" });
    fireEvent.click(within(list).getByRole("button", { name: "More" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "View as Gallery" }));

    const alerts = await screen.findAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("Couldn’t save changes on this device.");
    expect(alerts[0]?.closest(".hidden")).toBeNull();

    failingWrite.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "Try Again" }));

    await waitFor(function expectAlertCleared() {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
    expect(window.localStorage.getItem("ios-notes:preferences:v1")).toContain(
      '"viewMode":"gallery"',
    );
  });
});
