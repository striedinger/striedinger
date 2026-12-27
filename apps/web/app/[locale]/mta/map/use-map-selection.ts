import { useEffect, useRef, useState } from "react";

import type { MapSelection } from "./types";

import { hasText } from "../../../../lib/values";

const selectionKinds = ["station", "train", "bus", "ferry", "stop", "trip", "alerts"] as const;

function readSelection(search: string): MapSelection | null {
  const parameters = new URLSearchParams(search);
  for (const kind of selectionKinds) {
    const id = parameters.get(kind);
    if (!hasText(id)) continue;
    const route = parameters.get("route");
    return (kind === "bus" || kind === "ferry") && hasText(route)
      ? { kind, id, route }
      : { kind, id };
  }
  return null;
}

function createSelectionHref(href: string, selection: MapSelection | null): string {
  const url = new URL(href);
  for (const kind of selectionKinds) url.searchParams.delete(kind);
  url.searchParams.delete("route");
  if (selection) url.searchParams.set(selection.kind, selection.id);
  if (selection && "route" in selection && hasText(selection.route))
    url.searchParams.set("route", selection.route);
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
