import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { castsShadow } from './materials';

/**
 * Collects many small parts and merges them into one mesh per material. Houses are built
 * from hundreds of boxes; merging keeps the district at a few draw calls per house.
 */
export class MeshBatcher {
  private readonly parts = new Map<Material, BufferGeometry[]>();
  private readonly stack: Matrix4[] = [new Matrix4()];

  private get top(): Matrix4 {
    return this.stack[this.stack.length - 1];
  }

  /** Runs `build` with an extra local transform applied to everything it adds. */
  within(x: number, y: number, z: number, rotationY: number, build: () => void): void {
    const local = new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromEuler(new Euler(0, rotationY, 0)),
      new Vector3(1, 1, 1),
    );
    this.stack.push(this.top.clone().multiply(local));
    try {
      build();
    } finally {
      this.stack.pop();
    }
  }

  add(
    geometry: BufferGeometry,
    mat: Material,
    x = 0,
    y = 0,
    z = 0,
    rotation?: { x?: number; y?: number; z?: number },
    scale?: { x?: number; y?: number; z?: number },
  ): void {
    const local = new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromEuler(new Euler(rotation?.x ?? 0, rotation?.y ?? 0, rotation?.z ?? 0)),
      new Vector3(scale?.x ?? 1, scale?.y ?? 1, scale?.z ?? 1),
    );
    const g = normalizeGeometry(geometry);
    g.applyMatrix4(this.top.clone().multiply(local));
    const list = this.parts.get(mat);
    if (list) list.push(g);
    else this.parts.set(mat, [g]);
  }

  box(w: number, h: number, d: number, mat: Material, x: number, y: number, z: number, rotationY = 0): void {
    this.add(boxGeometry(w, h, d), mat, x, y, z, rotationY ? { y: rotationY } : undefined);
  }

  get isEmpty(): boolean {
    return this.parts.size === 0;
  }

  build(name: string, receiveShadow = true): Group {
    const group = new Group();
    group.name = name;
    for (const [mat, geometries] of this.parts) {
      const merged = mergeGeometries(geometries, false);
      for (const g of geometries) g.dispose();
      if (!merged) continue;
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mesh = new Mesh(merged, mat);
      mesh.castShadow = castsShadow(mat);
      mesh.receiveShadow = receiveShadow;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
    }
    this.parts.clear();
    return group;
  }
}

/** Non-indexed geometry with exactly position/normal/uv so any two parts can be merged. */
function normalizeGeometry(source: BufferGeometry): BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  if (g !== source) source.dispose();
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  }
  g.morphAttributes = {};
  g.clearGroups();
  return g;
}

/** Box whose UVs are in meters, so tiled textures keep a constant scale on any box size. */
export function boxGeometry(w: number, h: number, d: number): BoxGeometry {
  const g = new BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv');
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z with 4 vertices each.
  const dims: Array<[number, number]> = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let face = 0; face < 6; face++) {
    const [su, sv] = dims[face];
    for (let v = 0; v < 4; v++) {
      const i = face * 4 + v;
      uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    }
  }
  uv.needsUpdate = true;
  return g;
}

export function cylinderGeometry(rTop: number, rBottom: number, h: number, segments = 10): BufferGeometry {
  return new CylinderGeometry(rTop, rBottom, h, segments);
}

export function blobGeometry(radius: number, detail = 1): BufferGeometry {
  return new IcosahedronGeometry(radius, detail);
}

function trianglesGeometry(positions: number[], uvs: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

type V3 = [number, number, number];

/** Pushes a quad (a,b,c,d counter-clockwise seen from outside) with matching UVs. */
function quad(pos: number[], uv: number[], a: V3, b: V3, c: V3, d: V3, ua: number[], ub: number[], uc: number[], ud: number[]) {
  pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  uv.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud);
}

function tri(pos: number[], uv: number[], a: V3, b: V3, c: V3, ua: number[], ub: number[], uc: number[]) {
  pos.push(...a, ...b, ...c);
  uv.push(...ua, ...ub, ...uc);
}

/**
 * Gabled roof shell with the ridge along X, centered at the origin, eaves at y = 0.
 * width/depth include the overhang. UV u runs along the eave, v up the slope (meters).
 */
export function gableRoofGeometry(width: number, depth: number, rise: number): BufferGeometry {
  const hw = width / 2;
  const hd = depth / 2;
  const slope = Math.hypot(hd, rise);
  const pos: number[] = [];
  const uv: number[] = [];
  quad(pos, uv, [-hw, 0, hd], [hw, 0, hd], [hw, rise, 0], [-hw, rise, 0], [0, 0], [width, 0], [width, slope], [0, slope]);
  quad(pos, uv, [hw, 0, -hd], [-hw, 0, -hd], [-hw, rise, 0], [hw, rise, 0], [0, 0], [width, 0], [width, slope], [0, slope]);
  return trianglesGeometry(pos, uv);
}

/** Hipped roof with equal pitch on all four sides; the ridge runs along the longer axis (X). */
export function hipRoofGeometry(width: number, depth: number, rise: number): BufferGeometry {
  const hw = width / 2;
  const hd = depth / 2;
  const rx = Math.max(hw - hd, 0.001);
  const slopeFront = Math.hypot(hd, rise);
  const slopeSide = Math.hypot(hw - rx, rise);
  const pos: number[] = [];
  const uv: number[] = [];
  quad(pos, uv, [-hw, 0, hd], [hw, 0, hd], [rx, rise, 0], [-rx, rise, 0],
    [0, 0], [width, 0], [hw + rx, slopeFront], [hw - rx, slopeFront]);
  quad(pos, uv, [hw, 0, -hd], [-hw, 0, -hd], [-rx, rise, 0], [rx, rise, 0],
    [0, 0], [width, 0], [hw + rx, slopeFront], [hw - rx, slopeFront]);
  tri(pos, uv, [hw, 0, hd], [hw, 0, -hd], [rx, rise, 0], [0, 0], [depth, 0], [hd, slopeSide]);
  tri(pos, uv, [-hw, 0, -hd], [-hw, 0, hd], [-rx, rise, 0], [0, 0], [depth, 0], [hd, slopeSide]);
  return trianglesGeometry(pos, uv);
}

/** Vertical triangle in the XY plane (a gable end), facing +Z, base centered at origin. */
export function gableTriangleGeometry(base: number, height: number, thickness = 0.2): BufferGeometry {
  const hb = base / 2;
  const t = thickness / 2;
  const pos: number[] = [];
  const uv: number[] = [];
  tri(pos, uv, [-hb, 0, t], [hb, 0, t], [0, height, t], [0, 0], [base, 0], [hb, height]);
  tri(pos, uv, [hb, 0, -t], [-hb, 0, -t], [0, height, -t], [0, 0], [base, 0], [hb, height]);
  const slope = Math.hypot(hb, height);
  quad(pos, uv, [hb, 0, t], [hb, 0, -t], [0, height, -t], [0, height, t], [0, 0], [thickness, 0], [thickness, slope], [0, slope]);
  quad(pos, uv, [-hb, 0, -t], [-hb, 0, t], [0, height, t], [0, height, -t], [0, 0], [thickness, 0], [thickness, slope], [0, slope]);
  return trianglesGeometry(pos, uv);
}

/** Flat plane in the XZ plane (top facing +Y) with UVs in meters. */
export function groundPlaneGeometry(w: number, d: number): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  quad(pos, uv, [-w / 2, 0, d / 2], [w / 2, 0, d / 2], [w / 2, 0, -d / 2], [-w / 2, 0, -d / 2],
    [0, 0], [w, 0], [w, d], [0, d]);
  return trianglesGeometry(pos, uv);
}
