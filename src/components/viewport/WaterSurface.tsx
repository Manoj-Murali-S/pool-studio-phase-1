'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import earcut from 'earcut';
import * as THREE from 'three';
import { resolveWaterlineElevation } from '@/engine/pool-geometry';
import { createWaterNormalMap } from '@/lib/textures';
import { usePoolStudioStore } from '@/store';

interface WaterSurfaceProps {
  clippingPlanes: THREE.Plane[];
}

/**
 * Dedicated water surface renderer matching the exact inner basin contour
 * across all six shapes (rectangle, square, circle, oval, L-shape, freeform).
 *
 * Uses a lightweight physical material with scrolling ripple normal maps and
 * clearcoat reflections so transparency and wave motion stay responsive.
 */
export function WaterSurface({ clippingPlanes }: WaterSurfaceProps) {
  const boundary = usePoolStudioStore((s) => s.geometryResult.boundary);
  const depth = usePoolStudioStore((s) => s.config.depth);
  const waterOptions = usePoolStudioStore((s) => s.waterOptions);
  const renderMode = usePoolStudioStore((s) => s.renderMode);

  const meshRef = useRef<THREE.Mesh | null>(null);
  const normalMap = useMemo(() => createWaterNormalMap(), []);

  useEffect(() => {
    return () => {
      normalMap.dispose();
    };
  }, [normalMap]);

  const geometry = useMemo(() => {
    if (!boundary || boundary.innerContour.length < 3) return null;

    const inner = boundary.innerContour;
    const flat: number[] = [];
    for (const pt of inner) {
      flat.push(pt.x, pt.z);
    }

    const tri = earcut(flat, null, 2);
    if (tri.length === 0) return null;

    const bounds = boundary.bounds;
    const spanX = Math.max(bounds.maxX - bounds.minX, 1e-6);
    const spanZ = Math.max(bounds.maxZ - bounds.minZ, 1e-6);

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let t = 0; t < tri.length; t += 3) {
      const p0 = inner[tri[t]];
      let p1 = inner[tri[t + 1]];
      let p2 = inner[tri[t + 2]];

      // Enforce +Y upward normal.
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
        (p0.x - bounds.minX) / spanX,
        (p0.z - bounds.minZ) / spanZ,
        (p1.x - bounds.minX) / spanX,
        (p1.z - bounds.minZ) / spanZ,
        (p2.x - bounds.minX) / spanX,
        (p2.z - bounds.minZ) / spanZ,
      );
      indices.push(base, base + 1, base + 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeBoundingBox();
    return geo;
  }, [boundary]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  const deckY = depth.deckElevation ?? 0;
  const maxAllowedDrop = Math.max(0.05, depth.shallowDepth - 0.15);
  const clampedDrop = Math.min(waterOptions.waterlineDrop, maxAllowedDrop);
  const waterlineY = Math.min(deckY - 0.01, resolveWaterlineElevation(depth) - clampedDrop);

  useFrame((state, delta) => {
    if (!waterOptions.visible || !waterOptions.animated || renderMode !== 'realistic') {
      return;
    }
    const mesh = meshRef.current;
    if (!mesh) return;

    const speed = 0.06 * (0.4 + waterOptions.waveStrength);
    const mat = mesh.material;
    if (mat instanceof THREE.MeshPhysicalMaterial && mat.normalMap) {
      mat.normalMap.offset.x = (mat.normalMap.offset.x + delta * speed) % 1;
      mat.normalMap.offset.y = (mat.normalMap.offset.y + delta * speed * 0.72) % 1;
    }

    mesh.position.y =
      waterlineY + Math.sin(state.clock.elapsedTime * 1.3) * 0.008 * waterOptions.waveStrength;
  });

  const normalScale = useMemo(
    () =>
      new THREE.Vector2(
        0.28 * waterOptions.waveStrength,
        0.28 * waterOptions.waveStrength,
      ),
    [waterOptions.waveStrength],
  );

  if (!waterOptions.visible || !geometry) return null;

  const isTech = renderMode === 'technical';

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      position={[0, waterlineY, 0]}
      receiveShadow={!isTech}
      renderOrder={2}
    >
      {isTech ? (
        <meshBasicMaterial
          color={waterOptions.color}
          transparent
          opacity={Math.min(waterOptions.opacity, 0.25)}
          depthWrite={false}
          side={THREE.DoubleSide}
          clippingPlanes={clippingPlanes}
        />
      ) : (
        <meshPhysicalMaterial
          color={waterOptions.color}
          transparent
          opacity={waterOptions.opacity}
          roughness={0.08}
          metalness={0.08}
          clearcoat={0.95}
          clearcoatRoughness={0.06}
          envMapIntensity={1.35}
          normalMap={normalMap}
          normalScale={normalScale}
          depthWrite={false}
          side={THREE.DoubleSide}
          clippingPlanes={clippingPlanes}
        />
      )}
    </mesh>
  );
}
