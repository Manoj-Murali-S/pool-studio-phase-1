import type {
  GeometryError,
  GeometryOptions,
  GeometryWarning,
  Point2D,
} from '../types';
import {
  distanceToSegmentXZ,
  pointInPolygonXZ,
  resolveGeometryTolerances,
  segmentsIntersect,
  signedArea3DCCW,
} from '../utils';

/** Outcome of validating a 2D closed XZ polygon contour. */
export interface PolygonValidationReport {
  valid: boolean;
  isConcave: boolean;
  signedArea: number;
  errors: GeometryError[];
  warnings: GeometryWarning[];
}

/**
 * Detects whether a simple closed polygon contains any reflex (concave) corners
 * under Pool Studio's +Y CCW convention.
 */
export function isConcavePolygon(
  contour: readonly Point2D[],
  tolerance = 1e-7,
): boolean {
  const n = contour.length;
  if (n < 4) return false;

  const orientation = signedArea3DCCW(contour) >= 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const prev = contour[(i - 1 + n) % n];
    const curr = contour[i];
    const next = contour[(i + 1) % n];
    // For +Y CCW, interior left turn has negative 2D cross product (a->b x b->c).
    const cross =
      (curr.x - prev.x) * (next.z - curr.z) -
      (curr.z - prev.z) * (next.x - curr.x);
    if (cross * orientation > tolerance) {
      return true;
    }
  }
  return false;
}

/**
 * Finds the first pair of non-adjacent intersecting edges in a closed polygon.
 */
export function findSelfIntersection(
  contour: readonly Point2D[],
  tolerance = 1e-7,
): { edgeA: number; edgeB: number } | null {
  const n = contour.length;
  if (n < 4) return null;

  for (let i = 0; i < n; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = contour[j];
      const d = contour[(j + 1) % n];
      if (segmentsIntersect(a, b, c, d, tolerance)) {
        return { edgeA: i, edgeB: j };
      }
    }
  }
  return null;
}

/**
 * Validates a 2D closed XZ polygon contour for finite coordinates, duplicates,
 * zero-length edges, zero area, canonical +Y CCW winding, self-intersections,
 * and concavity.
 */
export function validatePolygon(
  contour: readonly Point2D[],
  options?: Pick<GeometryOptions, 'tolerance'>,
  label = 'polygon',
): PolygonValidationReport {
  const tol = resolveGeometryTolerances(options);
  const errors: GeometryError[] = [];
  const warnings: GeometryWarning[] = [];

  if (contour.length < 3) {
    errors.push({
      code: 'INVALID_BOUNDARY',
      canonicalCode: 'INVALID_BOUNDARY',
      severity: 'error',
      message: `${label} must contain at least 3 vertices (received ${contour.length}).`,
    });
    return { valid: false, isConcave: false, signedArea: 0, errors, warnings };
  }

  // 1. Finite coordinates
  for (let i = 0; i < contour.length; i++) {
    const pt = contour[i];
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.z)) {
      errors.push({
        code: 'INVALID_BOUNDARY',
        canonicalCode: 'INVALID_BOUNDARY',
        severity: 'error',
        message: `${label} contains non-finite coordinate at vertex ${i} (${pt.x}, ${pt.z}).`,
      });
      return { valid: false, isConcave: false, signedArea: 0, errors, warnings };
    }
  }

  // 2. Duplicate consecutive points & zero-length edges
  const n = contour.length;
  for (let i = 0; i < n; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % n];
    const edgeLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (edgeLen <= tol.edgeLengthEpsilon) {
      errors.push({
        code: 'INVALID_BOUNDARY',
        canonicalCode: 'INVALID_BOUNDARY',
        severity: 'error',
        message: `${label} has a zero-length / duplicate edge between vertices ${i} and ${(i + 1) % n} (length=${edgeLen.toExponential(2)} m).`,
      });
      break;
    }
  }

  // 3. Zero-area & winding check
  const signedArea = signedArea3DCCW(contour);
  if (Math.abs(signedArea) <= tol.areaEpsilon) {
    errors.push({
      code: 'INVALID_BOUNDARY',
      canonicalCode: 'INVALID_BOUNDARY',
      severity: 'error',
      message: `${label} has zero or degenerate area (${signedArea.toExponential(2)} m²).`,
    });
  } else if (signedArea < 0) {
    errors.push({
      code: 'INVALID_BOUNDARY',
      canonicalCode: 'INVALID_BOUNDARY',
      severity: 'error',
      message: `${label} has reversed (CW) winding; canonical +Y CCW winding is required.`,
    });
  }

  // 4. Self-intersection detection
  const hit = findSelfIntersection(contour, tol.intersectionEpsilon);
  if (hit) {
    errors.push({
      code: 'SELF_INTERSECTING_BOUNDARY',
      canonicalCode: 'SELF_INTERSECTION',
      severity: 'error',
      message: `${label} is self-intersecting between edge ${hit.edgeA} and edge ${hit.edgeB}.`,
      details: { edgeA: hit.edgeA, edgeB: hit.edgeB },
    });
  }

  const concave = isConcavePolygon(contour, tol.intersectionEpsilon);
  return {
    valid: errors.length === 0,
    isConcave: concave,
    signedArea,
    errors,
    warnings,
  };
}

/**
 * Validates the result of an inward polygon offset operation for wall thickness,
 * collapse, disconnected multi-island splits, narrow sections, containment,
 * and self-intersections.
 */
export function validateOffsetResult(
  outerContour: readonly Point2D[],
  innerRings: ReadonlyArray<readonly Point2D[]>,
  wallThickness: number,
  options?: Pick<GeometryOptions, 'tolerance'>,
): { valid: boolean; errors: GeometryError[]; warnings: GeometryWarning[] } {
  const tol = resolveGeometryTolerances(options);
  const errors: GeometryError[] = [];
  const warnings: GeometryWarning[] = [];

  if (!Number.isFinite(wallThickness) || wallThickness < tol.minWallThickness) {
    errors.push({
      code: 'INVALID_DIMENSION',
      canonicalCode: 'INVALID_DIMENSION',
      severity: 'error',
      path: 'dimensions.wallThickness',
      message: `wallThickness (${wallThickness} m) must be finite and >= ${tol.minWallThickness} m.`,
    });
  }

  if (innerRings.length === 0) {
    errors.push({
      code: 'OFFSET_COLLAPSE',
      canonicalCode: 'OFFSET_COLLAPSE',
      severity: 'error',
      message: `Inward offset by wallThickness=${wallThickness} m collapsed the inner boundary completely.`,
    });
    return { valid: false, errors, warnings };
  }

  if (innerRings.length > 1) {
    errors.push({
      code: 'OFFSET_COLLAPSE',
      canonicalCode: 'OFFSET_COLLAPSE',
      severity: 'error',
      message: `Inward offset by wallThickness=${wallThickness} m split the pool into ${innerRings.length} disconnected inner boundaries.`,
      details: { ringCount: innerRings.length },
    });
    return { valid: false, errors, warnings };
  }

  const inner = innerRings[0];
  const innerReport = validatePolygon(inner, options, 'Inner boundary');
  errors.push(...innerReport.errors);
  warnings.push(...innerReport.warnings);

  const outerArea = Math.abs(signedArea3DCCW(outerContour));
  const innerArea = Math.abs(signedArea3DCCW(inner));
  if (innerArea >= outerArea - tol.areaEpsilon) {
    errors.push({
      code: 'OFFSET_COLLAPSE',
      canonicalCode: 'OFFSET_COLLAPSE',
      severity: 'error',
      message: `Inner area (${innerArea.toFixed(4)} m²) must be strictly less than outer area (${outerArea.toFixed(4)} m²).`,
    });
  }

  // Containment and wall-thickness proximity checks.
  for (let i = 0; i < inner.length; i++) {
    const pt = inner[i];
    if (!pointInPolygonXZ(pt, outerContour, tol.contactEpsilon)) {
      errors.push({
        code: 'INVALID_BOUNDARY',
        canonicalCode: 'INVALID_BOUNDARY',
        severity: 'error',
        message: `Inner boundary vertex ${i} (${pt.x.toFixed(4)}, ${pt.z.toFixed(4)}) lies outside the outer boundary.`,
      });
      break;
    }

    let minDist = Number.POSITIVE_INFINITY;
    for (let j = 0; j < outerContour.length; j++) {
      const d = distanceToSegmentXZ(
        pt,
        outerContour[j],
        outerContour[(j + 1) % outerContour.length],
      );
      if (d < minDist) minDist = d;
    }
    if (minDist < wallThickness - tol.contactEpsilon) {
      errors.push({
        code: 'INVALID_DIMENSION',
        canonicalCode: 'INVALID_DIMENSION',
        severity: 'error',
        message: `Inner boundary vertex ${i} is only ${minDist.toFixed(4)} m from outer wall (expected >= ${(wallThickness - tol.contactEpsilon).toFixed(4)} m).`,
      });
      break;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
