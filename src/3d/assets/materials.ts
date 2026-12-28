import { DoubleSide, FrontSide, MeshStandardMaterial, type ColorRepresentation, type Material } from 'three';
import { getSurfaceTextures, type SurfaceKind } from './textures';

const cache = new Map<string, Material>();

interface MaterialSpec {
  color?: ColorRepresentation;
  roughness?: number;
  metalness?: number;
  emissive?: ColorRepresentation;
  emissiveIntensity?: number;
  surface?: SurfaceKind;
  bumpScale?: number;
  doubleSide?: boolean;
  /** Small or glowing parts don't need to cast shadows; skipping them keeps the shadow pass cheap. */
  castShadow?: boolean;
  transparent?: boolean;
  opacity?: number;
}

export function material(key: string, spec: MaterialSpec): Material {
  const existing = cache.get(key);
  if (existing) return existing;
  const textures = spec.surface ? getSurfaceTextures(spec.surface) : null;
  const mat = new MeshStandardMaterial({
    color: spec.color ?? 0xffffff,
    roughness: spec.roughness ?? 0.85,
    metalness: spec.metalness ?? 0,
    emissive: spec.emissive ?? 0x000000,
    emissiveIntensity: spec.emissiveIntensity ?? 1,
    map: textures?.map ?? null,
    bumpMap: textures?.bumpMap ?? null,
    bumpScale: spec.bumpScale ?? 1,
    side: spec.doubleSide ? DoubleSide : FrontSide,
    transparent: spec.transparent ?? false,
    opacity: spec.opacity ?? 1,
  });
  mat.name = key;
  mat.userData.castShadow = spec.castShadow ?? true;
  cache.set(key, mat);
  return mat;
}

export function castsShadow(mat: Material): boolean {
  return mat.userData.castShadow !== false;
}

export type FacadeKind = 'brickRed' | 'brickBrown' | 'stone' | 'stuccoCream' | 'stuccoOchre' | 'stuccoPeach';

export const Materials = {
  facade: (kind: FacadeKind) =>
    material(`facade-${kind}`, {
      surface: kind,
      roughness: 0.92,
      bumpScale: kind.startsWith('stucco') ? 0.4 : 1.6,
    }),
  roofTerracotta: (tone: number) => {
    const tints = ['#f4e4da', '#d6b6a6', '#e8c2a2'];
    return material(`roof-terracotta-${tone}`, {
      surface: 'roofTerracotta',
      color: tints[tone % tints.length],
      roughness: 0.78,
      bumpScale: 2.2,
      doubleSide: true,
    });
  },
  roofSlate: () =>
    material('roof-slate', { surface: 'roofSlate', color: '#c9ced6', roughness: 0.6, bumpScale: 1.6, doubleSide: true }),
  ridge: (slate: boolean) =>
    material(slate ? 'ridge-slate' : 'ridge-terracotta', { color: slate ? '#3d424b' : '#8a3a22', roughness: 0.7 }),
  trim: () => material('trim-cream', { color: '#efe6d6', roughness: 0.7 }),
  trimStone: () => material('trim-stone', { color: '#a8a39a', roughness: 0.9 }),
  stoneBase: () => material('stone-base', { surface: 'stone', color: '#d9d2c6', roughness: 0.95, bumpScale: 1.2 }),
  darkMetal: () => material('dark-metal', { color: '#2a2b2f', roughness: 0.5, metalness: 0.6 }),
  gold: () =>
    material('gold', { color: '#d9a441', roughness: 0.35, metalness: 0.8, emissive: '#5a3a08', emissiveIntensity: 0.6 }),
  goldGlow: () =>
    material('gold-glow-trim', {
      color: '#e2a640',
      roughness: 0.4,
      metalness: 0.5,
      emissive: '#ff9a2a',
      emissiveIntensity: 0.9,
    }),
  wood: (color: ColorRepresentation, key: string) =>
    material(`wood-${key}`, { surface: 'wood', color, roughness: 0.6 }),
  painted: (color: ColorRepresentation, key: string) => material(`paint-${key}`, { color, roughness: 0.55 }),
  glassLit: () =>
    material('glass-lit', {
      color: '#3a2a18',
      roughness: 0.2,
      emissive: '#ffb25e',
      emissiveIntensity: 1.25,
      castShadow: false,
    }),
  glassAmber: () =>
    material('glass-amber', {
      color: '#4a2f10',
      roughness: 0.2,
      emissive: '#ffa236',
      emissiveIntensity: 2.4,
      castShadow: false,
    }),
  glassDark: () =>
    material('glass-dark', { color: '#1c2530', roughness: 0.12, metalness: 0.4, castShadow: false }),
  glassDim: () =>
    material('glass-dim', {
      color: '#273240',
      roughness: 0.15,
      metalness: 0.3,
      emissive: '#2d3a4a',
      emissiveIntensity: 0.3,
      castShadow: false,
    }),
  lantern: (amber: boolean) =>
    material(amber ? 'lantern-amber' : 'lantern-warm', {
      color: '#ffe0a8',
      emissive: amber ? '#ffae3d' : '#ffd08a',
      emissiveIntensity: amber ? 3.2 : 2,
      castShadow: false,
    }),
  grass: () => material('grass', { surface: 'grass', roughness: 1 }),
  gravel: () => material('gravel', { surface: 'gravel', roughness: 1, bumpScale: 0.8 }),
  pavers: () => material('pavers', { surface: 'pavers', roughness: 0.95, bumpScale: 0.8 }),
  curb: () => material('curb', { color: '#b9b4ab', roughness: 0.9 }),
  asphalt: () => material('asphalt', { surface: 'asphalt', roughness: 0.95, bumpScale: 0.6 }),
  laneWhite: () => material('lane-white', { color: '#f2f0ea', roughness: 0.7, castShadow: false }),
  foliage: (index: number) => {
    const greens = ['#4f6f2c', '#5e7d34', '#3f5f2a', '#6b8a3a', '#46632f'];
    return material(`foliage-${index % greens.length}`, { color: greens[index % greens.length], roughness: 0.95 });
  },
  hedge: () => material('hedge', { color: '#3d5a26', roughness: 1 }),
  bark: () => material('bark', { color: '#5a4030', roughness: 1 }),
  flower: (index: number) => {
    const colors = ['#d9475b', '#f2a3b8', '#f4d35e', '#e86a3c', '#ffffff', '#b06ad9'];
    return material(`flower-${index % colors.length}`, {
      color: colors[index % colors.length],
      roughness: 0.8,
      castShadow: false,
    });
  },
};
