import {
  POOL_CONFIG_SCHEMA_VERSION,
  POOL_UNITS,
  type GeometryOptions,
  type PoolConfiguration,
} from '../types';

/** Default tessellation, precision, and validation options for the geometry engine. */
export const DEFAULT_GEOMETRY_OPTIONS: Readonly<GeometryOptions> = {
  curveSegments: 64,
  tolerance: 1e-4,
  clipperScale: 10000, // 0.1 mm integer resolution in Clipper2 space
  generateUVs: true,
  generateNormals: true,
  centerAtOrigin: true,
  validateOutput: true,
  strictValidation: false,
};

/** Default rectangular swimming pool configuration (8 m × 4 m, 1.2 m to 1.8 m sloped). */
export const DEFAULT_POOL_CONFIGURATION: Readonly<PoolConfiguration> = {
  schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
  id: 'default-rect-pool',
  name: 'Standard Rectangular Pool',
  units: POOL_UNITS,
  shape: {
    type: 'rectangle',
    cornerRadius: 0.25,
  },
  dimensions: {
    length: 8.0,
    width: 4.0,
    wallThickness: 0.2,
    floorThickness: 0.2,
  },
  depth: {
    profile: 'sloped',
    shallowDepth: 1.2,
    deepDepth: 1.8,
    slopeStartRatio: 0.25,
    slopeEndRatio: 0.75,
    deckElevation: 0,
  },
};

/** Merge partial geometry options with defaults. */
export function resolveGeometryOptions(
  overrides?: Partial<GeometryOptions>,
): GeometryOptions {
  return {
    ...DEFAULT_GEOMETRY_OPTIONS,
    ...overrides,
  };
}
