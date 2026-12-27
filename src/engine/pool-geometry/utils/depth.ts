import { FillRule, intersect, makePath, type Path64 } from 'clipper2-ts';
import type {
  BoundingBox2D,
  Point2D,
  PoolDepth,
  PoolSlopeDirection,
} from '../types';
import { computeBounds2D, ensureCCW, normalizeContour } from './polygon';
import { GEOMETRY_TOLERANCES } from './tolerances';

/** Resolves the effective Y elevation of the deck/coping rim (default 0 m). */
export function resolveDeckElevation(depth: PoolDepth): number {
  return depth.deckElevation ?? 0;
}

/**
 * Resolves the effective Y elevation of the waterline datum.
 * Defaults to `deckElevation` (0 m) when `waterlineElevation` is not specified.
 */
export function resolveWaterlineElevation(depth: PoolDepth): number {
  return depth.waterlineElevation ?? resolveDeckElevation(depth);
}

/** Converts a positive downward depth measurement (metres) into world-space Y. */
export function depthToWorldY(depthMetres: number, waterlineY: number): number {
  return waterlineY - depthMetres;
}

/** Returns the effective cardinal slope direction (defaults to '+x'). */
export function resolveSlopeDirection(depth: PoolDepth): PoolSlopeDirection {
  return depth.slopeDirection ?? '+x';
}

/**
 * Returns the effective normalised transition breakline ratios `[start, end]`
 * in `[0, 1]` along the configured slope direction.
 */
export function getSlopeBreaklineRatios(depth: PoolDepth): number[] {
  if (depth.profile === 'flat') return [];
  if (depth.profile === 'linear-slope') return [];

  const eps = GEOMETRY_TOLERANCES.ratioEpsilon;
  const rawStart = depth.slopeStartRatio ?? 0.25;
  const rawEnd = depth.slopeEndRatio ?? 0.75;
  const ratios: number[] = [];

  const pushUnique = (r: number) => {
    if (r <= eps || r >= 1 - eps) return;
    if (!ratios.some((existing) => Math.abs(existing - r) < eps)) {
      ratios.push(r);
    }
  };

  pushUnique(rawStart);
  if (depth.profile === 'hopper') {
    pushUnique((rawStart + rawEnd) / 2);
  }
  pushUnique(rawEnd);
  ratios.sort((a, b) => a - b);
  return ratios;
}

/** Projects a 2D XZ point onto the normalised slope axis ratio `t ∈ [0, 1]`. */
export function projectPointSlopeRatio(
  pt: Point2D,
  bounds: BoundingBox2D,
  direction: PoolSlopeDirection,
): number {
  const spanX = bounds.maxX - bounds.minX;
  const spanZ = bounds.maxZ - bounds.minZ;

  switch (direction) {
    case '+x':
      return spanX > 1e-9 ? Math.max(0, Math.min(1, (pt.x - bounds.minX) / spanX)) : 0;
    case '-x':
      return spanX > 1e-9 ? Math.max(0, Math.min(1, (bounds.maxX - pt.x) / spanX)) : 0;
    case '+z':
      return spanZ > 1e-9 ? Math.max(0, Math.min(1, (pt.z - bounds.minZ) / spanZ)) : 0;
    case '-z':
      return spanZ > 1e-9 ? Math.max(0, Math.min(1, (bounds.maxZ - pt.z) / spanZ)) : 0;
  }
}

/** Converts a normalised ratio `t ∈ [0, 1]` back into a world X or Z breakline coordinate. */
export function ratioToAxisCoord(
  ratio: number,
  bounds: BoundingBox2D,
  direction: PoolSlopeDirection,
): { axis: 'x' | 'z'; value: number } {
  switch (direction) {
    case '+x':
      return { axis: 'x', value: bounds.minX + ratio * (bounds.maxX - bounds.minX) };
    case '-x':
      return { axis: 'x', value: bounds.maxX - ratio * (bounds.maxX - bounds.minX) };
    case '+z':
      return { axis: 'z', value: bounds.minZ + ratio * (bounds.maxZ - bounds.minZ) };
    case '-z':
      return { axis: 'z', value: bounds.maxZ - ratio * (bounds.maxZ - bounds.minZ) };
  }
}

/**
 * Evaluates positive water depth (metres) at a given XZ point inside `bounds`
 * for all supported depth profiles (`flat`, `linear-slope`, `sloped`, `shallow-to-deep`, `hopper`).
 */
export function computeDepthAtPoint(
  pt: Point2D,
  bounds: BoundingBox2D,
  depth: PoolDepth,
): number {
  if (depth.profile === 'flat') {
    return depth.shallowDepth;
  }

  const direction = resolveSlopeDirection(depth);
  const ratio = projectPointSlopeRatio(pt, bounds, direction);
  const span = depth.deepDepth - depth.shallowDepth;

  if (depth.profile === 'linear-slope') {
    const start = depth.slopeStartRatio ?? 0;
    const end = depth.slopeEndRatio ?? 1;
    if (ratio <= start) return depth.shallowDepth;
    if (ratio >= end || end <= start) return depth.deepDepth;
    return depth.shallowDepth + ((ratio - start) / (end - start)) * span;
  }

  const start = depth.slopeStartRatio ?? 0.25;
  const end = depth.slopeEndRatio ?? 0.75;

  if (depth.profile === 'sloped' || depth.profile === 'shallow-to-deep') {
    if (ratio <= start) return depth.shallowDepth;
    if (ratio >= end || end <= start) return depth.deepDepth;
    return depth.shallowDepth + ((ratio - start) / (end - start)) * span;
  }

  // 'hopper': shallow -> deep trough at midpoint -> shallow
  const deepMid = (start + end) / 2;
  if (ratio <= start) return depth.shallowDepth;
  if (ratio <= deepMid) {
    const t = deepMid > start ? (ratio - start) / (deepMid - start) : 1;
    return depth.shallowDepth + t * span;
  }
  if (ratio <= end) {
    const t = end > deepMid ? (ratio - deepMid) / (end - deepMid) : 1;
    return depth.deepDepth - t * span;
  }
  return depth.shallowDepth;
}

/** Converts a positive depth evaluation directly to world-space Y coordinate. */
export function computeFloorYAtPoint(
  pt: Point2D,
  bounds: BoundingBox2D,
  depth: PoolDepth,
): number {
  const waterlineY = resolveWaterlineElevation(depth);
  return depthToWorldY(computeDepthAtPoint(pt, bounds, depth), waterlineY);
}

/** Computes the minimum world-space Y of the internal pool floor. */
export function computeMinFloorY(depth: PoolDepth): number {
  return depthToWorldY(depth.deepDepth, resolveWaterlineElevation(depth));
}

/** Computes the level structural exterior bottom elevation (below deepest floor point). */
export function computeOuterBottomY(depth: PoolDepth, floorThickness: number): number {
  return computeMinFloorY(depth) - floorThickness;
}

/**
 * Inserts exact intersection vertices along a closed contour wherever edges cross
 * any slope breakline plane. Ensures inner wall bottom edges meet piecewise-linear
 * floor breaklines with zero gaps.
 */
export function subdivideContourAtBreaklines(
  contour: readonly Point2D[],
  depth: PoolDepth,
  tolerance = 1e-5,
): Point2D[] {
  const ratios = getSlopeBreaklineRatios(depth);
  if (ratios.length === 0) {
    return contour.map((p) => ({ x: p.x, z: p.z }));
  }

  const bounds = computeBounds2D(contour);
  const direction = resolveSlopeDirection(depth);
  const planes = ratios.map((r) => ratioToAxisCoord(r, bounds, direction));
  const result: Point2D[] = [];
  const n = contour.length;

  for (let i = 0; i < n; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % n];
    result.push({ x: a.x, z: a.z });

    const hits: Array<{ t: number; pt: Point2D }> = [];
    for (const plane of planes) {
      const va = plane.axis === 'x' ? a.x : a.z;
      const vb = plane.axis === 'x' ? b.x : b.z;
      const denom = vb - va;
      if (Math.abs(denom) <= 1e-9) continue;

      const t = (plane.value - va) / denom;
      if (t > tolerance && t < 1 - tolerance) {
        hits.push({
          t,
          pt: {
            x: a.x + t * (b.x - a.x),
            z: a.z + t * (b.z - a.z),
          },
        });
      }
    }

    hits.sort((h1, h2) => h1.t - h2.t);
    for (const hit of hits) {
      const prev = result[result.length - 1];
      if (!prev || Math.hypot(hit.pt.x - prev.x, hit.pt.z - prev.z) > tolerance) {
        result.push(hit.pt);
      }
    }
  }

  return normalizeContour(result, tolerance);
}

/**
 * Slices a 2D closed polygon into strictly planar sub-polygons aligned with
 * the depth profile's slope breaklines using exact `clipper2-ts` intersection.
 *
 * Works identically for convex and arbitrary concave freeform polygons.
 */
export function sliceContourIntoDepthBands(
  contour: readonly Point2D[],
  depth: PoolDepth,
  clipperScale = 10000,
  tolerance = 1e-4,
): Point2D[][] {
  const ratios = getSlopeBreaklineRatios(depth);
  if (ratios.length === 0) {
    return [ensureCCW(contour)];
  }

  const bounds = computeBounds2D(contour);
  const direction = resolveSlopeDirection(depth);
  const edges = [0, ...ratios, 1];
  const pad = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ, 1) * 2;

  const subjectCoords: number[] = [];
  for (const p of contour) {
    subjectCoords.push(Math.round(p.x * clipperScale), Math.round(p.z * clipperScale));
  }
  const subject: Path64 = makePath(subjectCoords);

  const bands: Point2D[][] = [];

  for (let i = 0; i < edges.length - 1; i++) {
    const pA = ratioToAxisCoord(edges[i], bounds, direction);
    const pB = ratioToAxisCoord(edges[i + 1], bounds, direction);
    const minV = Math.min(pA.value, pB.value);
    const maxV = Math.max(pA.value, pB.value);
    if (maxV - minV <= tolerance) continue;

    let minX: number;
    let maxX: number;
    let minZ: number;
    let maxZ: number;

    if (pA.axis === 'x') {
      minX = minV;
      maxX = maxV;
      minZ = bounds.minZ - pad;
      maxZ = bounds.maxZ + pad;
    } else {
      minX = bounds.minX - pad;
      maxX = bounds.maxX + pad;
      minZ = minV;
      maxZ = maxV;
    }

    const clip: Path64 = makePath([
      Math.round(minX * clipperScale),
      Math.round(minZ * clipperScale),
      Math.round(maxX * clipperScale),
      Math.round(minZ * clipperScale),
      Math.round(maxX * clipperScale),
      Math.round(maxZ * clipperScale),
      Math.round(minX * clipperScale),
      Math.round(maxZ * clipperScale),
    ]);

    const clipped = intersect([subject], [clip], FillRule.NonZero);
    for (const path of clipped) {
      if (path.length < 3) continue;
      const bandPts = normalizeContour(
        path.map((pt) => ({ x: pt.x / clipperScale, z: pt.y / clipperScale })),
        tolerance,
      );
      if (bandPts.length >= 3) {
        bands.push(bandPts);
      }
    }
  }

  return bands.length > 0 ? bands : [ensureCCW(contour)];
}
