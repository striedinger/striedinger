import type { ReadonlyValue } from "../lib/values";
import type { KartControls } from "./kart-physics";

const steerLeftKeys = new Set(["ArrowLeft", "KeyA"]);
const steerRightKeys = new Set(["ArrowRight", "KeyD"]);
const throttleKeys = new Set(["ArrowUp", "KeyW"]);
const brakeKeys = new Set(["ArrowDown", "KeyS"]);
const driftKeys = new Set(["Space", "ShiftLeft", "ShiftRight", "KeyK"]);
const itemKeys = new Set(["KeyE", "KeyX", "KeyJ", "Enter", "ControlLeft", "ControlRight"]);
const capturedKeys = new Set([
  ...steerLeftKeys,
  ...steerRightKeys,
  ...throttleKeys,
  ...brakeKeys,
  ...driftKeys,
  "KeyC",
]);

export class GameInput {
  private readonly pressed = new Set<string>();
  private itemRequested = false;
  private touchSteer = 0;
  private touchDrift = false;
  private touchBrake = false;
  private touchGas = false;
  private touchActive = false;
  private tiltSteer = 0;
  private tiltEnabled = false;
  private keyboardSteer = 0;
  private gamepadItemHeld = false;
  enabled = false;

  readonly handleKeyDown = <Key extends KeyboardEvent>(event: ReadonlyValue<Key>): void => {
    if (!this.enabled) return;
    if (capturedKeys.has(event.code)) event.preventDefault();
    if (itemKeys.has(event.code) && !event.repeat) this.itemRequested = true;
    this.pressed.add(event.code);
  };

  readonly handleKeyUp = <Key extends KeyboardEvent>(event: ReadonlyValue<Key>): void => {
    this.pressed.delete(event.code);
  };

  readonly handleBlur = (): void => {
    this.pressed.clear();
    this.touchDrift = false;
    this.touchBrake = false;
    this.touchGas = false;
    this.touchSteer = 0;
  };

  readonly handleOrientation = <Orientation extends DeviceOrientationEvent>(
    event: ReadonlyValue<Orientation>,
  ): void => {
    if (!this.tiltEnabled) return;
    const landscape = window.innerWidth > window.innerHeight;
    const angle = screen.orientation.angle;
    const raw = landscape
      ? (event.beta ?? 0) * (angle === 270 || angle === -90 ? -1 : 1)
      : (event.gamma ?? 0);
    const steer = raw / 28;
    this.tiltSteer = Math.max(-1, Math.min(1, Math.abs(steer) < 0.06 ? 0 : steer));
  };

  attach(): void {
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleBlur);
    window.addEventListener("deviceorientation", this.handleOrientation);
  }

  detach(): void {
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleBlur);
    window.removeEventListener("deviceorientation", this.handleOrientation);
  }

  setTouchSteer(value: number): void {
    this.touchActive = true;
    this.touchSteer = Math.max(-1, Math.min(1, value));
  }

  setTouchDrift(held: boolean): void {
    this.touchActive = true;
    this.touchDrift = held;
  }

  setTouchBrake(held: boolean): void {
    this.touchActive = true;
    this.touchBrake = held;
  }

  setTouchGas(held: boolean): void {
    this.touchActive = true;
    this.touchGas = held;
  }

  setTilt(enabled: boolean): void {
    this.tiltEnabled = enabled;
    this.tiltSteer = 0;
  }

  requestItem(): void {
    this.touchActive = true;
    this.itemRequested = true;
  }

  consumeItemRequest(): boolean {
    const requested = this.itemRequested;
    this.itemRequested = false;
    return requested;
  }

  get lookingBack(): boolean {
    return this.pressed.has("KeyC");
  }

  get usesTouch(): boolean {
    return this.touchActive;
  }

  read(deltaTime: number): KartControls {
    const pad = this.readGamepad();
    const keyTarget = (this.isAny(steerRightKeys) ? 1 : 0) - (this.isAny(steerLeftKeys) ? 1 : 0);
    const rate = keyTarget === 0 ? 9 : 6;
    this.keyboardSteer += Math.max(
      -rate * deltaTime,
      Math.min(rate * deltaTime, keyTarget - this.keyboardSteer),
    );
    const touchSteer = this.tiltEnabled ? this.tiltSteer : this.touchSteer;
    const keyboardActive = keyTarget !== 0 || Math.abs(this.keyboardSteer) > 0.01;
    const fallbackSteer = keyboardActive ? this.keyboardSteer : touchSteer;
    const steer = Math.abs(pad.steer) > 0.05 ? pad.steer : fallbackSteer;
    const brake = this.isAny(brakeKeys) || this.touchBrake || pad.brake;
    const keyboardThrottle = this.isAny(throttleKeys) ? 1 : 0;
    const touchThrottle = (this.touchGas || this.touchDrift) && !brake ? 1 : 0;
    return {
      steer: Math.max(-1, Math.min(1, steer)),
      throttle: Math.max(keyboardThrottle, touchThrottle, pad.throttle),
      brake,
      drift: this.isAny(driftKeys) || this.touchDrift || pad.drift,
    };
  }

  private isAny(keys: ReadonlySet<string>): boolean {
    for (const key of keys) if (this.pressed.has(key)) return true;
    return false;
  }

  private readGamepad(): KartControls {
    const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (pad === null) continue;
      const axis = pad.axes[0] ?? 0;
      const pressed = (index: number) => pad.buttons[index]?.pressed === true;
      const value = (index: number) => pad.buttons[index]?.value ?? 0;
      const itemHeld = pressed(2) || pressed(4);
      if (itemHeld && !this.gamepadItemHeld) this.itemRequested = true;
      this.gamepadItemHeld = itemHeld;
      return {
        steer: Math.abs(axis) < 0.12 ? 0 : axis,
        throttle: Math.max(value(7), pressed(0) ? 1 : 0),
        brake: value(6) > 0.3 || pressed(1),
        drift: pressed(5),
      };
    }
    return { steer: 0, throttle: 0, brake: false, drift: false };
  }
}
