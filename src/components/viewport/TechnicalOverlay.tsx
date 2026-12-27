'use client';

import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import { usePoolStudioStore } from '@/store';

/**
 * Renders technical CAD boundary outlines (outer & inner contours)
 * and a translucent slice indicator plane when Section View is enabled.
 */
export function TechnicalOverlay() {
  const boundary = usePoolStudioStore((s) => s.geometryResult.boundary);
  const metrics = usePoolStudioStore((s) => s.geometryResult.metrics);
  const deckY = usePoolStudioStore((s) => s.config.depth.deckElevation ?? 0);
  const showOutlines = usePoolStudioStore((s) => s.viewportOptions.showBoundaryOutlines);
  const sectionView = usePoolStudioStore((s) => s.sectionView);

  const outerLoop = useMemo<[number, number, number][]>(() => {
    if (!boundary || boundary.outerContour.length < 3) return [];
    const pts = boundary.outerContour.map(
      (p): [number, number, number] => [p.x, deckY + 0.02, p.z],
    );
    pts.push(pts[0]);
    return pts;
  }, [boundary, deckY]);

  const innerLoop = useMemo<[number, number, number][]>(() => {
    if (!boundary || boundary.innerContour.length < 3) return [];
    const pts = boundary.innerContour.map(
      (p): [number, number, number] => [p.x, deckY + 0.022, p.z],
    );
    pts.push(pts[0]);
    return pts;
  }, [boundary, deckY]);

  const sectionPlaneInfo = useMemo(() => {
    if (!sectionView.enabled || !metrics) return null;
    const bb = metrics.boundingBox;
    const spanX = bb.max.x - bb.min.x;
    const spanY = bb.max.y - bb.min.y;
    const spanZ = bb.max.z - bb.min.z;
    const cy = (bb.min.y + bb.max.y) / 2;

    if (sectionView.axis === 'x') {
      const posX = bb.min.x + sectionView.positionRatio * spanX;
      return {
        position: [posX, cy, (bb.min.z + bb.max.z) / 2] as [number, number, number],
        rotation: [0, Math.PI / 2, 0] as [number, number, number],
        size: [spanZ + 1.4, spanY + 1.0] as [number, number],
      };
    }

    const posZ = bb.min.z + sectionView.positionRatio * spanZ;
    return {
      position: [(bb.min.x + bb.max.x) / 2, cy, posZ] as [number, number, number],
      rotation: [0, 0, 0] as [number, number, number],
      size: [spanX + 1.4, spanY + 1.0] as [number, number],
    };
  }, [metrics, sectionView]);

  return (
    <group>
      {showOutlines && outerLoop.length >= 2 && (
        <Line points={outerLoop} color="#f8fafc" lineWidth={2.2} />
      )}
      {showOutlines && innerLoop.length >= 2 && (
        <Line points={innerLoop} color="#38bdf8" lineWidth={1.6} />
      )}

      {sectionPlaneInfo && (
        <mesh position={sectionPlaneInfo.position} rotation={sectionPlaneInfo.rotation}>
          <planeGeometry args={sectionPlaneInfo.size} />
          <meshBasicMaterial
            color="#f59e0b"
            transparent
            opacity={0.09}
            side={2}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}
