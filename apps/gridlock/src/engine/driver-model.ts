import {
  BoxGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  SphereGeometry,
  TorusGeometry,
  type MeshToonMaterial,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import type { ReadonlyValue } from "../lib/values";
import type { Accessory, Racer } from "./characters";

import { bakeParts, PartList, surfacePoint, type Vector } from "./toon-parts";

export interface DriverModel {
  readonly driver: Group;
  readonly head: Group;
}

interface Outfit {
  readonly sleeves: number;
  readonly hands: number;
  readonly legs: number;
  readonly headRadius: number;
  readonly torchArm: boolean;
}

interface EyeStyle {
  readonly radius: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly size: number;
  readonly iris: number;
  readonly slit: boolean;
}

const headCenter: Vector = [0, 1.45, 0.02];
const shoulderY = 0.78;
const inkColor = 0x1a1420;
const whiteColor = 0xffffff;
const blushColor = 0xff8f9c;

function addEyes(parts: Readonly<PartList>, style: EyeStyle): void {
  for (const side of [-1, 1]) {
    const yaw = side * style.yaw;
    const rotation: Vector = [-style.pitch, yaw, 0];
    parts.addDetail(
      new SphereGeometry(style.size, 16, 12),
      whiteColor,
      surfacePoint(style.radius - style.size * 0.25, yaw, style.pitch),
      rotation,
      [1, 1.2, 0.6],
    );
    parts.addDetail(
      new SphereGeometry(style.size * 0.7, 14, 10),
      style.iris,
      surfacePoint(style.radius + style.size * 0.12, yaw, style.pitch - 0.02),
      rotation,
      [1, 1.1, 0.45],
    );
    parts.addDetail(
      new SphereGeometry(style.size * 0.4, 12, 8),
      inkColor,
      surfacePoint(style.radius + style.size * 0.2, yaw, style.pitch - 0.02),
      rotation,
      style.slit ? [0.45, 1.35, 0.4] : [1, 1.05, 0.4],
    );
    parts.addDetail(
      new SphereGeometry(style.size * 0.18, 8, 6),
      whiteColor,
      surfacePoint(style.radius + style.size * 0.28, yaw + 0.06, style.pitch + 0.07),
      rotation,
    );
  }
}

function addBrows(parts: Readonly<PartList>, radius: number, color: number, tilt: number): void {
  for (const side of [-1, 1]) {
    parts.addDetail(
      new CapsuleGeometry(0.035, 0.16, 4, 8),
      color,
      surfacePoint(radius + 0.01, side * 0.3, 0.42),
      [0, side * 0.3, Math.PI / 2 + side * tilt],
    );
  }
}

function addSmile(parts: Readonly<PartList>, radius: number, width: number): void {
  parts.addDetail(
    new TorusGeometry(width, 0.028, 6, 14, Math.PI),
    0x8a2b2b,
    surfacePoint(radius - 0.02, 0, -0.32),
    [0.3, 0, Math.PI],
  );
}

function addHumanFace(
  parts: Readonly<PartList>,
  racer: Racer,
  hairColor: number,
  iris: number,
): void {
  const radius = 0.6;
  parts.add(
    new SphereGeometry(radius, 28, 20),
    racer.skinColor,
    [0, 0, 0],
    [0, 0, 0],
    [1, 0.97, 0.95],
  );
  addEyes(parts, { radius: 0.56, yaw: 0.3, pitch: 0.08, size: 0.13, iris, slit: false });
  addBrows(parts, 0.56, hairColor, 0.12);
  parts.add(new SphereGeometry(0.09, 12, 8), racer.skinColor, surfacePoint(0.57, 0, -0.08));
  addSmile(parts, 0.57, 0.12);
  for (const side of [-1, 1]) {
    parts.addDetail(
      new SphereGeometry(0.08, 10, 8),
      blushColor,
      surfacePoint(0.55, side * 0.55, -0.15),
      [0, side * 0.55, 0],
      [1, 0.7, 0.3],
    );
    parts.add(
      new SphereGeometry(0.13, 12, 8),
      racer.skinColor,
      [side * 0.58, -0.02, -0.02],
      [0, 0, 0],
      [0.5, 1, 0.8],
    );
  }
}

function addWhiskers(parts: Readonly<PartList>, y: number, z: number, color: number): void {
  for (const side of [-1, 1]) {
    for (let row = -1; row <= 1; row += 1) {
      parts.addDetail(
        new CylinderGeometry(0.012, 0.012, 0.55, 5),
        color,
        [side * 0.36, y + row * 0.06, z],
        [0, -side * 0.35, Math.PI / 2 + side * row * 0.15],
      );
    }
  }
}

function buildCatHead(parts: Readonly<PartList>, racer: Racer): void {
  const fur = racer.skinColor;
  const stripe = 0xb85a12;
  parts.add(new SphereGeometry(0.62, 28, 20), fur, [0, 0, 0], [0, 0, 0], [1.1, 0.95, 1]);
  for (const [yaw, pitch, scale] of [
    [Math.PI - 0.32, 0.38, 1.3],
    [Math.PI, 0.45, 1.6],
    [Math.PI + 0.32, 0.38, 1.3],
    [-0.18, 0.62, 0.9],
    [0, 0.66, 1.1],
    [0.18, 0.62, 0.9],
  ] as const) {
    parts.addDetail(
      new SphereGeometry(0.1, 10, 8),
      stripe,
      surfacePoint(0.6, yaw, pitch),
      [-pitch, yaw, 0],
      [0.45, scale, 0.4],
    );
  }
  for (const side of [-1, 1]) {
    parts.add(
      new SphereGeometry(0.19, 14, 10),
      whiteColor,
      [side * 0.12, -0.2, 0.48],
      [0, 0, 0],
      [1, 0.8, 0.8],
    );
    parts.add(
      new ConeGeometry(0.25, 0.5, 14),
      fur,
      [side * 0.4, 0.52, -0.02],
      [0, 0, -side * 0.38],
      [1, 1, 0.55],
    );
    parts.add(
      new ConeGeometry(0.14, 0.32, 12),
      0xffa9b8,
      [side * 0.39, 0.5, 0.06],
      [0, 0, -side * 0.38],
      [1, 1, 0.4],
    );
  }
  parts.add(
    new SphereGeometry(0.14, 12, 8),
    whiteColor,
    [0, -0.33, 0.42],
    [0, 0, 0],
    [1, 0.7, 0.8],
  );
  parts.add(
    new SphereGeometry(0.075, 10, 8),
    0xff7f96,
    [0, -0.08, 0.63],
    [0, 0, 0],
    [1.3, 0.8, 0.8],
  );
  addEyes(parts, { radius: 0.6, yaw: 0.36, pitch: 0.12, size: 0.16, iris: 0x58c46a, slit: true });
  addWhiskers(parts, -0.16, 0.48, 0x4a3426);
}

function buildPigeonHead(parts: Readonly<PartList>, racer: Racer): void {
  parts.add(
    new SphereGeometry(0.55, 26, 18),
    racer.skinColor,
    [0, 0, 0.04],
    [0, 0, 0],
    [1, 1.02, 1.08],
  );
  parts.add(new TorusGeometry(0.4, 0.16, 10, 22), 0x3fae8c, [0, -0.5, 0], [Math.PI / 2, 0, 0]);
  parts.add(new TorusGeometry(0.44, 0.13, 10, 22), 0x8a5bb5, [0, -0.66, 0], [Math.PI / 2, 0, 0]);
  parts.add(new ConeGeometry(0.11, 0.38, 12), 0x3a3a40, [0, -0.06, 0.74], [Math.PI / 2, 0, 0]);
  parts.add(new SphereGeometry(0.09, 10, 8), 0xf1efe8, [0, 0.03, 0.58], [0, 0, 0], [1.2, 0.8, 1]);
  addEyes(parts, { radius: 0.56, yaw: 0.55, pitch: 0.12, size: 0.13, iris: 0xff8a1f, slit: false });
  for (let feather = -1; feather <= 1; feather += 1) {
    parts.add(
      new ConeGeometry(0.06, 0.25, 6),
      0x5d6880,
      [feather * 0.08, 0.6, -0.05 - Math.abs(feather) * 0.05],
      [-0.3, 0, -feather * 0.4],
    );
  }
}

function buildChefHead(parts: Readonly<PartList>, racer: Racer): void {
  const hair = 0x23160e;
  addHumanFace(parts, racer, hair, 0x4a2c16);
  parts.add(
    new SphereGeometry(0.62, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    hair,
    [0, 0.02, -0.04],
    [-0.35, 0, 0],
  );
  parts.add(new CylinderGeometry(0.47, 0.43, 0.5, 22), whiteColor, [0, 0.62, -0.02]);
  for (const [x, y, z, size] of [
    [-0.26, 0.98, 0, 0.27],
    [0.26, 0.98, 0, 0.27],
    [0, 1.0, 0.22, 0.27],
    [0, 1.0, -0.22, 0.27],
    [0, 1.12, 0, 0.32],
  ] as const) {
    parts.add(new SphereGeometry(size, 16, 12), whiteColor, [x, y, z]);
  }
  for (const side of [-1, 1]) {
    parts.add(
      new CapsuleGeometry(0.06, 0.2, 4, 10),
      hair,
      [side * 0.13, -0.2, 0.56],
      [0, 0, side * 1.15],
    );
    parts.add(new SphereGeometry(0.06, 10, 8), hair, [side * 0.27, -0.12, 0.52]);
  }
  parts.addDetail(new SphereGeometry(0.1, 12, 8), 0xe8a070, surfacePoint(0.6, 0, -0.06));
}

function buildCabbieHead(parts: Readonly<PartList>, racer: Racer): void {
  const hair = 0x24160f;
  addHumanFace(parts, racer, hair, 0x3a2312);
  for (let index = 0; index < 14; index += 1) {
    const yaw = Math.PI * 0.5 + (index / 13) * Math.PI;
    const pitch = index % 2 === 0 ? 0.05 : 0.38;
    parts.add(new SphereGeometry(0.24, 12, 10), hair, surfacePoint(0.6, yaw, pitch));
  }
  parts.add(new SphereGeometry(0.3, 14, 10), hair, surfacePoint(0.62, Math.PI, -0.25));
  parts.add(
    new SphereGeometry(0.64, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    0x2e6fd8,
    [0, 0.1, 0],
    [-0.08, 0, 0],
  );
  parts.add(
    new RoundedBoxGeometry(0.85, 0.06, 0.5, 2, 0.03),
    0xffcc00,
    [0, 0.16, 0.6],
    [-0.1, 0, 0],
  );
  parts.add(new SphereGeometry(0.07, 10, 8), 0xffcc00, [0, 0.74, 0]);
  for (const side of [-1, 1]) {
    parts.add(
      new TorusGeometry(0.1, 0.02, 6, 16),
      0xf2c14e,
      [side * 0.6, -0.22, 0],
      [0, Math.PI / 2, 0],
    );
  }
}

function buildLibertyHead(parts: Readonly<PartList>, racer: Racer): void {
  const robe = racer.bodyColor;
  const shadow = racer.trimColor;
  addHumanFace(parts, racer, shadow, 0x1f5f57);
  parts.add(
    new SphereGeometry(0.63, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    shadow,
    [0, 0, -0.06],
    [-0.55, 0, 0],
  );
  parts.add(new TorusGeometry(0.58, 0.08, 8, 28), robe, [0, 0.34, 0], [Math.PI / 2 - 0.12, 0, 0]);
  for (let ray = 0; ray < 7; ray += 1) {
    const yaw = (ray - 3) * 0.42;
    const base = surfacePoint(0.55, yaw, 0.6);
    parts.add(
      new ConeGeometry(0.08, 0.55, 6),
      0x9be8d9,
      [base[0] * 1.15, base[1] + 0.18, base[2] * 1.15],
      [Math.cos(yaw) * 0.6, 0, -Math.sin(yaw) * 0.6],
    );
  }
}

function buildRatHead(parts: Readonly<PartList>, racer: Racer): void {
  const fur = racer.skinColor;
  const pink = 0xf2a0a8;
  parts.add(new SphereGeometry(0.52, 26, 18), fur, [0, 0, -0.02], [0, 0, 0], [0.95, 0.9, 1.05]);
  parts.add(new SphereGeometry(0.3, 18, 12), fur, [0, -0.12, 0.46], [0, 0, 0], [0.85, 0.75, 1.3]);
  parts.add(new SphereGeometry(0.09, 12, 8), 0xff6f8a, [0, -0.08, 0.86]);
  for (const side of [-1, 1]) {
    parts.add(
      new CylinderGeometry(0.3, 0.3, 0.06, 22),
      fur,
      [side * 0.42, 0.42, -0.08],
      [Math.PI / 2, 0, side * 0.35],
    );
    parts.add(
      new CylinderGeometry(0.21, 0.21, 0.04, 20),
      pink,
      [side * 0.43, 0.42, -0.04],
      [Math.PI / 2, 0, side * 0.35],
    );
    parts.addDetail(new BoxGeometry(0.06, 0.1, 0.03), whiteColor, [side * 0.035, -0.32, 0.66]);
  }
  addEyes(parts, { radius: 0.48, yaw: 0.42, pitch: 0.18, size: 0.09, iris: inkColor, slit: false });
  addWhiskers(parts, -0.12, 0.66, 0x3a3030);
  for (let tuft = -1; tuft <= 1; tuft += 1) {
    parts.add(new ConeGeometry(0.05, 0.2, 6), fur, [tuft * 0.07, 0.5, 0.05], [0.2, 0, -tuft * 0.5]);
  }
}

function buildBagelHead(parts: Readonly<PartList>, racer: Racer): void {
  const hair = 0x6a3d22;
  const beanie = 0xf2b134;
  addHumanFace(parts, racer, hair, 0x3d2614);
  parts.add(new SphereGeometry(0.66, 24, 16), hair, [0, -0.06, -0.12], [0, 0, 0], [1.08, 1, 0.95]);
  for (const side of [-1, 1]) {
    parts.add(
      new SphereGeometry(0.26, 14, 10),
      hair,
      [side * 0.5, -0.32, 0.02],
      [0, 0, 0],
      [0.8, 1.2, 1],
    );
    parts.addDetail(
      new TorusGeometry(0.13, 0.024, 6, 18),
      0x2b2b33,
      surfacePoint(0.62, side * 0.3, 0.08),
      [0, side * 0.3, 0],
    );
  }
  parts.addDetail(new BoxGeometry(0.12, 0.025, 0.03), 0x2b2b33, surfacePoint(0.63, 0, 0.1));
  parts.add(
    new SphereGeometry(0.66, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    beanie,
    [0, 0.12, -0.02],
    [-0.05, 0, 0],
    [1, 1.1, 1],
  );
  parts.add(new TorusGeometry(0.62, 0.1, 8, 28), 0xd18b18, [0, 0.16, -0.02], [Math.PI / 2, 0, 0]);
  parts.add(new TorusGeometry(0.17, 0.09, 10, 18), 0xd9a35b, [0, 0.9, 0], [0.4, 0, 0]);
  for (let seed = 0; seed < 6; seed += 1) {
    const angle = (seed / 6) * Math.PI * 2;
    parts.addDetail(new SphereGeometry(0.025, 6, 4), 0xfaf3e3, [
      Math.cos(angle) * 0.17,
      0.96 + Math.sin(angle) * 0.07,
      Math.sin(angle) * 0.15 + 0.05,
    ]);
  }
}

function buildConductorHead(parts: Readonly<PartList>, racer: Racer): void {
  const hair = 0xb8b8b8;
  const navy = racer.shirtColor;
  addHumanFace(parts, racer, hair, 0x2a3a4a);
  parts.add(
    new SphereGeometry(0.62, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    hair,
    [0, -0.06, -0.08],
    [-0.6, 0, 0],
  );
  parts.add(new SphereGeometry(0.3, 16, 12), hair, [0, -0.36, 0.38], [0, 0, 0], [1.3, 0.9, 0.7]);
  for (const side of [-1, 1]) {
    parts.add(
      new CapsuleGeometry(0.06, 0.22, 4, 10),
      hair,
      [side * 0.13, -0.18, 0.56],
      [0, 0, side * 1.25],
    );
  }
  parts.add(new CylinderGeometry(0.58, 0.62, 0.34, 24), navy, [0, 0.46, 0]);
  parts.add(new CylinderGeometry(0.66, 0.6, 0.1, 24), navy, [0, 0.66, 0.02], [-0.06, 0, 0]);
  parts.add(
    new RoundedBoxGeometry(0.8, 0.06, 0.4, 2, 0.03),
    0x111111,
    [0, 0.33, 0.6],
    [-0.2, 0, 0],
  );
  parts.add(new RoundedBoxGeometry(0.3, 0.14, 0.04, 2, 0.02), 0xffcc00, [0, 0.5, 0.6]);
}

const headBuilders: Readonly<Record<Accessory, (parts: Readonly<PartList>, racer: Racer) => void>> =
  {
    "cat-ears": buildCatHead,
    beak: buildPigeonHead,
    "chef-hat": buildChefHead,
    "cab-cap": buildCabbieHead,
    crown: buildLibertyHead,
    "round-ears": buildRatHead,
    beanie: buildBagelHead,
    "conductor-hat": buildConductorHead,
  };

function outfitFor(racer: Racer): Outfit {
  const dressed: Outfit = {
    sleeves: racer.shirtColor,
    hands: racer.skinColor,
    legs: 0x34405a,
    headRadius: 0.6,
    torchArm: false,
  };
  const outfits: Readonly<Record<Accessory, Outfit>> = {
    "cat-ears": {
      ...dressed,
      sleeves: racer.skinColor,
      hands: whiteColor,
      legs: racer.skinColor,
      headRadius: 0.62,
    },
    beak: {
      ...dressed,
      sleeves: racer.skinColor,
      hands: 0x5d6880,
      legs: 0xe06a6a,
      headRadius: 0.55,
    },
    "chef-hat": { ...dressed, sleeves: whiteColor, legs: 0x3a3a46 },
    crown: { ...dressed, sleeves: racer.bodyColor, legs: racer.bodyColor, torchArm: true },
    "round-ears": {
      ...dressed,
      sleeves: racer.shirtColor,
      hands: 0xf2a0a8,
      legs: 0x3a4a6a,
      headRadius: 0.52,
    },
    "cab-cap": dressed,
    beanie: dressed,
    "conductor-hat": dressed,
  };
  return outfits[racer.accessory];
}

function addTorso(parts: Readonly<PartList>, racer: Racer, outfit: Outfit): void {
  parts.add(
    new CapsuleGeometry(0.42, 0.42, 6, 16),
    racer.shirtColor,
    [0, 0.45, 0],
    [0, 0, 0],
    [1.12, 1, 0.86],
  );
  parts.add(new CylinderGeometry(0.17, 0.2, 0.3, 12), racer.skinColor, [0, 0.98, 0.02]);
  for (const side of [-1, 1]) {
    const hip: Vector = [side * 0.24, 0.08, 0.1];
    const knee: Vector = [side * 0.3, 0.42, 0.78];
    const foot: Vector = [side * 0.26, 0.08, 1.32];
    parts.addLimb(hip, knee, 0.15, outfit.legs);
    parts.addLimb(knee, foot, 0.13, outfit.legs);
    const shoulder: Vector = [side * 0.46, shoulderY, 0.04];
    parts.add(new SphereGeometry(0.18, 12, 10), outfit.sleeves, shoulder);
    if (outfit.torchArm && side > 0) {
      const elbow: Vector = [0.66, 1.18, 0.0];
      const hand: Vector = [0.62, 1.72, 0.12];
      parts.addLimb(shoulder, elbow, 0.12, outfit.sleeves);
      parts.addLimb(elbow, hand, 0.11, outfit.sleeves);
      parts.add(new SphereGeometry(0.14, 12, 10), outfit.hands, hand);
      parts.add(new CylinderGeometry(0.06, 0.04, 0.5, 10), racer.trimColor, [0.62, 1.88, 0.12]);
      parts.add(new CylinderGeometry(0.16, 0.07, 0.16, 14), 0xd9b23a, [0.62, 2.16, 0.12]);
      parts.add(new ConeGeometry(0.15, 0.42, 12), 0xffb32a, [0.62, 2.44, 0.12]);
      continue;
    }
    const elbow: Vector = [side * 0.66, 0.46, 0.5];
    const hand: Vector = [side * 0.3, 0.58, 1.0];
    parts.addLimb(shoulder, elbow, 0.12, outfit.sleeves);
    parts.addLimb(elbow, hand, 0.11, outfit.sleeves);
    parts.add(new SphereGeometry(0.14, 12, 10), outfit.hands, hand);
  }
}

function addOutfitDetails(parts: Readonly<PartList>, racer: Racer): void {
  switch (racer.accessory) {
    case "cat-ears":
      parts.add(
        new TorusGeometry(0.4, 0.09, 8, 18, Math.PI * 1.2),
        racer.skinColor,
        [0.78, 0.95, -0.7],
        [0, Math.PI / 2, -0.5],
      );
      break;
    case "beak":
      for (let feather = -1; feather <= 1; feather += 1) {
        parts.add(
          new RoundedBoxGeometry(0.24, 0.05, 0.7, 2, 0.02),
          0x4f5a70,
          [feather * 0.2, 0.25, -0.68],
          [-0.35, feather * 0.3, 0],
        );
      }
      parts.add(
        new SphereGeometry(0.34, 14, 10),
        0xc9cfdc,
        [0, 0.4, 0.22],
        [0, 0, 0],
        [1, 1.1, 0.6],
      );
      break;
    case "chef-hat":
      parts.add(
        new TorusGeometry(0.22, 0.08, 8, 16),
        0xd62828,
        [0, 0.92, 0.04],
        [Math.PI / 2, 0, 0],
      );
      parts.add(new ConeGeometry(0.12, 0.25, 8), 0xd62828, [0, 0.78, 0.26], [Math.PI, 0, 0]);
      for (const side of [-1, 1]) {
        for (let row = 0; row < 3; row += 1) {
          parts.addDetail(new SphereGeometry(0.04, 8, 6), 0x2b2b33, [
            side * 0.14,
            0.62 - row * 0.18,
            0.37,
          ]);
        }
      }
      break;
    case "crown":
      parts.addLimb([-0.42, 0.85, 0.2], [0.38, 0.12, 0.34], 0.1, racer.trimColor);
      parts.add(
        new ConeGeometry(0.62, 0.7, 18),
        racer.bodyColor,
        [0, 0.0, -0.05],
        [Math.PI, 0, 0],
        [1, 1, 0.8],
      );
      break;
    case "round-ears":
      parts.add(
        new SphereGeometry(0.34, 14, 10),
        racer.shirtColor,
        [0, 0.95, -0.32],
        [0, 0, 0],
        [1.35, 0.7, 0.8],
      );
      parts.add(
        new TorusGeometry(0.55, 0.05, 6, 22, Math.PI * 1.3),
        0xf2a0a8,
        [-0.78, 0.85, -0.75],
        [0, Math.PI / 2, -0.3],
      );
      break;
    case "beanie":
      parts.add(
        new TorusGeometry(0.22, 0.1, 8, 18),
        0xf2b134,
        [0, 0.92, 0.04],
        [Math.PI / 2, 0, 0],
      );
      parts.add(
        new RoundedBoxGeometry(0.16, 0.42, 0.06, 2, 0.03),
        0xf2b134,
        [0.12, 0.62, 0.38],
        [0, 0, 0.2],
      );
      break;
    case "conductor-hat":
      for (let row = 0; row < 3; row += 1) {
        parts.addDetail(new SphereGeometry(0.045, 8, 6), 0xffcc00, [0, 0.66 - row * 0.2, 0.39]);
      }
      parts.add(new RoundedBoxGeometry(0.2, 0.12, 0.04, 2, 0.02), 0xffcc00, [-0.22, 0.72, 0.35]);
      break;
    case "cab-cap":
      parts.add(new RoundedBoxGeometry(0.36, 0.2, 0.04, 2, 0.02), 0xffcc00, [-0.18, 0.66, 0.37]);
      parts.add(new BoxGeometry(0.12, 0.05, 0.05), inkColor, [-0.18, 0.66, 0.39]);
      break;
  }
}

export function createDriverModel<Surface extends MeshToonMaterial>(
  racer: Racer,
  material: ReadonlyValue<Surface>,
): DriverModel {
  const driver = new Group();
  const outfit = outfitFor(racer);
  const bodyParts = new PartList();
  addTorso(bodyParts, racer, outfit);
  addOutfitDetails(bodyParts, racer);
  bakeParts(driver, bodyParts, material);
  const head = new Group();
  head.position.set(headCenter[0], headCenter[1] + (outfit.headRadius - 0.6), headCenter[2]);
  driver.add(head);
  const headParts = new PartList();
  headBuilders[racer.accessory](headParts, racer);
  bakeParts(head, headParts, material);
  return { driver, head };
}
