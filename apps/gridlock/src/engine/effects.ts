import {
  AdditiveBlending,
  DynamicDrawUsage,
  InstancedMesh,
  MeshBasicMaterial,
  NormalBlending,
  Object3D,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  type Texture,
} from "three";

import type { SceneTarget } from "./scene-target";

import { createGlowTexture } from "./city-textures";

export interface ParticleOptions {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly color: number;
  readonly size: number;
  readonly life: number;
  readonly velocityX?: number;
  readonly velocityY?: number;
  readonly velocityZ?: number;
  readonly gravity?: number;
  readonly additive?: boolean;
  readonly growth?: number;
  readonly opacity?: number;
}

interface Particle {
  readonly sprite: Sprite;
  readonly material: SpriteMaterial;
  active: boolean;
  life: number;
  maximumLife: number;
  velocityX: number;
  velocityY: number;
  velocityZ: number;
  gravity: number;
  size: number;
  growth: number;
  opacity: number;
}

export class ParticleSystem {
  private readonly particles: Particle[] = [];
  private readonly scene: SceneTarget;
  private readonly texture: Texture = createGlowTexture();
  private readonly limit: number;
  private cursor = 0;

  constructor(scene: SceneTarget, limit: number) {
    this.scene = scene;
    this.limit = limit;
  }

  private findIdle(): Particle | undefined {
    for (const candidate of this.particles) if (!candidate.active) return candidate;
    return undefined;
  }

  emit(options: ParticleOptions): void {
    let particle = this.findIdle();
    if (particle === undefined) {
      if (this.particles.length < this.limit) {
        const material = new SpriteMaterial({
          map: this.texture,
          transparent: true,
          depthWrite: false,
        });
        const sprite = new Sprite(material);
        this.scene.add(sprite);
        particle = {
          sprite,
          material,
          active: false,
          life: 0,
          maximumLife: 1,
          velocityX: 0,
          velocityY: 0,
          velocityZ: 0,
          gravity: 0,
          size: 1,
          growth: 1,
          opacity: 1,
        };
        this.particles.push(particle);
      } else {
        particle = this.particles[this.cursor % this.particles.length];
        this.cursor += 1;
        if (particle === undefined) return;
      }
    }
    particle.active = true;
    particle.sprite.visible = true;
    particle.material.color.setHex(options.color);
    particle.material.blending = options.additive === true ? AdditiveBlending : NormalBlending;
    particle.sprite.position.set(options.x, options.y, options.z);
    particle.life = options.life;
    particle.maximumLife = options.life;
    particle.velocityX = options.velocityX ?? 0;
    particle.velocityY = options.velocityY ?? 0;
    particle.velocityZ = options.velocityZ ?? 0;
    particle.gravity = options.gravity ?? 0;
    particle.size = options.size;
    particle.growth = options.growth ?? 1.6;
    particle.opacity = options.opacity ?? 0.9;
  }

  update(deltaTime: number): void {
    for (const particle of this.particles) {
      if (!particle.active) continue;
      particle.life -= deltaTime;
      if (particle.life <= 0) {
        particle.active = false;
        particle.sprite.visible = false;
        continue;
      }
      const age = 1 - particle.life / particle.maximumLife;
      particle.velocityY -= particle.gravity * deltaTime;
      particle.sprite.position.x += particle.velocityX * deltaTime;
      particle.sprite.position.y += particle.velocityY * deltaTime;
      particle.sprite.position.z += particle.velocityZ * deltaTime;
      particle.sprite.scale.setScalar(particle.size * (1 + age * particle.growth));
      particle.material.opacity = (1 - age) * particle.opacity;
    }
  }
}

export class SkidMarks {
  private readonly mesh: InstancedMesh;
  private readonly dummy = new Object3D();
  private cursor = 0;
  private readonly capacity: number;

  constructor(scene: SceneTarget, capacity: number) {
    this.capacity = capacity;
    const geometry = new PlaneGeometry(0.28, 1);
    geometry.rotateX(-Math.PI / 2);
    this.mesh = new InstancedMesh(
      geometry,
      new MeshBasicMaterial({
        color: 0x111111,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -8,
      }),
      capacity,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    for (let index = 0; index < capacity; index += 1)
      this.mesh.setMatrixAt(index, this.dummy.matrix);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  add(x: number, z: number, heading: number, length: number): void {
    this.dummy.position.set(x, 0.11, z);
    this.dummy.rotation.set(0, heading, 0);
    this.dummy.scale.set(1, 1, Math.max(0.3, length));
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(this.cursor % this.capacity, this.dummy.matrix);
    this.cursor += 1;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export const sparkColors = {
  blue: 0x3fa9ff,
  orange: 0xff7b1a,
  purple: 0xc04dff,
  gold: 0xffe14d,
  white: 0xffffff,
} as const;

export function chargeColor(tier: number): number {
  if (tier >= 3) return sparkColors.purple;
  if (tier === 2) return sparkColors.orange;
  if (tier === 1) return sparkColors.blue;
  return 0xd8d8d8;
}
