import type * as React from "react";

import type { GridlockLabels } from "./types";

import { GridlockGame } from "./gridlock-game";

interface GridlockAppProps {
  readonly labels: GridlockLabels;
}

export function GridlockApp({ labels }: GridlockAppProps): React.JSX.Element {
  return (
    <main className="relative h-dvh w-full overflow-hidden select-none">
      <h1 className="sr-only">{labels.title}</h1>
      <GridlockGame labels={labels} />
    </main>
  );
}
