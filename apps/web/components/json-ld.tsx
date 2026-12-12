import type * as React from "react";
interface JsonLdProps {
  readonly value: object;
}

export function JsonLd({ value }: JsonLdProps): React.JSX.Element {
  return (
    <script type="application/ld+json">{JSON.stringify(value).replaceAll("<", "\\u003c")}</script>
  );
}
