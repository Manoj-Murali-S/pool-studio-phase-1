import type {
  GeometryError,
  GeometryOptions,
  GeometryWarning,
  MeshBufferData,
  PoolBoundary,
  PoolConfiguration,
  PoolMeshSet,
} from '../types';
import {
  computeBounds2D,
  computeBounds3D,
  computeFloorYAtPoint,
  computeMinFloorY,
  computeOuterBottomY,
  pointInPolygonXZ,
  resolveDeckElevation,
  resolveGeometryTolerances,
  resolveWaterlineElevation,
} from '../utils';
import { validatePolygon } from './polygonValidator';

/** Output verification report for generated boundaries and meshes. */
export interface GeometryValidationReport {
  valid: boolean;
  errors: GeometryError[];
  warnings: GeometryWarning[];
}

/** Validates generated 2D boundaries, 3D mesh buffers, and structural consistency. */
export interface GeometryValidator {
  validateBoundary(
    boundary: PoolBoundary,
    options: GeometryOptions,
  ): GeometryValidationReport;
  validateMeshes(
    meshes: PoolMeshSet,
    options: GeometryOptions,
  ): GeometryValidationReport;
  validateStructuralConsistency?(
    config: PoolConfiguration,
    boundary: PoolBoundary,
    meshes: PoolMeshSet,
    options: GeometryOptions,
  ): GeometryValidationReport;
}

function validateMeshBuffer(
  buffer: MeshBufferData,
  options: GeometryOptions,
  errors: GeometryError[],
): void {
  const tol = resolveGeometryTolerances(options);
  const { name, positions, normals, uvs, indices } = buffer;

  if (positions.length === 0 || positions.length % 3 !== 0) {
    errors.push({
      code: 'DEGENERATE_MESH',
      canonicalCode: 'DEGENERATE_MESH',
      severity: 'error',
      message: `Mesh "${name}" has an invalid positions buffer length (${positions.length}).`,
    });
    return;
  }

  const vertexCount = positions.length / 3;
  for (let i = 0; i < positions.length; i++) {
    const val = positions[i];
    if (Number.isNaN(val)) {
      errors.push({
        code: 'DEGENERATE_MESH',
        canonicalCode: 'DEGENERATE_MESH',
        severity: 'error',
        message: `Mesh "${name}" contains NaN vertex coordinate at buffer index ${i}.`,
      });
      return;
    }
    if (!Number.isFinite(val)) {
      errors.push({
        code: 'DEGENERATE_MESH',
        canonicalCode: 'DEGENERATE_MESH',
        severity: 'error',
        message: `Mesh "${name}" contains infinite vertex coordinate (${val}) at buffer index ${i}.`,
      });
      return;
    }
  }

  if (indices.length === 0 || indices.length % 3 !== 0) {
    errors.push({
      code: 'INVALID_TRIANGULATION',
      canonicalCode: 'INVALID_TRIANGULATION',
      severity: 'error',
      message: `Mesh "${name}" has an invalid triangle index count (${indices.length}).`,
    });
    return;
  }

  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t];
    const b = indices[t + 1];
    const c = indices[t + 2];
    if (
      !Number.isInteger(a) || !Number.isInteger(b) || !Number.isInteger(c) ||
      a < 0 || a >= vertexCount ||
      b < 0 || b >= vertexCount ||
      c < 0 || c >= vertexCount
    ) {
      errors.push({
        code: 'INVALID_TRIANGULATION',
        canonicalCode: 'INVALID_TRIANGULATION',
        severity: 'error',
        message: `Mesh "${name}" triangle ${t / 3} has out-of-bounds index (${a}, ${b}, ${c}) for vertexCount=${vertexCount}.`,
      });
      return;
    }
    if (a === b || b === c || a === c) {
      errors.push({
        code: 'DEGENERATE_MESH',
        canonicalCode: 'DEGENERATE_MESH',
        severity: 'error',
        message: `Mesh "${name}" triangle ${t / 3} repeats vertex indices (${a}, ${b}, ${c}).`,
      });
      return;
    }
  }

  if (normals) {
    if (normals.length !== positions.length) {
      errors.push({
        code: 'DEGENERATE_MESH',
        canonicalCode: 'DEGENERATE_MESH',
        severity: 'error',
        message: `Mesh "${name}" normals length (${normals.length}) does not match positions length (${positions.length}).`,
      });
      return;
    }

    for (let i = 0; i < normals.length; i += 3) {
      const nx = normals[i];
      const ny = normals[i + 1];
      const nz = normals[i + 2];
      if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
        errors.push({
          code: 'DEGENERATE_MESH',
          canonicalCode: 'DEGENERATE_MESH',
          severity: 'error',
          message: `Mesh "${name}" contains non-finite normal at vertex ${i / 3}.`,
        });
        return;
      }

      const len = Math.hypot(nx, ny, nz);
      if (Math.abs(len - 1) > tol.normalLengthEpsilon) {
        errors.push({
          code: 'DEGENERATE_MESH',
          canonicalCode: 'DEGENERATE_MESH',
          severity: 'error',
          message: `Mesh "${name}" has a non-unit normal at vertex ${i / 3} (length=${len.toFixed(5)}).`,
        });
        return;
      }

      if ((name === 'floor' || name === 'coping') && ny <= 0) {
        errors.push({
          code: 'DEGENERATE_MESH',
          canonicalCode: 'DEGENERATE_MESH',
          severity: 'error',
          message: `Mesh "${name}" has inverted normal ny=${ny.toFixed(4)} at vertex ${i / 3} (expected > 0).`,
        });
        return;
      }
      if (name === 'floorUnderside' && ny >= 0) {
        errors.push({
          code: 'DEGENERATE_MESH',
          canonicalCode: 'DEGENERATE_MESH',
          severity: 'error',
          message: `Mesh "${name}" has inverted normal ny=${ny.toFixed(4)} at vertex ${i / 3} (expected < 0).`,
        });
        return;
      }
      if (name === 'walls' && Math.abs(ny) > tol.verticalNormalYEpsilon) {
        errors.push({
          code: 'DEGENERATE_MESH',
          canonicalCode: 'DEGENERATE_MESH',
          severity: 'error',
          message: `Mesh "walls" has non-horizontal normal ny=${ny.toFixed(4)} at vertex ${i / 3}.`,
        });
        return;
      }
    }
  }

  if (uvs && uvs.length !== vertexCount * 2) {
    errors.push({
      code: 'DEGENERATE_MESH',
      canonicalCode: 'DEGENERATE_MESH',
      severity: 'error',
      message: `Mesh "${name}" UV length (${uvs.length}) does not match expected (${vertexCount * 2}).`,
    });
    return;
  }

  let degenerateCount = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const i0 = indices[t] * 3;
    const i1 = indices[t + 1] * 3;
    const i2 = indices[t + 2] * 3;
    const e1x = positions[i1] - positions[i0];
    const e1y = positions[i1 + 1] - positions[i0 + 1];
    const e1z = positions[i1 + 2] - positions[i0 + 2];
    const e2x = positions[i2] - positions[i0];
    const e2y = positions[i2 + 1] - positions[i0 + 1];
    const e2z = positions[i2 + 2] - positions[i0 + 2];
    const area2 = Math.hypot(
      e1y * e2z - e1z * e2y,
      e1z * e2x - e1x * e2z,
      e1x * e2y - e1y * e2x,
    );
    if (area2 <= tol.triangleArea2Epsilon) {
      degenerateCount++;
    }
  }

  if (degenerateCount > 0) {
    errors.push({
      code: 'DEGENERATE_MESH',
      canonicalCode: 'DEGENERATE_MESH',
      severity: 'error',
      message: `Mesh "${name}" contains ${degenerateCount} degenerate triangle(s).`,
    });
  }
}

/**
 * Full geometric and mesh integrity validator using centralised tolerances.
 */
export class DefaultGeometryValidator implements GeometryValidator {
  validateBoundary(
    boundary: PoolBoundary,
    options: GeometryOptions,
  ): GeometryValidationReport {
    const tol = resolveGeometryTolerances(options);
    const errors: GeometryError[] = [];
    const warnings: GeometryWarning[] = [];

    const outerReport = validatePolygon(boundary.outerContour, options, 'Outer boundary');
    errors.push(...outerReport.errors);
    warnings.push(...outerReport.warnings);

    const innerReport = validatePolygon(boundary.innerContour, options, 'Inner boundary');
    errors.push(...innerReport.errors);
    warnings.push(...innerReport.warnings);

    if (boundary.innerArea >= boundary.outerArea - tol.areaEpsilon) {
      errors.push({
        code: 'OFFSET_COLLAPSE',
        canonicalCode: 'OFFSET_COLLAPSE',
        severity: 'error',
        message: `Inner area (${boundary.innerArea.toFixed(3)} m²) must be strictly less than outer area (${boundary.outerArea.toFixed(3)} m²).`,
      });
    }

    if (outerReport.valid && innerReport.valid) {
      for (const pt of boundary.innerContour) {
        if (!pointInPolygonXZ(pt, boundary.outerContour, tol.contactEpsilon)) {
          errors.push({
            code: 'INVALID_BOUNDARY',
            canonicalCode: 'INVALID_BOUNDARY',
            severity: 'error',
            message: `Inner boundary vertex (${pt.x.toFixed(4)}, ${pt.z.toFixed(4)}) lies outside the outer boundary.`,
          });
          break;
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  validateMeshes(
    meshes: PoolMeshSet,
    options: GeometryOptions,
  ): GeometryValidationReport {
    const errors: GeometryError[] = [];
    const warnings: GeometryWarning[] = [];

    const required: Array<{ key: keyof PoolMeshSet; label: string }> = [
      { key: 'floor', label: 'internal floor' },
      { key: 'walls', label: 'perimeter walls' },
    ];

    for (const item of required) {
      if (!meshes[item.key]) {
        errors.push({
          code: 'DEGENERATE_MESH',
          canonicalCode: 'DEGENERATE_MESH',
          severity: 'error',
          message: `PoolMeshSet is missing the required ${item.label} surface section.`,
        });
      }
    }

    const candidates: Array<MeshBufferData | null | undefined> = [
      meshes.floor,
      meshes.floorUnderside,
      meshes.walls,
      meshes.coping,
      meshes.shell,
    ];

    for (const mesh of candidates) {
      if (mesh) {
        validateMeshBuffer(mesh, options, errors);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  validateStructuralConsistency(
    config: PoolConfiguration,
    boundary: PoolBoundary,
    meshes: PoolMeshSet,
    options: GeometryOptions,
  ): GeometryValidationReport {
    const tol = resolveGeometryTolerances(options);
    const errors: GeometryError[] = [];
    const warnings: GeometryWarning[] = [];

    const innerBounds = computeBounds2D(boundary.innerContour);
    const outerBounds = computeBounds2D(boundary.outerContour);
    const innerSpanX = innerBounds.maxX - innerBounds.minX;
    const innerSpanZ = innerBounds.maxZ - innerBounds.minZ;

    if (innerSpanX < tol.minInternalSpan || innerSpanZ < tol.minInternalSpan) {
      errors.push({
        code: 'OFFSET_COLLAPSE',
        canonicalCode: 'OFFSET_COLLAPSE',
        severity: 'error',
        message: `Internal basin span (${innerSpanX.toFixed(3)} m × ${innerSpanZ.toFixed(3)} m) is below minimum (${tol.minInternalSpan} m).`,
      });
    }

    const waterlineY = resolveWaterlineElevation(config.depth);
    const deckY = resolveDeckElevation(config.depth);
    const minFloorY = computeMinFloorY(config.depth);
    const maxFloorY = waterlineY - config.depth.shallowDepth;
    const outerBottomY = computeOuterBottomY(
      config.depth,
      config.dimensions.floorThickness,
    );

    if (meshes.floor) {
      const pos = meshes.floor.positions;
      for (let i = 0; i < pos.length; i += 3) {
        const y = pos[i + 1];
        if (y < minFloorY - tol.contactEpsilon || y > maxFloorY + tol.contactEpsilon) {
          errors.push({
            code: 'INVALID_DEPTH',
            canonicalCode: 'INVALID_DEPTH',
            severity: 'error',
            message: `Floor vertex Y (${y.toFixed(4)} m) falls outside valid depth range [${minFloorY.toFixed(4)}, ${maxFloorY.toFixed(4)}].`,
          });
          break;
        }
        if (y - outerBottomY < config.dimensions.floorThickness - tol.contactEpsilon) {
          errors.push({
            code: 'INVALID_DIMENSION',
            canonicalCode: 'INVALID_DIMENSION',
            severity: 'error',
            message: `Floor slab clearance at vertex ${i / 3} is less than floorThickness (${config.dimensions.floorThickness} m).`,
          });
          break;
        }
      }
    }

    if (meshes.floorUnderside) {
      const pos = meshes.floorUnderside.positions;
      for (let i = 0; i < pos.length; i += 3) {
        if (Math.abs(pos[i + 1] - outerBottomY) > tol.contactEpsilon) {
          errors.push({
            code: 'DEGENERATE_MESH',
            canonicalCode: 'DEGENERATE_MESH',
            severity: 'error',
            message: `Floor underside vertex Y (${pos[i + 1].toFixed(4)} m) does not match expected outerBottomY (${outerBottomY.toFixed(4)} m).`,
          });
          break;
        }
      }
    }

    if (meshes.walls) {
      const pos = meshes.walls.positions;
      for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i];
        const y = pos[i + 1];
        const z = pos[i + 2];
        if (Math.abs(y - deckY) <= tol.contactEpsilon) continue;

        const expectedOuter = Math.abs(y - outerBottomY) <= tol.contactEpsilon;
        const expectedInnerY = computeFloorYAtPoint({ x, z }, innerBounds, config.depth);
        const expectedInner = Math.abs(y - expectedInnerY) <= tol.contactEpsilon;

        if (!expectedOuter && !expectedInner) {
          errors.push({
            code: 'DEGENERATE_MESH',
            canonicalCode: 'DEGENERATE_MESH',
            severity: 'error',
            message: `Wall bottom vertex (${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)}) does not connect to outerBottomY (${outerBottomY.toFixed(3)}) or floorY (${expectedInnerY.toFixed(3)}).`,
          });
          break;
        }
      }
    }

    // Verify shell 3D bounding box matches expected structural envelope.
    const shellPositions = meshes.shell?.positions ?? meshes.walls?.positions;
    if (shellPositions && shellPositions.length >= 3) {
      const bb = computeBounds3D(shellPositions);
      if (
        Math.abs(bb.min.x - outerBounds.minX) > tol.boundsEpsilon ||
        Math.abs(bb.max.x - outerBounds.maxX) > tol.boundsEpsilon ||
        Math.abs(bb.min.z - outerBounds.minZ) > tol.boundsEpsilon ||
        Math.abs(bb.max.z - outerBounds.maxZ) > tol.boundsEpsilon ||
        Math.abs(bb.min.y - outerBottomY) > tol.boundsEpsilon ||
        Math.abs(bb.max.y - deckY) > tol.boundsEpsilon
      ) {
        errors.push({
          code: 'DEGENERATE_MESH',
          canonicalCode: 'DEGENERATE_MESH',
          severity: 'error',
          message: `Shell bounding box deviates from expected outer structural envelope.`,
        });
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }
}
