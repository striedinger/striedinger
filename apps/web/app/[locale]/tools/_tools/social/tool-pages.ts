import type { ToolPageLoaders } from "../tool-page-types";

export const socialToolPages: ToolPageLoaders = {
  "social-image-maker": function loadSocialImageMaker() {
    return import("./social-image-maker/social-image-maker-page");
  },
  "social-image-resizer": function loadSocialImageResizer() {
    return import("./social-image-resizer/social-image-resizer-page");
  },
  "social-character-counter": function loadSocialCharacterCounter() {
    return import("./social-character-counter/social-character-counter-page");
  },
  "caption-formatter": function loadCaptionFormatter() {
    return import("./caption-formatter/caption-formatter-page");
  },
  "thread-splitter": function loadThreadSplitter() {
    return import("./thread-splitter/thread-splitter-page");
  },
};
