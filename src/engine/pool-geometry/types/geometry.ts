import type { BoundingBox2D, BoundingBox3D, JsonValue, Point2D } from './common';
import type { PoolConfiguration } from './config';

/** Canonical Phase 5 structured error categories. */
export type CanonicalGeometryErrorCode =
  | 'INVALID_DIMENSION'
  | 'INVALID_BOUNDARY'
  | 'SELF_INTERSECTION'
  | 'OFFSET_COLLAPSE'
  | 'INVALID_DEPTH'
  | 'DEGENERATE_MESH'
  | 'INVALID_TRIANGULATION';

/** Diagnostic error codes produced by validation or geometry pipeline stages. */
export type GeometryErrorCode =
  | CanonicalGeometryErrorCode
  | 'INVALID_CONFIG'
  | 'INVALID_DIMENSIONS'
  | 'INVALID_SHAPE'
  | 'SELF_INTERSECTING_BOUNDARY'
  | 'DEGENERATE_POLYGON'
  | 'TRIANGULATION_FAILED'
  | 'VALIDATION_FAILED'
  | 'NOT_IMPLEMENTED';

/** Maps any granular GeometryErrorCode to its canonical Phase 5 error category. */
export function toCanonicalErrorCode(
  code: GeometryErrorCode,
): CanonicalGeometryErrorCode {
  switch (code) {
    case 'INVALID_DIMENSION':
    case 'INVALID_DIMENSIONS':
      return 'INVALID_DIMENSION';
    case 'SELF_INTERSECTION':
    case 'SELF_INTERSECTING_BOUNDARY':
      return 'SELF_INTERSECTION';
    case 'OFFSET_COLLAPSE':
      return 'OFFSET_COLLAPSE';
    case 'INVALID_DEPTH':
      return 'INVALID_DEPTH';
    case 'INVALID_TRIANGULATION':
    case 'TRIANGULATION_FAILED':
      return 'INVALID_TRIANGULATION';
    case 'DEGENERATE_MESH':
    case 'VALIDATION_FAILED':
      return 'DEGENERATE_MESH';
    case 'INVALID_BOUNDARY':
    case 'INVALID_SHAPE':
    case 'DEGENERATE_POLYGON':
    case 'INVALID_CONFIG':
    case 'NOT_IMPLEMENTED':
    default:
      return 'INVALID_BOUNDARY';
  }
}

/** Diagnostic warning codes produced during validation or generation. */
export type GeometryWarningCode =
  | 'LOW_SEGMENT_COUNT'
  | 'SMALL_CORNER_RADIUS_CLAMPED'
  | 'THIN_WALL'
  | 'THIN_FLOOR'
  | 'EXTREME_ASPECT_RATIO'
  | 'SHALLOW_DEPTH_NOTE'
  | 'FREEFORM_OPEN_CONTOUR_CLOSED'
  | 'NARROW_SECTION_WARNING'
  | 'STAGE_STUB';

/** Structured error reported by the geometry engine or validator. */
export interface GeometryError {
  code: GeometryErrorCode;
  /** Canonical Phase 5 error category for uniform client handling. */
  canonicalCode?: CanonicalGeometryErrorCode;
  severity: 'error';
  message: string;
  /** Optional dot-separated path into PoolConfiguration (e.g. "dimensions.length"). */
  path?: string;
  /** Optional serialisable diagnostic details. */
  details?: Record<string, JsonValue>;
}

/** Structured non-fatal warning reported by the geometry engine or validator. */
export interface GeometryWarning {
  code: GeometryWarningCode;
  severity: 'warning';
  message: string;
  /** Optional dot-separated path into PoolConfiguration. */
  path?: string;
  /** Optional serialisable diagnostic details. */
  details?: Record<string, JsonValue>;
}

/** Runtime options controlling geometry tessellation, precision, and validation. */
export interface GeometryOptions {
  /** Number of segments used to discretise circles, ovals, arcs, and smooth curves. */
  curveSegments: number;
  /** Numerical tolerance in metres for colinearity, deduplication, and equality checks. */
  tolerance: number;
  /** Integer precision multiplier used when mapping metres to Clipper2 integer space. */
  clipperScale: number;
  /** Whether to compute UV coordinates on generated meshes. */
  generateUVs: boolean;
  /** Whether to compute vertex normals on generated meshes. */
  generateNormals: boolean;
  /** Whether to centre the generated footprint around (X = 0, Z = 0). */
  centerAtOrigin: boolean;
  /** Whether to run output geometry verification checks after generation. */
  validateOutput: boolean;
  /** Treat warnings as fatal errors when enabled. */
  strictValidation: boolean;
}

/** 2D plan-view boundary contours for a pool shell in the XZ plane (metres). */
export interface PoolBoundary {
  /** Interior water basin contour (CCW winding in XZ plane). */
  innerContour: Point2D[];
  /** Exterior structural wall contour (offset outward by wallThickness, CCW winding). */
  outerContour: Point2D[];
  /** Optional interior cutout rings (e.g. islands or planters; reserved for future phases). */
  holes?: Point2D[][];
  /** Axis-aligned bounding box of the outer contour. */
  bounds: BoundingBox2D;
  /** Interior water surface plan area in square metres. */
  innerArea: number;
  /** Exterior footprint area in square metres. */
  outerArea: number;
  /** Interior basin perimeter length in metres. */
  innerPerimeter: number;
  /** Exterior shell perimeter length in metres. */
  outerPerimeter: number;
  /** Winding order applied to primary contours. */
  windingOrder: 'ccw' | 'cw';
}

/**
 * Pure, framework-agnostic indexed triangle mesh buffer.
 *
 * Intentionally uses plain numeric arrays rather than Three.js runtime classes
 * so geometry results remain serialisable and independent of WebGL/Three.js.
 */
export interface MeshBufferData {
  name: string;
  /** Flat XYZ vertex positions [x0, y0, z0, ...]. */
  positions: number[];
  /** Flat XYZ vertex normals [nx0, ny0, nz0, ...]. */
  normals?: number[];
  /** Flat UV texture coordinates [u0, v0, ...]. */
  uvs?: number[];
  /** Triangle index buffer (3 indices per triangle). */
  indices: number[];
}

/** Named mesh outputs produced by the full geometry pipeline (Phase 2+). */
export interface PoolMeshSet {
  /** Internal water-basin floor mesh strictly bounded by innerContour (normals +Y). */
  floor: MeshBufferData | null;
  /** External structural floor slab underside covering outerContour (normals -Y). */
  floorUnderside?: MeshBufferData | null;
  /** Perimeter structural wall faces (outer outward faces and inner basin-facing faces). */
  walls: MeshBufferData | null;
  /** Optional water plane mesh (future phase). */
  waterSurface?: MeshBufferData | null;
  /** Wall top rim / coping annular cap connecting outerContour and innerContour (normals +Y). */
  coping?: MeshBufferData | null;
  /** Combined watertight structural shell merging floor, floorUnderside, walls, and coping. */
  shell?: MeshBufferData | null;
}

/** Derived engineering metrics calculated from generated geometry. */
export interface PoolGeometryMetrics {
  waterSurfaceArea: number;
  waterVolume: number;
  shellConcreteVolume: number;
  minDepth: number;
  maxDepth: number;
  boundingBox: BoundingBox3D;
}

/** Stage reached during a PoolGeometryEngine execution. */
export type GeometryPipelineStage =
  | 'idle'
  | 'validated'
  | 'boundary-generated'
  | 'offset-computed'
  | 'floor-generated'
  | 'walls-generated'
  | 'output-validated'
  | 'not-implemented'
  | 'failed';

/** Complete typed result returned by PoolGeometryEngine. */
export interface PoolGeometryResult {
  /** True when the requested operation completed without errors. */
  ok: boolean;
  /** Last pipeline stage completed (or attempted). */
  stage: GeometryPipelineStage;
  /** Validated configuration snapshot used for this run, or null if validation failed. */
  config: PoolConfiguration | null;
  /** Resolved effective options used for this run. */
  options: GeometryOptions;
  /** Computed 2D inner/outer boundary contours, if available. */
  boundary: PoolBoundary | null;
  /** Generated engine-agnostic mesh buffers, if available. */
  meshes: PoolMeshSet | null;
  /** Derived surface area, volume, and bounds metrics, if available. */
  metrics: PoolGeometryMetrics | null;
  /** Fatal errors encountered during validation or execution. */
  errors: GeometryError[];
  /** Non-fatal warnings encountered during validation or execution. */
  warnings: GeometryWarning[];
  /** Optional per-stage execution durations in milliseconds. */
  timingsMs?: Partial<Record<GeometryPipelineStage, number>>;
}
