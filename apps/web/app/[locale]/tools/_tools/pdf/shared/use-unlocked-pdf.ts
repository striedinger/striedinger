"use client";

import { useEffect, useState } from "react";

import { PdfPasswordError, readPdfBytes } from "./read-pdf-bytes";

/** Where opening a chosen PDF stands. `bytes` are decrypted and safe for pdf.js and pdf-lib. */
export type UnlockedPdf =
  | { status: "empty" }
  | { status: "reading" }
  | { status: "locked"; incorrect: boolean }
  | { status: "ready"; bytes: Uint8Array }
  | { status: "error" };

interface PasswordAttempt {
  file: File;
  password: string;
}

interface ReadResult {
  file: File;
  password: string;
  pdf: UnlockedPdf;
}

/**
 * Reads a chosen PDF, asking for its password when it is encrypted. Pass the password the
 * person types to `unlock`; choosing another file starts over without one.
 */
export function useUnlockedPdf(file: File | undefined) {
  const [attempt, setAttempt] = useState<PasswordAttempt>();
  const [result, setResult] = useState<ReadResult>();
  const password = attempt && attempt.file === file ? attempt.password : "";

  useEffect(
    function readChosenPdf() {
      if (!file) return;
      let cancelled = false;
      async function read(chosenFile: File) {
        try {
          const bytes = await readPdfBytes(chosenFile, password);
          if (!cancelled)
            setResult({ file: chosenFile, password, pdf: { status: "ready", bytes } });
        } catch (error) {
          if (cancelled) return;
          setResult({
            file: chosenFile,
            password,
            pdf:
              error instanceof PdfPasswordError
                ? { status: "locked", incorrect: password !== "" }
                : { status: "error" },
          });
        }
      }
      void read(file);
      return function cancelRead() {
        cancelled = true;
      };
    },
    [file, password],
  );

  const pdf: UnlockedPdf = !file
    ? { status: "empty" }
    : result?.file === file && result.password === password
      ? result.pdf
      : { status: "reading" };

  function unlock(nextPassword: string) {
    if (file) setAttempt({ file, password: nextPassword });
  }

  return { pdf, unlock };
}
