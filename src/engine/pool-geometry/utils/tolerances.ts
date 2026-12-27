import type { GeometryOptions } from '../types';

/**
 * Centralised geometric and numerical tolerance configuration for Pool Studio.
 *
 * All distances and lengths are in metres; areas are in square metres.
 * Avoid scattering ad-hoc floating-point magic numbers across generators or validators.
 */
export interface GeometryToleranceConfig {
  /** Equality / deduplication tolerance for 2D/3D point coordinates (m). */
  readonly positionEpsilon: number;
  /** Minimum permissible segment length before flagging a zero-length edge (m). */
  readonly edgeLengthEpsilon: number;
  /** Minimum permissible 2D polygon area before flagging a zero-area contour (m²). */
  readonly areaEpsilon: number;
  /** Minimum permissible 2× triangle area cross-product magnitude (m²). */
  readonly triangleArea2Epsilon: number;
  /** Maximum permissible deviation of a unit normal vector length from 1.0. */
  readonly normalLengthEpsilon: number;
  /** Maximum permissible |ny| on strictly vertical wall faces. */
  readonly verticalNormalYEpsilon: number;
  /** Tolerance used during 2D segment intersection and collinearity tests (m). */
  readonly intersectionEpsilon: number;
  /** Tolerance for wall-floor, underside, and containment contact checks (m). */
  readonly contactEpsilon: number;
  /** Tolerance for bounding box envelope consistency checks (m). */
  readonly boundsEpsilon: number;
  /** Tolerance for comparing normalised slope breakline ratios in [0, 1]. */
  readonly ratioEpsilon: number;
  /** Tolerance for exact dimension matching checks (e.g. square length === width) (m). */
  readonly dimensionMatchEpsilon: number;
  /** Minimum valid internal basin span along X and Z (m). */
  readonly minInternalSpan: number;
  /** Minimum structural wall thickness (m). */
  readonly minWallThickness: number;
  /** Minimum structural floor thickness (m). */
  readonly minFloorThickness: number;
}

/** Canonical default tolerances calibrated for metre-scale pool CAD geometry. */
export const GEOMETRY_TOLERANCES: GeometryToleranceConfig = {
  positionEpsilon: 1e-4,
  edgeLengthEpsilon: 1e-5,
  areaEpsilon: 1e-6,
  triangleArea2Epsilon: 1e-8,
  normalLengthEpsilon: 1e-3,
  verticalNormalYEpsilon: 1e-3,
  intersectionEpsilon: 1e-7,
  contactEpsilon: 2e-3,
  boundsEpsilon: 2e-3,
  ratioEpsilon: 1e-5,
  dimensionMatchEpsilon: 1e-6,
  minInternalSpan: 0.2,
  minWallThickness: 0.05,
  minFloorThickness: 0.05,
} as const;

/**
 * Derives effective tolerances from runtime `GeometryOptions.tolerance` while
 * keeping safe lower/upper floors for numerical stability.
 */
export function resolveGeometryTolerances(
  options?: Pick<GeometryOptions, 'tolerance'>,
): GeometryToleranceConfig {
  const base = options?.tolerance ?? GEOMETRY_TOLERANCES.positionEpsilon;
  return {
    ...GEOMETRY_TOLERANCES,
    positionEpsilon: base,
    edgeLengthEpsilon: Math.min(base * 0.1, GEOMETRY_TOLERANCES.edgeLengthEpsilon),
    intersectionEpsilon: Math.max(base * 0.1, 1e-9),
    triangleArea2Epsilon: Math.max(base * base, GEOMETRY_TOLERANCES.triangleArea2Epsilon),
    contactEpsilon: Math.max(base * 20, GEOMETRY_TOLERANCES.contactEpsilon),
    boundsEpsilon: Math.max(base * 20, GEOMETRY_TOLERANCES.boundsEpsilon),
  };
}
