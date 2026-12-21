const routeColors: Readonly<Record<string, string>> = {
  "1": "#EE352E",
  "2": "#EE352E",
  "3": "#EE352E",
  "4": "#00933C",
  "5": "#00933C",
  "6": "#00933C",
  "7": "#B933AD",
  A: "#0039A6",
  C: "#0039A6",
  E: "#0039A6",
  B: "#FF6319",
  D: "#FF6319",
  F: "#FF6319",
  M: "#FF6319",
  G: "#6CBE45",
  J: "#996633",
  Z: "#996633",
  L: "#A7A9AC",
  N: "#FCCC0A",
  Q: "#FCCC0A",
  R: "#FCCC0A",
  W: "#FCCC0A",
  S: "#808183",
  SI: "#0039A6",
};

const darkTextRoutes = new Set(["N", "Q", "R", "W"]);

export function getRouteColor(route: string): string {
  return routeColors[route] ?? "#808183";
}

export function getRouteTextColor(route: string): string {
  return darkTextRoutes.has(route) ? "#1a1a1a" : "#ffffff";
}

export function groupRoutesByColor(
  routes: readonly string[],
): ReadonlyArray<readonly [color: string, routes: readonly string[]]> {
  const routesByColor = new Map<string, string[]>();
  for (const route of routes) {
    const color = getRouteColor(route);
    routesByColor.set(color, [...(routesByColor.get(color) ?? []), route]);
  }
  return [...routesByColor.entries()];
}
