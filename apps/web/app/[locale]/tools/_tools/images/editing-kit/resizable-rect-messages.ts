export const resizableRectMessageKeys = [
  "Use the arrow keys to move the box. Hold Alt to resize it.",
  "Use the arrow keys to move the box. Hold Option to resize it.",
] as const;

export type ResizableRectMessageKey = (typeof resizableRectMessageKeys)[number];
