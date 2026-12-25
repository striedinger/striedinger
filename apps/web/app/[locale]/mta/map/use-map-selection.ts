import { useEffect, useRef, useState } from "react";

import type { MapSelection } from "./types";

import { hasText } from "../../../../lib/values";

const selectionKinds = ["station", "train", "bus", "ferry"] as const;

function readSelection(search: string): MapSelection | null {
  const parameters = new URLSearchParams(search);
  for (const kind of selectionKinds) {
    const id = parameters.get(kind);
    if (hasText(id)) return { kind, id };
  }
  return null;
}

function createSelectionHref(href: string, selection: MapSelection | null): string {
  const url = new URL(href);
  for (const kind of selectionKinds) url.searchParams.delete(kind);
  if (selection) url.searchParams.set(selection.kind, selection.id);
  return `${url.pathname}${url.search}${url.hash}`;
}

export function useMapSelection(): readonly [
  MapSelection | null,
  (selection: MapSelection | null) => void,
] {
  const [selection, setSelection] = useState<MapSelection | null>(null);
  const hasOpenedEntry = useRef(false);

  useEffect(function followHistory() {
    function showLinkedSelection() {
      const linkedSelection = readSelection(window.location.search);
      if (!linkedSelection) hasOpenedEntry.current = false;
      setSelection(linkedSelection);
    }
    if (readSelection(window.location.search)?.kind === "bus")
      window.history.replaceState(null, "", createSelectionHref(window.location.href, null));
    showLinkedSelection();
    window.addEventListener("popstate", showLinkedSelection);
    return function stopFollowingHistory() {
      window.removeEventListener("popstate", showLinkedSelection);
    };
  }, []);

  function select(nextSelection: MapSelection | null) {
    const currentSelection = readSelection(window.location.search);
    setSelection(nextSelection);
    if (!nextSelection && !currentSelection) return;
    if (!nextSelection && hasOpenedEntry.current) {
      hasOpenedEntry.current = false;
      window.history.back();
      return;
    }
    const href = createSelectionHref(window.location.href, nextSelection);
    if (currentSelection) {
      window.history.replaceState(null, "", href);
      return;
    }
    hasOpenedEntry.current = true;
    window.history.pushState(null, "", href);
  }

  return [selection, select];
}
