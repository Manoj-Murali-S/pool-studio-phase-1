import earcut from 'earcut';
import type {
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
  resolveDeckElevation,
  subdivideContourAtBreaklines,
} from '../utils';
import type { WallGeometryGenerator } from './interfaces';

function buildExtrudedWallRing(
  name: string,
  contour: readonly Point2D[],
  topY: number,
  bottomYAtPoint: (pt: Point2D) => number,
  facing: 'outward' | 'inward',
  options: GeometryOptions,
): MeshBufferData {
  const n = contour.length;
  if (n < 3) {
    throw new Error(`Cannot generate wall ring "${name}" with fewer than 3 vertices.`);
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const sign = facing === 'outward' ? 1 : -1;
  let runningU = 0;

  for (let i = 0; i < n; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % n];

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen <= options.tolerance * 0.1) continue;

    // For +Y CCW contour, outward normal is (-dz, dx).
    const nx = (-dz / segLen) * sign;
    const nz = (dx / segLen) * sign;

    const yaBot = bottomYAtPoint(a);
    const ybBot = bottomYAtPoint(b);
    const base = positions.length / 3;

    // Vertices: 0 = a_top, 1 = b_top, 2 = b_bot, 3 = a_bot
    positions.push(
      a.x, topY, a.z,
      b.x, topY, b.z,
      b.x, ybBot, b.z,
      a.x, yaBot, a.z,
    );

    if (options.generateNormals) {
      normals.push(
        nx, 0, nz,
        nx, 0, nz,
        nx, 0, nz,
        nx, 0, nz,
      );
    }

    if (options.generateUVs) {
      const ha = topY - yaBot;
      const hb = topY - ybBot;
      uvs.push(
        runningU, 0,
        runningU + segLen, 0,
        runningU + segLen, hb,
        runningU, ha,
      );
    }

    if (facing === 'outward') {
      indices.push(base, base + 3, base + 2, base, base + 2, base + 1);
    } else {
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    runningU += segLen;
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
 * Unified, shape-agnostic perimeter wall and coping top generator.
 *
 * Subdivides `innerContour` at every slope breakline so interior walls follow
 * flat, linear-slope, shallow-to-deep, and hopper floor profiles with zero gap.
 */
export class DefaultWallGeometryGenerator implements WallGeometryGenerator {
  generateWalls(
    config: PoolConfiguration,
    boundary: PoolBoundary,
    options: GeometryOptions,
  ): MeshBufferData {
    const deckY = resolveDeckElevation(config.depth);
    const outerBottomY = computeOuterBottomY(
      config.depth,
      config.dimensions.floorThickness,
    );
    const innerBounds = computeBounds2D(boundary.innerContour);
    const innerSubdivided = subdivideContourAtBreaklines(
      boundary.innerContour,
      config.depth,
      options.tolerance,
    );

    const outerWalls = buildExtrudedWallRing(
      'wallsOuter',
      boundary.outerContour,
      deckY,
      () => outerBottomY,
      'outward',
      options,
    );

    const innerWalls = buildExtrudedWallRing(
      'wallsInner',
      innerSubdivided,
      deckY,
      (pt) => computeFloorYAtPoint(pt, innerBounds, config.depth),
      'inward',
      options,
    );

    return mergeMeshBuffers('walls', [outerWalls, innerWalls]);
  }

  generateWallTop(
    config: PoolConfiguration,
    boundary: PoolBoundary,
    options: GeometryOptions,
  ): MeshBufferData {
    const deckY = resolveDeckElevation(config.depth);
    const outer = boundary.outerContour;
    const inner = boundary.innerContour;
    const bounds = computeBounds2D(outer);
    const spanX = Math.max(bounds.maxX - bounds.minX, 1e-6);
    const spanZ = Math.max(bounds.maxZ - bounds.minZ, 1e-6);

    const flat2D: number[] = [];
    const combinedPts: Point2D[] = [];

    for (const p of outer) {
      flat2D.push(p.x, p.z);
      combinedPts.push(p);
    }

    const holeIndex = outer.length;
    for (const p of inner) {
      flat2D.push(p.x, p.z);
      combinedPts.push(p);
    }

    const triIndices = earcut(flat2D, [holeIndex], 2);
    if (triIndices.length === 0) {
      throw new Error('Earcut failed to triangulate the wall top annular cap.');
    }

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let t = 0; t < triIndices.length; t += 3) {
      const p0 = combinedPts[triIndices[t]];
      let p1 = combinedPts[triIndices[t + 1]];
      let p2 = combinedPts[triIndices[t + 2]];

      const ny = (p1.z - p0.z) * (p2.x - p0.x) - (p1.x - p0.x) * (p2.z - p0.z);
      if (ny < 0) {
        const tmp = p1;
        p1 = p2;
        p2 = tmp;
      }

      const base = positions.length / 3;
      positions.push(p0.x, deckY, p0.z, p1.x, deckY, p1.z, p2.x, deckY, p2.z);

      if (options.generateNormals) {
        normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      }

      if (options.generateUVs) {
        uvs.push(
          (p0.x - bounds.minX) / spanX,
          (p0.z - bounds.minZ) / spanZ,
          (p1.x - bounds.minX) / spanX,
          (p1.z - bounds.minZ) / spanZ,
          (p2.x - bounds.minX) / spanX,
          (p2.z - bounds.minZ) / spanZ,
        );
      }

      indices.push(base, base + 1, base + 2);
    }

    return {
      name: 'coping',
      positions,
      ...(options.generateNormals ? { normals } : {}),
      ...(options.generateUVs ? { uvs } : {}),
      indices,
    };
  }
}
