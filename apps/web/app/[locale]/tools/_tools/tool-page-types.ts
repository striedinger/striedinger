import type { Locale } from "@workspace/i18n";
import type { ReactNode } from "react";

export interface ToolPageProps {
  locale: Locale;
}

type ToolPageComponent = (props: ToolPageProps) => Promise<ReactNode> | ReactNode;

export type ToolPageLoaders = Readonly<
  Record<string, () => Promise<{ default: ToolPageComponent }>>
>;
