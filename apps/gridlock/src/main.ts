import { resolveLocale } from "@workspace/i18n";
import { createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { GridlockApp } from "./components/gridlock-app";
import { loadLabels } from "./messages/load-labels";
import "./gridlock.css";

const locale = resolveLocale(navigator.languages);
const labels = await loadLabels(locale);
document.documentElement.lang = locale;
document.title = labels.title;

const root = document.querySelector("#root");
if (root !== null) {
  createRoot(root).render(createElement(StrictMode, null, createElement(GridlockApp, { labels })));
}
