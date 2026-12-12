import type * as React from "react";

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { messages } from "../../../messages/notes/en";
import { NotesApp } from "./notes-app";

const aiLabels = {
  downloading: "Downloading {percent}",
  failed: "Failed",
  onDevice: "On device",
  retry: "Try Again",
  working: "Working",
};

vi.mock("next/navigation", async function mockNavigation() {
  const { useHistoryPathname } = await import("../../../test/history-navigation");
  return { usePathname: useHistoryPathname };
});

const welcomeNoteHtml = "<h1>Welcome to Notes</h1><p>Start writing</p>";

function renderNotes() {
  return render(
    (
      <NotesApp
        aiLabels={aiLabels}
        locale="en"
        messages={messages}
        welcomeNoteHtml={welcomeNoteHtml}
      />
    ) satisfies React.JSX.Element,
  );
}

function requireNoteSection<EditorType extends HTMLElement>(editor: Readonly<EditorType>) {
  const section = editor.closest("section");
  if (!section) throw new Error("Expected the editor inside a note section");
  return section;
}

describe("NotesApp", function () {
  beforeEach(function resetDevice() {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/notes");
  });

  afterEach(function resetUrl() {
    window.history.replaceState(null, "", "/");
  });

  it("creates folders and rejects duplicate names", async function () {
    renderNotes();
    await screen.findByRole("button", { name: /^Notes\s*1$/u });

    fireEvent.click(screen.getByRole("button", { name: "New Folder" }));
    await act(vi.dynamicImportSettled);
    const dialog = await screen.findByRole("alertdialog", { name: "New Folder" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Name" }), {
      target: { value: "Recipes" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("button", { name: /^Recipes\s*0$/u })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New Folder" }));
    const secondDialog = await screen.findByRole("alertdialog", { name: "New Folder" });
    fireEvent.change(within(secondDialog).getByRole("textbox", { name: "Name" }), {
      target: { value: "recipes" },
    });
    fireEvent.click(within(secondDialog).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alertdialog", { name: "Name Taken" })).toBeInTheDocument();
  });

  it("moves a deleted note to Recently Deleted", async function () {
    renderNotes();
    fireEvent.click(await screen.findByRole("button", { name: /^Notes\s*1$/u }));
    fireEvent.click(await screen.findByRole("button", { name: /Welcome to Notes/u }));
    await act(vi.dynamicImportSettled);

    const editor = await screen.findByRole("textbox", { name: "Note text" });
    expect(editor).toHaveTextContent("Welcome to Notes");

    fireEvent.click(within(requireNoteSection(editor)).getByRole("button", { name: "More" }));
    await act(vi.dynamicImportSettled);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete Note" }));

    await waitFor(function expectRecentlyDeletedFolder() {
      expect(screen.getByRole("button", { name: /^Recently Deleted\s*1$/u })).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /^Notes\s*0$/u })).toBeInTheDocument();
  });
});
