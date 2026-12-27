import type { GeometryOptions, Point2D } from '../types';

/** Offset join strategy mirroring future Clipper2 join types. */
export type OffsetJoinType = 'miter' | 'round' | 'square';

/** Options controlling 2D contour offsetting. */
export interface PolygonOffsetOptions {
  /** Signed offset distance in metres (+ outward, - inward). */
  distance: number;
  joinType?: OffsetJoinType;
  miterLimit?: number;
}

/** Offsets a 2D closed polygon contour using exact integer arithmetic (Clipper2). */
export interface PolygonOffsetProcessor {
  offsetContour(
    contour: Point2D[],
    offsetOptions: PolygonOffsetOptions,
    geometryOptions: GeometryOptions,
  ): Point2D[];

  /**
   * Optional diagnostic method returning ALL resulting rings so callers can
   * explicitly detect collapsed (0 rings) or disconnected (>1 rings) offsets.
   */
  offsetContourAllRings?(
    contour: Point2D[],
    offsetOptions: PolygonOffsetOptions,
    geometryOptions: GeometryOptions,
  ): Point2D[][];
}
