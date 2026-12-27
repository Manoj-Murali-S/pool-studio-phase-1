import { describe, expect, it } from 'vitest';
import { computeCameraPose, type CameraPresetId } from './cameraPresets';

describe('computeCameraPose', () => {
  const rectBounds = {
    min: { x: -4, y: -1.7, z: -2 },
    max: { x: 4, y: 0, z: 2 },
  };
  const largeBounds = {
    min: { x: -12.5, y: -2.5, z: -5 },
    max: { x: 12.5, y: 0, z: 5 },
  };

  it('computes valid finite poses and projections for all camera presets', () => {
    const presets: CameraPresetId[] = [
      'perspective',
      'orthographic',
      'top',
      'front',
      'side',
      'free',
    ];

    for (const preset of presets) {
      const pose = computeCameraPose(preset, rectBounds, 1000, 720);
      for (const n of [...pose.position, ...pose.target, ...pose.up]) {
        expect(Number.isFinite(n)).toBe(true);
      }
      expect(pose.orthoZoom).toBeGreaterThan(0);

      if (preset === 'top' || preset === 'front' || preset === 'side' || preset === 'orthographic') {
        expect(pose.projection).toBe('orthographic');
      } else {
        expect(pose.projection).toBe('perspective');
      }
    }
  });

  it('orients top, front, and side elevations along the expected cardinal axes', () => {
    const top = computeCameraPose('top', rectBounds);
    expect(top.position[1]).toBeGreaterThan(top.target[1]);
    expect(Math.abs(top.position[0] - top.target[0])).toBeCloseTo(0, 4);

    const front = computeCameraPose('front', rectBounds);
    expect(front.position[2]).toBeGreaterThan(front.target[2]);

    const side = computeCameraPose('side', rectBounds);
    expect(side.position[0]).toBeGreaterThan(side.target[0]);
  });

  it('zooms out smoothly for larger pools', () => {
    const small = computeCameraPose('top', rectBounds, 1000, 720);
    const large = computeCameraPose('top', largeBounds, 1000, 720);
    expect(large.orthoZoom).toBeLessThan(small.orthoZoom);
    expect(large.position[1]).toBeGreaterThan(small.position[1]);
  });
});
