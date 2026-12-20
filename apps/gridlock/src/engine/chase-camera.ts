import type { CityMap } from "../map/city-map";
import type { KartPose } from "./kart-entity";

export interface ChaseInput {
  readonly pose: KartPose;
  readonly lookBack: boolean;
  readonly speedRatio: number;
  readonly portrait: boolean;
}

export interface CameraView {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly fov: number;
}

export class ChaseCamera {
  private readonly map: CityMap;
  private positionX = 0;
  private positionY = 30;
  private positionZ = 0;
  private fov = 68;
  private heading = 0;
  private shakeAmount = 0;
  private initialized = false;

  constructor(map: CityMap) {
    this.map = map;
  }

  shake(amount: number): void {
    this.shakeAmount = Math.min(1.2, Math.max(this.shakeAmount, amount));
  }

  reset(): void {
    this.initialized = false;
  }

  follow(input: ChaseInput, deltaTime: number): CameraView {
    const { pose } = input;
    const wanted = pose.heading + (input.lookBack ? Math.PI : 0);
    let turn = wanted - this.heading;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    const snap = !this.initialized || Math.abs(turn) > 2.5;
    this.heading = snap ? wanted : this.heading + turn * (1 - Math.exp(-deltaTime * 5.5));
    const distance = (input.portrait ? 7.2 : 6.1) + input.speedRatio * 1.4;
    const height = (input.portrait ? 3.4 : 2.7) + input.speedRatio * 0.25;
    const forwardX = Math.sin(this.heading);
    const forwardZ = Math.cos(this.heading);
    const clear = this.map.raycast(pose.x, pose.z, -forwardX, -forwardZ, distance + 0.8) - 0.8;
    const reach = Math.max(1.8, Math.min(distance, clear));
    const backX = -forwardX * reach;
    const backZ = -forwardZ * reach;
    const goalX = pose.x + backX;
    const goalY = pose.y + height;
    const goalZ = pose.z + backZ;
    if (snap) {
      this.positionX = goalX;
      this.positionY = goalY;
      this.positionZ = goalZ;
      this.fov = (input.portrait ? 78 : 68) + input.speedRatio * 12;
    } else {
      const blend = 1 - Math.exp(-deltaTime * 9);
      this.positionX += (goalX - this.positionX) * blend;
      this.positionY += (goalY - this.positionY) * (1 - Math.exp(-deltaTime * 6));
      this.positionZ += (goalZ - this.positionZ) * blend;
      this.fov +=
        ((input.portrait ? 78 : 68) + input.speedRatio * 12 - this.fov) *
        (1 - Math.exp(-deltaTime * 4));
    }
    this.initialized = true;
    this.shakeAmount = Math.max(0, this.shakeAmount - deltaTime * 2.6);
    const jitter = this.shakeAmount * this.shakeAmount * 0.6;
    return {
      x: this.positionX + (Math.random() - 0.5) * jitter,
      y: this.positionY + (Math.random() - 0.5) * jitter,
      z: this.positionZ + (Math.random() - 0.5) * jitter,
      targetX: pose.x + forwardX * 5,
      targetY: pose.y + 1.0,
      targetZ: pose.z + forwardZ * 5,
      fov: this.fov,
    };
  }

  orbit(time: number, portrait: boolean): CameraView {
    const angle = time * 0.05;
    const radius = portrait ? 460 : 380;
    this.initialized = false;
    return {
      x: -300 + Math.sin(angle) * radius,
      y: 210,
      z: 150 + Math.cos(angle) * radius,
      targetX: -300,
      targetY: 40,
      targetZ: 150,
      fov: portrait ? 75 : 55,
    };
  }
}
