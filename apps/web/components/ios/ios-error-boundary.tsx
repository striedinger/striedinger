"use client";

import type { ErrorInfo, ReactNode } from "react";

import { Component } from "react";

interface IosErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: unknown) => void;
  resetKey?: unknown;
}

interface IosErrorBoundaryState {
  hasError: boolean;
  resetKey: unknown;
}

export class IosErrorBoundary extends Component<IosErrorBoundaryProps, IosErrorBoundaryState> {
  override state: IosErrorBoundaryState = { hasError: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<IosErrorBoundaryState> {
    return { hasError: true };
  }

  static getDerivedStateFromProps(
    props: IosErrorBoundaryProps,
    state: IosErrorBoundaryState,
  ): Partial<IosErrorBoundaryState> | null {
    return props.resetKey === state.resetKey ? null : { hasError: false, resetKey: props.resetKey };
  }

  override componentDidCatch(error: unknown, errorInfo: ErrorInfo) {
    // oxlint-disable-next-line no-console
    console.error(error, errorInfo.componentStack);
    this.props.onError?.(error);
  }

  override render() {
    return this.state.hasError ? (this.props.fallback ?? null) : this.props.children;
  }
}
