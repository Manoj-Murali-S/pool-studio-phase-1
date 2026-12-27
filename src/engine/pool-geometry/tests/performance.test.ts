import { describe, expect, it } from 'vitest';
import { PoolGeometryEngine, type PoolConfiguration } from '../index';
import { createShapePreset } from '@/store';

function measureAvgMs(fn: () => void, runs: number): number {
  const t0 = performance.now();
  for (let i = 0; i < runs; i++) {
    fn();
  }
  return (performance.now() - t0) / runs;
}

describe('Phase 8 — Performance & memory sanity checks', () => {
  it('generates all 6 shapes well within interactive budget (< 25 ms/gen)', () => {
    const engine = new PoolGeometryEngine();
    const shapes = ['rectangle', 'square', 'circle', 'oval', 'l-shape', 'freeform'] as const;

    for (const s of shapes) {
      const cfg = createShapePreset(s);
      const avgMs = measureAvgMs(() => {
        engine.clearCache();
        const res = engine.generate(cfg);
        expect(res.ok).toBe(true);
      }, 10);
      expect(avgMs, `${s} avg ${avgMs.toFixed(2)} ms`).toBeLessThan(25);
    }
  });

  it('keeps rapid freeform vertex drag previews fast (< 15 ms/frame)', () => {
    const engine = new PoolGeometryEngine();
    const base = createShapePreset('freeform');
    if (base.shape.type !== 'freeform') throw new Error('Expected freeform');

    const t0 = performance.now();
    for (let i = 0; i < 30; i++) {
      const pts = base.shape.type === 'freeform' ? base.shape.controlPoints : [];
      const delta = ((i % 15) + 1) * 0.02;
      const moved = pts.map((p, idx) =>
        idx === 0 ? { ...p, x: p.x - delta } : p,
      );
      const candidate: PoolConfiguration = {
        ...base,
        shape: { ...base.shape, controlPoints: moved } as PoolConfiguration['shape'],
      };
      const res = engine.generate(candidate);
      expect(res.ok).toBe(true);
    }
    const avgMs = (performance.now() - t0) / 30;

    expect(avgMs, `freeform drag avg ${avgMs.toFixed(2)} ms`).toBeLessThan(15);
  });

  it('does not leak unbounded heap memory across 200 sequential regenerations', () => {
    const engine = new PoolGeometryEngine();
    const base = createShapePreset('l-shape');

    // Warm up
    for (let i = 0; i < 20; i++) {
      const length = 9 + (i % 4) * 0.2;
      const shape =
        base.shape.type === 'l-shape'
          ? { ...base.shape, legLength: length - 6 }
          : base.shape;
      engine.generate({ ...base, shape, dimensions: { ...base.dimensions, length } });
    }
    const heapBefore = process.memoryUsage().heapUsed;

    for (let i = 0; i < 200; i++) {
      const length = 9 + (i % 8) * 0.15;
      const shape =
        base.shape.type === 'l-shape'
          ? { ...base.shape, legLength: length - 6 }
          : base.shape;
      const res = engine.generate({
        ...base,
        shape,
        dimensions: { ...base.dimensions, length },
      });
      expect(res.ok).toBe(true);
    }

    const heapDeltaMb = (process.memoryUsage().heapUsed - heapBefore) / (1024 * 1024);
    expect(heapDeltaMb).toBeLessThan(40);
  });
});
