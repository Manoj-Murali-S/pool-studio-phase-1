'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { meshBufferToBufferGeometry } from '@/lib/geometryAdapter';
import {
  COPING_PRESETS,
  createPoolTileTextures,
  createStoneTextures,
} from '@/lib/textures';
import { usePoolStudioStore } from '@/store';

interface PoolMeshRendererProps {
  clippingPlanes: THREE.Plane[];
}

/**
 * Renders the engine-generated PoolMeshSet with strict separation between:
 * 1. Reusable PBR / CAD materials & procedural textures (only rebuilt when look changes)
 * 2. Engine-driven BufferGeometry buffers (swapped & disposed on geometry changes)
 *
 * This prevents expensive shader/texture recompilation while dragging dimension
 * handles or freeform control points.
 */
export function PoolMeshRenderer({ clippingPlanes }: PoolMeshRendererProps) {
  const meshes = usePoolStudioStore((s) => s.geometryResult.meshes);
  const renderMode = usePoolStudioStore((s) => s.renderMode);
  const wireframe = usePoolStudioStore((s) => s.viewportOptions.showWireframe);
  const sectionEnabled = usePoolStudioStore((s) => s.sectionView.enabled);
  const tilePreset = usePoolStudioStore((s) => s.materialOptions.tilePreset);
  const copingPreset = usePoolStudioStore((s) => s.materialOptions.copingPreset);

  // 1. Procedural textures (rebuilt ONLY when realistic finish preset changes)
  const textures = useMemo(() => {
    if (renderMode !== 'realistic') return null;
    const coping = COPING_PRESETS[copingPreset];
    return {
      tile: createPoolTileTextures(tilePreset, 4, 4),
      coping: createStoneTextures(coping.base, coping.grain, 4, 4, 29),
      concrete: createStoneTextures('#8b939e', '#6f7782', 3, 3, 53),
    };
  }, [renderMode, tilePreset, copingPreset]);

  useEffect(() => {
    return () => {
      if (!textures) return;
      textures.tile.map.dispose();
      textures.tile.bumpMap.dispose();
      textures.coping.map.dispose();
      textures.coping.bumpMap.dispose();
      textures.concrete.map.dispose();
      textures.concrete.bumpMap.dispose();
    };
  }, [textures]);

  // 2. Reusable materials (rebuilt ONLY when renderMode, textures, or section clipping change)
  const materials = useMemo(() => {
    const side = sectionEnabled ? THREE.DoubleSide : THREE.FrontSide;
    const isTech = renderMode === 'technical';

    if (isTech) {
      return {
        floor: new THREE.MeshStandardMaterial({
          color: 0x0c4a6e,
          roughness: 0.78,
          side,
          clippingPlanes,
        }),
        floorUnderside: new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          roughness: 0.9,
          side,
          clippingPlanes,
        }),
        walls: new THREE.MeshStandardMaterial({
          color: 0x475569,
          roughness: 0.82,
          side,
          clippingPlanes,
        }),
        coping: new THREE.MeshStandardMaterial({
          color: 0x94a3b8,
          roughness: 0.72,
          side,
          clippingPlanes,
        }),
        wire: new THREE.MeshBasicMaterial({
          color: 0xe2e8f0,
          wireframe: true,
          transparent: true,
          opacity: 0.28,
          clippingPlanes,
        }),
      };
    }

    const copingSpec = COPING_PRESETS[copingPreset];
    return {
      floor: new THREE.MeshStandardMaterial({
        map: textures?.tile.map,
        bumpMap: textures?.tile.bumpMap,
        bumpScale: 0.015,
        roughness: 0.24,
        metalness: 0.05,
        envMapIntensity: 0.9,
        side,
        clippingPlanes,
      }),
      floorUnderside: new THREE.MeshStandardMaterial({
        map: textures?.concrete.map,
        bumpMap: textures?.concrete.bumpMap,
        bumpScale: 0.02,
        color: 0x64748b,
        roughness: 0.9,
        side,
        clippingPlanes,
      }),
      walls: new THREE.MeshStandardMaterial({
        map: textures?.tile.map,
        bumpMap: textures?.tile.bumpMap,
        bumpScale: 0.015,
        roughness: 0.3,
        metalness: 0.04,
        side,
        clippingPlanes,
      }),
      coping: new THREE.MeshStandardMaterial({
        map: textures?.coping.map,
        bumpMap: textures?.coping.bumpMap,
        bumpScale: 0.025,
        roughness: copingSpec.roughness,
        metalness: 0.02,
        side,
        clippingPlanes,
      }),
      wire: new THREE.MeshBasicMaterial({
        color: 0xffffff,
        wireframe: true,
        transparent: true,
        opacity: 0.22,
        clippingPlanes,
      }),
    };
  }, [renderMode, sectionEnabled, textures, copingPreset, clippingPlanes]);

  useEffect(() => {
    return () => {
      materials.floor.dispose();
      materials.floorUnderside.dispose();
      materials.walls.dispose();
      materials.coping.dispose();
      materials.wire.dispose();
    };
  }, [materials]);

  // 3. BufferGeometry buffers (ONLY rebuilt & disposed when engine emits new mesh arrays)
  const geometries = useMemo(() => {
    if (!meshes) return null;
    return {
      floor: meshes.floor ? meshBufferToBufferGeometry(meshes.floor) : null,
      floorUnderside: meshes.floorUnderside
        ? meshBufferToBufferGeometry(meshes.floorUnderside)
        : null,
      walls: meshes.walls ? meshBufferToBufferGeometry(meshes.walls) : null,
      coping: meshes.coping ? meshBufferToBufferGeometry(meshes.coping) : null,
    };
  }, [meshes]);

  useEffect(() => {
    return () => {
      if (!geometries) return;
      geometries.floor?.dispose();
      geometries.floorUnderside?.dispose();
      geometries.walls?.dispose();
      geometries.coping?.dispose();
    };
  }, [geometries]);

  if (!geometries) return null;

  return (
    <group name="pool-shell">
      {geometries.floor && (
        <mesh
          name="pool-floor"
          geometry={geometries.floor}
          material={materials.floor}
          castShadow
          receiveShadow
        />
      )}
      {geometries.floorUnderside && (
        <mesh
          name="pool-floorUnderside"
          geometry={geometries.floorUnderside}
          material={materials.floorUnderside}
          castShadow
          receiveShadow
        />
      )}
      {geometries.walls && (
        <mesh
          name="pool-walls"
          geometry={geometries.walls}
          material={materials.walls}
          castShadow
          receiveShadow
        />
      )}
      {geometries.coping && (
        <mesh
          name="pool-coping"
          geometry={geometries.coping}
          material={materials.coping}
          castShadow
          receiveShadow
        />
      )}

      {wireframe && (
        <group name="pool-wireframe-overlay">
          {geometries.floor && (
            <mesh geometry={geometries.floor} material={materials.wire} />
          )}
          {geometries.floorUnderside && (
            <mesh geometry={geometries.floorUnderside} material={materials.wire} />
          )}
          {geometries.walls && (
            <mesh geometry={geometries.walls} material={materials.wire} />
          )}
          {geometries.coping && (
            <mesh geometry={geometries.coping} material={materials.wire} />
          )}
        </group>
      )}
    </group>
  );
}
