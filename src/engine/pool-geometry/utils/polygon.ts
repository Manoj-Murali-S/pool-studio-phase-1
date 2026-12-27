import type {
  BoundingBox2D,
  BoundingBox3D,
  MeshBufferData,
  Point2D,
  PoolDepth,
} from '../types';

/**
 * Signed area of a closed XZ polygon under Pool Studio's right-handed convention.
 *
 * Positive values indicate counter-clockwise (+Y upward normal) winding when
 * viewed from above (+Y looking down onto the XZ plane).
 */
export function signedArea3DCCW(contour: readonly Point2D[]): number {
  const n = contour.length;
  if (n < 3) return 0;

  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % n];
    // In 3D (x, y, z) with +Y up, (a->b) cross Y gives outward normal (-dz, dx).
    // Standard 2D shoelace sum(x_i * z_{i+1} - x_{i+1} * z_i) is negative for +Y CCW,
    // so negate it to make +Y CCW positive.
    sum += a.x * b.z - b.x * a.z;
  }
  return -0.5 * sum;
}

/** Unsigned plan area of a closed XZ polygon (m²). */
export function polygonArea(contour: readonly Point2D[]): number {
  return Math.abs(signedArea3DCCW(contour));
}

/** Total perimeter length of a closed XZ polygon (m). */
export function polygonPerimeter(contour: readonly Point2D[]): number {
  const n = contour.length;
  if (n < 2) return 0;

  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % n];
    total += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return total;
}

/** Axis-aligned 2D bounding box of an XZ point array. */
export function computeBounds2D(contour: readonly Point2D[]): BoundingBox2D {
  if (contour.length === 0) {
    return { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
  }

  let minX = contour[0].x;
  let maxX = contour[0].x;
  let minZ = contour[0].z;
  let maxZ = contour[0].z;

  for (let i = 1; i < contour.length; i++) {
    const p = contour[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  return { minX, maxX, minZ, maxZ };
}

/** Axis-aligned 3D bounding box of a mesh buffer's position array. */
export function computeBounds3D(positions: readonly number[]): BoundingBox3D {
  if (positions.length < 3) {
    return {
      min: { x: 0, y: 0, z: 0 },
      max: { x: 0, y: 0, z: 0 },
    };
  }

  let minX = positions[0];
  let minY = positions[1];
  let minZ = positions[2];
  let maxX = positions[0];
  let maxY = positions[1];
  let maxZ = positions[2];

  for (let i = 3; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  return {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
  };
}

/** Removes consecutive duplicate points (and a duplicate closing vertex) within tolerance. */
export function removeDuplicatePoints(
  contour: readonly Point2D[],
  tolerance = 1e-6,
): Point2D[] {
  const result: Point2D[] = [];
  for (const pt of contour) {
    const prev = result[result.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.z - prev.z) > tolerance) {
      result.push({ x: pt.x, z: pt.z });
    }
  }

  while (result.length > 1) {
    const first = result[0];
    const last = result[result.length - 1];
    if (Math.hypot(last.x - first.x, last.z - first.z) <= tolerance) {
      result.pop();
    } else {
      break;
    }
  }

  return result;
}

/** Returns an open copy of the contour guaranteed to have +Y CCW winding. */
export function ensureCCW(contour: readonly Point2D[]): Point2D[] {
  const copy = contour.map((p) => ({ x: p.x, z: p.z }));
  if (signedArea3DCCW(copy) < 0) {
    copy.reverse();
  }
  return copy;
}

/** Returns an open copy of the contour guaranteed to have CW winding when viewed from +Y. */
export function ensureCW(contour: readonly Point2D[]): Point2D[] {
  const copy = contour.map((p) => ({ x: p.x, z: p.z }));
  if (signedArea3DCCW(copy) > 0) {
    copy.reverse();
  }
  return copy;
}

/** Normalises a contour: deduplicates vertices and enforces +Y CCW winding. */
export function normalizeContour(
  contour: readonly Point2D[],
  tolerance = 1e-6,
): Point2D[] {
  return ensureCCW(removeDuplicatePoints(contour, tolerance));
}

/** Returns a closed ring copy (last vertex equals first vertex) for rendering/export. */
export function closeContour(contour: readonly Point2D[]): Point2D[] {
  if (contour.length === 0) return [];
  const copy = contour.map((p) => ({ x: p.x, z: p.z }));
  const first = copy[0];
  const last = copy[copy.length - 1];
  if (Math.hypot(last.x - first.x, last.z - first.z) > 1e-9) {
    copy.push({ x: first.x, z: first.z });
  }
  return copy;
}

/** Translates a contour so its bounding box centre sits at (0, 0). */
export function centerContourAtOrigin(contour: readonly Point2D[]): Point2D[] {
  const bounds = computeBounds2D(contour);
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  return contour.map((p) => ({ x: p.x - cx, z: p.z - cz }));
}

function cross2D(ax: number, az: number, bx: number, bz: number): number {
  return ax * bz - az * bx;
}

function onSegment(
  p: Point2D,
  q: Point2D,
  r: Point2D,
  tolerance: number,
): boolean {
  return (
    q.x <= Math.max(p.x, r.x) + tolerance &&
    q.x >= Math.min(p.x, r.x) - tolerance &&
    q.z <= Math.max(p.z, r.z) + tolerance &&
    q.z >= Math.min(p.z, r.z) - tolerance
  );
}

/** Tests whether two 2D line segments AB and CD properly intersect. */
export function segmentsIntersect(
  a: Point2D,
  b: Point2D,
  c: Point2D,
  d: Point2D,
  tolerance = 1e-9,
): boolean {
  const d1 = cross2D(d.x - c.x, d.z - c.z, a.x - c.x, a.z - c.z);
  const d2 = cross2D(d.x - c.x, d.z - c.z, b.x - c.x, b.z - c.z);
  const d3 = cross2D(b.x - a.x, b.z - a.z, c.x - a.x, c.z - a.z);
  const d4 = cross2D(b.x - a.x, b.z - a.z, d.x - a.x, d.z - a.z);

  if (
    ((d1 > tolerance && d2 < -tolerance) || (d1 < -tolerance && d2 > tolerance)) &&
    ((d3 > tolerance && d4 < -tolerance) || (d3 < -tolerance && d4 > tolerance))
  ) {
    return true;
  }

  if (Math.abs(d1) <= tolerance && onSegment(c, a, d, tolerance)) return true;
  if (Math.abs(d2) <= tolerance && onSegment(c, b, d, tolerance)) return true;
  if (Math.abs(d3) <= tolerance && onSegment(a, c, b, tolerance)) return true;
  if (Math.abs(d4) <= tolerance && onSegment(a, d, b, tolerance)) return true;

  return false;
}

/** Checks whether any two non-adjacent edges of a closed polygon intersect. */
export function hasSelfIntersections(
  contour: readonly Point2D[],
  tolerance = 1e-8,
): boolean {
  const n = contour.length;
  if (n < 4) return false;

  for (let i = 0; i < n; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % n];

    for (let j = i + 2; j < n; j++) {
      // Skip the wrap-around adjacent pair (edge n-1 and edge 0)
      if (i === 0 && j === n - 1) continue;
      const c = contour[j];
      const d = contour[(j + 1) % n];
      if (segmentsIntersect(a, b, c, d, tolerance)) {
        return true;
      }
    }
  }
  return false;
}

/** Distance from point p to segment ab in the XZ plane. */
export function distanceToSegmentXZ(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.z - a.z);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
}

/** Returns true if point p lies inside or on the boundary of a closed polygon. */
export function pointInPolygonXZ(
  p: Point2D,
  contour: readonly Point2D[],
  tolerance = 1e-6,
): boolean {
  const n = contour.length;
  if (n < 3) return false;

  for (let i = 0; i < n; i++) {
    if (distanceToSegmentXZ(p, contour[i], contour[(i + 1) % n]) <= tolerance) {
      return true;
    }
  }

  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = contour[i].x;
    const zi = contour[i].z;
    const xj = contour[j].x;
    const zj = contour[j].z;

    const intersects =
      zi > p.z !== zj > p.z &&
      p.x < ((xj - xi) * (p.z - zi)) / (zj - zi + 0.0) + xi;
    if (intersects) inside = !inside;
  }

  return inside;
}

/**
 * Evaluates interior water depth (positive metres) at coordinate `x` along
 * the pool span `[minX, maxX]` for flat, sloped, and hopper profiles.
 */
export function computeDepthAtX(
  x: number,
  minX: number,
  maxX: number,
  depth: PoolDepth,
): number {
  if (depth.profile === 'flat' || maxX <= minX) {
    return depth.shallowDepth;
  }

  const ratio = Math.max(0, Math.min(1, (x - minX) / (maxX - minX)));
  const start = depth.slopeStartRatio ?? 0.25;
  const end = depth.slopeEndRatio ?? 0.75;

  if (depth.profile === 'sloped') {
    if (ratio <= start) return depth.shallowDepth;
    if (ratio >= end || end <= start) return depth.deepDepth;
    const t = (ratio - start) / (end - start);
    return depth.shallowDepth + t * (depth.deepDepth - depth.shallowDepth);
  }

  // 'hopper': shallow at start -> deep trough between [start, end] -> shallow at end
  const deepMid = (start + end) / 2;
  if (ratio <= start) {
    if (start <= 0) return depth.shallowDepth;
    return depth.shallowDepth;
  }
  if (ratio <= deepMid) {
    const t = deepMid > start ? (ratio - start) / (deepMid - start) : 1;
    return depth.shallowDepth + t * (depth.deepDepth - depth.shallowDepth);
  }
  if (ratio <= end) {
    const t = end > deepMid ? (ratio - deepMid) / (end - deepMid) : 1;
    return depth.deepDepth - t * (depth.deepDepth - depth.shallowDepth);
  }
  return depth.shallowDepth;
}

/** Merges multiple indexed MeshBufferData objects into a single combined mesh buffer. */
export function mergeMeshBuffers(
  name: string,
  buffers: ReadonlyArray<MeshBufferData | null | undefined>,
): MeshBufferData {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let includeNormals = true;
  let includeUVs = true;
  for (const b of buffers) {
    if (!b) continue;
    if (!b.normals) includeNormals = false;
    if (!b.uvs) includeUVs = false;
  }

  let vertexOffset = 0;
  for (const b of buffers) {
    if (!b || b.positions.length === 0 || b.indices.length === 0) continue;
    const vertexCount = b.positions.length / 3;

    for (let i = 0; i < b.positions.length; i++) positions.push(b.positions[i]);
    if (includeNormals && b.normals) {
      for (let i = 0; i < b.normals.length; i++) normals.push(b.normals[i]);
    }
    if (includeUVs && b.uvs) {
      for (let i = 0; i < b.uvs.length; i++) uvs.push(b.uvs[i]);
    }
    for (let i = 0; i < b.indices.length; i++) {
      indices.push(b.indices[i] + vertexOffset);
    }

    vertexOffset += vertexCount;
  }

  return {
    name,
    positions,
    ...(includeNormals ? { normals } : {}),
    ...(includeUVs ? { uvs } : {}),
    indices,
  };
}
