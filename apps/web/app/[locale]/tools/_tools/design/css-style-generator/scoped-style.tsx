import type * as React from "react";
export function ScopedStyle({ css }: { readonly css: string }): React.JSX.Element {
  return <style>{css}</style>;
}
