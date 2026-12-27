'use client';

import { useEffect, useRef, useState } from 'react';
import { TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import { usePoolStudioStore } from '@/store';

/**
 * Direct 3D dimension handles using TransformControls for parametric shapes.
 *
 * Dragging a handle computes the new parametric length/width/radius in metres
 * and regenerates true structural BufferGeometry — never scaling meshes arbitrarily.
 */
export function DimensionHandles() {
  const shapeType = usePoolStudioStore((s) => s.config.shape.type);
  const dimensions = usePoolStudioStore((s) => s.config.dimensions);
  const deckY = usePoolStudioStore((s) => s.config.depth.deckElevation ?? 0);
  const showHandles = usePoolStudioStore((s) => s.viewportOptions.showDimensionHandles);
  const updateDimensions = usePoolStudioStore((s) => s.updateDimensions);
  const setViewportOption = usePoolStudioStore((s) => s.setViewportOption);

  const [lengthObj, setLengthObj] = useState<THREE.Mesh | null>(null);
  const [widthObj, setWidthObj] = useState<THREE.Mesh | null>(null);
  const draggingRef = useRef(false);
  const lastCommitRef = useRef<{ length?: number; width?: number }>({});

  const isParametric = shapeType !== 'freeform';
  const showWidthHandle = shapeType !== 'square' && shapeType !== 'circle';

  // Sync gizmo target positions back to exact committed parametric bounds when idle.
  useEffect(() => {
    if (draggingRef.current) return;
    if (lengthObj) {
      lengthObj.position.set(dimensions.length / 2, deckY + 0.14, 0);
    }
    if (widthObj) {
      widthObj.position.set(0, deckY + 0.14, dimensions.width / 2);
    }
  }, [dimensions.length, dimensions.width, deckY, lengthObj, widthObj]);

  if (!isParametric || !showHandles) return null;

  const handleDragStart = () => {
    draggingRef.current = true;
    lastCommitRef.current = {};
    setViewportOption('isDraggingGizmo', true);
  };

  const handleDragEnd = () => {
    draggingRef.current = false;
    setViewportOption('isDraggingGizmo', false);
    const { length, width } = lastCommitRef.current;
    if (length !== undefined || width !== undefined) {
      updateDimensions({ length, width }, true);
    }
    if (lengthObj) {
      lengthObj.position.set(usePoolStudioStore.getState().config.dimensions.length / 2, deckY + 0.14, 0);
    }
    if (widthObj) {
      widthObj.position.set(0, deckY + 0.14, usePoolStudioStore.getState().config.dimensions.width / 2);
    }
  };

  const handleLengthChange = () => {
    if (!draggingRef.current || !lengthObj) return;
    const clampedX = Math.max(0.6, Math.min(100, lengthObj.position.x));
    const snappedLength = Math.round(clampedX * 2 * 20) / 20; // 5 cm snap
    if (lastCommitRef.current.length !== snappedLength) {
      lastCommitRef.current.length = snappedLength;
      updateDimensions({ length: snappedLength }, false);
    }
  };

  const handleWidthChange = () => {
    if (!draggingRef.current || !widthObj) return;
    const clampedZ = Math.max(0.6, Math.min(100, widthObj.position.z));
    const snappedWidth = Math.round(clampedZ * 2 * 20) / 20; // 5 cm snap
    if (lastCommitRef.current.width !== snappedWidth) {
      lastCommitRef.current.width = snappedWidth;
      updateDimensions({ width: snappedWidth }, false);
    }
  };

  return (
    <group>
      {/* +X Length / Side / Diameter handle */}
      <mesh
        ref={setLengthObj}
        position={[dimensions.length / 2, deckY + 0.14, 0]}
        castShadow
      >
        <boxGeometry args={[0.22, 0.22, 0.22]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.3} metalness={0.2} />
      </mesh>
      {lengthObj && (
        <TransformControls
          object={lengthObj}
          mode="translate"
          showY={false}
          showZ={false}
          size={0.55}
          onMouseDown={handleDragStart}
          onMouseUp={handleDragEnd}
          onObjectChange={handleLengthChange}
        />
      )}

      {/* +Z Width handle (hidden for square & circle where length === width) */}
      {showWidthHandle && (
        <>
          <mesh
            ref={setWidthObj}
            position={[0, deckY + 0.14, dimensions.width / 2]}
            castShadow
          >
            <boxGeometry args={[0.22, 0.22, 0.22]} />
            <meshStandardMaterial color="#38bdf8" roughness={0.3} metalness={0.2} />
          </mesh>
          {widthObj && (
            <TransformControls
              object={widthObj}
              mode="translate"
              showX={false}
              showY={false}
              size={0.55}
              onMouseDown={handleDragStart}
              onMouseUp={handleDragEnd}
              onObjectChange={handleWidthChange}
            />
          )}
        </>
      )}
    </group>
  );
}
