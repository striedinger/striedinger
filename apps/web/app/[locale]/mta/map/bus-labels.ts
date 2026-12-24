const atlasSize = 1_024;
const columns = 8;
const cellWidth = 128;
const cellHeight = 48;
const cellCount = columns * Math.floor(atlasSize / cellHeight);
const widestText = 118;

export interface BusLabelAtlas {
  readonly canvas: HTMLCanvasElement;
  readonly readCell: (route: string) => number;
  readonly takeChange: () => boolean;
}

export function createBusLabelAtlas(): BusLabelAtlas {
  const canvas = document.createElement("canvas");
  canvas.width = atlasSize;
  canvas.height = atlasSize;
  const context = canvas.getContext("2d");
  const cells = new Map<string, number>();
  let hasChanged = true;

  function drawLabel(route: string): number {
    if (!context) return 0;
    if (cells.size >= cellCount) {
      cells.clear();
      context.clearRect(0, 0, atlasSize, atlasSize);
    }
    const cell = cells.size;
    context.font = "700 38px Helvetica, Arial, sans-serif";
    context.textAlign = "center";
    context.fillStyle = "#ffffff";
    const metrics = context.measureText(route);
    const x = ((cell % columns) + 0.5) * cellWidth;
    const y = (Math.floor(cell / columns) + 0.5) * cellHeight;
    context.fillText(
      route,
      x,
      y + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2,
      widestText,
    );
    const value = cell + Math.min(metrics.width, widestText) / cellWidth;
    cells.set(route, value);
    hasChanged = true;
    return value;
  }

  return {
    canvas,
    readCell(route) {
      return cells.get(route) ?? drawLabel(route);
    },
    takeChange() {
      const wasChanged = hasChanged;
      hasChanged = false;
      return wasChanged;
    },
  };
}
