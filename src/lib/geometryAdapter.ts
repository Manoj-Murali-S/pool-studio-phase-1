import * as THREE from 'three';
import type { MeshBufferData, PoolMeshSet } from '@/engine/pool-geometry';

/**
 * Converts a pure, engine-agnostic MeshBufferData into a Three.js BufferGeometry.
 *
 * Keeps Three.js strictly isolated from `src/engine/pool-geometry/`.
 */
export function meshBufferToBufferGeometry(buffer: MeshBufferData): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.name = buffer.name;

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(buffer.positions, 3),
  );

  if (buffer.normals && buffer.normals.length === buffer.positions.length) {
    geometry.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(buffer.normals, 3),
    );
  } else {
    geometry.computeVertexNormals();
  }

  if (buffer.uvs && buffer.uvs.length > 0) {
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffer.uvs, 2));
  }

  geometry.setIndex(buffer.indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return geometry;
}

/** Material palette for structural pool shell visualization. */
export interface PoolShellMaterials {
  floor?: THREE.Material;
  floorUnderside?: THREE.Material;
  walls?: THREE.Material;
  coping?: THREE.Material;
}

/**
 * Assembles a PoolMeshSet into a Three.js Group using BufferGeometry meshes.
 */
export function poolMeshSetToGroup(
  meshSet: PoolMeshSet,
  materials?: PoolShellMaterials,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'pool-shell';

  const parts: Array<{
    key: keyof PoolShellMaterials;
    data: MeshBufferData | null | undefined;
    defaultColor: number;
  }> = [
    { key: 'floor', data: meshSet.floor, defaultColor: 0x38bdf8 },
    { key: 'floorUnderside', data: meshSet.floorUnderside, defaultColor: 0x475569 },
    { key: 'walls', data: meshSet.walls, defaultColor: 0x94a3b8 },
    { key: 'coping', data: meshSet.coping, defaultColor: 0xe2e8f0 },
  ];

  for (const part of parts) {
    if (!part.data) continue;
    const geometry = meshBufferToBufferGeometry(part.data);
    const material =
      materials?.[part.key] ??
      new THREE.MeshStandardMaterial({
        color: part.defaultColor,
        roughness: 0.65,
        metalness: 0.05,
        side: THREE.FrontSide,
      });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `pool-${part.key}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  return group;
}
