import { describe, expect, it } from 'vitest';
import {
  POOL_CONFIG_SCHEMA_VERSION,
  POOL_UNITS,
  PoolGeometryEngine,
  computeBounds2D,
  computeFloorYAtPoint,
  computeOuterBottomY,
  depthToWorldY,
  resolveWaterlineElevation,
  validatePoolConfiguration,
  type MeshBufferData,
  type PoolConfiguration,
  type PoolDepth,
  type PoolSlopeDirection,
} from '../index';

function meshArea2DXZ(mesh: MeshBufferData): number {
  let total = 0;
  const p = mesh.positions;
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const i0 = mesh.indices[t] * 3;
    const i1 = mesh.indices[t + 1] * 3;
    const i2 = mesh.indices[t + 2] * 3;
    total +=
      0.5 *
      Math.abs(
        (p[i1] - p[i0]) * (p[i2 + 2] - p[i0 + 2]) -
          (p[i2] - p[i0]) * (p[i1 + 2] - p[i0 + 2]),
      );
  }
  return total;
}

function makePool(
  id: string,
  shape: PoolConfiguration['shape'],
  length: number,
  width: number,
  depth: PoolDepth,
  wallThickness = 0.2,
  floorThickness = 0.2,
): PoolConfiguration {
  return {
    schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
    id,
    units: POOL_UNITS,
    shape,
    dimensions: { length, width, wallThickness, floorThickness },
    depth,
  };
}

describe('Phase 4 — Depth profiles and structural geometry', () => {
  const engine = new PoolGeometryEngine();

  it('converts positive downward depths to world-space Y relative to waterline datum', () => {
    expect(depthToWorldY(1.5, 0)).toBeCloseTo(-1.5, 6);
    expect(depthToWorldY(1.5, -0.15)).toBeCloseTo(-1.65, 6);

    const cfg = makePool(
      'datum-test',
      { type: 'rectangle' },
      8,
      4,
      {
        profile: 'flat',
        shallowDepth: 1.5,
        deepDepth: 1.5,
        deckElevation: 0.2,
        waterlineElevation: 0.05,
      },
      0.2,
      0.25,
    );
    const res = engine.generate(cfg);
    expect(res.ok).toBe(true);
    expect(resolveWaterlineElevation(cfg.depth)).toBeCloseTo(0.05, 6);

    // Floor Y = 0.05 - 1.5 = -1.45; outer bottom Y = -1.45 - 0.25 = -1.70; top Y = 0.2
    expect(res.metrics!.boundingBox.max.y).toBeCloseTo(0.2, 4);
    expect(res.metrics!.boundingBox.min.y).toBeCloseTo(-1.7, 4);
    expect(res.meshes!.floor!.positions[1]).toBeCloseTo(-1.45, 4);
    expect(res.metrics!.waterVolume).toBeCloseTo(27.36 * 1.5, 2);
  });

  it('generates constant flat depth pools across all 6 shapes', () => {
    const flat: PoolDepth = { profile: 'flat', shallowDepth: 1.4, deepDepth: 1.4 };
    const shapes: PoolConfiguration[] = [
      makePool('f-rect', { type: 'rectangle' }, 8, 4, flat),
      makePool('f-sq', { type: 'square' }, 5, 5, flat),
      makePool('f-circ', { type: 'circle', radius: 3 }, 6, 6, flat),
      makePool('f-oval', { type: 'oval', majorRadius: 4, minorRadius: 2.5 }, 8, 5, flat),
      makePool(
        'f-l',
        { type: 'l-shape', legLength: 4, legWidth: 2.5, corner: 'front-right' },
        10,
        6,
        flat,
      ),
      makePool(
        'f-free',
        {
          type: 'freeform',
          controlPoints: [
            { id: 'a', x: -4, z: -2 },
            { id: 'b', x: -3, z: 2.5 },
            { id: 'c', x: 0, z: 1.0 },
            { id: 'd', x: 4, z: 2.5 },
            { id: 'e', x: 4, z: -2 },
          ],
        },
        8,
        4.5,
        flat,
      ),
    ];

    for (const cfg of shapes) {
      const res = engine.generate(cfg);
      expect(res.ok, `${cfg.id}: ${res.errors.map((e) => e.message).join('; ')}`).toBe(true);
      expect(meshArea2DXZ(res.meshes!.floor!)).toBeCloseTo(res.boundary!.innerArea, 3);
      expect(res.metrics!.waterVolume).toBeCloseTo(res.boundary!.innerArea * 1.4, 2);
    }
  });

  it('generates exact linear-slope floor and walls with analytic normal and volume', () => {
    const cfg = makePool(
      'linear-slope-8x4',
      { type: 'rectangle' },
      8.0,
      4.0,
      {
        profile: 'linear-slope',
        shallowDepth: 1.0,
        deepDepth: 2.0,
        slopeDirection: '+x',
      },
      0.2,
      0.25,
    );
    const res = engine.generate(cfg);
    expect(res.ok).toBe(true);

    const floor = res.meshes!.floor!;
    // Expected analytic normal for rise=-1.0 over run=7.6 along +X: normalize(1.0, 7.6, 0)
    const invLen = 1 / Math.hypot(1.0, 7.6);
    expect(floor.normals![0]).toBeCloseTo(1.0 * invLen, 3);
    expect(floor.normals![1]).toBeCloseTo(7.6 * invLen, 3);
    expect(floor.normals![2]).toBeCloseTo(0, 4);

    // Exact water volume = 27.36 * (1.0 + 2.0) / 2 = 41.04 m³
    expect(res.metrics!.waterVolume).toBeCloseTo(27.36 * 1.5, 2);
    expect(res.metrics!.boundingBox.min.y).toBeCloseTo(-2.25, 4);
  });

  it('generates shallow-to-deep 3-zone floor (flat shallow, ramp, flat deep) with exact volume', () => {
    const cfg = makePool(
      's2d-8x4',
      { type: 'rectangle' },
      8.0,
      4.0,
      {
        profile: 'shallow-to-deep',
        shallowDepth: 1.0,
        deepDepth: 2.0,
        slopeDirection: '+x',
        slopeStartRatio: 0.25,
        slopeEndRatio: 0.75,
      },
      0.2,
      0.2,
    );
    const res = engine.generate(cfg);
    expect(res.ok).toBe(true);

    // 3 strictly planar bands -> 3 quads -> 6 floor triangles
    const floor = res.meshes!.floor!;
    expect(floor.indices.length / 3).toBe(6);
    expect(meshArea2DXZ(floor)).toBeCloseTo(27.36, 3);

    // Exact 3-zone volume:
    // 25% shallow (1.0 m) + 50% linear ramp (avg 1.5 m) + 25% deep (2.0 m) -> avg depth = 1.5 m
    expect(res.metrics!.waterVolume).toBeCloseTo(27.36 * 1.5, 2);

    // Verify asymmetric transition: 50% shallow (1.0 m) + 25% ramp (1.5 m) + 25% deep (2.0 m) -> avg = 1.375 m
    const asym = engine.generate(
      makePool('s2d-asym', { type: 'rectangle' }, 8, 4, {
        profile: 'shallow-to-deep',
        shallowDepth: 1.0,
        deepDepth: 2.0,
        slopeStartRatio: 0.5,
        slopeEndRatio: 0.75,
      }),
    );
    expect(asym.ok).toBe(true);
    expect(asym.metrics!.waterVolume).toBeCloseTo(27.36 * 1.375, 2);
  });

  it('supports all 4 cardinal slope directions (+x, -x, +z, -z)', () => {
    const directions: PoolSlopeDirection[] = ['+x', '-x', '+z', '-z'];

    for (const dir of directions) {
      const cfg = makePool('dir-' + dir, { type: 'rectangle' }, 8, 4, {
        profile: 'linear-slope',
        shallowDepth: 1.0,
        deepDepth: 2.2,
        slopeDirection: dir,
      });
      const res = engine.generate(cfg);
      expect(res.ok, `${dir} should succeed`).toBe(true);

      const innerBounds = computeBounds2D(res.boundary!.innerContour);
      const shallowPt =
        dir === '+x'
          ? { x: innerBounds.minX, z: 0 }
          : dir === '-x'
            ? { x: innerBounds.maxX, z: 0 }
            : dir === '+z'
              ? { x: 0, z: innerBounds.minZ }
              : { x: 0, z: innerBounds.maxZ };
      const deepPt =
        dir === '+x'
          ? { x: innerBounds.maxX, z: 0 }
          : dir === '-x'
            ? { x: innerBounds.minX, z: 0 }
            : dir === '+z'
              ? { x: 0, z: innerBounds.maxZ }
              : { x: 0, z: innerBounds.minZ };

      expect(computeFloorYAtPoint(shallowPt, innerBounds, cfg.depth)).toBeCloseTo(-1.0, 4);
      expect(computeFloorYAtPoint(deepPt, innerBounds, cfg.depth)).toBeCloseTo(-2.2, 4);
      expect(res.metrics!.waterVolume).toBeCloseTo(27.36 * 1.6, 2);
    }
  });

  it('varies floor and wall thicknesses accurately', () => {
    const combos = [
      { wall: 0.15, floor: 0.15 },
      { wall: 0.3, floor: 0.35 },
      { wall: 0.45, floor: 0.5 },
    ];

    for (const { wall, floor } of combos) {
      const depth: PoolDepth = {
        profile: 'shallow-to-deep',
        shallowDepth: 1.1,
        deepDepth: 1.9,
        slopeStartRatio: 0.2,
        slopeEndRatio: 0.8,
      };
      const res = engine.generate(
        makePool(`thick-${wall}-${floor}`, { type: 'rectangle' }, 8, 4, depth, wall, floor),
      );
      expect(res.ok).toBe(true);
      const expectedOuterBottom = computeOuterBottomY(depth, floor);
      expect(res.metrics!.boundingBox.min.y).toBeCloseTo(expectedOuterBottom, 4);
      expect(res.boundary!.innerArea).toBeCloseTo(
        (8 - 2 * wall) * (4 - 2 * wall),
        2,
      );
    }
  });

  it('generates structurally consistent shells for irregular concave and L-shaped sloped pools', () => {
    const s2d: PoolDepth = {
      profile: 'shallow-to-deep',
      shallowDepth: 1.0,
      deepDepth: 2.2,
      slopeDirection: '+x',
      slopeStartRatio: 0.25,
      slopeEndRatio: 0.75,
    };

    const shapes: PoolConfiguration[] = [
      makePool('s2d-circ', { type: 'circle', radius: 3.5 }, 7, 7, s2d),
      makePool('s2d-oval', { type: 'oval', majorRadius: 4.5, minorRadius: 2.5 }, 9, 5, s2d),
      makePool(
        's2d-l',
        { type: 'l-shape', legLength: 4, legWidth: 3, corner: 'front-right' },
        10,
        6,
        s2d,
      ),
      makePool(
        's2d-free',
        {
          type: 'freeform',
          controlPoints: [
            { id: 'p1', x: -4.5, z: -2.5 },
            { id: 'p2', x: -3.5, z: 2.5 },
            { id: 'p3', x: -0.5, z: 1.1 },
            { id: 'p4', x: 3.5, z: 2.8 },
            { id: 'p5', x: 4.8, z: -0.8 },
            { id: 'p6', x: 2.2, z: -2.8 },
            { id: 'p7', x: -1.5, z: -1.9 },
          ],
        },
        9.3,
        5.6,
        s2d,
      ),
      makePool('hopper-rect', { type: 'rectangle' }, 10, 5, {
        profile: 'hopper',
        shallowDepth: 1.0,
        deepDepth: 2.4,
        slopeStartRatio: 0.2,
        slopeEndRatio: 0.8,
      }),
    ];

    for (const cfg of shapes) {
      const res = engine.generate(cfg);
      expect(res.ok, `${cfg.id}: ${res.errors.map((e) => e.message).join('; ')}`).toBe(true);
      expect(meshArea2DXZ(res.meshes!.floor!)).toBeCloseTo(res.boundary!.innerArea, 1);
    }
  });

  it('rejects waterlineElevation above deckElevation and invalid depth/thickness combinations', () => {
    const badWaterline = validatePoolConfiguration(
      makePool('bad-wl', { type: 'rectangle' }, 8, 4, {
        profile: 'flat',
        shallowDepth: 1.5,
        deepDepth: 1.5,
        deckElevation: 0,
        waterlineElevation: 0.25,
      }),
    );
    expect(badWaterline.valid).toBe(false);
    expect(badWaterline.errors.some((e) => e.path === 'depth.waterlineElevation')).toBe(true);

    const tooNarrowInternal = engine.generate(
      makePool('tiny-inner', { type: 'rectangle' }, 1.0, 1.0, {
        profile: 'flat',
        shallowDepth: 1.0,
        deepDepth: 1.0,
      }, 0.45, 0.2),
    );
    expect(tooNarrowInternal.ok).toBe(false);
    expect(tooNarrowInternal.errors.some((e) => e.code === 'OFFSET_COLLAPSE')).toBe(true);
  });
});
