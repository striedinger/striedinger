"use client";

import { useRef, useState } from "react";

import { maximumPdfBytes, readPdfSource, type PdfSource } from "./read-pdf-source";
import { PdfPasswordError } from "./run-qpdf";

type PdfSourceProblem = "password" | "wrong-password" | "too-large" | "unreadable";

export interface PdfSourceState {
  readonly file: File | undefined;
  readonly isLoading: boolean;
  readonly problem: PdfSourceProblem | undefined;
  readonly source: PdfSource | undefined;
}

const emptyState: PdfSourceState = {
  file: undefined,
  isLoading: false,
  problem: undefined,
  source: undefined,
};

function isPdfFile(file: File) {
  return file.type === "application/pdf" || /\.pdf$/iu.test(file.name);
}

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
    const pdf = files.find(function findIsPdfFile(entryValue) {
      return isPdfFile(entryValue);
    });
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
