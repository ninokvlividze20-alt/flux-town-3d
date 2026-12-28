import { Group } from 'three';
import { createRng, pick, type Rng } from '../../lib/random';
import {
  BLOCK_COLS,
  CURB_HEIGHT_UNITS,
  DISTRICT_BOUNDS,
  LOT_GROUND_Y_UNITS,
  LOT_WIDTH_UNITS,
  PARKING_OFFSET_UNITS,
  ROAD_WIDTH_UNITS,
  SIDEWALK_OFFSET_UNITS,
  SIDEWALK_WIDTH_UNITS,
  type BlockRect,
} from '../districtLayout';
import type { RoadNetwork } from '../roadNetwork';
import { MeshBatcher, blobGeometry, boxGeometry, cylinderGeometry, groundPlaneGeometry } from './geometry';
import type { GlowPoint } from './houseBuilder';
import { Materials, material } from './materials';

export interface StreetPropsResult {
  /** Static, merged scenery: ground, roads, sidewalks, greenery, furniture, parked cars. */
  group: Group;
  glows: GlowPoint[];
}

const CAR_COLORS = ['#f1efe9', '#b9bcc2', '#24262b', '#a8322d', '#2f5d8c', '#2b7a78', '#d8c9a8', '#3c5a3a', '#c9a227'];
const SHIRT_COLORS = ['#c0392b', '#2f6fb5', '#e3b23c', '#3d8b5f', '#f2efe8', '#7d4ea3', '#e07b39', '#36454f'];
const PANTS_COLORS = ['#2c3e50', '#3b3b3b', '#5d4a3a', '#1f3a5f', '#6b6b6b'];
const SKIN_COLORS = ['#f1c9a5', '#d9a77e', '#b07a50', '#8a5a3b'];

export const carBodyMaterial = (color: string) => material(`car-${color}`, { color, roughness: 0.35, metalness: 0.45 });
const carGlass = () => material('car-glass', { color: '#1b2430', roughness: 0.1, metalness: 0.6 });
const tire = () => material('tire', { color: '#151515', roughness: 0.9 });
const headlight = () =>
  material('headlight', { color: '#fff6d8', emissive: '#fff0c0', emissiveIntensity: 1.6, castShadow: false });
const taillight = () =>
  material('taillight', { color: '#5a0d0d', emissive: '#ff2a1a', emissiveIntensity: 1.2, castShadow: false });

/** Compact hatchback, forward along +Z, wheels on y = 0. */
export function addCarParts(b: MeshBatcher, color: string): void {
  const body = carBodyMaterial(color);
  b.box(1.55, 0.55, 3.7, body, 0, 0.58, 0);
  b.box(1.4, 0.5, 2, carGlass(), 0, 1.1, -0.2);
  b.box(1.44, 0.07, 1.86, body, 0, 1.38, -0.22);
  b.box(1.58, 0.16, 0.12, Materials.darkMetal(), 0, 0.42, 1.86);
  b.box(1.58, 0.16, 0.12, Materials.darkMetal(), 0, 0.42, -1.86);
  for (const x of [-0.78, 0.78]) {
    for (const z of [-1.2, 1.2]) {
      b.add(cylinderGeometry(0.32, 0.32, 0.22, 12), tire(), x, 0.32, z, { z: Math.PI / 2 });
    }
    b.box(0.3, 0.12, 0.04, headlight(), x * 0.75, 0.68, 1.86);
    b.box(0.3, 0.12, 0.04, taillight(), x * 0.75, 0.7, -1.86);
  }
}

export function createCarModel(color: string): Group {
  const b = new MeshBatcher();
  addCarParts(b, color);
  const group = b.build('car');
  for (const child of group.children) child.matrixAutoUpdate = false;
  return group;
}

export function randomCarColor(rng: Rng): string {
  return pick(rng, CAR_COLORS);
}

/** Pedestrian about 1.7 units tall, facing +Z, feet on y = 0. */
export function addPedestrianParts(b: MeshBatcher, rng: Rng): void {
  const shirtColor = pick(rng, SHIRT_COLORS);
  const pantsColor = pick(rng, PANTS_COLORS);
  const skinColor = pick(rng, SKIN_COLORS);
  const shirt = material(`shirt-${shirtColor}`, { color: shirtColor, roughness: 0.9 });
  const pants = material(`pants-${pantsColor}`, { color: pantsColor, roughness: 0.9 });
  const skin = material(`skin-${skinColor}`, { color: skinColor, roughness: 0.8 });
  b.box(0.14, 0.82, 0.18, pants, -0.09, 0.41, 0);
  b.box(0.14, 0.82, 0.18, pants, 0.09, 0.41, 0);
  b.box(0.42, 0.6, 0.24, shirt, 0, 1.12, 0);
  b.box(0.1, 0.56, 0.12, shirt, -0.27, 1.1, 0);
  b.box(0.1, 0.56, 0.12, shirt, 0.27, 1.1, 0);
  b.add(blobGeometry(0.14, 1), skin, 0, 1.58, 0);
  b.add(blobGeometry(0.145, 1), Materials.painted('#2b1d14', 'hair'), 0, 1.63, -0.03, undefined, { y: 0.7 });
}

export function createPedestrianModel(rng: Rng): Group {
  const b = new MeshBatcher();
  addPedestrianParts(b, rng);
  return b.build('pedestrian');
}

function tree(b: MeshBatcher, rng: Rng, x: number, y: number, z: number, scale = 1): void {
  const trunkH = (1.8 + rng() * 0.8) * scale;
  b.add(cylinderGeometry(0.11 * scale, 0.17 * scale, trunkH, 7), Materials.bark(), x, y + trunkH / 2, z);
  const blobs = 3 + Math.floor(rng() * 2);
  for (let i = 0; i < blobs; i++) {
    const r = (0.85 + rng() * 0.55) * scale;
    const a = rng() * Math.PI * 2;
    const d = i === 0 ? 0 : 0.55 * scale;
    b.add(
      blobGeometry(r, 1),
      Materials.foliage(Math.floor(rng() * 5)),
      x + Math.cos(a) * d,
      y + trunkH + r * 0.55 + (i === 0 ? 0.35 * scale : rng() * 0.5 * scale),
      z + Math.sin(a) * d,
    );
  }
}

function cypress(b: MeshBatcher, rng: Rng, x: number, y: number, z: number): void {
  const h = 3.2 + rng() * 1.4;
  b.add(cylinderGeometry(0.08, 0.1, 0.6, 6), Materials.bark(), x, y + 0.3, z);
  b.add(blobGeometry(0.6, 1), Materials.foliage(2), x, y + 0.6 + h / 2, z, undefined, { x: 1, y: h / 1.2, z: 1 });
}

function bench(b: MeshBatcher, x: number, y: number, z: number, rotationY: number): void {
  const wood = Materials.wood('#8a5a34', 'bench');
  b.within(x, y, z, rotationY, () => {
    for (const dz of [-0.16, 0, 0.16]) b.box(1.6, 0.05, 0.13, wood, 0, 0.45, dz);
    for (const dy of [0.62, 0.78]) b.box(1.6, 0.12, 0.04, wood, 0, dy, -0.26);
    for (const dx of [-0.7, 0.7]) {
      b.box(0.06, 0.45, 0.45, Materials.darkMetal(), dx, 0.225, -0.02);
      b.box(0.06, 0.5, 0.05, Materials.darkMetal(), dx, 0.65, -0.27);
    }
  });
}

function streetlight(b: MeshBatcher, glows: GlowPoint[], x: number, z: number, armX: number, armZ: number): void {
  const base = CURB_HEIGHT_UNITS;
  const pole = 4.4;
  b.add(cylinderGeometry(0.07, 0.1, pole, 8), Materials.darkMetal(), x, base + pole / 2, z);
  b.add(cylinderGeometry(0.16, 0.18, 0.3, 8), Materials.darkMetal(), x, base + 0.15, z);
  const reach = 0.85;
  const yaw = Math.atan2(armX, armZ);
  b.add(boxGeometry(0.06, 0.06, reach), Materials.darkMetal(), x + (armX * reach) / 2, base + pole - 0.05, z + (armZ * reach) / 2, {
    y: yaw,
  });
  const hx = x + armX * reach;
  const hz = z + armZ * reach;
  b.add(cylinderGeometry(0.05, 0.26, 0.2, 10), Materials.darkMetal(), hx, base + pole - 0.08, hz);
  b.add(cylinderGeometry(0.18, 0.18, 0.08, 10), Materials.lantern(false), hx, base + pole - 0.21, hz);
  glows.push({ x: hx, y: base + pole - 0.3, z: hz, color: 0xffd79a, size: 3.2 });
}

function trafficSignal(b: MeshBatcher, glows: GlowPoint[], x: number, z: number, facing: number, green: boolean): void {
  const base = CURB_HEIGHT_UNITS;
  const housing = material('signal-housing', { color: '#1d2024', roughness: 0.6 });
  const red = material('signal-red', { color: '#3a0808', emissive: '#ff2a1a', emissiveIntensity: 2.2, castShadow: false });
  const amber = material('signal-amber-off', { color: '#3a2a08', roughness: 0.5, castShadow: false });
  const grn = material('signal-green', { color: '#083a14', emissive: '#2aff6a', emissiveIntensity: 2.2, castShadow: false });
  const off = material('signal-off', { color: '#202224', roughness: 0.4, castShadow: false });
  b.add(cylinderGeometry(0.06, 0.08, 3, 8), housing, x, base + 1.5, z);
  b.within(x, base + 3.25, z, facing, () => {
    b.box(0.34, 0.95, 0.26, housing, 0, 0, 0);
    b.box(0.2, 0.2, 0.04, green ? off : red, 0, 0.3, 0.14);
    b.box(0.2, 0.2, 0.04, amber, 0, 0, 0.14);
    b.box(0.2, 0.2, 0.04, green ? grn : off, 0, -0.3, 0.14);
  });
  glows.push({ x, y: base + 3.25 + (green ? -0.3 : 0.3), z, color: green ? 0x4dff88 : 0xff4030, size: 0.9 });
}

function sidewalkBlock(b: MeshBatcher, block: BlockRect): void {
  const sw = SIDEWALK_WIDTH_UNITS;
  const w = block.maxX - block.minX + sw * 2;
  const d = block.maxZ - block.minZ + sw * 2;
  const cx = (block.minX + block.maxX) / 2;
  const cz = (block.minZ + block.maxZ) / 2;
  b.box(w, CURB_HEIGHT_UNITS, d, Materials.pavers(), cx, CURB_HEIGHT_UNITS / 2, cz);
  const c = 0.22;
  b.box(w + 0.04, CURB_HEIGHT_UNITS + 0.01, c, Materials.curb(), cx, CURB_HEIGHT_UNITS / 2, cz - d / 2 + c / 2 - 0.02);
  b.box(w + 0.04, CURB_HEIGHT_UNITS + 0.01, c, Materials.curb(), cx, CURB_HEIGHT_UNITS / 2, cz + d / 2 - c / 2 + 0.02);
  b.box(c, CURB_HEIGHT_UNITS + 0.01, d + 0.04, Materials.curb(), cx - w / 2 + c / 2 - 0.02, CURB_HEIGHT_UNITS / 2, cz);
  b.box(c, CURB_HEIGHT_UNITS + 0.01, d + 0.04, Materials.curb(), cx + w / 2 - c / 2 + 0.02, CURB_HEIGHT_UNITS / 2, cz);
}

function courtyard(b: MeshBatcher, rng: Rng, block: BlockRect): void {
  const c = block.courtyard;
  const w = c.maxX - c.minX;
  const d = c.maxZ - c.minZ;
  const cx = (c.minX + c.maxX) / 2;
  const cz = (c.minZ + c.maxZ) / 2;
  const y = LOT_GROUND_Y_UNITS;
  b.box(w, 0.3, d, Materials.grass(), cx, y - 0.15, cz);
  b.box(w - 1, 0.04, 1.3, Materials.gravel(), cx, y + 0.02, cz);
  for (const ez of [c.minZ + 0.3, c.maxZ - 0.3]) b.box(w, 0.75, 0.45, Materials.hedge(), cx, y + 0.375, ez);

  const fountain = (block.bx + block.bz) % 2 === 0;
  if (fountain) {
    b.add(cylinderGeometry(2.1, 2.1, 0.04, 24), Materials.gravel(), cx, y + 0.03, cz);
    b.add(cylinderGeometry(1.5, 1.6, 0.45, 24), Materials.stoneBase(), cx, y + 0.225, cz);
    b.add(
      cylinderGeometry(1.35, 1.35, 0.06, 24),
      material('water', { color: '#3f7f95', roughness: 0.08, metalness: 0.3, emissive: '#0e2a33', emissiveIntensity: 0.4 }),
      cx,
      y + 0.4,
      cz,
    );
    b.add(cylinderGeometry(0.16, 0.22, 1.2, 10), Materials.stoneBase(), cx, y + 0.9, cz);
    b.add(cylinderGeometry(0.55, 0.3, 0.22, 16), Materials.stoneBase(), cx, y + 1.5, cz);
  }

  for (let x = c.minX + 3; x < c.maxX - 2; x += 6.5 + rng() * 2) {
    if (fountain && Math.abs(x - cx) < 3.5) continue;
    const zSide = rng() < 0.5 ? cz - 1.4 : cz + 1.4;
    if (rng() < 0.35) cypress(b, rng, x, y, zSide);
    else tree(b, rng, x, y, zSide, 0.75);
    if (rng() < 0.45) bench(b, x + 2.2, y, cz + (zSide < cz ? -0.95 : 0.95), zSide < cz ? 0 : Math.PI);
    if (rng() < 0.5) {
      for (let i = 0; i < 5; i++) {
        b.add(blobGeometry(0.14, 0), Materials.flower(Math.floor(rng() * 6)), x - 1.4 + rng() * 0.8, y + 0.1, zSide + (rng() - 0.5) * 0.6);
      }
    }
  }
}

function laneMarkings(b: MeshBatcher, network: RoadNetwork): void {
  const white = Materials.laneWhite();
  const clear = SIDEWALK_OFFSET_UNITS + 2;
  for (const seg of network.segments) {
    const horizontal = seg.axis === 'x';
    const a = horizontal ? seg.start.x : seg.start.z;
    const c = horizontal ? seg.end.x : seg.end.z;
    for (let t = a + clear; t + 1.6 < c - clear; t += 3.4) {
      if (horizontal) b.box(1.8, 0.02, 0.14, white, t + 0.9, 0.012, seg.start.z);
      else b.box(0.14, 0.02, 1.8, white, seg.start.x, 0.012, t + 0.9);
    }
  }
  for (const cw of network.crosswalks) {
    const stripes = Math.floor(cw.width / 0.95);
    for (let i = 0; i < stripes; i++) {
      const offset = -cw.width / 2 + 0.55 + i * 0.95;
      if (offset > cw.width / 2 - 0.4) break;
      if (cw.roadAxis === 'x') b.box(2.2, 0.02, 0.5, white, cw.x, 0.014, cw.z + offset);
      else b.box(0.5, 0.02, 2.2, white, cw.x + offset, 0.014, cw.z);
    }
    // Stop line on the approach lane, just before the zebra.
    const sign = cw.roadAxis === 'x' ? Math.sign(cw.x - nearestRoad(network.zRoadXs, cw.x)) : Math.sign(cw.z - nearestRoad(network.xRoadZs, cw.z));
    if (cw.roadAxis === 'x') b.box(0.3, 0.02, cw.width / 2 - 0.3, white, cw.x + sign * 1.5, 0.014, cw.z - (sign * cw.width) / 4);
    else b.box(cw.width / 2 - 0.3, 0.02, 0.3, white, cw.x + (sign * cw.width) / 4, 0.014, cw.z + sign * 1.5);
  }
}

function nearestRoad(lines: number[], value: number): number {
  let best = lines[0];
  for (const line of lines) if (Math.abs(line - value) < Math.abs(best - value)) best = line;
  return best;
}

function parkedCars(b: MeshBatcher, rng: Rng, network: RoadNetwork): void {
  const keepClear = SIDEWALK_OFFSET_UNITS + 4;
  for (const seg of network.segments) {
    const horizontal = seg.axis === 'x';
    const a = horizontal ? seg.start.x : seg.start.z;
    const c = horizontal ? seg.end.x : seg.end.z;
    for (const side of [-1, 1]) {
      for (let t = a + keepClear; t < c - keepClear; t += 5.4) {
        if (rng() > 0.3) continue;
        const along = t + (rng() - 0.5) * 0.6;
        const across = side * PARKING_OFFSET_UNITS;
        const yaw = horizontal ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : side > 0 ? Math.PI : 0;
        const x = horizontal ? along : seg.start.x + across;
        const z = horizontal ? seg.start.z + across : along;
        b.within(x, 0, z, yaw + (rng() - 0.5) * 0.04, () => addCarParts(b, randomCarColor(rng)));
      }
    }
  }
}

function sidewalkFurniture(b: MeshBatcher, glows: GlowPoint[], rng: Rng, block: BlockRect): void {
  const inset = SIDEWALK_WIDTH_UNITS - 0.45;
  const y = CURB_HEIGHT_UNITS;
  const sides = [
    { from: block.minX, to: block.maxX, fixed: block.minZ - inset, axis: 'x' as const, out: -1 },
    { from: block.minX, to: block.maxX, fixed: block.maxZ + inset, axis: 'x' as const, out: 1 },
    { from: block.minZ, to: block.maxZ, fixed: block.minX - inset, axis: 'z' as const, out: -1 },
    { from: block.minZ, to: block.maxZ, fixed: block.maxX + inset, axis: 'z' as const, out: 1 },
  ];
  for (const s of sides) {
    if (s.axis === 'x') {
      // House-fronting sides: keep lamps and trees on lot boundaries so no door is hidden behind one.
      for (let k = 1; k < BLOCK_COLS; k++) {
        const t = s.from + k * LOT_WIDTH_UNITS;
        if (k % 2 === 1) streetlight(b, glows, t, s.fixed, 0, s.out);
        else tree(b, rng, t, y, s.fixed, 0.82);
      }
      continue;
    }
    const len = s.to - s.from;
    const count = Math.max(2, Math.round(len / 12.5));
    const step = len / count;
    for (let i = 0; i < count; i++) {
      const lightT = s.from + step * (i + 0.5);
      const treeT = s.from + step * i + (i === 0 ? step * 0.2 : 0);
      if (s.axis === 'x') {
        streetlight(b, glows, lightT, s.fixed, 0, s.out);
        if (i > 0) tree(b, rng, treeT, y, s.fixed, 0.82);
      } else {
        streetlight(b, glows, s.fixed, lightT, s.out, 0);
        if (i > 0) tree(b, rng, s.fixed, y, treeT, 0.82);
      }
    }
  }
  // Corner benches and planters.
  const corners = [
    [block.minX - 1.1, block.minZ - 1.1],
    [block.maxX + 1.1, block.maxZ + 1.1],
  ];
  for (const [x, z] of corners) {
    b.add(cylinderGeometry(0.45, 0.4, 0.5, 12), Materials.stoneBase(), x, y + 0.25, z);
    b.add(blobGeometry(0.5, 1), Materials.foliage(3), x, y + 0.75, z);
  }
  if (rng() < 0.8) bench(b, block.minX + 2 * LOT_WIDTH_UNITS, y, block.maxZ + 0.6, 0);
  if (rng() < 0.8) bench(b, block.minX + 3 * LOT_WIDTH_UNITS, y, block.minZ - 0.6, Math.PI);
}

function standingPedestrians(b: MeshBatcher, rng: Rng, block: BlockRect): void {
  const y = CURB_HEIGHT_UNITS;
  const groups = 2 + Math.floor(rng() * 3);
  for (let g = 0; g < groups; g++) {
    const onX = rng() < 0.6;
    const t = rng();
    const side = rng() < 0.5 ? -1 : 1;
    const walkCenter = SIDEWALK_WIDTH_UNITS / 2 + 0.1;
    const x = onX ? block.minX + 3 + t * (block.maxX - block.minX - 6) : side < 0 ? block.minX - walkCenter : block.maxX + walkCenter;
    const z = onX ? (side < 0 ? block.minZ - walkCenter : block.maxZ + walkCenter) : block.minZ + 3 + t * (block.maxZ - block.minZ - 6);
    const people = 1 + Math.floor(rng() * 3);
    for (let p = 0; p < people; p++) {
      const a = (p / people) * Math.PI * 2 + rng();
      const px = x + Math.cos(a) * 0.45;
      const pz = z + Math.sin(a) * 0.45;
      b.within(px, y, pz, Math.atan2(x - px, z - pz), () => addPedestrianParts(b, rng));
    }
  }
}

function perimeter(b: MeshBatcher, rng: Rng): void {
  const sw = SIDEWALK_WIDTH_UNITS;
  const { minX, maxX, minZ, maxZ } = DISTRICT_BOUNDS;
  const w = maxX - minX;
  const d = maxZ - minZ;
  b.box(w, CURB_HEIGHT_UNITS, sw, Materials.pavers(), 0, CURB_HEIGHT_UNITS / 2, minZ + sw / 2);
  b.box(w, CURB_HEIGHT_UNITS, sw, Materials.pavers(), 0, CURB_HEIGHT_UNITS / 2, maxZ - sw / 2);
  b.box(sw, CURB_HEIGHT_UNITS, d - sw * 2, Materials.pavers(), minX + sw / 2, CURB_HEIGHT_UNITS / 2, 0);
  b.box(sw, CURB_HEIGHT_UNITS, d - sw * 2, Materials.pavers(), maxX - sw / 2, CURB_HEIGHT_UNITS / 2, 0);
  const c = 0.22;
  b.box(w - sw * 2, CURB_HEIGHT_UNITS + 0.01, c, Materials.curb(), 0, CURB_HEIGHT_UNITS / 2, minZ + sw - c / 2);
  b.box(w - sw * 2, CURB_HEIGHT_UNITS + 0.01, c, Materials.curb(), 0, CURB_HEIGHT_UNITS / 2, maxZ - sw + c / 2);
  b.box(c, CURB_HEIGHT_UNITS + 0.01, d - sw * 2, Materials.curb(), minX + sw - c / 2, CURB_HEIGHT_UNITS / 2, 0);
  b.box(c, CURB_HEIGHT_UNITS + 0.01, d - sw * 2, Materials.curb(), maxX - sw + c / 2, CURB_HEIGHT_UNITS / 2, 0);

  const out = 2.2;
  for (let x = minX - out; x <= maxX + out; x += 7 + rng() * 3) {
    tree(b, rng, x, 0, minZ - out - rng());
    tree(b, rng, x, 0, maxZ + out + rng());
  }
  for (let z = minZ; z <= maxZ; z += 7 + rng() * 3) {
    tree(b, rng, minX - out - rng(), 0, z);
    tree(b, rng, maxX + out + rng(), 0, z);
  }
  b.box(w + 2, 0.8, 0.6, Materials.hedge(), 0, 0.4, minZ - 0.5);
  b.box(w + 2, 0.8, 0.6, Materials.hedge(), 0, 0.4, maxZ + 0.5);
  b.box(0.6, 0.8, d, Materials.hedge(), minX - 0.5, 0.4, 0);
  b.box(0.6, 0.8, d, Materials.hedge(), maxX + 0.5, 0.4, 0);
}

export function buildStreetProps(network: RoadNetwork, seed = 2024): StreetPropsResult {
  const rng = createRng(seed);
  const glows: GlowPoint[] = [];
  const { minX, maxX, minZ, maxZ } = DISTRICT_BOUNDS;
  const sw = SIDEWALK_WIDTH_UNITS;

  const ground = new MeshBatcher();
  ground.add(groundPlaneGeometry(1600, 1600), Materials.grass(), 0, -0.03, 0);
  ground.add(groundPlaneGeometry(maxX - minX - sw * 2, maxZ - minZ - sw * 2), Materials.asphalt(), 0, 0, 0);
  laneMarkings(ground, network);
  const groundGroup = ground.build('ground');
  for (const mesh of groundGroup.children) mesh.castShadow = false;

  const b = new MeshBatcher();
  perimeter(b, rng);
  for (const block of network.blocks) {
    sidewalkBlock(b, block);
    courtyard(b, rng, block);
    sidewalkFurniture(b, glows, rng, block);
    standingPedestrians(b, rng, block);
  }
  for (const node of network.intersections) {
    const o = ROAD_WIDTH_UNITS / 2 + 0.55;
    const green = rng() < 0.5;
    trafficSignal(b, glows, node.x + o, node.z + o, Math.PI / 4, green);
    trafficSignal(b, glows, node.x - o, node.z - o, (-3 * Math.PI) / 4, !green);
  }
  parkedCars(b, rng, network);

  const group = new Group();
  group.name = 'street-props';
  group.add(groundGroup, b.build('street-furniture'));
  return { group, glows };
}
