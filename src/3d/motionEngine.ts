import type { Point2 } from './roadNetwork';

/**
 * Time-driven animation registry. It never schedules frames itself: the scene's render loop
 * calls tick(dt) once per frame, so assets stay free of requestAnimationFrame.
 */
export interface MotionAgent {
  update(dt: number, elapsed: number): void;
}

export class MotionEngine {
  private readonly agents = new Set<MotionAgent>();
  private elapsedSeconds = 0;
  /** Large frame gaps (tab switch, debugger) are clamped so agents never teleport. */
  maxStep = 0.1;

  get elapsed(): number {
    return this.elapsedSeconds;
  }

  add(agent: MotionAgent): () => void {
    this.agents.add(agent);
    return () => this.agents.delete(agent);
  }

  tick(dt: number): void {
    const step = Math.min(Math.max(dt, 0), this.maxStep);
    this.elapsedSeconds += step;
    for (const agent of this.agents) agent.update(step, this.elapsedSeconds);
  }

  clear(): void {
    this.agents.clear();
  }
}

export interface PolylinePath {
  points: Point2[];
  closed: boolean;
  /** Cumulative distance at the start of each segment. */
  offsets: number[];
  length: number;
}

export function createPath(points: Point2[], closed = true): PolylinePath {
  if (points.length < 2) throw new Error('A path needs at least two points');
  const offsets: number[] = [];
  let length = 0;
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    offsets.push(length);
    length += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return { points, closed, offsets, length };
}

export interface PathSample {
  x: number;
  z: number;
  /** Yaw (radians) for an object whose forward axis is +Z. */
  heading: number;
}

function wrapDistance(path: PolylinePath, distance: number): number {
  if (path.closed) return ((distance % path.length) + path.length) % path.length;
  return Math.min(Math.max(distance, 0), path.length);
}

function pointAt(path: PolylinePath, distance: number): Point2 {
  const d = wrapDistance(path, distance);
  let i = path.offsets.length - 1;
  while (i > 0 && path.offsets[i] > d) i--;
  const a = path.points[i];
  const b = path.points[(i + 1) % path.points.length];
  const segLength = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const t = (d - path.offsets[i]) / segLength;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

/**
 * Samples a position and a heading smoothed over `lookahead` units, which rounds corners
 * instead of snapping the heading 90 degrees at each polyline vertex.
 */
export function samplePath(path: PolylinePath, distance: number, lookahead = 2): PathSample {
  const p = pointAt(path, distance);
  const ahead = pointAt(path, distance + lookahead);
  const behind = pointAt(path, distance - lookahead);
  return { x: p.x, z: p.z, heading: Math.atan2(ahead.x - behind.x, ahead.z - behind.z) };
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
