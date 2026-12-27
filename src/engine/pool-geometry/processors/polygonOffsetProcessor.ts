import {
  EndType,
  JoinType,
  area as clipperArea,
  inflatePaths,
  makePath,
  simplifyPath,
  type Path64,
} from 'clipper2-ts';
import type { GeometryOptions, Point2D } from '../types';
import { ensureCCW, normalizeContour, resolveGeometryTolerances } from '../utils';
import type { OffsetJoinType, PolygonOffsetOptions, PolygonOffsetProcessor } from './interfaces';

function mapJoinType(joinType: OffsetJoinType = 'miter'): JoinType {
  switch (joinType) {
    case 'round':
      return JoinType.Round;
    case 'square':
      return JoinType.Square;
    case 'miter':
    default:
      return JoinType.Miter;
  }
}

/**
 * Exact integer-scaled polygon offset processor backed by `clipper2-ts`.
 *
 * Uses `clipper2-ts` instead of `clipper2-js@1.2.4` because `clipper2-js@1.2.4`
 * contains a critical C#-to-JS pass-by-value bug in `ClipperOffset.offsetPolygon`
 * (`k = j` never updates the caller's `prev` index), corrupting offset vertices.
 */
export class ClipperPolygonOffsetProcessor implements PolygonOffsetProcessor {
  offsetContourAllRings(
    contour: Point2D[],
    offsetOptions: PolygonOffsetOptions,
    geometryOptions: GeometryOptions,
  ): Point2D[][] {
    const tol = resolveGeometryTolerances(geometryOptions);
    const normalized = normalizeContour(contour, tol.positionEpsilon);
    if (normalized.length < 3) {
      throw new Error('Cannot offset a polygon with fewer than 3 unique vertices.');
    }

    const { distance, joinType = 'miter', miterLimit = 2.0 } = offsetOptions;
    if (!Number.isFinite(distance)) {
      throw new Error('Polygon offset distance must be a finite number.');
    }
    if (Math.abs(distance) <= tol.positionEpsilon) {
      return [normalized];
    }

    const scale = geometryOptions.clipperScale;
    const coords: number[] = [];
    for (const pt of normalized) {
      coords.push(Math.round(pt.x * scale), Math.round(pt.z * scale));
    }

    const path: Path64 = makePath(coords);
    const arcTolerance = Math.max(
      0.25,
      (Math.abs(distance) * scale) / geometryOptions.curveSegments,
    );

    const solution = inflatePaths(
      [path],
      distance * scale,
      mapJoinType(joinType),
      EndType.Polygon,
      miterLimit,
      arcTolerance,
    );

    if (!solution || solution.length === 0) {
      return [];
    }

    const simplifyEpsilon = Math.max(
      1,
      scale * Math.max(tol.positionEpsilon * 5, 5e-4),
    );
    const rings: Point2D[][] = [];

    for (const rawPath of solution) {
      if (Math.abs(clipperArea(rawPath)) <= tol.areaEpsilon * scale * scale) {
        continue;
      }
      const cleaned = simplifyPath(rawPath, simplifyEpsilon, true);
      const finalPath = cleaned.length >= 3 ? cleaned : rawPath;
      const offsetPoints: Point2D[] = finalPath.map((pt) => ({
        x: pt.x / scale,
        z: pt.y / scale,
      }));
      const norm = ensureCCW(normalizeContour(offsetPoints, tol.positionEpsilon));
      if (norm.length >= 3) {
        rings.push(norm);
      }
    }

    return rings;
  }

  offsetContour(
    contour: Point2D[],
    offsetOptions: PolygonOffsetOptions,
    geometryOptions: GeometryOptions,
  ): Point2D[] {
    const rings = this.offsetContourAllRings(contour, offsetOptions, geometryOptions);

    if (rings.length === 0) {
      throw new Error(
        `Polygon offset collapsed (distance=${offsetOptions.distance} m). Wall thickness may exceed available span.`,
      );
    }

    if (rings.length > 1) {
      throw new Error(
        `Polygon offset split into ${rings.length} disconnected inner boundaries (distance=${offsetOptions.distance} m).`,
      );
    }

    return rings[0];
  }
}
