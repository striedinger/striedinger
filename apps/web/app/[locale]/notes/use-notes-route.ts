"use client";
import type { NotesRoute } from "./types";

import { useIosNavigation } from "../../../components/ios/use-ios-navigation";
import { hasText } from "../../../lib/values";

interface RouteLocation {
  readonly pathname: string;
}

const routeParameterPattern = /^[\w-]{1,64}$/u;
const stackedLayoutQuery = "(max-width: 767px)";

function parseNotesPath({ pathname }: RouteLocation): NotesRoute {
  const segments = pathname.split("/").filter(Boolean);
  const [folderId, noteId] = segments
    .slice(segments.indexOf("notes") + 1)
    .map(function mapDecodeURIComponent(entryValue) {
      return decodeURIComponent(entryValue);
    });
  const validFolderId = hasText(folderId) && routeParameterPattern.test(folderId) ? folderId : null;
  return {
    folderId: validFolderId,
    noteId:
      hasText(validFolderId) && hasText(noteId) && routeParameterPattern.test(noteId)
        ? noteId
        : null,
  };
}

function getRouteDepth(route: NotesRoute) {
  return hasText(route.noteId) ? 2 : hasText(route.folderId) ? 1 : 0;
}

function isStackedLayout() {
  return typeof window.matchMedia === "function" && window.matchMedia(stackedLayoutQuery).matches;
}

function createNotesHref(route: NotesRoute, currentPathname: string) {
  const segments = currentPathname.split("/").filter(Boolean);
  const basePath = `/${segments.slice(0, segments.indexOf("notes") + 1).join("/")}`;
  const routeSegments = [route.folderId, hasText(route.folderId) ? route.noteId : null].filter(
    function isSegment(segment): segment is string {
      return segment !== null;
    },
  );
  return [
    basePath,
    ...routeSegments.map(function mapEncodeURIComponent(entryValue) {
      return encodeURIComponent(entryValue);
    }),
  ].join("/");
}

function createRouteHref(route: NotesRoute) {
  return createNotesHref(route, window.location.pathname);
}

export function useNotesRoute() {
  return useIosNavigation({
    createHref: createRouteHref,
    getDepth: getRouteDepth,
    parseRoute: parseNotesPath,
    shouldAnimate: isStackedLayout,
  });
}
