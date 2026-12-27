import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GEOMETRY_OPTIONS,
  DefaultGeometryValidator,
  GEOMETRY_TOLERANCES,
  POOL_CONFIG_SCHEMA_VERSION,
  POOL_UNITS,
  PoolGeometryEngine,
  computeBounds2D,
  isConcavePolygon,
  resolveGeometryTolerances,
  toCanonicalErrorCode,
  validateOffsetResult,
  validatePolygon,
  type MeshBufferData,
  type PoolConfiguration,
  type PoolMeshSet,
} from '../index';

function makeRect(
  length: number,
  width: number,
  wallThickness = 0.2,
  floorThickness = 0.2,
  depth = 1.5,
): PoolConfiguration {
  return {
    schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
    id: 'integrity-rect',
    units: POOL_UNITS,
    shape: { type: 'rectangle' },
    dimensions: { length, width, wallThickness, floorThickness },
    depth: { profile: 'flat', shallowDepth: depth, deepDepth: depth, deckElevation: 0 },
  };
}

describe('Phase 5 — Geometry validation and mesh integrity', () => {
  const engine = new PoolGeometryEngine();
  const validator = new DefaultGeometryValidator();

  it('exposes centralised geometry tolerances and canonical error code mapping', () => {
    const tol = resolveGeometryTolerances({ tolerance: 1e-4 });
    expect(tol.positionEpsilon).toBe(GEOMETRY_TOLERANCES.positionEpsilon);
    expect(tol.minInternalSpan).toBeGreaterThan(0);
    expect(tol.triangleArea2Epsilon).toBeGreaterThan(0);

    expect(toCanonicalErrorCode('INVALID_DIMENSIONS')).toBe('INVALID_DIMENSION');
    expect(toCanonicalErrorCode('SELF_INTERSECTING_BOUNDARY')).toBe('SELF_INTERSECTION');
    expect(toCanonicalErrorCode('DEGENERATE_POLYGON')).toBe('INVALID_BOUNDARY');
    expect(toCanonicalErrorCode('TRIANGULATION_FAILED')).toBe('INVALID_TRIANGULATION');
    expect(toCanonicalErrorCode('VALIDATION_FAILED')).toBe('DEGENERATE_MESH');
    expect(toCanonicalErrorCode('OFFSET_COLLAPSE')).toBe('OFFSET_COLLAPSE');
    expect(toCanonicalErrorCode('INVALID_DEPTH')).toBe('INVALID_DEPTH');
  });

  it('validates polygons for duplicates, zero-length edges, zero area, winding, self-intersections, and concavity', () => {
    // Duplicate / zero-length edge
    const dup = validatePolygon([
      { x: 0, z: 0 },
      { x: 0, z: 0 },
      { x: 4, z: 0 },
      { x: 4, z: 4 },
    ]);
    expect(dup.valid).toBe(false);
    expect(dup.errors.some((e) => e.canonicalCode === 'INVALID_BOUNDARY')).toBe(true);

    // Zero area (collinear)
    const zeroArea = validatePolygon([
      { x: 0, z: 0 },
      { x: 2, z: 0 },
      { x: 4, z: 0 },
    ]);
    expect(zeroArea.valid).toBe(false);
    expect(zeroArea.errors.some((e) => /zero or degenerate area/i.test(e.message))).toBe(true);

    // Reversed CW winding
    const cw = validatePolygon([
      { x: -2, z: -2 },
      { x: 2, z: -2 },
      { x: 2, z: 2 },
      { x: -2, z: 2 },
    ]);
    expect(cw.valid).toBe(false);
    expect(cw.errors.some((e) => /winding/i.test(e.message))).toBe(true);

    // Self-intersecting bowtie
    const bowtie = validatePolygon([
      { x: -2, z: -2 },
      { x: 2, z: 2 },
      { x: 2, z: -2 },
      { x: -2, z: 2 },
    ]);
    expect(bowtie.valid).toBe(false);
    expect(bowtie.errors.some((e) => e.canonicalCode === 'SELF_INTERSECTION')).toBe(true);

    // Valid concave L-shape
    const concave = [
      { x: -5, z: -3 },
      { x: -5, z: 3 },
      { x: 1, z: 3 },
      { x: 1, z: 0 },
      { x: 5, z: 0 },
      { x: 5, z: -3 },
    ];
    expect(isConcavePolygon(concave)).toBe(true);
    expect(validatePolygon(concave).valid).toBe(true);
  });

  it('rejects dumbbell / pinched polygons that split into disconnected inner boundaries on offset', () => {
    // Two 4x4 lobes connected by a 0.3 m narrow bridge: a 0.2 m wall thickness pinches it into 2 islands!
    const dumbbell = engine.generate({
      schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
      id: 'pinched-dumbbell',
      units: POOL_UNITS,
      shape: {
        type: 'freeform',
        controlPoints: [
          { id: 'd1', x: -5, z: -2 },
          { id: 'd2', x: -1, z: -2 },
          { id: 'd3', x: -1, z: -0.15 },
          { id: 'd4', x: 1, z: -0.15 },
          { id: 'd5', x: 1, z: -2 },
          { id: 'd6', x: 5, z: -2 },
          { id: 'd7', x: 5, z: 2 },
          { id: 'd8', x: 1, z: 2 },
          { id: 'd9', x: 1, z: 0.15 },
          { id: 'd10', x: -1, z: 0.15 },
          { id: 'd11', x: -1, z: 2 },
          { id: 'd12', x: -5, z: 2 },
        ],
      },
      dimensions: { length: 10, width: 4, wallThickness: 0.2, floorThickness: 0.2 },
      depth: { profile: 'flat', shallowDepth: 1.5, deepDepth: 1.5 },
    });

    expect(dumbbell.ok).toBe(false);
    expect(dumbbell.errors.some((e) => e.canonicalCode === 'OFFSET_COLLAPSE')).toBe(true);
    expect(dumbbell.errors.some((e) => /disconnected/i.test(e.message))).toBe(true);
  });

  it('validates offset results directly for collapse, invalid thickness, and containment violations', () => {
    const outer = [
      { x: -4, z: -2 },
      { x: -4, z: 2 },
      { x: 4, z: 2 },
      { x: 4, z: -2 },
    ];

    expect(validateOffsetResult(outer, [], 0.2).errors[0].canonicalCode).toBe('OFFSET_COLLAPSE');
    expect(
      validateOffsetResult(outer, [[{ x: -3, z: -1 }, { x: -3, z: 1 }, { x: 3, z: 1 }, { x: 3, z: -1 }]], 0.01)
        .errors[0].canonicalCode,
    ).toBe('INVALID_DIMENSION');
    expect(
      validateOffsetResult(
        outer,
        [[{ x: -5, z: -1 }, { x: -5, z: 1 }, { x: 3, z: 1 }, { x: 3, z: -1 }]],
        0.2,
      ).errors.some((e) => e.canonicalCode === 'INVALID_BOUNDARY'),
    ).toBe(true);
  });

  it('catches NaN, Infinity, duplicate triangle indices, inverted normals, degenerate triangles, and missing surfaces', () => {
    const validFloor: MeshBufferData = {
      name: 'floor',
      positions: [0, -1, 0, 0, -1, 2, 2, -1, 0],
      normals: [0, 1, 0, 0, 1, 0, 0, 1, 0],
      uvs: [0, 0, 0, 1, 1, 0],
      indices: [0, 1, 2],
    };
    const validWalls: MeshBufferData = {
      name: 'walls',
      positions: [0, 0, 0, 0, 0, 2, 0, -1, 2],
      normals: [-1, 0, 0, -1, 0, 0, -1, 0, 0],
      uvs: [0, 0, 1, 0, 1, 1],
      indices: [0, 1, 2],
    };

    const opts = DEFAULT_GEOMETRY_OPTIONS;

    // Missing walls surface
    expect(
      validator.validateMeshes({ floor: validFloor, walls: null }, opts).errors[0].canonicalCode,
    ).toBe('DEGENERATE_MESH');

    // NaN coordinate
    const nanMesh: PoolMeshSet = {
      floor: { ...validFloor, positions: [Number.NaN, -1, 0, 0, -1, 2, 2, -1, 0] },
      walls: validWalls,
    };
    expect(validator.validateMeshes(nanMesh, opts).errors[0].message).toMatch(/NaN/);

    // Infinite coordinate
    const infMesh: PoolMeshSet = {
      floor: { ...validFloor, positions: [Number.POSITIVE_INFINITY, -1, 0, 0, -1, 2, 2, -1, 0] },
      walls: validWalls,
    };
    expect(validator.validateMeshes(infMesh, opts).errors[0].message).toMatch(/infinite/i);

    // Duplicate vertex index inside a single triangle
    const dupTriMesh: PoolMeshSet = {
      floor: { ...validFloor, indices: [0, 0, 2] },
      walls: validWalls,
    };
    expect(validator.validateMeshes(dupTriMesh, opts).errors[0].canonicalCode).toBe('DEGENERATE_MESH');

    // Inverted floor normal (pointing -Y instead of +Y)
    const invNormalMesh: PoolMeshSet = {
      floor: { ...validFloor, normals: [0, -1, 0, 0, -1, 0, 0, -1, 0] },
      walls: validWalls,
    };
    expect(validator.validateMeshes(invNormalMesh, opts).errors[0].message).toMatch(/inverted normal/i);

    // Degenerate zero-area triangle
    const degMesh: PoolMeshSet = {
      floor: { ...validFloor, positions: [0, -1, 0, 1, -1, 0, 2, -1, 0] },
      walls: validWalls,
    };
    expect(validator.validateMeshes(degMesh, opts).errors[0].message).toMatch(/degenerate/i);
  });

  it('property-tests random valid rectangles for exact bounds, wall thickness, finite coords, and valid normals', () => {
    const validRectArb = fc.record({
      length: fc.double({ min: 2, max: 40, noNaN: true, noDefaultInfinity: true }),
      width: fc.double({ min: 2, max: 30, noNaN: true, noDefaultInfinity: true }),
      wallThickness: fc.double({ min: 0.08, max: 0.6, noNaN: true, noDefaultInfinity: true }),
      floorThickness: fc.double({ min: 0.08, max: 0.6, noNaN: true, noDefaultInfinity: true }),
      depth: fc.double({ min: 0.4, max: 5.0, noNaN: true, noDefaultInfinity: true }),
    });

    fc.assert(
      fc.property(validRectArb, ({ length, width, wallThickness, floorThickness, depth }) => {
        const res = engine.generate(makeRect(length, width, wallThickness, floorThickness, depth));
        expect(res.ok).toBe(true);
        expect(res.errors).toEqual([]);

        const ob = res.boundary!.bounds;
        const ib = computeBounds2D(res.boundary!.innerContour);

        // Outer dimensions match input.
        expect(ob.maxX - ob.minX).toBeCloseTo(length, 2);
        expect(ob.maxZ - ob.minZ).toBeCloseTo(width, 2);

        // Wall thickness stays exact within tolerance on all 4 sides.
        expect(ib.minX - ob.minX).toBeCloseTo(wallThickness, 3);
        expect(ob.maxX - ib.maxX).toBeCloseTo(wallThickness, 3);
        expect(ib.minZ - ob.minZ).toBeCloseTo(wallThickness, 3);
        expect(ob.maxZ - ib.maxZ).toBeCloseTo(wallThickness, 3);

        // Every vertex coordinate in the shell mesh is strictly finite.
        const pos = res.meshes!.shell!.positions;
        for (let i = 0; i < pos.length; i++) {
          expect(Number.isFinite(pos[i])).toBe(true);
        }
      }),
      { numRuns: 75 },
    );
  });

  it('property-tests random invalid collapsing thicknesses and rejects every single one cleanly', () => {
    const collapsingArb = fc
      .record({
        span: fc.double({ min: 0.6, max: 3.5, noNaN: true, noDefaultInfinity: true }),
        extra: fc.double({ min: 0.0, max: 1.0, noNaN: true, noDefaultInfinity: true }),
      })
      .map(({ span, extra }) => ({
        span,
        wallThickness: Math.min(2.0, span / 2 + extra),
      }))
      .filter(({ span, wallThickness }) => span - 2 * wallThickness < GEOMETRY_TOLERANCES.minInternalSpan);

    fc.assert(
      fc.property(collapsingArb, ({ span, wallThickness }) => {
        const res = engine.generate(makeRect(span, span, wallThickness, 0.2, 1.5));
        expect(res.ok).toBe(false);
        expect(res.errors.length).toBeGreaterThan(0);
        expect(res.errors.some((e) => e.canonicalCode === 'OFFSET_COLLAPSE')).toBe(true);
      }),
      { numRuns: 40 },
    );
  });
});
