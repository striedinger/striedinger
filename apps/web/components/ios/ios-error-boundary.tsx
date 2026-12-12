"use client";

import type { ErrorInfo, ReactNode } from "react";

import { Component } from "react";

interface IosErrorBoundaryProps {
  readonly children: ReactNode;
  readonly fallback?: ReactNode;
  readonly onError?: (error: unknown) => void;
  readonly resetKey?: unknown;
}

interface IosErrorBoundaryState {
  readonly hasError: boolean;
  readonly resetKey: unknown;
}

export class IosErrorBoundary extends Component<IosErrorBoundaryProps, IosErrorBoundaryState> {
  override state: IosErrorBoundaryState = { hasError: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<IosErrorBoundaryState> {
    return { hasError: true };
  }

  static getDerivedStateFromProps<Props extends IosErrorBoundaryProps>(
    props: Readonly<Props>,
    state: IosErrorBoundaryState,
  ): Partial<IosErrorBoundaryState> | null {
    return props.resetKey === state.resetKey ? null : { hasError: false, resetKey: props.resetKey };
  }

  override componentDidCatch(error: unknown, errorInfo: Readonly<ErrorInfo>) {
    globalThis.reportError(
      new Error(errorInfo.componentStack ?? "Component failed", { cause: error }),
    );
    this.props.onError?.(error);
  }

  override render() {
    return this.state.hasError ? (this.props.fallback ?? null) : this.props.children;
  }
}
