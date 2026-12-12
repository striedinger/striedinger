import type { CSSProperties } from "react";
declare module "react" {
  interface CSSProperties {
    "--ios-content-width"?: CSSProperties["width"];
    "--tool-slider-track"?: CSSProperties["background"];
  }
}
