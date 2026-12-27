import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  PoolGeometryEngine,
  type PoolConfiguration,
  type PoolDepth,
} from '../index';
import { meshBufferToBufferGeometry, poolMeshSetToGroup } from '@/lib/geometryAdapter';
import { createShapePreset, usePoolStudioStore } from '@/store';

function disposeGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) m.dispose();
    }
  });
}

describe('Phase 8 — End-to-end integration (Config → Engine → BufferGeometry → Three.js)', () => {
  it('converts all 6 shapes with both flat and shallow-to-deep profiles cleanly into Three.js Groups', () => {
    const engine = new PoolGeometryEngine();
    const shapes = ['rectangle', 'square', 'circle', 'oval', 'l-shape', 'freeform'] as const;
    const profiles: PoolDepth[] = [
      { profile: 'flat', shallowDepth: 1.5, deepDepth: 1.5, deckElevation: 0 },
      {
        profile: 'shallow-to-deep',
        shallowDepth: 1.0,
        deepDepth: 2.2,
        slopeDirection: '+x',
        slopeStartRatio: 0.25,
        slopeEndRatio: 0.75,
        deckElevation: 0,
      },
    ];

    for (const shapeId of shapes) {
      for (const depth of profiles) {
        const base = createShapePreset(shapeId);
        const cfg: PoolConfiguration = { ...base, depth };
        const res = engine.generate(cfg);
        expect(res.ok, `${shapeId}/${depth.profile} failed`).toBe(true);

        const group = poolMeshSetToGroup(res.meshes!);
        expect(group.children.length).toBe(4); // floor, floorUnderside, walls, coping

        const box = new THREE.Box3().setFromObject(group);
        const expected = res.metrics!.boundingBox;
        expect(box.min.x).toBeCloseTo(expected.min.x, 3);
        expect(box.max.x).toBeCloseTo(expected.max.x, 3);
        expect(box.min.y).toBeCloseTo(expected.min.y, 3);
        expect(box.max.y).toBeCloseTo(expected.max.y, 3);
        expect(box.min.z).toBeCloseTo(expected.min.z, 3);
        expect(box.max.z).toBeCloseTo(expected.max.z, 3);

        // Ensure zero arbitrary mesh scaling.
        for (const child of group.children) {
          expect(child.scale.x).toBe(1);
          expect(child.scale.y).toBe(1);
          expect(child.scale.z).toBe(1);
        }

        disposeGroup(group);
      }
    }
  });

  it('reuses the cached PoolBoundary on depth-only and floor-thickness-only updates (selective regeneration)', () => {
    const engine = new PoolGeometryEngine();
    engine.clearCache();

    const base = createShapePreset('freeform');
    const r1 = engine.generate(base);
    expect(r1.ok).toBe(true);
    expect(engine.getCacheStats()).toEqual({ hits: 0, misses: 1 });

    // Depth-only edit -> cache HIT (skips outer contour + Clipper2 offsetting!)
    const depthChanged: PoolConfiguration = {
      ...base,
      depth: {
        profile: 'shallow-to-deep',
        shallowDepth: 0.9,
        deepDepth: 2.3,
        slopeDirection: '+z',
        slopeStartRatio: 0.2,
        slopeEndRatio: 0.8,
      },
    };
    const r2 = engine.generate(depthChanged);
    expect(r2.ok).toBe(true);
    expect(r2.boundary).toBe(r1.boundary); // exact cached object reference!
    expect(engine.getCacheStats()).toEqual({ hits: 1, misses: 1 });

    // Floor-thickness-only edit -> cache HIT
    const floorChanged: PoolConfiguration = {
      ...depthChanged,
      dimensions: { ...depthChanged.dimensions, floorThickness: 0.35 },
    };
    const r3 = engine.generate(floorChanged);
    expect(r3.ok).toBe(true);
    expect(r3.boundary).toBe(r1.boundary);
    expect(engine.getCacheStats()).toEqual({ hits: 2, misses: 1 });

    // Wall-thickness edit -> cache MISS (must re-run Clipper2!)
    const wallChanged: PoolConfiguration = {
      ...floorChanged,
      dimensions: { ...floorChanged.dimensions, wallThickness: 0.3 },
    };
    const r4 = engine.generate(wallChanged);
    expect(r4.ok).toBe(true);
    expect(r4.boundary).not.toBe(r1.boundary);
    expect(r4.boundary!.innerArea).toBeLessThan(r1.boundary!.innerArea);
    expect(engine.getCacheStats()).toEqual({ hits: 2, misses: 2 });

    // Unvalidated cache entry must still be validated if validateOutput: true is requested later
    engine.clearCache();
    const unvalidated = engine.generate(base, { validateOutput: false });
    expect(unvalidated.ok).toBe(true);
    const validatedLater = engine.generate(base, { validateOutput: true });
    expect(validatedLater.ok).toBe(true);
    expect(validatedLater.boundary).toBe(unvalidated.boundary);
  });

  it('propagates numeric and direct freeform edits from Zustand store into real BufferGeometry vertex buffers', () => {
    const store = usePoolStudioStore.getState();
    store.reset();
    store.selectShape('rectangle');
    store.updateDimensions({ length: 12, width: 5 }, true);

    const rectMeshes = usePoolStudioStore.getState().geometryResult.meshes!;
    const rectWalls = meshBufferToBufferGeometry(rectMeshes.walls!);
    expect(rectWalls.boundingBox!.max.x - rectWalls.boundingBox!.min.x).toBeCloseTo(12, 3);
    expect(rectWalls.boundingBox!.max.z - rectWalls.boundingBox!.min.z).toBeCloseTo(5, 3);
    rectWalls.dispose();

    // Freeform direct move updates real BufferGeometry vertex bounds
    usePoolStudioStore.getState().selectShape('freeform');
    const shape = usePoolStudioStore.getState().config.shape;
    if (shape.type !== 'freeform') throw new Error('Expected freeform');
    const firstId = shape.controlPoints[0].id!;
    const beforeGeo = meshBufferToBufferGeometry(
      usePoolStudioStore.getState().geometryResult.meshes!.coping!,
    );
    const beforeWidth = beforeGeo.boundingBox!.max.z - beforeGeo.boundingBox!.min.z;
    beforeGeo.dispose();

    expect(usePoolStudioStore.getState().commitControlPointMove(firstId, { x: -4.5, z: -3.5 })).toBe(true);
    const afterGeo = meshBufferToBufferGeometry(
      usePoolStudioStore.getState().geometryResult.meshes!.coping!,
    );
    const afterWidth = afterGeo.boundingBox!.max.z - afterGeo.boundingBox!.min.z;
    expect(afterWidth).toBeGreaterThan(beforeWidth);
    afterGeo.dispose();
  });
});
