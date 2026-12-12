import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDeveloperToolsTranslator } from "../../../../../../messages/tools/developer/get-translator";
import { keyboardTesterMessageKeys } from "./keyboard-tester-messages";
import { LazyKeyboardTester } from "./lazy-keyboard-tester";

export default async function KeyboardTesterPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDeveloperToolsTranslator(locale);
  return <LazyKeyboardTester messages={pickMessages(translate, keyboardTesterMessageKeys)} />;
}
