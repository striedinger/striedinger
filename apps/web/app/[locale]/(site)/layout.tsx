import type { ReactNode } from "react";

import "./site.css";

export default function SiteLayout<Props extends { readonly children: ReactNode }>({
  children,
}: Readonly<Props>) {
  return children;
}
