import type { CSSProperties } from "react";
declare module "react" {
  interface CSSProperties {
    "--ios-content-width"?: CSSProperties["width"];
    "--route-color"?: CSSProperties["color"];
    "--tool-slider-track"?: CSSProperties["background"];
  }
}
