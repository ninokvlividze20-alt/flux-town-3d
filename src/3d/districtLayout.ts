import { slotIdFor } from '../lib/seedTown';
import type { SlotId } from '../lib/types';

/**
 * World units are roughly meters. The district is centered on the origin, +Y is up.
 * Lots are grouped into blocks of BLOCK_COLS x BLOCK_ROWS. Inside a block the two rows
 * sit back to back around a shared courtyard, so each row fronts its own street.
 */
export const GRID_COLS = 10;
export const GRID_ROWS = 10;

export const BLOCK_COLS = 5;
export const BLOCK_ROWS = 2;
export const BLOCKS_X = GRID_COLS / BLOCK_COLS;
export const BLOCKS_Z = GRID_ROWS / BLOCK_ROWS;

export const LOT_WIDTH_UNITS = 10;
export const LOT_DEPTH_UNITS = 10.5;
export const COURTYARD_DEPTH_UNITS = 5;
/** Distance from a lot's street edge to the house facade (front garden depth). */
export const FRONT_SETBACK_UNITS = 2.7;

export const ROAD_WIDTH_UNITS = 8;
export const SIDEWALK_WIDTH_UNITS = 2.4;
export const CURB_HEIGHT_UNITS = 0.18;
/** World height of lot and courtyard ground, just above the sidewalk. */
export const LOT_GROUND_Y_UNITS = CURB_HEIGHT_UNITS + 0.02;
/** Distance from a road centerline to the center of each driving lane. */
export const LANE_OFFSET_UNITS = 1.3;
/** Distance from a road centerline to the center of the curbside parking strip. */
export const PARKING_OFFSET_UNITS = ROAD_WIDTH_UNITS / 2 - 0.95;
/** Full gap between neighbouring blocks: asphalt plus a sidewalk on each side. */
export const ROAD_GAP_UNITS = ROAD_WIDTH_UNITS + SIDEWALK_WIDTH_UNITS * 2;
/** Distance from a road centerline to the centerline of the sidewalks beside it. */
export const SIDEWALK_OFFSET_UNITS = ROAD_WIDTH_UNITS / 2 + SIDEWALK_WIDTH_UNITS / 2;

export const BLOCK_WIDTH_UNITS = BLOCK_COLS * LOT_WIDTH_UNITS;
export const BLOCK_DEPTH_UNITS = BLOCK_ROWS * LOT_DEPTH_UNITS + COURTYARD_DEPTH_UNITS;

export const DISTRICT_WIDTH_UNITS = BLOCKS_X * BLOCK_WIDTH_UNITS + (BLOCKS_X + 1) * ROAD_GAP_UNITS;
export const DISTRICT_DEPTH_UNITS = BLOCKS_Z * BLOCK_DEPTH_UNITS + (BLOCKS_Z + 1) * ROAD_GAP_UNITS;

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const DISTRICT_BOUNDS: Rect = {
  minX: -DISTRICT_WIDTH_UNITS / 2,
  maxX: DISTRICT_WIDTH_UNITS / 2,
  minZ: -DISTRICT_DEPTH_UNITS / 2,
  maxZ: DISTRICT_DEPTH_UNITS / 2,
};

export interface BlockRect extends Rect {
  bx: number;
  bz: number;
  courtyard: Rect;
}

export interface SlotPlacement {
  slotId: SlotId;
  row: number;
  col: number;
  bx: number;
  bz: number;
  /** Lot center in world space. */
  x: number;
  z: number;
  /** Rotation applied to a house built with its front door facing local +Z. */
  rotationY: number;
  /** Unit vector pointing from the facade out to the street. */
  facingX: number;
  facingZ: number;
  lotWidth: number;
  lotDepth: number;
}

export function blockRect(bx: number, bz: number): BlockRect {
  const minX = DISTRICT_BOUNDS.minX + ROAD_GAP_UNITS + bx * (BLOCK_WIDTH_UNITS + ROAD_GAP_UNITS);
  const minZ = DISTRICT_BOUNDS.minZ + ROAD_GAP_UNITS + bz * (BLOCK_DEPTH_UNITS + ROAD_GAP_UNITS);
  const courtyardMinZ = minZ + LOT_DEPTH_UNITS;
  return {
    bx,
    bz,
    minX,
    maxX: minX + BLOCK_WIDTH_UNITS,
    minZ,
    maxZ: minZ + BLOCK_DEPTH_UNITS,
    courtyard: {
      minX,
      maxX: minX + BLOCK_WIDTH_UNITS,
      minZ: courtyardMinZ,
      maxZ: courtyardMinZ + COURTYARD_DEPTH_UNITS,
    },
  };
}

export function getBlocks(): BlockRect[] {
  const blocks: BlockRect[] = [];
  for (let bz = 0; bz < BLOCKS_Z; bz++) {
    for (let bx = 0; bx < BLOCKS_X; bx++) blocks.push(blockRect(bx, bz));
  }
  return blocks;
}

export function getSlotPlacement(row: number, col: number): SlotPlacement {
  if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) {
    throw new RangeError(`Slot r${row}c${col} is outside the ${GRID_ROWS}x${GRID_COLS} district`);
  }
  const bx = Math.floor(col / BLOCK_COLS);
  const bz = Math.floor(row / BLOCK_ROWS);
  const block = blockRect(bx, bz);
  const facesSouth = row % BLOCK_ROWS === 1;
  const x = block.minX + (col % BLOCK_COLS) * LOT_WIDTH_UNITS + LOT_WIDTH_UNITS / 2;
  const z = facesSouth ? block.maxZ - LOT_DEPTH_UNITS / 2 : block.minZ + LOT_DEPTH_UNITS / 2;
  return {
    slotId: slotIdFor(row, col),
    row,
    col,
    bx,
    bz,
    x,
    z,
    rotationY: facesSouth ? 0 : Math.PI,
    facingX: 0,
    facingZ: facesSouth ? 1 : -1,
    lotWidth: LOT_WIDTH_UNITS,
    lotDepth: LOT_DEPTH_UNITS,
  };
}

export function getAllSlotPlacements(): SlotPlacement[] {
  const placements: SlotPlacement[] = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) placements.push(getSlotPlacement(row, col));
  }
  return placements;
}

/** World position (y = 0) of the middle of a house facade, before any per-house door offset. */
export function facadeAnchor(placement: SlotPlacement): { x: number; z: number } {
  const toFacade = LOT_DEPTH_UNITS / 2 - FRONT_SETBACK_UNITS;
  return {
    x: placement.x + placement.facingX * toFacade,
    z: placement.z + placement.facingZ * toFacade,
  };
}
