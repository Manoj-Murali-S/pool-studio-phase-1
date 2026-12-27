import earcut from 'earcut';
import type {
  BoundingBox2D,
  GeometryOptions,
  MeshBufferData,
  Point2D,
  PoolBoundary,
  PoolConfiguration,
} from '../types';
import {
  computeBounds2D,
  computeFloorYAtPoint,
  computeOuterBottomY,
  mergeMeshBuffers,
  sliceContourIntoDepthBands,
} from '../utils';
import type { FloorGeometryGenerator } from './interfaces';

function computeTriangleNormal(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): [number, number, number] {
  const e1x = bx - ax;
  const e1y = by - ay;
  const e1z = bz - az;
  const e2x = cx - ax;
  const e2y = cy - ay;
  const e2z = cz - az;

  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const len = Math.hypot(nx, ny, nz);
  if (len <= 1e-12) return [0, 1, 0];
  return [nx / len, ny / len, nz / len];
}

function triangulatePlanContour(
  name: string,
  contour: readonly Point2D[],
  uvBounds: BoundingBox2D,
  elevationAtPoint: (pt: Point2D) => number,
  expectedSignY: 1 | -1,
  options: GeometryOptions,
): MeshBufferData {
  if (contour.length < 3) {
    throw new Error(`Cannot triangulate "${name}" with fewer than 3 vertices.`);
  }

  const flat2D: number[] = [];
  for (const pt of contour) {
    flat2D.push(pt.x, pt.z);
  }

  const triIndices = earcut(flat2D, null, 2);
  if (triIndices.length === 0) {
    throw new Error(`Earcut triangulation produced zero triangles for "${name}".`);
  }

  const spanX = Math.max(uvBounds.maxX - uvBounds.minX, 1e-6);
  const spanZ = Math.max(uvBounds.maxZ - uvBounds.minZ, 1e-6);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let t = 0; t < triIndices.length; t += 3) {
    const p0 = contour[triIndices[t]];
    let p1 = contour[triIndices[t + 1]];
    let p2 = contour[triIndices[t + 2]];

    const y0 = elevationAtPoint(p0);
    let y1 = elevationAtPoint(p1);
    let y2 = elevationAtPoint(p2);

    let [nx, ny, nz] = computeTriangleNormal(
      p0.x,
      y0,
      p0.z,
      p1.x,
      y1,
      p1.z,
      p2.x,
      y2,
      p2.z,
    );

    if (ny * expectedSignY < 0) {
      const tmpP = p1;
      p1 = p2;
      p2 = tmpP;
      const tmpY = y1;
      y1 = y2;
      y2 = tmpY;
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }

    const base = positions.length / 3;
    positions.push(p0.x, y0, p0.z, p1.x, y1, p1.z, p2.x, y2, p2.z);

    if (options.generateNormals) {
      normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    }

    if (options.generateUVs) {
      uvs.push(
        (p0.x - uvBounds.minX) / spanX,
        (p0.z - uvBounds.minZ) / spanZ,
        (p1.x - uvBounds.minX) / spanX,
        (p1.z - uvBounds.minZ) / spanZ,
        (p2.x - uvBounds.minX) / spanX,
        (p2.z - uvBounds.minZ) / spanZ,
      );
    }

    indices.push(base, base + 1, base + 2);
  }

  return {
    name,
    positions,
    ...(options.generateNormals ? { normals } : {}),
    ...(options.generateUVs ? { uvs } : {}),
    indices,
  };
}

/**
 * Unified `earcut` + `clipper2-ts` band-sliced pool floor generator.
 *
 * For multi-zone depth profiles (`shallow-to-deep`, `sloped`, `hopper`), slices
 * `innerContour` into strictly planar sub-polygons aligned to slope breaklines
 * so every flat pad stays exactly horizontal and every slope has exact analytic normals.
 * Works identically for convex and arbitrary concave freeform boundaries.
 */
export class DefaultFloorGeometryGenerator implements FloorGeometryGenerator {
  generateFloor(
    config: PoolConfiguration,
    boundary: PoolBoundary,
    options: GeometryOptions,
  ): MeshBufferData {
    const innerBounds = computeBounds2D(boundary.innerContour);
    const bands = sliceContourIntoDepthBands(
      boundary.innerContour,
      config.depth,
      options.clipperScale,
      options.tolerance,
    );

    const meshes = bands.map((band, idx) =>
      triangulatePlanContour(
        bands.length === 1 ? 'floor' : `floor-band-${idx}`,
        band,
        innerBounds,
        (pt) => computeFloorYAtPoint(pt, innerBounds, config.depth),
        1,
        options,
      ),
    );

    return meshes.length === 1 ? meshes[0] : mergeMeshBuffers('floor', meshes);
  }

  generateFloorUnderside(
    config: PoolConfiguration,
    boundary: PoolBoundary,
    options: GeometryOptions,
  ): MeshBufferData {
    const outerBounds = computeBounds2D(boundary.outerContour);
    const undersideY = computeOuterBottomY(
      config.depth,
      config.dimensions.floorThickness,
    );

    return triangulatePlanContour(
      'floorUnderside',
      boundary.outerContour,
      outerBounds,
      () => undersideY,
      -1,
      options,
    );
  }
}
