import type {
  FreeformControlPoint,
  FreeformCurveType,
  GeometryOptions,
  Point2D,
} from '../types';

/**
 * Strategy interface converting freeform control points into a sampled 2D contour.
 *
 * Designed so future Bézier (`cubic-bezier`) and spline (`catmull-rom`) samplers
 * can plug into `DefaultShapeBoundaryGenerator` without changing `PoolGeometryEngine`.
 */
export interface FreeformContourSampler {
  readonly curveType: FreeformCurveType;
  sample(
    controlPoints: readonly FreeformControlPoint[],
    options: GeometryOptions,
    tension?: number,
  ): Point2D[];
}

/**
 * Phase 3 polygon sampler: emits straight-segment vertices directly from control points.
 */
export class PolygonFreeformSampler implements FreeformContourSampler {
  readonly curveType = 'polygon' as const;

  sample(
    controlPoints: readonly FreeformControlPoint[],
    _options: GeometryOptions,
    _tension?: number,
  ): Point2D[] {
    void _options;
    void _tension;
    return controlPoints.map((pt) => ({ x: pt.x, z: pt.z }));
  }
}

/** Registry resolving a FreeformContourSampler by curve type. */
export function resolveFreeformSampler(
  curveType: FreeformCurveType = 'polygon',
): FreeformContourSampler {
  switch (curveType) {
    case 'polygon':
      return new PolygonFreeformSampler();
    case 'catmull-rom':
    case 'cubic-bezier':
      throw new Error(
        `Freeform curveType "${curveType}" sampling is reserved for a future spline phase.`,
      );
  }
}
