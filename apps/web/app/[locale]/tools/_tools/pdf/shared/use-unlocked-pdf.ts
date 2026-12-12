"use client";

import { useEffect, useState } from "react";

import { PdfPasswordError, readPdfBytes } from "./read-pdf-bytes";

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

export function useUnlockedPdf(file: File | undefined) {
  const [attempt, setAttempt] = useState<PasswordAttempt>();
  const [result, setResult] = useState<ReadResult>();
  const password = attempt && attempt.file === file ? attempt.password : "";

  useEffect(
    function readChosenPdf() {
      if (!file) return undefined;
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
