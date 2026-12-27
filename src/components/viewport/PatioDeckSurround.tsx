'use client';

import { useEffect, useMemo } from 'react';
import earcut from 'earcut';
import * as THREE from 'three';
import { createGroundDeckTexture } from '@/lib/textures';
import { usePoolStudioStore } from '@/store';

interface PatioDeckSurroundProps {
  clippingPlanes: THREE.Plane[];
}

/**
 * Renders a sunlit architectural patio deck surrounding the pool's exact
 * outerContour in Realistic mode (hidden when Section View or Technical mode is active).
 */
export function PatioDeckSurround({ clippingPlanes }: PatioDeckSurroundProps) {
  const boundary = usePoolStudioStore((s) => s.geometryResult.boundary);
  const deckY = usePoolStudioStore((s) => s.config.depth.deckElevation ?? 0);
  const renderMode = usePoolStudioStore((s) => s.renderMode);
  const showGround = usePoolStudioStore((s) => s.viewportOptions.showGround);
  const sectionEnabled = usePoolStudioStore((s) => s.sectionView.enabled);

  const deckTexture = useMemo(() => createGroundDeckTexture(), []);

  useEffect(() => {
    return () => {
      deckTexture.dispose();
    };
  }, [deckTexture]);

  const geometry = useMemo(() => {
    if (!boundary || boundary.outerContour.length < 3) return null;
    const outer = boundary.outerContour;
    const bb = boundary.bounds;
    const margin = 12;

    const minX = bb.minX - margin;
    const maxX = bb.maxX + margin;
    const minZ = bb.minZ - margin;
    const maxZ = bb.maxZ + margin;

    const apron = [
      { x: minX, z: minZ },
      { x: minX, z: maxZ },
      { x: maxX, z: maxZ },
      { x: maxX, z: minZ },
    ];

    const flat: number[] = [];
    const pts: Array<{ x: number; z: number }> = [];
    for (const p of apron) {
      flat.push(p.x, p.z);
      pts.push(p);
    }
    const holeIdx = apron.length;
    for (const p of outer) {
      flat.push(p.x, p.z);
      pts.push(p);
    }

    const tri = earcut(flat, [holeIdx], 2);
    if (tri.length === 0) return null;

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;

    for (let t = 0; t < tri.length; t += 3) {
      const p0 = pts[tri[t]];
      let p1 = pts[tri[t + 1]];
      let p2 = pts[tri[t + 2]];

      const ny = (p1.z - p0.z) * (p2.x - p0.x) - (p1.x - p0.x) * (p2.z - p0.z);
      if (ny < 0) {
        const tmp = p1;
        p1 = p2;
        p2 = tmp;
      }

      const base = positions.length / 3;
      positions.push(p0.x, 0, p0.z, p1.x, 0, p1.z, p2.x, 0, p2.z);
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      uvs.push(
        (p0.x - minX) / spanX,
        (p0.z - minZ) / spanZ,
        (p1.x - minX) / spanX,
        (p1.z - minZ) / spanZ,
        (p2.x - minX) / spanX,
        (p2.z - minZ) / spanZ,
      );
      indices.push(base, base + 1, base + 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }, [boundary]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  if (renderMode !== 'realistic' || !showGround || sectionEnabled || !geometry) {
    return null;
  }

  return (
    <mesh
      geometry={geometry}
      position={[0, deckY - 0.025, 0]}
      receiveShadow
    >
      <meshStandardMaterial
        map={deckTexture}
        roughness={0.86}
        metalness={0.02}
        clippingPlanes={clippingPlanes}
      />
    </mesh>
  );
}
