import { Box3, Group, MeshStandardMaterial, Vector3, type Material } from 'three';
import { createRng, hashString, pick, type Rng } from '../../lib/random';
import type { SlotStatus } from '../../lib/types';
import { FRONT_SETBACK_UNITS, LOT_DEPTH_UNITS, LOT_WIDTH_UNITS } from '../districtLayout';
import {
  MeshBatcher,
  blobGeometry,
  boxGeometry,
  cylinderGeometry,
  gableRoofGeometry,
  gableTriangleGeometry,
  hipRoofGeometry,
} from './geometry';
import { Materials, material, type FacadeKind } from './materials';
import { makeLabelTexture } from './textures';

/**
 * Builds one townhouse on its lot. Local frame: lot center at the origin, y = 0 is the
 * garden surface, and the front door faces +Z toward the street.
 */
export type HouseVariantId =
  | 'brickGable'
  | 'stuccoFrontGable'
  | 'stoneHipVilla'
  | 'ochreDormerTerrace'
  | 'brickCrossGable';

export const HOUSE_VARIANTS: readonly HouseVariantId[] = [
  'brickGable',
  'stuccoFrontGable',
  'stoneHipVilla',
  'ochreDormerTerrace',
  'brickCrossGable',
];

export interface GlowPoint {
  x: number;
  y: number;
  z: number;
  color: number;
  size: number;
}

export interface BuiltHouse {
  group: Group;
  variant: HouseVariantId;
  /** Door threshold center in the house's local frame. */
  doorLocal: Vector3;
  /** Local-space bounds, used for picking. */
  bounds: Box3;
  /** Lantern glows in local space; the scene renders them as one sprite cloud. */
  glows: GlowPoint[];
}

export interface HouseBuildOptions {
  slotId: string;
  status: SlotStatus;
  variant?: HouseVariantId;
}

type RoofKind = 'side' | 'front' | 'hip';
type FenceKind = 'iron' | 'picket' | 'hedge';

interface VariantSpec {
  facades: FacadeKind[];
  width: number;
  depth: number;
  floors: number[];
  roof: RoofKind;
  pitch: number;
  dormers: (w: number) => number[];
  chimneys: 'ends' | 'one';
  doorCol: number;
  bands: boolean;
  quoins: boolean;
  portico: boolean;
  bay: boolean;
  fence: FenceKind;
}

const VARIANT_SPECS: Record<HouseVariantId, VariantSpec> = {
  brickGable: {
    facades: ['brickRed', 'brickBrown'],
    width: 8.8,
    depth: 7,
    floors: [2, 3],
    roof: 'side',
    pitch: 0.95,
    dormers: (w) => [-w * 0.17, w * 0.17],
    chimneys: 'ends',
    doorCol: 0,
    bands: false,
    quoins: false,
    portico: false,
    bay: false,
    fence: 'iron',
  },
  stuccoFrontGable: {
    facades: ['stuccoCream', 'stuccoPeach'],
    width: 8.2,
    depth: 7.6,
    floors: [2, 3],
    roof: 'front',
    pitch: 1.15,
    dormers: () => [],
    chimneys: 'one',
    doorCol: 1,
    bands: true,
    quoins: false,
    portico: false,
    bay: false,
    fence: 'picket',
  },
  stoneHipVilla: {
    facades: ['stone'],
    width: 9.2,
    depth: 7.4,
    floors: [2],
    roof: 'hip',
    pitch: 0.8,
    dormers: () => [0],
    chimneys: 'ends',
    doorCol: 1,
    bands: false,
    quoins: false,
    portico: true,
    bay: false,
    fence: 'hedge',
  },
  ochreDormerTerrace: {
    facades: ['stuccoOchre', 'stuccoPeach', 'stuccoCream'],
    width: 9,
    depth: 7,
    floors: [2, 3],
    roof: 'side',
    pitch: 1,
    dormers: (w) => [-w / 3, 0, w / 3].map((x) => x * 0.92),
    chimneys: 'one',
    doorCol: 2,
    bands: true,
    quoins: true,
    portico: false,
    bay: false,
    fence: 'iron',
  },
  brickCrossGable: {
    facades: ['brickBrown', 'brickRed'],
    width: 9.2,
    depth: 7.2,
    floors: [3],
    roof: 'side',
    pitch: 0.9,
    dormers: () => [0.4],
    chimneys: 'ends',
    doorCol: 2,
    bands: false,
    quoins: false,
    portico: false,
    bay: true,
    fence: 'hedge',
  },
};

const PLINTH = 0.55;
const RECESS = 0.28;
const DOOR_OPENING_W = 1.3;
const DOOR_OPENING_H = 2.8;
const COLS = 3;
const FACADE_Z = LOT_DEPTH_UNITS / 2 - FRONT_SETBACK_UNITS;
const LOT_FRONT_Z = LOT_DEPTH_UNITS / 2;

export function pickHouseVariant(slotId: string): HouseVariantId {
  return HOUSE_VARIANTS[hashString(`variant:${slotId}`) % HOUSE_VARIANTS.length];
}

interface StatusStyle {
  roof: Material;
  ridge: Material;
  trim: Material;
  door: Material;
  shutter: Material;
  band: Material;
  litGlass: Material;
  altGlass: Material;
  litChance: number;
  closedShutters: boolean;
  planters: boolean;
  lanternAmber: boolean;
}

function statusStyle(status: SlotStatus, rng: Rng): StatusStyle {
  if (status === 'FOR_SALE') {
    return {
      roof: Materials.roofSlate(),
      ridge: Materials.ridge(true),
      trim: Materials.trimStone(),
      door: Materials.wood('#6b6e73', 'slate'),
      shutter: Materials.painted('#8b8f94', 'shutter-slate'),
      band: Materials.trimStone(),
      litGlass: Materials.glassDim(),
      altGlass: Materials.glassDim(),
      litChance: 0,
      closedShutters: true,
      planters: false,
      lanternAmber: false,
    };
  }
  if (status === 'MINE') {
    return {
      roof: Materials.roofTerracotta(Math.floor(rng() * 3)),
      ridge: Materials.ridge(false),
      trim: Materials.trim(),
      door: Materials.wood('#b8741f', 'amber'),
      shutter: Materials.painted('#c48a2c', 'shutter-amber'),
      band: Materials.goldGlow(),
      litGlass: Materials.glassAmber(),
      altGlass: Materials.glassLit(),
      litChance: 0.92,
      closedShutters: false,
      planters: true,
      lanternAmber: true,
    };
  }
  const blue = rng() < 0.5;
  return {
    roof: Materials.roofTerracotta(Math.floor(rng() * 3)),
    ridge: Materials.ridge(false),
    trim: Materials.trim(),
    door: Materials.wood(blue ? '#2d63c4' : '#1d8fb0', blue ? 'blue' : 'cyan'),
    shutter: Materials.painted(blue ? '#3f74cf' : '#2a9fc0', blue ? 'shutter-blue' : 'shutter-cyan'),
    band: Materials.trim(),
    litGlass: Materials.glassLit(),
    altGlass: Materials.glassDark(),
    litChance: 0.55,
    closedShutters: false,
    planters: rng() < 0.75,
    lanternAmber: false,
  };
}

interface WindowOptions {
  w: number;
  h: number;
  shutters: boolean;
  planter: boolean;
  closed: boolean;
  lintel: Material | null;
}

class HouseContext {
  readonly b = new MeshBatcher();
  readonly glows: GlowPoint[] = [];
  readonly rng: Rng;
  readonly style: StatusStyle;
  readonly facade: Material;
  readonly status: SlotStatus;
  readonly spec: VariantSpec;
  readonly w: number;
  readonly depth: number;
  readonly floors: number;
  readonly floorH: number;
  readonly wallTop: number;
  readonly brick: boolean;
  /** Z offset of the frame lanterns are currently built in, so glows land in lot space. */
  frameZ = 0;

  constructor(spec: VariantSpec, status: SlotStatus, rng: Rng) {
    this.rng = rng;
    this.spec = spec;
    this.status = status;
    this.style = statusStyle(status, rng);
    const facadeKind = pick(rng, spec.facades);
    this.facade = Materials.facade(facadeKind);
    this.brick = facadeKind.startsWith('brick');
    this.w = spec.width + (rng() - 0.5) * 0.4;
    this.depth = spec.depth;
    this.floors = pick(rng, spec.floors);
    this.floorH = 2.85 + rng() * 0.15;
    this.wallTop = PLINTH + this.floors * this.floorH;
  }

  colX(col: number): number {
    return -this.w / 2 + (this.w * (col + 0.5)) / COLS;
  }

  glass(): Material {
    return this.rng() < this.style.litChance ? this.style.litGlass : this.style.altGlass;
  }

  /** Window centered at (0,0) on a facade plane at z = 0 that faces +Z. */
  window(o: WindowOptions): void {
    const { b, style } = this;
    const { w, h } = o;
    const frame = style.trim;
    b.box(w - 0.1, h - 0.1, 0.04, this.glass(), 0, 0, 0.01);
    b.box(w, 0.09, 0.12, frame, 0, h / 2 - 0.045, 0.06);
    b.box(w, 0.09, 0.12, frame, 0, -h / 2 + 0.045, 0.06);
    b.box(0.09, h, 0.12, frame, -w / 2 + 0.045, 0, 0.06);
    b.box(0.09, h, 0.12, frame, w / 2 - 0.045, 0, 0.06);
    b.box(0.05, h - 0.12, 0.07, frame, 0, 0, 0.05);
    b.box(w - 0.12, 0.05, 0.07, frame, 0, h * 0.18, 0.05);
    b.box(w + 0.26, 0.08, 0.22, Materials.trimStone(), 0, -h / 2 - 0.04, 0.11);
    if (o.lintel) b.box(w + 0.24, 0.2, 0.09, o.lintel, 0, h / 2 + 0.11, 0.045);
    if (o.closed) {
      b.box(w * 0.5 - 0.02, h - 0.04, 0.06, style.shutter, -w * 0.25, 0, 0.15);
      b.box(w * 0.5 - 0.02, h - 0.04, 0.06, style.shutter, w * 0.25, 0, 0.15);
    } else if (o.shutters) {
      const sx = w / 2 + w * 0.25 + 0.05;
      b.box(w * 0.5, h, 0.05, style.shutter, -sx, 0, 0.03);
      b.box(w * 0.5, h, 0.05, style.shutter, sx, 0, 0.03);
      for (const y of [-h * 0.22, h * 0.22]) {
        b.box(w * 0.5 - 0.08, 0.04, 0.03, style.shutter, -sx, y, 0.065);
        b.box(w * 0.5 - 0.08, 0.04, 0.03, style.shutter, sx, y, 0.065);
      }
    }
    if (o.planter) {
      b.box(w + 0.06, 0.24, 0.26, Materials.painted('#4a3426', 'planter'), 0, -h / 2 - 0.22, 0.24);
      b.add(blobGeometry(0.2, 0), Materials.foliage(1), 0, -h / 2 - 0.05, 0.24, undefined, { x: (w + 0.1) / 0.4, y: 0.6, z: 0.6 });
      for (let i = 0; i < 4; i++) {
        const fx = -w / 2 + 0.15 + (i * (w - 0.3)) / 3;
        b.add(blobGeometry(0.09, 0), Materials.flower(Math.floor(this.rng() * 6)), fx, -h / 2 + 0.04, 0.28);
      }
    }
  }

  lantern(x: number, y: number, z: number, wallMounted: boolean): void {
    const { b } = this;
    const amber = this.style.lanternAmber;
    if (wallMounted) b.box(0.06, 0.06, 0.26, Materials.darkMetal(), x, y + 0.12, z + 0.13);
    const lz = wallMounted ? z + 0.3 : z;
    b.box(0.2, 0.3, 0.2, Materials.lantern(amber), x, y, lz);
    b.box(0.26, 0.04, 0.26, Materials.darkMetal(), x, y - 0.17, lz);
    b.add(cylinderGeometry(0, 0.2, 0.16, 4), Materials.darkMetal(), x, y + 0.23, lz, { y: Math.PI / 4 });
    this.glows.push({ x, y, z: lz + this.frameZ, color: amber ? 0xffa236 : 0xffcf86, size: amber ? 2.6 : 1.5 });
  }
}

function buildBody(ctx: HouseContext): number {
  const { b, w, depth, wallTop, facade, spec, style } = ctx;
  const doorX = ctx.colX(spec.doorCol);
  const dL = doorX - DOOR_OPENING_W / 2;
  const dR = doorX + DOOR_OPENING_W / 2;
  const doorTop = PLINTH + DOOR_OPENING_H;

  b.box(w, wallTop, depth - RECESS, facade, 0, wallTop / 2, -(depth + RECESS) / 2);
  // Front skin around the door opening, so the door sits RECESS behind the facade.
  b.box(dL + w / 2, wallTop, RECESS, facade, (-w / 2 + dL) / 2, wallTop / 2, -RECESS / 2);
  b.box(w / 2 - dR, wallTop, RECESS, facade, (dR + w / 2) / 2, wallTop / 2, -RECESS / 2);
  b.box(DOOR_OPENING_W, wallTop - doorTop, RECESS, facade, doorX, (wallTop + doorTop) / 2, -RECESS / 2);
  b.box(w + 0.1, PLINTH, depth + 0.1, Materials.stoneBase(), 0, PLINTH / 2, -depth / 2);

  if (spec.bands) {
    for (let i = 1; i < ctx.floors; i++) b.box(w + 0.06, 0.14, 0.09, style.trim, 0, PLINTH + i * ctx.floorH, 0.045);
  }
  b.box(w + 0.14, 0.24, 0.2, style.band, 0, wallTop - 0.12, 0.06);
  b.box(w + 0.14, 0.24, 0.2, style.trim, 0, wallTop - 0.12, -depth - 0.06);

  if (spec.quoins) {
    for (const side of [-1, 1]) {
      let y = PLINTH + 0.2;
      let wide = true;
      while (y < wallTop - 0.4) {
        const qw = wide ? 0.55 : 0.34;
        b.box(qw, 0.3, 0.06, Materials.trimStone(), side * (w / 2 - qw / 2 + 0.02), y + 0.15, 0.03);
        y += 0.38;
        wide = !wide;
      }
    }
  }
  return doorX;
}

function buildDoor(ctx: HouseContext, doorX: number): void {
  const { b, style, spec } = ctx;
  const doorZ = -RECESS;
  const leafH = 2.3;
  b.box(1.12, leafH, 0.08, style.door, doorX, PLINTH + leafH / 2, doorZ + 0.04);
  for (const px of [-0.24, 0.24]) {
    for (const py of [0.62, 1.66]) {
      b.box(0.36, py > 1 ? 0.8 : 0.9, 0.03, style.door, doorX + px, PLINTH + py, doorZ + 0.095);
    }
  }
  b.box(1.12, 0.06, 0.1, style.trim, doorX, PLINTH + leafH + 0.03, doorZ + 0.05);
  b.box(1.12, 0.4, 0.03, ctx.status === 'FOR_SALE' ? Materials.glassDim() : style.litGlass, doorX, PLINTH + leafH + 0.26, doorZ + 0.02);
  b.add(blobGeometry(0.05, 0), Materials.gold(), doorX + 0.4, PLINTH + 1.1, doorZ + 0.12);
  if (ctx.status === 'MINE') {
    b.box(0.95, 0.2, 0.02, Materials.gold(), doorX, PLINTH + 0.14, doorZ + 0.09);
    b.add(cylinderGeometry(0.09, 0.09, 0.03, 12), Materials.gold(), doorX, PLINTH + 1.55, doorZ + 0.11, { x: Math.PI / 2 });
  }

  // Door surround: pilasters and a cornice hood.
  const openTop = PLINTH + DOOR_OPENING_H;
  b.box(0.18, DOOR_OPENING_H + 0.1, 0.12, style.trim, doorX - DOOR_OPENING_W / 2 - 0.09, PLINTH + DOOR_OPENING_H / 2, 0.06);
  b.box(0.18, DOOR_OPENING_H + 0.1, 0.12, style.trim, doorX + DOOR_OPENING_W / 2 + 0.09, PLINTH + DOOR_OPENING_H / 2, 0.06);
  b.box(DOOR_OPENING_W + 0.7, 0.22, 0.32, style.trim, doorX, openTop + 0.17, 0.12);
  if (spec.roof === 'hip' || ctx.brick) {
    b.add(gableTriangleGeometry(DOOR_OPENING_W + 0.7, 0.5, 0.26), style.trim, doorX, openTop + 0.28, 0.12);
  }

  // Steps up to the threshold.
  for (let k = 0; k < 3; k++) {
    const h = ((k + 1) * PLINTH) / 3;
    const d = (3 - k) * 0.32;
    b.box(1.9, h, d, Materials.stoneBase(), doorX, h / 2, d / 2);
  }

  if (spec.portico) {
    for (const side of [-1, 1]) {
      b.add(cylinderGeometry(0.12, 0.14, PLINTH + 2.95, 12), style.trim, doorX + side * 1.05, (PLINTH + 2.95) / 2, 1.15);
      b.box(0.34, 0.14, 0.34, style.trim, doorX + side * 1.05, PLINTH + 2.98, 1.15);
    }
    b.box(2.7, 0.2, 1.4, style.trim, doorX, PLINTH + 3.12, 0.62);
    b.box(2.8, 0.06, 1.5, style.roof, doorX, PLINTH + 3.25, 0.62);
  }

  const lampY = PLINTH + 2.05;
  ctx.lantern(doorX + DOOR_OPENING_W / 2 + 0.5, lampY, 0, true);
  if (ctx.status === 'MINE' || spec.portico) ctx.lantern(doorX - DOOR_OPENING_W / 2 - 0.5, lampY, 0, true);
}

function buildFrontWindows(ctx: HouseContext, doorX: number): void {
  const { b, spec, style } = ctx;
  const lintel = ctx.brick ? Materials.trim() : spec.bands ? null : style.trim;
  for (let floor = 0; floor < ctx.floors; floor++) {
    const base = PLINTH + floor * ctx.floorH;
    const top = floor === ctx.floors - 1 && ctx.floors === 3;
    const ww = floor === 0 ? 1.05 : top ? 0.95 : 1;
    const wh = floor === 0 ? 1.65 : top ? 1.35 : 1.55;
    for (let col = 0; col < COLS; col++) {
      const x = ctx.colX(col);
      if (floor === 0 && Math.abs(x - doorX) < 0.1) continue;
      const z = spec.bay && col === 0 ? 0.9 : 0;
      b.within(x, base + ctx.floorH * 0.52, z, 0, () =>
        ctx.window({
          w: ww,
          h: wh,
          shutters: !(spec.bay && col === 0),
          planter: style.planters && floor === 1 && ctx.rng() < 0.7,
          closed: style.closedShutters && floor === 0,
          lintel,
        }),
      );
    }
  }
}

function buildRearWindows(ctx: HouseContext): void {
  const { b } = ctx;
  for (let floor = 0; floor < ctx.floors; floor++) {
    const y = PLINTH + floor * ctx.floorH + ctx.floorH * 0.52;
    for (const col of [0, 2]) {
      b.within(-ctx.colX(col), y, -ctx.depth, Math.PI, () =>
        ctx.window({ w: 1, h: 1.45, shutters: false, planter: false, closed: false, lintel: null }),
      );
    }
  }
}

function chimney(ctx: HouseContext, x: number, z: number, bottom: number, top: number): void {
  const { b } = ctx;
  const h = top - bottom;
  const mat = ctx.brick ? ctx.facade : Materials.facade('brickRed');
  b.box(0.62, h, 0.9, mat, x, bottom + h / 2, z);
  b.box(0.78, 0.12, 1.06, Materials.trimStone(), x, top + 0.06, z);
  for (const dz of [-0.2, 0.2]) {
    b.add(cylinderGeometry(0.09, 0.1, 0.36, 8), Materials.painted('#9c4a2c', 'chimney-pot'), x, top + 0.3, z + dz);
  }
}

function dormer(ctx: HouseContext, x: number, pitch: number): void {
  const { b, style, wallTop } = ctx;
  const setback = 0.8;
  const dw = 1.45;
  const dd = 2.3;
  const yRoof = wallTop + pitch * setback;
  const yb = yRoof - 0.3;
  const yt = yRoof + 1.3;
  const dh = yt - yb;
  b.box(dw, dh, dd, style.trim, x, yb + dh / 2, -setback - dd / 2);
  b.add(gableRoofGeometry(dd + 0.3, dw + 0.4, 0.6), style.roof, x, yt, -setback - dd / 2 + 0.15, { y: Math.PI / 2 });
  b.add(gableTriangleGeometry(dw, 0.58, 0.1), style.trim, x, yt, -setback - 0.05);
  b.within(x, yb + 0.35 + 0.5, -setback, 0, () =>
    ctx.window({ w: 0.82, h: 0.95, shutters: false, planter: false, closed: false, lintel: null }),
  );
}

function buildRoof(ctx: HouseContext): number {
  const { b, w, depth, wallTop, style, spec, facade } = ctx;
  const k = spec.pitch;
  const eave = 0.38;
  const gableOver = 0.28;
  let ridgeY: number;

  if (spec.roof === 'side') {
    const rise = k * (depth / 2 + eave);
    ridgeY = wallTop + (k * depth) / 2;
    b.add(gableRoofGeometry(w + gableOver * 2, depth + eave * 2, rise), style.roof, 0, wallTop - k * eave, -depth / 2);
    for (const side of [-1, 1]) {
      b.add(gableTriangleGeometry(depth, (k * depth) / 2 - 0.02, 0.2), facade, side * (w / 2 - 0.1), wallTop, -depth / 2, {
        y: Math.PI / 2,
      });
    }
    b.box(w + gableOver * 2, 0.14, 0.24, style.ridge, 0, ridgeY + 0.02, -depth / 2);
    for (const z of [eave, -depth - eave]) {
      b.box(w + gableOver * 2, 0.16, 0.06, style.trim, 0, wallTop - k * eave - 0.04, z);
      b.add(cylinderGeometry(0.06, 0.06, w + gableOver * 2, 8), Materials.darkMetal(), 0, wallTop - k * eave - 0.1, z + Math.sign(z) * 0.06, {
        z: Math.PI / 2,
      });
    }
  } else if (spec.roof === 'front') {
    const rise = k * (w / 2 + eave);
    ridgeY = wallTop + (k * w) / 2;
    b.add(gableRoofGeometry(depth + gableOver * 2, w + eave * 2, rise), style.roof, 0, wallTop - k * eave, -depth / 2, {
      y: Math.PI / 2,
    });
    b.add(gableTriangleGeometry(w, (k * w) / 2 - 0.02, 0.2), facade, 0, wallTop, -0.1);
    b.add(gableTriangleGeometry(w, (k * w) / 2 - 0.02, 0.2), facade, 0, wallTop, -depth + 0.1);
    b.box(0.24, 0.14, depth + gableOver * 2, style.ridge, 0, ridgeY + 0.02, -depth / 2);
    // Barge boards trace the gable outline on the street side.
    const half = w / 2 + eave;
    const slope = Math.hypot(half, rise);
    const angle = Math.atan2(rise, half);
    for (const side of [-1, 1]) {
      b.add(boxGeometry(slope, 0.24, 0.08), style.trim, (side * half) / 2, wallTop - k * eave + rise / 2 - 0.08, gableOver, {
        z: -side * angle,
      });
    }
    b.within(0, wallTop + (k * w) / 2 * 0.36, 0, 0, () =>
      ctx.window({ w: 0.9, h: 1.15, shutters: false, planter: false, closed: false, lintel: null }),
    );
    b.add(cylinderGeometry(0.34, 0.34, 0.1, 18), style.trim, 0, wallTop + (k * w) / 2 * 0.72, 0.04, { x: Math.PI / 2 });
    b.add(cylinderGeometry(0.26, 0.26, 0.1, 18), ctx.glass(), 0, wallTop + (k * w) / 2 * 0.72, 0.06, { x: Math.PI / 2 });
  } else {
    const rise = k * (depth / 2 + eave);
    ridgeY = wallTop + (k * depth) / 2;
    b.add(hipRoofGeometry(w + eave * 2, depth + eave * 2, rise), style.roof, 0, wallTop - k * eave, -depth / 2);
    b.box(Math.max(w - depth, 0.2), 0.14, 0.24, style.ridge, 0, ridgeY + 0.02, -depth / 2);
    for (const z of [eave, -depth - eave]) b.box(w + eave * 2, 0.16, 0.06, style.trim, 0, wallTop - k * eave - 0.04, z);
    for (const side of [-1, 1]) {
      b.box(0.06, 0.16, depth + eave * 2, style.trim, side * (w / 2 + eave), wallTop - k * eave - 0.04, -depth / 2);
    }
  }

  for (const x of spec.dormers(w)) dormer(ctx, x, k);

  if (spec.chimneys === 'ends') {
    const inset = spec.roof === 'hip' ? 1.6 : 0.55;
    for (const side of [-1, 1]) chimney(ctx, side * (w / 2 - inset), -depth / 2, ridgeY - 2.4, ridgeY + 0.85);
  } else if (spec.roof === 'front') {
    chimney(ctx, w / 4, -depth * 0.62, ridgeY - k * (w / 4) - 0.6, ridgeY + 0.4);
  } else {
    chimney(ctx, w / 2 - 1.3, -depth / 2 - 1, ridgeY - k - 0.6, ridgeY + 0.6);
  }
  return ridgeY;
}

function buildBay(ctx: HouseContext): void {
  const { b, style, facade, wallTop } = ctx;
  const x = ctx.colX(0);
  const bw = 3;
  const pj = 0.9;
  const kb = 1;
  b.box(bw, wallTop, pj, facade, x, wallTop / 2, pj / 2);
  b.box(bw + 0.1, PLINTH, pj + 0.05, Materials.stoneBase(), x, PLINTH / 2, pj / 2 + 0.025);
  const over = 0.25;
  const len = pj + over + 2.3;
  const rise = kb * (bw / 2 + over);
  b.add(gableRoofGeometry(len, bw + over * 2, rise), style.roof, x, wallTop - kb * over, (pj + over - 2.3) / 2, { y: Math.PI / 2 });
  b.add(gableTriangleGeometry(bw, (kb * bw) / 2 - 0.02, 0.2), facade, x, wallTop, pj - 0.1);
  b.box(0.2, 0.12, len, style.ridge, x, wallTop + (kb * bw) / 2 + 0.02, (pj + over - 2.3) / 2);
  b.within(x, wallTop + 0.55, pj, 0, () =>
    ctx.window({ w: 0.7, h: 0.8, shutters: false, planter: false, closed: false, lintel: null }),
  );
}

function buildBanner(ctx: HouseContext, doorX: number): void {
  const { b } = ctx;
  const side = doorX > 0 ? -1 : 1;
  const x = doorX + side * (ctx.w / COLS / 2);
  const y = PLINTH + ctx.floorH * 1.92;
  b.box(0.06, 0.06, 1.05, Materials.gold(), x, y, 0.52);
  b.add(blobGeometry(0.07, 0), Materials.gold(), x, y, 1.06);
  const bannerMat = material('banner-mine', {
    color: '#d48a1c',
    emissive: '#a35a00',
    emissiveIntensity: 0.55,
    roughness: 0.7,
    doubleSide: true,
  });
  b.box(0.04, 1.55, 0.8, bannerMat, x, y - 0.82, 0.55);
  b.box(0.05, 0.1, 0.8, Materials.painted('#7a1f1f', 'banner-stripe'), x, y - 0.2, 0.55);
  b.box(0.05, 0.1, 0.8, Materials.painted('#7a1f1f', 'banner-stripe'), x, y - 1.45, 0.55);
  b.add(cylinderGeometry(0.16, 0.16, 0.06, 16), Materials.gold(), x, y - 0.82, 0.55, { z: Math.PI / 2 });
}

let forSaleMaterial: Material | null = null;
function forSaleSignMaterial(): Material {
  if (forSaleMaterial) return forSaleMaterial;
  const map = makeLabelTexture('იყიდება', {
    width: 256,
    height: 128,
    background: '#f4efe6',
    color: '#3b4450',
    font: '600 46px "Noto Sans Georgian", "Segoe UI", sans-serif',
    border: '#6b7480',
  });
  forSaleMaterial = new MeshStandardMaterial({ map, roughness: 0.8 });
  forSaleMaterial.userData.castShadow = true;
  return forSaleMaterial;
}

function buildGarden(ctx: HouseContext, doorX: number): void {
  const { b, rng, spec, status } = ctx;
  const lotW = LOT_WIDTH_UNITS;
  const gardenDepth = LOT_FRONT_Z - FACADE_Z;

  b.box(lotW, 0.3, LOT_DEPTH_UNITS, Materials.grass(), 0, -0.15, 0);
  const pathStart = FACADE_Z + 0.96;
  const pathLen = LOT_FRONT_Z - pathStart;
  b.box(1.3, 0.04, pathLen, Materials.pavers(), doorX, 0.02, pathStart + pathLen / 2);
  if (spec.portico) b.box(2.6, 0.04, 0.6, Materials.pavers(), doorX, 0.02, FACADE_Z + 1.2);

  const fenceZ = LOT_FRONT_Z - 0.14;
  const gapL = doorX - 0.75;
  const gapR = doorX + 0.75;
  const runs: Array<[number, number]> = [
    [-lotW / 2 + 0.05, gapL],
    [gapR, lotW / 2 - 0.05],
  ];
  for (const [a, c] of runs) {
    const len = c - a;
    if (len <= 0.1) continue;
    const mid = (a + c) / 2;
    if (spec.fence === 'hedge') {
      b.box(len, 0.72, 0.5, Materials.hedge(), mid, 0.36, fenceZ - 0.1);
    } else if (spec.fence === 'iron') {
      const posts = Math.max(2, Math.round(len / 0.9) + 1);
      for (let i = 0; i < posts; i++) b.box(0.06, 0.95, 0.06, Materials.darkMetal(), a + (i * len) / (posts - 1), 0.475, fenceZ);
      b.box(len, 0.04, 0.04, Materials.darkMetal(), mid, 0.3, fenceZ);
      b.box(len, 0.04, 0.04, Materials.darkMetal(), mid, 0.86, fenceZ);
      const bars = Math.round(len / 0.16);
      for (let i = 1; i < bars; i++) b.box(0.025, 0.56, 0.025, Materials.darkMetal(), a + (i * len) / bars, 0.58, fenceZ);
    } else {
      const pickets = Math.round(len / 0.24);
      for (let i = 0; i <= pickets; i++) b.box(0.08, 0.78, 0.04, Materials.trim(), a + (i * len) / pickets, 0.39, fenceZ);
      b.box(len, 0.06, 0.04, Materials.trim(), mid, 0.25, fenceZ - 0.04);
      b.box(len, 0.06, 0.04, Materials.trim(), mid, 0.6, fenceZ - 0.04);
    }
  }
  for (const gx of [gapL - 0.12, gapR + 0.12]) {
    b.box(0.3, 1.05, 0.3, Materials.stoneBase(), gx, 0.525, fenceZ);
    b.box(0.38, 0.08, 0.38, Materials.trimStone(), gx, 1.09, fenceZ);
    if (status === 'MINE') ctx.lantern(gx, 1.32, fenceZ, false);
  }

  b.box(0.36, 0.62, gardenDepth - 0.3, Materials.hedge(), lotW / 2 - 0.2, 0.31, FACADE_Z + (gardenDepth - 0.3) / 2);

  for (const side of [-1, 1]) {
    const sx = side * (ctx.w / 2 - 0.55);
    if (Math.abs(sx - doorX) < 1.4 || (spec.bay && side === -1)) continue;
    const r = 0.45 + rng() * 0.25;
    b.add(blobGeometry(r, 1), Materials.foliage(Math.floor(rng() * 5)), sx, r * 0.8, FACADE_Z + 0.55);
  }
  for (let i = 0; i < 7; i++) {
    const fx = -lotW / 2 + 0.5 + rng() * (lotW - 1);
    if (Math.abs(fx - doorX) < 1) continue;
    b.add(blobGeometry(0.12 + rng() * 0.08, 0), Materials.flower(Math.floor(rng() * 6)), fx, 0.12, fenceZ - 0.55 - rng() * 0.4);
  }

  if (status === 'FOR_SALE') {
    const sx = doorX > 0 ? doorX - 2.2 : doorX + 2.2;
    b.box(0.08, 1.5, 0.08, Materials.painted('#5b4636', 'sign-post'), sx, 0.75, fenceZ - 0.8);
    b.box(1.1, 0.58, 0.05, forSaleSignMaterial(), sx, 1.25, fenceZ - 0.76);
  }
}

export function buildHouse(options: HouseBuildOptions): BuiltHouse {
  const variant = options.variant ?? pickHouseVariant(options.slotId);
  const spec = VARIANT_SPECS[variant];
  const rng = createRng(hashString(`house:${options.slotId}`));
  const ctx = new HouseContext(spec, options.status, rng);

  let doorX = 0;
  let ridgeY = 0;
  buildGarden(ctx, ctx.colX(spec.doorCol));
  ctx.frameZ = FACADE_Z;
  ctx.b.within(0, 0, FACADE_Z, 0, () => {
    doorX = buildBody(ctx);
    buildDoor(ctx, doorX);
    buildFrontWindows(ctx, doorX);
    buildRearWindows(ctx);
    if (spec.bay) buildBay(ctx);
    ridgeY = buildRoof(ctx);
    if (options.status === 'MINE') buildBanner(ctx, doorX);
  });

  const group = ctx.b.build(`house-${options.slotId}`);
  group.userData.slotId = options.slotId;

  return {
    group,
    variant,
    doorLocal: new Vector3(doorX, PLINTH, FACADE_Z - RECESS + 0.1),
    bounds: new Box3(
      new Vector3(-ctx.w / 2 - 0.4, 0, FACADE_Z - ctx.depth - 0.4),
      new Vector3(ctx.w / 2 + 0.4, ridgeY + 1, FACADE_Z + 1.2),
    ),
    glows: ctx.glows,
  };
}
