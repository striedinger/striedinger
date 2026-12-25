import type { Point } from "drawesome";

import type { BoardPosition, LiveUpdate } from "./live-update";
import type { StrokeStyle } from "./shared-stroke";

const sendIntervalMilliseconds = 50;

export class LiveSender {
  #key = 0;
  #position: BoardPosition | null = null;
  #points: Point[] = [];
  readonly #send: <UpdateType extends LiveUpdate>(update: Readonly<UpdateType>) => void;
  #style: StrokeStyle | null = null;
  #timeoutId: ReturnType<typeof setTimeout> | undefined;

  constructor(send: <UpdateType extends LiveUpdate>(update: Readonly<UpdateType>) => void) {
    this.#send = send;
  }

  startStroke(style: StrokeStyle) {
    this.#key += 1;
    this.#style = style;
    this.#points = [];
  }

  finishStroke() {
    this.#clearStroke();
    this.#scheduleFlush();
  }

  moveTo(position: BoardPosition | null) {
    this.#position = position;
    if (position && this.#style) this.#points.push([position.x, position.y, 0.5]);
    this.#scheduleFlush();
  }

  stop() {
    clearTimeout(this.#timeoutId);
    this.#timeoutId = undefined;
    this.#clearStroke();
  }

  #clearStroke() {
    this.#style = null;
    this.#points = [];
  }

  #scheduleFlush() {
    this.#timeoutId ??= setTimeout(() => {
      this.#flush();
    }, sendIntervalMilliseconds);
  }

  #flush() {
    this.#timeoutId = undefined;
    this.#send({
      position: this.#position,
      stroke: this.#style && { key: this.#key, points: this.#points, style: this.#style },
    });
    this.#points = [];
  }
}
