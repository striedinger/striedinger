type HistoryTraversalHandler = (event: Readonly<PopStateEvent>) => void;

interface HistoryTraversalRegistry {
  readonly handlers: Set<HistoryTraversalHandler>;
  isListening: boolean;
}

const registryKey = "iosHistoryTraversalRegistry";

function getRegistry(): HistoryTraversalRegistry {
  const host = globalThis as typeof globalThis & {
    [registryKey]?: HistoryTraversalRegistry;
  };
  host[registryKey] ??= { handlers: new Set(), isListening: false };
  return host[registryKey];
}

function runHandlers(event: Readonly<PopStateEvent>) {
  for (const handler of getRegistry().handlers) handler(event);
}

export function listenForHistoryTraversal() {
  const registry = getRegistry();
  if (registry.isListening) return;
  registry.isListening = true;
  window.addEventListener("popstate", runHandlers);
}

export function handleHistoryTraversal(handler: HistoryTraversalHandler) {
  listenForHistoryTraversal();
  const { handlers } = getRegistry();
  handlers.add(handler);
  return function stopHandlingHistoryTraversal() {
    handlers.delete(handler);
  };
}
