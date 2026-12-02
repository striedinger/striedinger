"use client";

import { useRef, useState } from "react";

import { maximumPdfBytes, readPdfSource, type PdfSource } from "./read-pdf-source";
import { PdfPasswordError } from "./run-qpdf";

type PdfSourceProblem = "password" | "wrong-password" | "too-large" | "unreadable";

export interface PdfSourceState {
  file: File | undefined;
  isLoading: boolean;
  problem: PdfSourceProblem | undefined;
  source: PdfSource | undefined;
}

const emptyState: PdfSourceState = {
  file: undefined,
  isLoading: false,
  problem: undefined,
  source: undefined,
};

/** Whether a dropped or chosen file looks like a PDF. */
function isPdfFile(file: File) {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

/**
 * Opens one PDF chosen by the person, asks for its password when it is encrypted, and keeps
 * the decrypted bytes in memory only.
 */
export function usePdfSource() {
  const [state, setState] = useState<PdfSourceState>(emptyState);
  const requestIdRef = useRef(0);

  async function open(file: File, password: string) {
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;
    if (file.size > maximumPdfBytes) {
      setState({ file, isLoading: false, problem: "too-large", source: undefined });
      return;
    }
    setState(function startLoading(previous) {
      return {
        file,
        isLoading: true,
        problem: previous.file === file ? previous.problem : undefined,
        source: undefined,
      };
    });
    try {
      const source = await readPdfSource(file, password);
      if (requestId !== requestIdRef.current) return;
      setState({ file, isLoading: false, problem: undefined, source });
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      const problem: PdfSourceProblem =
        error instanceof PdfPasswordError
          ? password
            ? "wrong-password"
            : "password"
          : "unreadable";
      setState({ file, isLoading: false, problem, source: undefined });
    }
  }

  function selectFiles(files: readonly File[]) {
    const pdf = files.find(isPdfFile);
    if (pdf) void open(pdf, "");
  }

  function submitPassword(password: string) {
    if (state.file) void open(state.file, password);
  }

  function clear() {
    requestIdRef.current += 1;
    setState(emptyState);
  }

  return { ...state, clear, selectFiles, submitPassword };
}
