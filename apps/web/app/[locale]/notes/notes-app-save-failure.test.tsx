import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
});
