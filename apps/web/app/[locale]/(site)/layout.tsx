import type { ReactNode } from "react";

import "./site.css";

export default function SiteLayout({ children }: Readonly<{ children: ReactNode }>) {
  return children;
}
