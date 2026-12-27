import type { Point2D, JsonValue, PoolUnit } from './common';

/** Supported swimming pool plan shape identifiers. */
export const POOL_SHAPE_IDS = [
  'rectangle',
  'square',
  'circle',
  'oval',
  'l-shape',
  'freeform',
] as const;

export type PoolShapeId = (typeof POOL_SHAPE_IDS)[number];

/** Corner placement of the cut-out notch on an L-shaped pool. */
export const L_SHAPE_CORNERS = [
  'front-left',
  'front-right',
  'back-left',
  'back-right',
] as const;

export type LShapeCorner = (typeof L_SHAPE_CORNERS)[number];

/** Supported vertical depth profiles along the configured slope direction. */
export const POOL_DEPTH_PROFILES = [
  'flat',
  'sloped',
  'linear-slope',
  'shallow-to-deep',
  'hopper',
] as const;

export type PoolDepthProfile = (typeof POOL_DEPTH_PROFILES)[number];

/** Cardinal direction along which pool depth increases from shallow end to deep end. */
export const POOL_SLOPE_DIRECTIONS = ['+x', '-x', '+z', '-z'] as const;

export type PoolSlopeDirection = (typeof POOL_SLOPE_DIRECTIONS)[number];

/** Base contract shared by all shape descriptors. */
export interface PoolShapeBase {
  type: PoolShapeId;
}

/** Rectangular pool shape parameters. */
export interface RectanglePoolShape extends PoolShapeBase {
  type: 'rectangle';
  /** Optional interior corner fillet radius in metres. */
  cornerRadius?: number;
}

/** Square pool shape parameters. */
export interface SquarePoolShape extends PoolShapeBase {
  type: 'square';
  /** Optional interior corner fillet radius in metres. */
  cornerRadius?: number;
}

/** Circular pool shape parameters. */
export interface CirclePoolShape extends PoolShapeBase {
  type: 'circle';
  /** Optional explicit radius in metres (defaults to dimensions.length / 2). */
  radius?: number;
  /** Optional segment resolution around the perimeter (defaults to options.curveSegments). */
  segments?: number;
  /** Optional angular orientation/rotation in degrees around the Y-axis. */
  orientationDeg?: number;
}

/** Elliptical/oval pool shape parameters. */
export interface OvalPoolShape extends PoolShapeBase {
  type: 'oval';
  /** Optional semi-axis radius along X in metres (defaults to dimensions.length / 2). */
  majorRadius?: number;
  /** Optional semi-axis radius along Z in metres (defaults to dimensions.width / 2). */
  minorRadius?: number;
  /** Optional segment resolution around the perimeter (defaults to options.curveSegments). */
  segments?: number;
  /** Optional angular orientation/rotation in degrees around the Y-axis. */
  orientationDeg?: number;
}

/** L-shaped pool parameters specifying either cut-out notch or retained arm widths. */
export interface LShapePoolShape extends PoolShapeBase {
  type: 'l-shape';
  /** Length (X) of the cut-out notch in metres; must be strictly less than dimensions.length. */
  legLength: number;
  /** Width (Z) of the cut-out notch in metres; must be strictly less than dimensions.width. */
  legWidth: number;
  /**
   * Optional retained horizontal arm width (Z span) in metres.
   * When specified alongside overall width, equals `dimensions.width - legWidth`.
   */
  horizontalArmWidth?: number;
  /**
   * Optional retained vertical arm width (X span) in metres.
   * When specified alongside overall length, equals `dimensions.length - legLength`.
   */
  verticalArmWidth?: number;
  /** Corner quadrant where the cut-out is located. */
  corner: LShapeCorner;
  /** Optional interior/exterior corner fillet radius in metres. */
  cornerRadius?: number;
}

/** Freeform control point with optional stable unique identifier. */
export interface FreeformControlPoint extends Point2D {
  /** Optional stable identifier enabling safe add/remove/move/reorder editing. */
  id?: string;
}

/** Reserved curve representation modes for future Bézier/spline compatibility. */
export type FreeformCurveType = 'polygon' | 'catmull-rom' | 'cubic-bezier';

/** Freeform polygon/spline pool shape parameters. */
export interface FreeformPoolShape extends PoolShapeBase {
  type: 'freeform';
  /** Ordered plan-view vertices or spline control points in XZ metres (minimum 3). */
  controlPoints: FreeformControlPoint[];
  /** Explicit contour representation mode (Phase 3 implements 'polygon'). */
  curveType?: FreeformCurveType;
  /** Whether controlPoints define a smooth closed curve instead of straight segments. */
  smooth?: boolean;
  /** Spline tension factor in [0, 1] when smooth is true. */
  tension?: number;
}

/** Discriminated union of all supported pool shape configurations. */
export type PoolShape =
  | RectanglePoolShape
  | SquarePoolShape
  | CirclePoolShape
  | OvalPoolShape
  | LShapePoolShape
  | FreeformPoolShape;

/**
 * Canonical pool dimensions stored in metres.
 *
 * `length` (X) and `width` (Z) describe the outer structural pool envelope.
 * The interior water basin boundary is computed by offsetting the outer contour
 * inward by `wallThickness` using Clipper2 (never centre-based scaling).
 */
export interface PoolDimensions {
  /** Outer pool length along the X-axis (metres). */
  length: number;
  /** Outer pool width along the Z-axis (metres). */
  width: number;
  /** Structural perimeter wall thickness (metres). */
  wallThickness: number;
  /** Structural floor slab thickness (metres). */
  floorThickness: number;
}

/**
 * Vertical pool depth specification (metres).
 *
 * Depths are stored as positive downward distances from the waterline datum
 * (`waterlineElevation`, which defaults to `deckElevation` = 0 when omitted).
 */
export interface PoolDepth {
  /** Depth transition profile along the configured slope direction. */
  profile: PoolDepthProfile;
  /** Minimum interior water depth (metres, > 0). */
  shallowDepth: number;
  /** Maximum interior water depth (metres, >= shallowDepth). */
  deepDepth: number;
  /** Cardinal direction from shallow end to deep end (defaults to '+x'). */
  slopeDirection?: PoolSlopeDirection;
  /** Normalised start position [0, 1] along slopeDirection where the transition begins. */
  slopeStartRatio?: number;
  /** Normalised end position [0, 1] along slopeDirection where full deepDepth is reached. */
  slopeEndRatio?: number;
  /** Reference coping/deck elevation along the Y-axis (metres). Defaults to 0. */
  deckElevation?: number;
  /** Reference waterline datum along the Y-axis (metres). Defaults to deckElevation. */
  waterlineElevation?: number;
}

/**
 * Complete, strictly JSON-serialisable pool configuration.
 *
 * Never store Three.js runtime objects, functions, class instances, or non-finite numbers here.
 */
export interface PoolConfiguration {
  /** Schema version for forward-compatible persistence and migrations. */
  schemaVersion: number;
  /** Stable unique identifier for this pool configuration. */
  id: string;
  /** Optional human-readable configuration label. */
  name?: string;
  /** Canonical storage unit (always metres). */
  units: PoolUnit;
  /** Pool plan shape identifier and shape-specific parameters. */
  shape: PoolShape;
  /** Interior basin and structural shell thickness dimensions (metres). */
  dimensions: PoolDimensions;
  /** Basin floor depth profile (metres). */
  depth: PoolDepth;
  /** Optional serialisable user or application metadata. */
  metadata?: Record<string, JsonValue>;
}
