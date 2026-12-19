export type Accessory =
  | "cat-ears"
  | "beak"
  | "chef-hat"
  | "cab-cap"
  | "crown"
  | "round-ears"
  | "beanie"
  | "conductor-hat";

export interface Racer {
  readonly name: string;
  readonly bodyColor: number;
  readonly trimColor: number;
  readonly skinColor: number;
  readonly shirtColor: number;
  readonly accessory: Accessory;
  readonly topSpeed: number;
  readonly acceleration: number;
  readonly handling: number;
  readonly weight: number;
}

export const racers: readonly Racer[] = [
  {
    name: "Bodega Cat",
    bodyColor: 0xff8a1f,
    trimColor: 0xffd34d,
    skinColor: 0xf29a3a,
    shirtColor: 0x2b2b2b,
    accessory: "cat-ears",
    topSpeed: 1,
    acceleration: 1,
    handling: 1.04,
    weight: 1,
  },
  {
    name: "Pigeon Pete",
    bodyColor: 0x7d8aa6,
    trimColor: 0x8fe3c0,
    skinColor: 0x9aa3b5,
    shirtColor: 0x6f5aa8,
    accessory: "beak",
    topSpeed: 0.97,
    acceleration: 1.04,
    handling: 1.12,
    weight: 0.85,
  },
  {
    name: "Slice",
    bodyColor: 0xe2402c,
    trimColor: 0xffd23f,
    skinColor: 0xf1c27d,
    shirtColor: 0xffffff,
    accessory: "chef-hat",
    topSpeed: 0.98,
    acceleration: 1.1,
    handling: 1,
    weight: 0.95,
  },
  {
    name: "Cabbie Carla",
    bodyColor: 0xffcc00,
    trimColor: 0x222222,
    skinColor: 0x8d5524,
    shirtColor: 0x2e6fd8,
    accessory: "cab-cap",
    topSpeed: 1.05,
    acceleration: 0.95,
    handling: 0.94,
    weight: 1.2,
  },
  {
    name: "Liberty",
    bodyColor: 0x3fb8a6,
    trimColor: 0x2a7f73,
    skinColor: 0x6fd1bf,
    shirtColor: 0x3fb8a6,
    accessory: "crown",
    topSpeed: 1.05,
    acceleration: 0.92,
    handling: 0.98,
    weight: 1.25,
  },
  {
    name: "Rocco",
    bodyColor: 0x6b4f3a,
    trimColor: 0xd88c9a,
    skinColor: 0x8a7a6a,
    shirtColor: 0xd84a4a,
    accessory: "round-ears",
    topSpeed: 0.96,
    acceleration: 1.08,
    handling: 1.1,
    weight: 0.8,
  },
  {
    name: "Bagel Bea",
    bodyColor: 0xd9a35b,
    trimColor: 0xf4efe3,
    skinColor: 0xc68642,
    shirtColor: 0x7a3fb0,
    accessory: "beanie",
    topSpeed: 1.02,
    acceleration: 1,
    handling: 1,
    weight: 1.05,
  },
  {
    name: "Subway Sal",
    bodyColor: 0x1f9e5a,
    trimColor: 0xf2f2f2,
    skinColor: 0xe0ac69,
    shirtColor: 0x1d3557,
    accessory: "conductor-hat",
    topSpeed: 1,
    acceleration: 1.06,
    handling: 0.98,
    weight: 1.1,
  },
];

export function racerAt(index: number): Racer {
  const racer = racers[((Math.trunc(index) % racers.length) + racers.length) % racers.length];
  if (racer === undefined) throw new RangeError("No racers configured");
  return racer;
}
