/** Renders generated CSS, built only from numbers and formatted colors, for a live preview. */
export function ScopedStyle({ css }: { css: string }) {
  return <style>{css}</style>;
}
