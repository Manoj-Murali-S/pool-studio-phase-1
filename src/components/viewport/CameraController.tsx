'use client';

import { useEffect, useMemo, useRef } from 'react';
import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { computeCameraPose, type CameraProjection } from '@/lib/cameraPresets';
import { usePoolStudioStore } from '@/store';

/**
 * Reusable camera system supporting Perspective, Orthographic, Top, Front,
 * Side, and Free camera presets. Keying OrbitControls by projection ensures
 * switching between Perspective and Orthographic never retains stale camera refs.
 */
export function CameraController() {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { size, get } = useThree();

  const cameraPreset = usePoolStudioStore((s) => s.cameraPreset);
  const cameraRequestToken = usePoolStudioStore((s) => s.cameraRequestToken);
  const isDraggingGizmo = usePoolStudioStore((s) => s.viewportOptions.isDraggingGizmo);
  const bounds = usePoolStudioStore((s) => s.geometryResult.metrics?.boundingBox);

  const projection: CameraProjection =
    cameraPreset === 'orthographic' ||
    cameraPreset === 'top' ||
    cameraPreset === 'front' ||
    cameraPreset === 'side'
      ? 'orthographic'
      : 'perspective';

  const pose = useMemo(() => {
    const safeBounds = bounds ?? {
      min: { x: -4, y: -1.7, z: -2 },
      max: { x: 4, y: 0, z: 2 },
    };
    return computeCameraPose(cameraPreset, safeBounds, size.width, size.height);
  }, [cameraPreset, bounds, size.width, size.height]);

  useEffect(() => {
    if (cameraPreset === 'free') return;
    const activeCam = get().camera;
    activeCam.position.set(pose.position[0], pose.position[1], pose.position[2]);
    activeCam.up.set(pose.up[0], pose.up[1], pose.up[2]);
    if ('isOrthographicCamera' in activeCam && activeCam.isOrthographicCamera) {
      activeCam.zoom = pose.orthoZoom;
      activeCam.updateProjectionMatrix();
    } else if ('isPerspectiveCamera' in activeCam && activeCam.isPerspectiveCamera) {
      activeCam.updateProjectionMatrix();
    }
    activeCam.lookAt(pose.target[0], pose.target[1], pose.target[2]);

    const controls = controlsRef.current;
    if (controls) {
      controls.object = activeCam;
      controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
      controls.update();
    }
  }, [cameraPreset, cameraRequestToken, projection, pose, get]);

  return (
    <>
      {projection === 'perspective' ? (
        <PerspectiveCamera
          key="persp-cam"
          makeDefault
          position={pose.position}
          fov={40}
          near={0.1}
          far={200}
        />
      ) : (
        <OrthographicCamera
          key="ortho-cam"
          makeDefault
          position={pose.position}
          zoom={pose.orthoZoom}
          near={-100}
          far={200}
        />
      )}
      <OrbitControls
        key={`orbit-${projection}`}
        ref={controlsRef}
        makeDefault
        enabled={!isDraggingGizmo}
        enableDamping
        dampingFactor={0.08}
        maxDistance={80}
        minDistance={2.0}
        target={pose.target}
      />
    </>
  );
}
