import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  POOL_CONFIG_SCHEMA_VERSION,
  POOL_UNITS,
  PoolGeometryEngine,
  computeBounds2D,
  pointInPolygonXZ,
  signedArea3DCCW,
  type MeshBufferData,
  type PoolConfiguration,
} from '../index';
import { meshBufferToBufferGeometry, poolMeshSetToGroup } from '@/lib/geometryAdapter';

function computeMeshSurfaceArea(mesh: MeshBufferData): number {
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

function makeFlatPool(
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
    depth: {
      profile: 'flat',
      shallowDepth: depth,
      deepDepth: depth,
      deckElevation: 0,
    },
  };
}

describe('PoolGeometryEngine — Phase 2 structural mesh generation', () => {
  const engine = new PoolGeometryEngine();

  it('generates an exact 8 m x 4 m rectangular pool with 200 mm walls and floor', () => {
    const config = makeFlatPool('rect-8x4', { type: 'rectangle' }, 8.0, 4.0, 0.2, 0.2, 1.5);
    const result = engine.generate(config);

    expect(result.ok).toBe(true);
    expect(result.stage).toBe('output-validated');
    expect(result.errors).toEqual([]);
    expect(result.boundary).not.toBeNull();
    expect(result.meshes).not.toBeNull();
    expect(result.metrics).not.toBeNull();

    const boundary = result.boundary!;
    const meshes = result.meshes!;
    const metrics = result.metrics!;

    // Outer boundary: 8 x 4 = 32 m²
    expect(boundary.outerContour).toHaveLength(4);
    expect(boundary.outerArea).toBeCloseTo(32.0, 4);
    expect(boundary.outerPerimeter).toBeCloseTo(24.0, 4);
    expect(boundary.bounds.minX).toBeCloseTo(-4.0, 4);
    expect(boundary.bounds.maxX).toBeCloseTo(4.0, 4);
    expect(boundary.bounds.minZ).toBeCloseTo(-2.0, 4);
    expect(boundary.bounds.maxZ).toBeCloseTo(2.0, 4);
    expect(signedArea3DCCW(boundary.outerContour)).toBeGreaterThan(0);

    // Inner boundary: 7.6 x 3.6 = 27.36 m² (true polygon offset, NOT centre scaling!)
    const innerBounds = computeBounds2D(boundary.innerContour);
    expect(boundary.innerContour).toHaveLength(4);
    expect(innerBounds.minX).toBeCloseTo(-3.8, 3);
    expect(innerBounds.maxX).toBeCloseTo(3.8, 3);
    expect(innerBounds.minZ).toBeCloseTo(-1.8, 3);
    expect(innerBounds.maxZ).toBeCloseTo(1.8, 3);
    expect(boundary.innerArea).toBeCloseTo(27.36, 3);
    expect(boundary.innerPerimeter).toBeCloseTo(22.4, 3);
    expect(signedArea3DCCW(boundary.innerContour)).toBeGreaterThan(0);

    // Internal floor: exact inner area, Y = -1.5, normals = +Y, no vertex outside inner contour
    const floor = meshes.floor!;
    expect(computeMeshSurfaceArea(floor)).toBeCloseTo(27.36, 3);
    for (let i = 0; i < floor.positions.length; i += 3) {
      const pt = { x: floor.positions[i], z: floor.positions[i + 2] };
      expect(floor.positions[i + 1]).toBeCloseTo(-1.5, 4);
      expect(pointInPolygonXZ(pt, boundary.innerContour, 1e-4)).toBe(true);
      expect(floor.normals![i]).toBeCloseTo(0, 4);
      expect(floor.normals![i + 1]).toBeCloseTo(1, 4);
      expect(floor.normals![i + 2]).toBeCloseTo(0, 4);
    }

    // External floor underside: exact outer area, Y = -1.7, normals = -Y
    const underside = meshes.floorUnderside!;
    expect(computeMeshSurfaceArea(underside)).toBeCloseTo(32.0, 3);
    for (let i = 0; i < underside.positions.length; i += 3) {
      expect(underside.positions[i + 1]).toBeCloseTo(-1.7, 4);
      expect(underside.normals![i]).toBeCloseTo(0, 4);
      expect(underside.normals![i + 1]).toBeCloseTo(-1, 4);
      expect(underside.normals![i + 2]).toBeCloseTo(0, 4);
    }

    // Walls: 4 outer faces + 4 inner faces = 8 quads = 16 triangles
    const walls = meshes.walls!;
    expect(walls.indices.length / 3).toBe(16);
    for (let i = 0; i < walls.normals!.length; i += 3) {
      expect(walls.normals![i + 1]).toBeCloseTo(0, 4); // strictly vertical walls
    }
    const expectedOuterWallArea = 24.0 * 1.7;
    const expectedInnerWallArea = 22.4 * 1.5;
    expect(computeMeshSurfaceArea(walls)).toBeCloseTo(
      expectedOuterWallArea + expectedInnerWallArea,
      2,
    );

    // Wall top coping cap: annular area 32.0 - 27.36 = 4.64 m², Y = 0, normals = +Y
    const coping = meshes.coping!;
    expect(computeMeshSurfaceArea(coping)).toBeCloseTo(4.64, 3);
    for (let i = 0; i < coping.positions.length; i += 3) {
      expect(coping.positions[i + 1]).toBeCloseTo(0, 4);
      expect(coping.normals![i + 1]).toBeCloseTo(1, 4);
    }

    // Bounding box of full structural shell
    expect(metrics.boundingBox.min.x).toBeCloseTo(-4.0, 4);
    expect(metrics.boundingBox.max.x).toBeCloseTo(4.0, 4);
    expect(metrics.boundingBox.min.y).toBeCloseTo(-1.7, 4);
    expect(metrics.boundingBox.max.y).toBeCloseTo(0.0, 4);
    expect(metrics.boundingBox.min.z).toBeCloseTo(-2.0, 4);
    expect(metrics.boundingBox.max.z).toBeCloseTo(2.0, 4);
    expect(metrics.waterVolume).toBeCloseTo(27.36 * 1.5, 2);
  });

  it('generates an exact 5 m x 5 m square pool with 200 mm walls and floor', () => {
    const config = makeFlatPool('sq-5x5', { type: 'square' }, 5.0, 5.0, 0.2, 0.2, 1.4);
    const result = engine.generate(config);

    expect(result.ok).toBe(true);
    expect(result.boundary!.outerArea).toBeCloseTo(25.0, 4);
    expect(result.boundary!.innerArea).toBeCloseTo(21.16, 3); // 4.6 x 4.6
    expect(result.metrics!.boundingBox.min.x).toBeCloseTo(-2.5, 4);
    expect(result.metrics!.boundingBox.max.x).toBeCloseTo(2.5, 4);
    expect(result.metrics!.boundingBox.min.y).toBeCloseTo(-1.6, 4);
    expect(result.metrics!.boundingBox.max.y).toBeCloseTo(0.0, 4);
    expect(result.meshes!.walls!.indices.length / 3).toBe(16);
  });

  it('uses true polygon offsetting rather than centre scaling for non-square rectangles', () => {
    // Under centre scaling of an 8x4 rect to width 3.6 (factor 0.9), length would be 7.2 (0.4 m side wall).
    // Under true polygon offsetting with wallThickness = 0.2 m, BOTH X and Z inset by exactly 0.2 m (7.6 x 3.6).
    const config = makeFlatPool('offset-check', { type: 'rectangle', cornerRadius: 0.4 }, 8.0, 4.0, 0.2, 0.2, 1.5);
    const result = engine.generate(config);
    expect(result.ok).toBe(true);

    const innerBounds = computeBounds2D(result.boundary!.innerContour);
    const innerLength = innerBounds.maxX - innerBounds.minX;
    const innerWidth = innerBounds.maxZ - innerBounds.minZ;
    expect(innerLength).toBeCloseTo(7.6, 2);
    expect(innerWidth).toBeCloseTo(3.6, 2);
  });

  it('generates valid geometry for circle, oval, concave L-shape, and freeform pools', () => {
    const circle = engine.generate(makeFlatPool('circle', { type: 'circle' }, 6, 6));
    expect(circle.ok).toBe(true);
    expect(circle.boundary!.outerArea).toBeCloseTo(Math.PI * 9, 0);
    expect(circle.boundary!.innerArea).toBeCloseTo(Math.PI * 2.8 * 2.8, 0);

    const oval = engine.generate(makeFlatPool('oval', { type: 'oval' }, 8, 4));
    expect(oval.ok).toBe(true);
    expect(oval.boundary!.outerArea).toBeCloseTo(Math.PI * 4 * 2, 0);
    expect(oval.boundary!.innerArea).toBeCloseTo(Math.PI * 3.8 * 1.8, 0);

    const lShape = engine.generate(
      makeFlatPool(
        'l-shape',
        { type: 'l-shape', legLength: 4, legWidth: 3, corner: 'front-right' },
        10,
        6,
        0.2,
        0.2,
        1.5,
      ),
    );
    expect(lShape.ok).toBe(true);
    expect(lShape.boundary!.outerArea).toBeCloseTo(48.0, 3);
    expect(lShape.boundary!.innerArea).toBeCloseTo(41.76, 2);

    const freeform = engine.generate(
      makeFlatPool(
        'freeform',
        {
          type: 'freeform',
          controlPoints: [
            { x: -4, z: -2 },
            { x: -3, z: 2.5 },
            { x: 0, z: 1.0 }, // concave dent
            { x: 3.5, z: 2.5 },
            { x: 4, z: -1.5 },
            { x: 0.5, z: -3 },
          ],
        },
        8,
        5.5,
        0.2,
        0.2,
        1.5,
      ),
    );
    expect(freeform.ok).toBe(true);
    expect(freeform.boundary!.innerArea).toBeLessThan(freeform.boundary!.outerArea);
    expect(freeform.meshes!.floor!.indices.length).toBeGreaterThan(0);
  });

  it('rejects excessive wall thickness that collapses the inner contour', () => {
    const collapsed = engine.generate(
      makeFlatPool('collapsed', { type: 'rectangle' }, 2.0, 2.0, 1.0, 0.2, 1.2),
    );
    expect(collapsed.ok).toBe(false);
    expect(collapsed.stage).toBe('failed');
    expect(collapsed.errors.some((e) => e.code === 'OFFSET_COLLAPSE')).toBe(true);
  });

  it('rejects self-intersecting freeform polygons', () => {
    const bowtie = engine.generate(
      makeFlatPool(
        'bowtie',
        {
          type: 'freeform',
          controlPoints: [
            { x: -3, z: -2 },
            { x: 3, z: 2 },
            { x: 3, z: -2 },
            { x: -3, z: 2 },
          ],
        },
        6,
        4,
      ),
    );
    expect(bowtie.ok).toBe(false);
    expect(bowtie.errors.some((e) => e.code === 'SELF_INTERSECTING_BOUNDARY')).toBe(true);
  });

  it('converts PoolMeshSet to Three.js BufferGeometry and Group cleanly', () => {
    const result = engine.generate(
      makeFlatPool('three-adapter', { type: 'rectangle' }, 8, 4, 0.2, 0.2, 1.5),
    );
    expect(result.ok).toBe(true);

    const floorGeo = meshBufferToBufferGeometry(result.meshes!.floor!);
    expect(floorGeo.getAttribute('position').count).toBeGreaterThan(0);
    expect(floorGeo.getAttribute('normal').count).toBeGreaterThan(0);
    expect(floorGeo.index!.count).toBe(result.meshes!.floor!.indices.length);
    expect(floorGeo.boundingBox!.max.x).toBeCloseTo(3.8, 3);
    expect(floorGeo.boundingBox!.min.y).toBeCloseTo(-1.5, 3);
    floorGeo.dispose();

    const group = poolMeshSetToGroup(result.meshes!);
    expect(group.children.length).toBe(4); // floor, floorUnderside, walls, coping
    for (const child of group.children) {
      if ('geometry' in child && child.geometry) {
        (child.geometry as { dispose: () => void }).dispose();
      }
    }
  });

  it('maintains geometric invariants for random rectangular pools (property test)', () => {
    const rectArb = fc.record({
      length: fc.double({ min: 2, max: 30, noNaN: true, noDefaultInfinity: true }),
      width: fc.double({ min: 2, max: 20, noNaN: true, noDefaultInfinity: true }),
      wallThickness: fc.double({ min: 0.1, max: 0.6, noNaN: true, noDefaultInfinity: true }),
      floorThickness: fc.double({ min: 0.1, max: 0.6, noNaN: true, noDefaultInfinity: true }),
      depth: fc.double({ min: 0.5, max: 4.0, noNaN: true, noDefaultInfinity: true }),
    });

    fc.assert(
      fc.property(rectArb, ({ length, width, wallThickness, floorThickness, depth }) => {
        const res = engine.generate(
          makeFlatPool('prop', { type: 'rectangle' }, length, width, wallThickness, floorThickness, depth),
        );
        expect(res.ok).toBe(true);
        const expectedInnerArea = (length - 2 * wallThickness) * (width - 2 * wallThickness);
        expect(res.boundary!.innerArea).toBeCloseTo(expectedInnerArea, 1);
        expect(res.boundary!.outerArea).toBeGreaterThan(res.boundary!.innerArea);
        expect(res.metrics!.boundingBox.min.y).toBeCloseTo(-(depth + floorThickness), 3);
      }),
      { numRuns: 50 },
    );
  });
});
