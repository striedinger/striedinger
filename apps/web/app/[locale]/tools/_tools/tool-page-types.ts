import type { Locale } from "@workspace/i18n";
import type { ReactNode } from "react";

export interface ToolPageProps {
  locale: Locale;
}

type ToolPageComponent = (props: ToolPageProps) => Promise<ReactNode> | ReactNode;

/**
 * Loads each tool's server page by slug. A tool's code is imported only when its page
 * renders, so a page ships only its own client components.
 */
export type ToolPageLoaders = Readonly<
  Record<string, () => Promise<{ default: ToolPageComponent }>>
>;
