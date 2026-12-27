import { describe, expect, it } from 'vitest';
import {
  POOL_CONFIG_SCHEMA_VERSION,
  POOL_UNITS,
  PoolGeometryEngine,
  addFreeformPoint,
  closeFreeformPerimeter,
  ensureUniqueFreeformPointIds,
  moveFreeformPoint,
  polygonArea,
  removeFreeformPoint,
  reorderFreeformPoints,
  signedArea3DCCW,
  validatePoolConfiguration,
  type MeshBufferData,
  type PoolConfiguration,
} from '../index';

function meshArea(mesh: MeshBufferData): number {
  let total = 0;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const i0 = mesh.indices[i] * 3;
    const i1 = mesh.indices[i + 1] * 3;
    const i2 = mesh.indices[i + 2] * 3;
    const e1x = mesh.positions[i1] - mesh.positions[i0];
    const e1y = mesh.positions[i1 + 1] - mesh.positions[i0 + 1];
    const e1z = mesh.positions[i1 + 2] - mesh.positions[i0 + 2];
    const e2x = mesh.positions[i2] - mesh.positions[i0];
    const e2y = mesh.positions[i2 + 1] - mesh.positions[i0 + 1];
    const e2z = mesh.positions[i2 + 2] - mesh.positions[i0 + 2];
    total +=
      0.5 *
      Math.hypot(
        e1y * e2z - e1z * e2y,
        e1z * e2x - e1x * e2z,
        e1x * e2y - e1y * e2x,
      );
  }
  return total;
}

/** Ramanujan's second approximation for ellipse perimeter. */
function ramanujanEllipsePerimeter(a: number, b: number): number {
  const h = ((a - b) * (a - b)) / ((a + b) * (a + b));
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

function makePool(
  id: string,
  shape: PoolConfiguration['shape'],
  length: number,
  width: number,
  wallThickness = 0.2,
  floorThickness = 0.2,
  depth = 1.5,
): PoolConfiguration {
  return {
    schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
    id,
    units: POOL_UNITS,
    shape,
    dimensions: { length, width, wallThickness, floorThickness },
    depth: { profile: 'flat', shallowDepth: depth, deepDepth: depth, deckElevation: 0 },
  };
}

describe('Phase 3 — Advanced shapes and freeform geometry', () => {
  const engine = new PoolGeometryEngine();

  it('generates circles with accurate perimeter, custom segment resolution, and orientation', () => {
    const cfg = makePool(
      'circle-adv',
      { type: 'circle', radius: 3.0, segments: 96, orientationDeg: 30 },
      6.0,
      6.0,
    );
    const res = engine.generate(cfg);

    expect(res.ok).toBe(true);
    expect(res.boundary!.outerContour).toHaveLength(96);
    expect(res.boundary!.outerPerimeter).toBeCloseTo(2 * Math.PI * 3.0, 1);
    expect(res.boundary!.innerPerimeter).toBeCloseTo(2 * Math.PI * 2.8, 1);
    expect(signedArea3DCCW(res.boundary!.outerContour)).toBeGreaterThan(0);
    expect(signedArea3DCCW(res.boundary!.innerContour)).toBeGreaterThan(0);

    // First vertex should be rotated by 30° around Y.
    const first = res.boundary!.outerContour[0];
    expect(first.x).toBeCloseTo(3.0 * Math.cos((30 * Math.PI) / 180), 3);
    expect(first.z).toBeCloseTo(3.0 * Math.sin((30 * Math.PI) / 180), 3);
  });

  it('generates ovals with accurate Ramanujan ellipse perimeter and custom radii', () => {
    const major = 4.5;
    const minor = 2.5;
    const cfg = makePool(
      'oval-adv',
      { type: 'oval', majorRadius: major, minorRadius: minor, segments: 96 },
      major * 2,
      minor * 2,
    );
    const res = engine.generate(cfg);

    expect(res.ok).toBe(true);
    expect(res.boundary!.outerContour).toHaveLength(96);
    expect(res.boundary!.outerPerimeter).toBeCloseTo(
      ramanujanEllipsePerimeter(major, minor),
      1,
    );
    expect(res.boundary!.innerPerimeter).toBeCloseTo(
      ramanujanEllipsePerimeter(major - 0.2, minor - 0.2),
      0,
    );
    expect(meshArea(res.meshes!.floor!)).toBeCloseTo(res.boundary!.innerArea, 3);
  });

  it('generates valid L-shaped geometry for all 4 corner quadrants and arm widths', () => {
    const corners = ['front-left', 'front-right', 'back-left', 'back-right'] as const;

    for (const corner of corners) {
      const cfg = makePool(
        `l-${corner}`,
        {
          type: 'l-shape',
          legLength: 4.0,
          legWidth: 3.0,
          verticalArmWidth: 6.0, // 10 - 4
          horizontalArmWidth: 3.0, // 6 - 3
          corner,
        },
        10.0,
        6.0,
        0.2,
      );
      const res = engine.generate(cfg);

      expect(res.ok, `${corner} should succeed`).toBe(true);
      expect(res.boundary!.outerContour).toHaveLength(6);
      expect(res.boundary!.outerArea).toBeCloseTo(48.0, 3);
      expect(res.boundary!.innerArea).toBeCloseTo(41.76, 2);
      expect(signedArea3DCCW(res.boundary!.outerContour)).toBeGreaterThan(0);
      expect(signedArea3DCCW(res.boundary!.innerContour)).toBeGreaterThan(0);
      expect(meshArea(res.meshes!.floor!)).toBeCloseTo(41.76, 2);
      expect(meshArea(res.meshes!.coping!)).toBeCloseTo(48.0 - 41.76, 2);
    }
  });

  it('validates inconsistent L-shape arm widths and rejects collapsing arms', () => {
    const inconsistent = validatePoolConfiguration(
      makePool(
        'l-bad-arm',
        {
          type: 'l-shape',
          legLength: 4.0,
          legWidth: 3.0,
          horizontalArmWidth: 2.0, // 2 + 3 != 6
          corner: 'front-right',
        },
        10.0,
        6.0,
      ),
    );
    expect(inconsistent.valid).toBe(false);
    expect(inconsistent.errors.some((e) => e.path === 'shape.horizontalArmWidth')).toBe(true);

    // Thin retained arm (0.3 m) cannot fit two 0.2 m walls (0.4 m required).
    const thinArm = engine.generate(
      makePool(
        'l-thin-arm',
        {
          type: 'l-shape',
          legLength: 5.7,
          legWidth: 3.0,
          verticalArmWidth: 0.3,
          corner: 'front-right',
        },
        6.0,
        6.0,
        0.2,
      ),
    );
    expect(thinArm.ok).toBe(false);
    expect(thinArm.errors.some((e) => e.code === 'OFFSET_COLLAPSE')).toBe(true);
  });

  it('supports freeform point editing helpers (unique IDs, add, remove, move, reorder, close)', () => {
    let pts = ensureUniqueFreeformPointIds([
      { x: -4, z: -2 },
      { x: 4, z: -2 },
      { x: 4, z: 2 },
      { x: -4, z: 2 },
    ]);
    expect(new Set(pts.map((p) => p.id)).size).toBe(4);

    // Add point with auto unique ID
    pts = addFreeformPoint(pts, { x: 0, z: 3.5 }, 3);
    expect(pts).toHaveLength(5);
    expect(pts[3].z).toBe(3.5);

    // Move by ID
    const addedId = pts[3].id;
    pts = moveFreeformPoint(pts, addedId, { x: 0, z: 1.0 }); // creates concave dent
    expect(pts[3].z).toBe(1.0);

    // Reorder
    const reordered = reorderFreeformPoints(pts, 3, 2);
    expect(reordered[2].id).toBe(addedId);

    // Close perimeter helper returns explicit closing vertex
    const closed = closeFreeformPerimeter(pts);
    expect(closed).toHaveLength(pts.length + 1);
    expect(closed[closed.length - 1]).toEqual({ x: pts[0].x, z: pts[0].z });

    // Remove by ID
    const afterRemove = removeFreeformPoint(pts, addedId);
    expect(afterRemove).toHaveLength(4);
    expect(() => removeFreeformPoint(afterRemove.slice(0, 3), 0)).toThrow();
  });

  it('triangulates irregular concave freeform polygons and normalises CW winding to +Y CCW', () => {
    // Deliberately supplied in CW order with a deep concave bay and duplicate closing vertex.
    const uShapeCW = [
      { id: 'p1', x: -5, z: -3 },
      { id: 'p2', x: 5, z: -3 },
      { id: 'p3', x: 5, z: 3 },
      { id: 'p4', x: 2, z: 3 },
      { id: 'p5', x: 2, z: 0 },
      { id: 'p6', x: -2, z: 0 },
      { id: 'p7', x: -2, z: 3 },
      { id: 'p8', x: -5, z: 3 },
      { id: 'p9', x: -5, z: -3 }, // closing duplicate vertex
    ];

    const res = engine.generate(
      makePool('freeform-u', { type: 'freeform', controlPoints: uShapeCW }, 10, 6, 0.2),
    );
    expect(res.ok).toBe(true);
    expect(res.boundary!.outerContour).toHaveLength(8);
    expect(signedArea3DCCW(res.boundary!.outerContour)).toBeGreaterThan(0);
    expect(signedArea3DCCW(res.boundary!.innerContour)).toBeGreaterThan(0);

    // Exact outer area: 10*6 - 4*3 = 48 m²
    expect(res.boundary!.outerArea).toBeCloseTo(48.0, 3);
    expect(meshArea(res.meshes!.floor!)).toBeCloseTo(
      polygonArea(res.boundary!.innerContour),
      3,
    );
    expect(meshArea(res.meshes!.coping!)).toBeCloseTo(
      res.boundary!.outerArea - res.boundary!.innerArea,
      3,
    );
  });

  it('rejects duplicate freeform IDs, collinear zero-area polygons, and unimplemented spline modes', () => {
    const dupIds = validatePoolConfiguration(
      makePool(
        'dup-ids',
        {
          type: 'freeform',
          controlPoints: [
            { id: 'a', x: 0, z: 0 },
            { id: 'a', x: 4, z: 0 },
            { id: 'b', x: 2, z: 3 },
          ],
        },
        4,
        3,
      ),
    );
    expect(dupIds.valid).toBe(false);
    expect(dupIds.errors.some((e) => e.message.includes('Duplicate'))).toBe(true);

    const collinear = engine.generate(
      makePool(
        'collinear',
        {
          type: 'freeform',
          controlPoints: [
            { x: 0, z: 0 },
            { x: 2, z: 0 },
            { x: 4, z: 0 },
          ],
        },
        4,
        2,
      ),
    );
    expect(collinear.ok).toBe(false);

    const splineReserved = engine.generate(
      makePool(
        'bezier-reserved',
        {
          type: 'freeform',
          curveType: 'cubic-bezier',
          controlPoints: [
            { x: 0, z: 0 },
            { x: 4, z: 0 },
            { x: 2, z: 3 },
          ],
        },
        4,
        3,
      ),
    );
    expect(splineReserved.ok).toBe(false);
    expect(splineReserved.errors[0].message).toMatch(/future spline phase/i);
  });

  it('normalises all 6 canonical pool shapes to the exact same output contract', () => {
    const shapes: PoolConfiguration[] = [
      makePool('s-rect', { type: 'rectangle', cornerRadius: 0.3 }, 8, 4),
      makePool('s-sq', { type: 'square', cornerRadius: 0.2 }, 5, 5),
      makePool('s-circ', { type: 'circle', radius: 3, segments: 64 }, 6, 6),
      makePool('s-oval', { type: 'oval', majorRadius: 4.5, minorRadius: 2.5, segments: 64 }, 9, 5),
      makePool(
        's-l',
        { type: 'l-shape', legLength: 4, legWidth: 2.5, corner: 'front-right' },
        9,
        6,
      ),
      makePool(
        's-free',
        {
          type: 'freeform',
          controlPoints: [
            { id: 'f1', x: -4, z: -2 },
            { id: 'f2', x: -2.5, z: 2.5 },
            { id: 'f3', x: 0, z: 1.0 },
            { id: 'f4', x: 3.5, z: 2.5 },
            { id: 'f5', x: 4, z: -1.5 },
            { id: 'f6', x: 0.5, z: -3 },
          ],
        },
        8,
        5.5,
      ),
    ];

    for (const cfg of shapes) {
      const res = engine.generate(cfg);
      expect(res.ok, `${cfg.id} failed: ${res.errors.map((e) => e.message).join('; ')}`).toBe(true);
      expect(res.stage).toBe('output-validated');
      expect(res.boundary!.windingOrder).toBe('ccw');
      expect(res.boundary!.innerArea).toBeGreaterThan(0);
      expect(res.boundary!.innerArea).toBeLessThan(res.boundary!.outerArea);
      expect(res.meshes!.floor).not.toBeNull();
      expect(res.meshes!.floorUnderside).not.toBeNull();
      expect(res.meshes!.walls).not.toBeNull();
      expect(res.meshes!.coping).not.toBeNull();
      expect(res.meshes!.shell).not.toBeNull();
    }
  });
});
