import type { CityMap } from "../map/city-map";

const itemKinds = [
  "pizza",
  "hubcap",
  "pigeon",
  "espresso",
  "triple",
  "taxi",
  "blackout",
  "gator",
] as const;

export type ItemKind = (typeof itemKinds)[number];

export type ProjectileKind = "pizza" | "hubcap" | "pigeon";

const itemOdds: Readonly<Record<ItemKind, number>> = {
  pizza: 16,
  hubcap: 20,
  pigeon: 18,
  espresso: 14,
  triple: 8,
  taxi: 8,
  blackout: 6,
  gator: 10,
};

export function pickItem(random: () => number): ItemKind {
  let total = 0;
  for (const kind of itemKinds) total += itemOdds[kind];
  let roll = random() * total;
  for (const kind of itemKinds) {
    roll -= itemOdds[kind];
    if (roll < 0) return kind;
  }
  return "espresso";
}

export function isProjectileKind(value: unknown): value is ProjectileKind {
  return value === "pizza" || value === "hubcap" || value === "pigeon";
}

export interface ProjectileLaunch {
  readonly id: string;
  readonly kind: ProjectileKind;
  readonly ownerId: string;
  readonly x: number;
  readonly z: number;
  readonly directionX: number;
  readonly directionZ: number;
  readonly speed: number;
  readonly targetId: string | null;
}

export interface ProjectileTarget {
  readonly x: number;
  readonly z: number;
}

const lifetimes: Readonly<Record<ProjectileKind, number>> = { pizza: 50, hubcap: 6, pigeon: 9 };

export class ProjectileBody {
  readonly id: string;
  readonly kind: ProjectileKind;
  readonly ownerId: string;
  readonly targetId: string | null;
  x: number;
  z: number;
  y: number;
  directionX: number;
  directionZ: number;
  readonly speed: number;
  life: number;
  grace = 0.35;

  constructor(launch: ProjectileLaunch) {
    this.id = launch.id;
    this.kind = launch.kind;
    this.ownerId = launch.ownerId;
    this.targetId = launch.targetId;
    this.x = launch.x;
    this.z = launch.z;
    this.y = launch.kind === "pigeon" ? 2.4 : launch.kind === "hubcap" ? 0.45 : 0.15;
    this.directionX = launch.directionX;
    this.directionZ = launch.directionZ;
    this.speed = launch.speed;
    this.life = lifetimes[launch.kind];
  }

  get hitRadius(): number {
    return this.kind === "pizza" ? 1.7 : 1.9;
  }

  step(deltaTime: number, target: ProjectileTarget | null, map: CityMap): boolean {
    this.life -= deltaTime;
    this.grace -= deltaTime;
    if (this.kind === "pizza") return false;
    if (this.kind === "pigeon" && target !== null) {
      const current = Math.atan2(this.directionX, this.directionZ);
      const wanted = Math.atan2(target.x - this.x, target.z - this.z);
      let turn = wanted - current;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      const limit = 4 * deltaTime;
      const next = current + Math.max(-limit, Math.min(limit, turn));
      this.directionX = Math.sin(next);
      this.directionZ = Math.cos(next);
      const distance = Math.hypot(target.x - this.x, target.z - this.z);
      const height = distance < 12 ? 0.8 : 3;
      this.y += (height - this.y) * Math.min(1, deltaTime * 3);
    }
    this.x += this.directionX * this.speed * deltaTime;
    this.z += this.directionZ * this.speed * deltaTime;
    if (this.kind !== "hubcap") return false;
    const [contact] = map.contacts(this.x, this.z, 0.55);
    if (contact === undefined) return false;
    this.x += contact.normalX * contact.depth;
    this.z += contact.normalZ * contact.depth;
    const into = this.directionX * contact.normalX + this.directionZ * contact.normalZ;
    if (into >= 0) return false;
    this.directionX -= 2 * into * contact.normalX;
    this.directionZ -= 2 * into * contact.normalZ;
    return true;
  }
}
