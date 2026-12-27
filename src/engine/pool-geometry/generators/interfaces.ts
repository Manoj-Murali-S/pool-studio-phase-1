import type {
  GeometryOptions,
  MeshBufferData,
  Point2D,
  PoolBoundary,
  PoolConfiguration,
} from '../types';

/** Generates the primary 2D outer structural pool contour in the XZ plane (+Y CCW). */
export interface ShapeBoundaryGenerator {
  generateOuterContour(
    config: PoolConfiguration,
    options: GeometryOptions,
  ): Point2D[];
}

/** Generates the 3D pool floor meshes from boundary and depth profile. */
export interface FloorGeometryGenerator {
  /** Internal water-basin floor mesh strictly bounded by innerContour (+Y normals). */
  generateFloor(
    config: PoolConfiguration,
    boundary: PoolBoundary,
    options: GeometryOptions,
  ): MeshBufferData;

  /** External structural floor slab underside covering outerContour (-Y normals). */
  generateFloorUnderside(
    config: PoolConfiguration,
    boundary: PoolBoundary,
    options: GeometryOptions,
  ): MeshBufferData;
}

/** Generates the 3D perimeter structural wall shell and top coping ring. */
export interface WallGeometryGenerator {
  /** Outer outward-facing and inner basin-facing perimeter wall surfaces. */
  generateWalls(
    config: PoolConfiguration,
    boundary: PoolBoundary,
    options: GeometryOptions,
  ): MeshBufferData;

  /** Annular wall top surface (coping ring) connecting outerContour and innerContour (+Y normals). */
  generateWallTop(
    config: PoolConfiguration,
    boundary: PoolBoundary,
    options: GeometryOptions,
  ): MeshBufferData;
}
