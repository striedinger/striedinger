import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import type { IosAppSwitcherLabels } from "./ios-app-switcher-context";

import { getToolDirectoryPromise } from "../../lib/tools/tool-directory-client";
import { IosAppFrame } from "./ios-app-frame";
import { IosAppSwitcherButton } from "./ios-app-switcher-button";

const labels: IosAppSwitcherLabels = {
  allTools: "All Tools",
  apps: "Apps",
  back: "Back",
  cancelSearch: "Cancel Search",
  categories: {
    images: "Images",
    pdf: "PDF",
    media: "Video and Audio",
    data: "Data",
    developer: "Developer",
    text: "Text",
    design: "Design",
    files: "Files",
    calculators: "Calculators",
    utilities: "Utilities",
    social: "Social",
    security: "Security",
  },
  clearSearch: "Clear Search",
  close: "Close navigation",
  home: "Home",
  listening: "Now Playing",
  locale: "en",
  navigation: "Navigation",
  noResults: "No Results",
  noResultsDescription: "Check the spelling or try a new search.",
  notes: "Notes",
  open: "Open apps menu",
  podcasts: "Podcasts",
  searchTools: "Search Tools",
  stocks: "Stocks",
  sudoku: "Sudoku",
  tools: "Tools",
  trains: "Trains",
};

function openSwitcher(currentHref: string) {
  render(
    <IosAppFrame appSwitcher={{ currentHref, labels }}>
      <IosAppSwitcherButton />
    </IosAppFrame>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Open apps menu" }));
  return screen.findByRole("navigation", { name: "Navigation" });
}

describe("IosAppSwitcher", function () {
  beforeAll(async function loadToolDirectory() {
    await getToolDirectoryPromise("en");
  }, 30_000);

  it("opens a sheet linking to every app and tool category, marking the current app", async function () {
    const navigation = await openSwitcher("/mta");

    expect(navigation).toBeVisible();
    expect(screen.getByRole("link", { name: "Trains" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Notes" })).toHaveAttribute("href", "/notes");
    expect(screen.getByRole("link", { name: "Drop" })).toHaveAttribute("href", "/drop");
    expect(screen.getByRole("link", { name: "Now Playing" })).toHaveAttribute("href", "/listening");
    expect(screen.getByRole("link", { name: "All Tools" })).toHaveAttribute("href", "/tools");
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");

    fireEvent.click(screen.getByRole("button", { name: "Close navigation" }));
    await waitFor(function expectSheetClosed() {
      expect(screen.queryByRole("navigation", { name: "Navigation" })).not.toBeInTheDocument();
    });
  });

  it("pushes a category's tools and goes back to the categories", async function () {
    const navigation = await openSwitcher("/pdf");

    const pdfCategory = within(navigation).getByRole("button", { name: /^PDF/ });
    expect(pdfCategory).toHaveAttribute("aria-current", "true");
    await act(async function openPdfCategory() {
      fireEvent.click(pdfCategory);
      await getToolDirectoryPromise("en");
    });

    expect(await screen.findByRole("heading", { name: "PDF" })).toBeVisible();
    expect(await screen.findByRole("link", { name: /PDF Optimizer/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: /Merge PDF/ })).toHaveAttribute(
      "href",
      "/tools/pdf-merge",
    );

    fireEvent.click(screen.getByRole("button", { name: "Tools" }));
    expect(screen.getByRole("link", { name: "All Tools" })).toBeVisible();
  });

  it("finds tools by the names of the tools they merge", async function () {
    await openSwitcher("/notes");

    await act(async function searchForPomodoro() {
      fireEvent.change(screen.getByRole("searchbox", { name: "Search Tools" }), {
        target: { value: "pomodoro" },
      });
      await getToolDirectoryPromise("en");
    });

    expect(await screen.findByRole("link", { name: /Timers/ })).toHaveAttribute(
      "href",
      "/tools/timers",
    );
  });

  it("opens instantly after the sheet was prepared ahead by hovering the button", async function () {
    render(
      <IosAppFrame appSwitcher={{ currentHref: "/notes", labels }}>
        <IosAppSwitcherButton />
      </IosAppFrame>,
    );
    const button = screen.getByRole("button", { name: "Open apps menu" });
    fireEvent.pointerEnter(button);
    await waitFor(function expectClosedSheetRendered() {
      expect(document.querySelector("nav[aria-label='Navigation']")).not.toBeNull();
    });
    expect(screen.queryByRole("navigation", { name: "Navigation" })).not.toBeInTheDocument();

    fireEvent.click(button);

    expect(await screen.findByRole("navigation", { name: "Navigation" })).toBeVisible();
  });

  it("renders no button outside an app that offers the switcher", function () {
    render(<IosAppSwitcherButton />);
    expect(screen.queryByRole("button", { name: "Open apps menu" })).not.toBeInTheDocument();
  });
});
