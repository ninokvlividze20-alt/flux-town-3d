import {
  BLOCK_DEPTH_UNITS,
  BLOCK_WIDTH_UNITS,
  BLOCKS_X,
  BLOCKS_Z,
  DISTRICT_BOUNDS,
  LANE_OFFSET_UNITS,
  ROAD_GAP_UNITS,
  ROAD_WIDTH_UNITS,
  SIDEWALK_OFFSET_UNITS,
  SIDEWALK_WIDTH_UNITS,
  getBlocks,
  type BlockRect,
} from './districtLayout';

export interface Point2 {
  x: number;
  z: number;
}

/** 'x' roads run east-west (along X), 'z' roads run north-south (along Z). */
export type RoadAxis = 'x' | 'z';

export interface Intersection extends Point2 {
  id: string;
  /** Which of the four arms (+X, -X, +Z, -Z) have road leaving the intersection. */
  arms: { px: boolean; nx: boolean; pz: boolean; nz: boolean };
}

export interface RoadSegment {
  id: string;
  axis: RoadAxis;
  /** Centerline endpoints, between two intersection centers. */
  start: Point2;
  end: Point2;
  width: number;
}

export interface Crosswalk extends Point2 {
  /** Axis of the road being crossed. Stripes run parallel to it. */
  roadAxis: RoadAxis;
  width: number;
}

export interface RoadNetwork {
  /** Z of each east-west road centerline. */
  xRoadZs: number[];
  /** X of each north-south road centerline. */
  zRoadXs: number[];
  intersections: Intersection[];
  segments: RoadSegment[];
  crosswalks: Crosswalk[];
  blocks: BlockRect[];
  /** Closed right-hand-traffic lanes, one hugging each block plus the outer perimeter lane. */
  vehicleLoops: Point2[][];
  /** Closed loops along the middle of each block's sidewalk. */
  sidewalkLoops: Point2[][];
}

function roadCenterlines(count: number, min: number, blockSize: number): number[] {
  const lines: number[] = [];
  for (let i = 0; i <= count; i++) lines.push(min + ROAD_GAP_UNITS / 2 + i * (blockSize + ROAD_GAP_UNITS));
  return lines;
}

export function buildRoadNetwork(): RoadNetwork {
  const zRoadXs = roadCenterlines(BLOCKS_X, DISTRICT_BOUNDS.minX, BLOCK_WIDTH_UNITS);
  const xRoadZs = roadCenterlines(BLOCKS_Z, DISTRICT_BOUNDS.minZ, BLOCK_DEPTH_UNITS);

  const intersections: Intersection[] = [];
  xRoadZs.forEach((z, iz) => {
    zRoadXs.forEach((x, ix) => {
      intersections.push({
        id: `i${ix}-${iz}`,
        x,
        z,
        arms: { px: ix < zRoadXs.length - 1, nx: ix > 0, pz: iz < xRoadZs.length - 1, nz: iz > 0 },
      });
    });
  });

  const segments: RoadSegment[] = [];
  xRoadZs.forEach((z, iz) => {
    for (let ix = 0; ix < zRoadXs.length - 1; ix++) {
      segments.push({
        id: `sx${iz}-${ix}`,
        axis: 'x',
        start: { x: zRoadXs[ix], z },
        end: { x: zRoadXs[ix + 1], z },
        width: ROAD_WIDTH_UNITS,
      });
    }
  });
  zRoadXs.forEach((x, ix) => {
    for (let iz = 0; iz < xRoadZs.length - 1; iz++) {
      segments.push({
        id: `sz${ix}-${iz}`,
        axis: 'z',
        start: { x, z: xRoadZs[iz] },
        end: { x, z: xRoadZs[iz + 1] },
        width: ROAD_WIDTH_UNITS,
      });
    }
  });

  const crosswalks: Crosswalk[] = [];
  for (const node of intersections) {
    const d = SIDEWALK_OFFSET_UNITS;
    if (node.arms.px) crosswalks.push({ x: node.x + d, z: node.z, roadAxis: 'x', width: ROAD_WIDTH_UNITS });
    if (node.arms.nx) crosswalks.push({ x: node.x - d, z: node.z, roadAxis: 'x', width: ROAD_WIDTH_UNITS });
    if (node.arms.pz) crosswalks.push({ x: node.x, z: node.z + d, roadAxis: 'z', width: ROAD_WIDTH_UNITS });
    if (node.arms.nz) crosswalks.push({ x: node.x, z: node.z - d, roadAxis: 'z', width: ROAD_WIDTH_UNITS });
  }

  const blocks = getBlocks();
  const lane = LANE_OFFSET_UNITS;
  const vehicleLoops: Point2[][] = blocks.map((b) => {
    const left = zRoadXs[b.bx] + lane;
    const right = zRoadXs[b.bx + 1] - lane;
    const top = xRoadZs[b.bz] + lane;
    const bottom = xRoadZs[b.bz + 1] - lane;
    return [
      { x: left, z: top },
      { x: right, z: top },
      { x: right, z: bottom },
      { x: left, z: bottom },
    ];
  });
  const outerLeft = zRoadXs[0] - lane;
  const outerRight = zRoadXs[zRoadXs.length - 1] + lane;
  const outerTop = xRoadZs[0] - lane;
  const outerBottom = xRoadZs[xRoadZs.length - 1] + lane;
  vehicleLoops.push([
    { x: outerLeft, z: outerTop },
    { x: outerLeft, z: outerBottom },
    { x: outerRight, z: outerBottom },
    { x: outerRight, z: outerTop },
  ]);

  const walk = SIDEWALK_WIDTH_UNITS / 2;
  const sidewalkLoops: Point2[][] = blocks.map((b) => [
    { x: b.minX - walk, z: b.minZ - walk },
    { x: b.maxX + walk, z: b.minZ - walk },
    { x: b.maxX + walk, z: b.maxZ + walk },
    { x: b.minX - walk, z: b.maxZ + walk },
  ]);

  return { xRoadZs, zRoadXs, intersections, segments, crosswalks, blocks, vehicleLoops, sidewalkLoops };
}
