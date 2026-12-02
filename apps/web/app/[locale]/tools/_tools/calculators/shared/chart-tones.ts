/** System colors a chart series can wear, in the fixed order series take them. */
export const chartTones = {
  blue: { fill: "fill-ios-blue", swatch: "bg-ios-blue", stroke: "stroke-ios-blue" },
  green: { fill: "fill-ios-green", swatch: "bg-ios-green", stroke: "stroke-ios-green" },
  orange: { fill: "fill-ios-orange", swatch: "bg-ios-orange", stroke: "stroke-ios-orange" },
  purple: { fill: "fill-ios-purple", swatch: "bg-ios-purple", stroke: "stroke-ios-purple" },
} as const;

export type ChartTone = keyof typeof chartTones;
