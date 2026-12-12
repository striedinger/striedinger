"use client";
import type * as React from "react";

import { ToolError, type ToolErrorProps } from "../components/tool-error";
import "./[locale]/(site)/site.css";

export default function GlobalError<Props extends ToolErrorProps>(
  props: Readonly<Props>,
): React.JSX.Element {
  return (
    <html lang="en">
      <head>
        <title>Something went wrong | Hugo Striedinger</title>
      </head>
      <body>
        <ToolError {...props} />
      </body>
    </html>
  );
}
