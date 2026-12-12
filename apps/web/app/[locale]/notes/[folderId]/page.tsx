import type { Metadata } from "next";

import { createPrivateNotesMetadata } from "../notes-private-metadata";

export function generateMetadata(): Promise<Metadata> {
  return createPrivateNotesMetadata();
}

export default function NotesFolderPage() {
  return null;
}
