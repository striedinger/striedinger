import type { CanvasSnapshot } from "./shared-stroke";

export class CanvasClock {
  #offset = 0;
  #synchronizedAt = 0;

  now() {
    return Date.now() + this.#offset;
  }

  synchronize(snapshot: CanvasSnapshot) {
    if (snapshot.now <= this.#synchronizedAt) return;
    this.#synchronizedAt = snapshot.now;
    this.#offset = snapshot.now - Date.now();
  }
}
