import * as THREE from 'three';

export const BOARD_SIZE = 13.0;
export const BOARD_HALF = BOARD_SIZE / 2; // 6.5
export const FRAME_OUTER = 14.3;
export const CORNER_SIZE = 1.72;
export const SIDE_TILE_W = (BOARD_SIZE - 2 * CORNER_SIZE) / 9; // ~1.0622
export const TILE_DEPTH = CORNER_SIZE; // 1.72
export const COLOR_BAND_DEPTH = 0.36;

export interface TileTransform {
  id: number;
  isCorner: boolean;
  /** Center on board plane (y = 0) */
  x: number;
  z: number;
  /** Width along tile's local X (tangent), depth along tile's local Z (radial) */
  width: number;
  depth: number;
  /** Rotation around Y so tile's local -Z points inward toward board center */
  rotationY: number;
  /** Unit vector pointing inward toward board center */
  inwardX: number;
  inwardZ: number;
  /** Unit vector along tile tangent (left-to-right from viewer looking inward) */
  tangentX: number;
  tangentZ: number;
  /** Canvas rect in normalized [0..1] UV space (u0, v0 top-left -> u1, v1 bottom-right) */
  rect: { x: number; z: number; w: number; h: number };
}

function buildTileTransforms(): TileTransform[] {
  const list: TileTransform[] = [];
  const half = BOARD_HALF;
  const c = CORNER_SIZE;
  const sw = SIDE_TILE_W;

  for (let id = 0; id < 40; id++) {
    if (id === 0) {
      // GO: Bottom-Right
      list.push({
        id,
        isCorner: true,
        x: half - c / 2,
        z: half - c / 2,
        width: c,
        depth: c,
        rotationY: 0,
        inwardX: -Math.SQRT1_2,
        inwardZ: -Math.SQRT1_2,
        tangentX: 1,
        tangentZ: 0,
        rect: { x: half - c, z: half - c, w: c, h: c },
      });
    } else if (id >= 1 && id <= 9) {
      // Bottom row: Right -> Left
      const idx = id - 1;
      const x = half - c - sw * (idx + 0.5);
      const z = half - c / 2;
      list.push({
        id,
        isCorner: false,
        x,
        z,
        width: sw,
        depth: c,
        rotationY: 0,
        inwardX: 0,
        inwardZ: -1,
        tangentX: 1,
        tangentZ: 0,
        rect: { x: x - sw / 2, z: half - c, w: sw, h: c },
      });
    } else if (id === 10) {
      // Jail: Bottom-Left
      list.push({
        id,
        isCorner: true,
        x: -half + c / 2,
        z: half - c / 2,
        width: c,
        depth: c,
        rotationY: -Math.PI / 2,
        inwardX: Math.SQRT1_2,
        inwardZ: -Math.SQRT1_2,
        tangentX: 0,
        tangentZ: 1,
        rect: { x: -half, z: half - c, w: c, h: c },
      });
    } else if (id >= 11 && id <= 19) {
      // Left column: Bottom -> Top
      const idx = id - 11;
      const x = -half + c / 2;
      const z = half - c - sw * (idx + 0.5);
      list.push({
        id,
        isCorner: false,
        x,
        z,
        width: sw,
        depth: c,
        rotationY: -Math.PI / 2,
        inwardX: 1,
        inwardZ: 0,
        tangentX: 0,
        tangentZ: 1,
        rect: { x: -half, z: z - sw / 2, w: c, h: sw },
      });
    } else if (id === 20) {
      // Free Parking: Top-Left
      list.push({
        id,
        isCorner: true,
        x: -half + c / 2,
        z: -half + c / 2,
        width: c,
        depth: c,
        rotationY: Math.PI,
        inwardX: Math.SQRT1_2,
        inwardZ: Math.SQRT1_2,
        tangentX: -1,
        tangentZ: 0,
        rect: { x: -half, z: -half, w: c, h: c },
      });
    } else if (id >= 21 && id <= 29) {
      // Top row: Left -> Right
      const idx = id - 21;
      const x = -half + c + sw * (idx + 0.5);
      const z = -half + c / 2;
      list.push({
        id,
        isCorner: false,
        x,
        z,
        width: sw,
        depth: c,
        rotationY: Math.PI,
        inwardX: 0,
        inwardZ: 1,
        tangentX: -1,
        tangentZ: 0,
        rect: { x: x - sw / 2, z: -half, w: sw, h: c },
      });
    } else if (id === 30) {
      // Go To Jail: Top-Right
      list.push({
        id,
        isCorner: true,
        x: half - c / 2,
        z: -half + c / 2,
        width: c,
        depth: c,
        rotationY: Math.PI / 2,
        inwardX: -Math.SQRT1_2,
        inwardZ: Math.SQRT1_2,
        tangentX: 0,
        tangentZ: -1,
        rect: { x: half - c, z: -half, w: c, h: c },
      });
    } else {
      // Right column (31..39): Top -> Bottom
      const idx = id - 31;
      const x = half - c / 2;
      const z = -half + c + sw * (idx + 0.5);
      list.push({
        id,
        isCorner: false,
        x,
        z,
        width: sw,
        depth: c,
        rotationY: Math.PI / 2,
        inwardX: -1,
        inwardZ: 0,
        tangentX: 0,
        tangentZ: -1,
        rect: { x: half - c, z: z - sw / 2, w: c, h: sw },
      });
    }
  }

  return list;
}

export const TILE_TRANSFORMS: TileTransform[] = buildTileTransforms();

export function getTileTransform(tileId: number): TileTransform {
  return TILE_TRANSFORMS[((tileId % 40) + 40) % 40];
}

/**
 * Returns exact non-overlapping world coordinates [x, z] for a player token
 * on a tile, respecting Jail inner cell vs Just Visiting outer lane and avoiding building strips.
 */
export function getTokenSlotPosition(
  tileId: number,
  slotIndex: number,
  totalOnTile: number,
  inJail: boolean
): [number, number] {
  const t = getTileTransform(tileId);

  // Special Jail layout: In Jail sits inside top-right orange bars sub-box; Just Visiting sits on outer L
  if (tileId === 10) {
    if (inJail) {
      const cellOffsets: [number, number][] = [
        [0.12, -0.22],
        [0.42, -0.22],
        [0.12, 0.08],
        [0.42, 0.08],
        [0.27, -0.07],
        [0.27, -0.35],
      ];
      const [ox, oz] = cellOffsets[slotIndex % cellOffsets.length];
      return [t.x + ox, t.z + oz];
    } else {
      const visitingOffsets: [number, number][] = [
        [-0.52, -0.35],
        [-0.52, 0.1],
        [-0.52, 0.52],
        [-0.08, 0.52],
        [0.36, 0.52],
        [-0.25, 0.52],
      ];
      const [ox, oz] = visitingOffsets[slotIndex % visitingOffsets.length];
      return [t.x + ox, t.z + oz];
    }
  }

  if (t.isCorner) {
    const angle = (slotIndex / Math.max(1, totalOnTile)) * Math.PI * 2 + 0.45;
    const radius = totalOnTile <= 1 ? 0.0 : 0.45;
    return [t.x + Math.cos(angle) * radius, t.z + Math.sin(angle) * radius];
  }

  // Street/side tile: bias outward (away from color strip) and stagger so enlarged tokens & nameplates never collide
  const localOffsets: [number, number][] =
    totalOnTile <= 1
      ? [[0, -0.16]]
      : [
          [-0.25, 0.04],
          [0.25, -0.34],
          [-0.25, -0.44],
          [0.25, 0.04],
          [0, -0.18],
          [0, -0.56],
        ];
  const [tangOff, inOff] = localOffsets[slotIndex % localOffsets.length];

  return [
    t.x + t.tangentX * tangOff + t.inwardX * inOff,
    t.z + t.tangentZ * tangOff + t.inwardZ * inOff,
  ];
}

/**
 * Returns exact slot positions along the inner color strip of a street tile for 1-4 houses or 1 hotel.
 */
export function getBuildingSlotPosition(
  tileId: number,
  index: number,
  isHotel: boolean
): { x: number; z: number; rotationY: number } {
  const t = getTileTransform(tileId);
  const stripInwardDist = TILE_DEPTH / 2 - COLOR_BAND_DEPTH / 2;
  const tangentOffset = isHotel ? 0 : [-0.34, -0.115, 0.115, 0.34][index % 4];

  return {
    x: t.x + t.inwardX * stripInwardDist + t.tangentX * tangentOffset,
    z: t.z + t.inwardZ * stripInwardDist + t.tangentZ * tangentOffset,
    rotationY: t.rotationY,
  };
}

/**
 * Shared mutable registry of animated token world positions for zero-re-render CameraRig tracking.
 */
export const tokenWorldPositions = new Map<string, THREE.Vector3>();
