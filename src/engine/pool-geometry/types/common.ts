/**
 * Canonical coordinate and unit conventions for Pool Studio.
 *
 * Right-handed Cartesian coordinate system:
 * - X: pool length (metres, longitudinal axis)
 * - Y: vertical elevation (metres, +Y up; Y = 0 is top coping/deck reference)
 * - Z: pool width (metres, transverse axis)
 * - 1 world unit = 1 metre
 */

export const POOL_UNITS = 'm' as const;
export type PoolUnit = typeof POOL_UNITS;

export const POOL_CONFIG_SCHEMA_VERSION = 1 as const;

export const COORDINATE_CONVENTION = {
  lengthAxis: 'x',
  elevationAxis: 'y',
  widthAxis: 'z',
  upDirection: '+y',
  unit: POOL_UNITS,
  worldUnitsPerMetre: 1,
  datumY: 0,
  positiveDepthDirection: '-y',
  contourWinding: 'ccw',
} as const;

/** JSON-serialisable primitive value. */
export type JsonPrimitive = string | number | boolean | null;

/** Any strictly JSON-serialisable value (never Three.js objects, functions, or Date). */
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };

/** 2D point in the horizontal XZ plan plane (metres). */
export interface Point2D {
  x: number;
  z: number;
}

/** 3D point in canonical world coordinates (metres). */
export interface Point3D {
  x: number;
  y: number;
  z: number;
}

/** Axis-aligned 2D bounding box in the XZ plane (metres). */
export interface BoundingBox2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Axis-aligned 3D bounding box in canonical world space (metres). */
export interface BoundingBox3D {
  min: Point3D;
  max: Point3D;
}
