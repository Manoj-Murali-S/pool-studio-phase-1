import type { BoundingBox3D } from '@/engine/pool-geometry';

export type CameraPresetId =
  | 'free'
  | 'perspective'
  | 'orthographic'
  | 'top'
  | 'front'
  | 'side';

export type CameraProjection = 'perspective' | 'orthographic';

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  up: [number, number, number];
  projection: CameraProjection;
  /** Suggested orthographic zoom (pixels per world metre for a ~720px viewport). */
  orthoZoom: number;
}

/**
 * Computes a deterministic framing pose for any pool bounding box so small
 * plunge pools and large lap pools both frame cleanly without clipping.
 */
export function computeCameraPose(
  preset: CameraPresetId,
  bounds: BoundingBox3D,
  viewportWidth = 1000,
  viewportHeight = 720,
): CameraPose {
  const cx = (bounds.min.x + bounds.max.x) / 2;
  const cy = (bounds.min.y + bounds.max.y) / 2;
  const cz = (bounds.min.z + bounds.max.z) / 2;

  const spanX = Math.max(bounds.max.x - bounds.min.x, 2);
  const spanY = Math.max(bounds.max.y - bounds.min.y, 1.5);
  const spanZ = Math.max(bounds.max.z - bounds.min.z, 2);
  const maxSpan = Math.max(spanX, spanZ);
  const dist = Math.max(maxSpan * 1.45, 7.5);

  const safeW = Math.max(viewportWidth, 320);
  const safeH = Math.max(viewportHeight, 240);
  const fitZoom = (wSpan: number, hSpan: number, margin = 1.45) =>
    Math.max(18, Math.min(safeW / (wSpan * margin), safeH / (hSpan * margin)));

  switch (preset) {
    case 'top':
      return {
        position: [cx, cy + dist * 1.6, cz + 0.001],
        target: [cx, cy, cz],
        up: [0, 0, -1],
        projection: 'orthographic',
        orthoZoom: fitZoom(spanX + 1.2, spanZ + 1.2, 1.45),
      };

    case 'front':
      return {
        position: [cx, cy + 0.15, cz + dist * 1.5],
        target: [cx, cy, cz],
        up: [0, 1, 0],
        projection: 'orthographic',
        orthoZoom: fitZoom(spanX + 1.5, spanY + 1.8, 1.55),
      };

    case 'side':
      return {
        position: [cx + dist * 1.5, cy + 0.15, cz],
        target: [cx, cy, cz],
        up: [0, 1, 0],
        projection: 'orthographic',
        orthoZoom: fitZoom(spanZ + 1.5, spanY + 1.8, 1.55),
      };

    case 'orthographic':
      return {
        position: [cx + dist * 0.9, cy + dist * 0.72, cz + dist * 0.95],
        target: [cx, cy, cz],
        up: [0, 1, 0],
        projection: 'orthographic',
        orthoZoom: fitZoom(maxSpan * 1.35, maxSpan * 0.95, 1.35),
      };

    case 'perspective':
    case 'free':
    default:
      return {
        position: [cx + dist * 0.85, cy + dist * 0.62, cz + dist * 0.92],
        target: [cx, cy, cz],
        up: [0, 1, 0],
        projection: 'perspective',
        orthoZoom: fitZoom(maxSpan * 1.35, maxSpan * 0.95, 1.35),
      };
  }
}
