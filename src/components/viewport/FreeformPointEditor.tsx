'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Line, TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import { usePoolStudioStore } from '@/store';

/**
 * Interactive 3D freeform polygon vertex editor.
 *
 * - Click any control point sphere to select it.
 * - Drag selected point on the XZ plane with TransformControls.
 * - Live-validates candidate boundaries during drag (emerald = valid, red = invalid)
 *   and refuses to commit invalid/self-intersecting geometry.
 * - Click edge-midpoint markers to insert a new vertex along any edge.
 */
export function FreeformPointEditor() {
  const shape = usePoolStudioStore((s) => s.config.shape);
  const deckY = usePoolStudioStore((s) => s.config.depth.deckElevation ?? 0);
  const selectedPointId = usePoolStudioStore((s) => s.selectedPointId);
  const draftPoints = usePoolStudioStore((s) => s.draftControlPoints);
  const draftValid = usePoolStudioStore((s) => s.draftValid);
  const boundaryClosed = usePoolStudioStore((s) => s.boundaryClosed);

  const selectControlPoint = usePoolStudioStore((s) => s.selectControlPoint);
  const addControlPoint = usePoolStudioStore((s) => s.addControlPoint);
  const previewControlPointMove = usePoolStudioStore((s) => s.previewControlPointMove);
  const commitControlPointMove = usePoolStudioStore((s) => s.commitControlPointMove);
  const setViewportOption = usePoolStudioStore((s) => s.setViewportOption);

  const [selectedMesh, setSelectedMesh] = useState<THREE.Mesh | null>(null);
  const draggingRef = useRef(false);
  const markerY = deckY + 0.14;

  const isFreeform = shape.type === 'freeform';
  const committedPoints = useMemo(
    () => (shape.type === 'freeform' ? shape.controlPoints : []),
    [shape],
  );
  const activePoints = draftPoints ?? committedPoints;

  // Match DefaultShapeBoundaryGenerator's centerAtOrigin translation so editor
  // handles sit dead-centre on the generated coping perimeter at all times.
  const centerOffset = useMemo(() => {
    if (committedPoints.length === 0) return { x: 0, z: 0 };
    let minX = committedPoints[0].x;
    let maxX = committedPoints[0].x;
    let minZ = committedPoints[0].z;
    let maxZ = committedPoints[0].z;
    for (let i = 1; i < committedPoints.length; i++) {
      const p = committedPoints[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    return { x: -(minX + maxX) / 2, z: -(minZ + maxZ) / 2 };
  }, [committedPoints]);

  const linePositions = useMemo<[number, number, number][]>(() => {
    if (activePoints.length < 2) return [];
    const pts = activePoints.map((p): [number, number, number] => [
      p.x + centerOffset.x,
      markerY,
      p.z + centerOffset.z,
    ]);
    if (boundaryClosed && activePoints.length >= 3) {
      pts.push([
        activePoints[0].x + centerOffset.x,
        markerY,
        activePoints[0].z + centerOffset.z,
      ]);
    }
    return pts;
  }, [activePoints, boundaryClosed, centerOffset.x, centerOffset.z, markerY]);

  const midpoints = useMemo(() => {
    if (activePoints.length < 3 || draftPoints !== null) return [];
    return activePoints.map((a, idx) => {
      const b = activePoints[(idx + 1) % activePoints.length];
      return {
        insertIndex: idx + 1,
        x: (a.x + b.x) / 2,
        z: (a.z + b.z) / 2,
      };
    });
  }, [activePoints, draftPoints]);

  useEffect(() => {
    if (!selectedMesh || !selectedPointId || draggingRef.current) return;
    const pt = committedPoints.find((p) => p.id === selectedPointId);
    if (pt) {
      selectedMesh.position.set(pt.x + centerOffset.x, markerY, pt.z + centerOffset.z);
    }
  }, [centerOffset.x, centerOffset.z, committedPoints, selectedMesh, selectedPointId, markerY]);

  if (!isFreeform) return null;

  const lineColor = draftPoints
    ? draftValid
      ? '#10b981'
      : '#ef4444'
    : '#38bdf8';

  const handleDragStart = () => {
    draggingRef.current = true;
    setViewportOption('isDraggingGizmo', true);
  };

  const handleObjectChange = () => {
    if (!draggingRef.current || !selectedMesh || !selectedPointId) return;
    const x = Math.round((selectedMesh.position.x - centerOffset.x) * 20) / 20;
    const z = Math.round((selectedMesh.position.z - centerOffset.z) * 20) / 20;
    previewControlPointMove(selectedPointId, { x, z });
  };

  const handleDragEnd = () => {
    draggingRef.current = false;
    setViewportOption('isDraggingGizmo', false);
    if (!selectedMesh || !selectedPointId) return;

    const x = Math.round((selectedMesh.position.x - centerOffset.x) * 20) / 20;
    const z = Math.round((selectedMesh.position.z - centerOffset.z) * 20) / 20;
    const committed = commitControlPointMove(selectedPointId, { x, z });

    if (!committed) {
      const original = usePoolStudioStore.getState().config.shape;
      if (original.type === 'freeform') {
        const pt = original.controlPoints.find((p) => p.id === selectedPointId);
        if (pt) {
          selectedMesh.position.set(pt.x + centerOffset.x, markerY, pt.z + centerOffset.z);
        }
      }
    }
  };

  return (
    <group>
      {/* Active or draft boundary loop */}
      {linePositions.length >= 2 && (
        <Line
          points={linePositions}
          color={lineColor}
          lineWidth={draftPoints ? 3 : 2}
          dashed={!boundaryClosed}
        />
      )}

      {/* Control point spheres */}
      {activePoints.map((pt, idx) => {
        const id = pt.id ?? `idx-${idx}`;
        const isSelected = pt.id === selectedPointId;
        const color = isSelected
          ? draftPoints && !draftValid
            ? '#ef4444'
            : '#f59e0b'
          : '#38bdf8';

        return (
          <mesh
            key={id}
            ref={isSelected ? setSelectedMesh : undefined}
            position={[pt.x + centerOffset.x, markerY, pt.z + centerOffset.z]}
            onClick={(e) => {
              e.stopPropagation();
              if (pt.id) selectControlPoint(pt.id);
            }}
            castShadow
          >
            <sphereGeometry args={[isSelected ? 0.19 : 0.14, 16, 16]} />
            <meshStandardMaterial
              color={color}
              emissive={isSelected ? color : '#000000'}
              emissiveIntensity={isSelected ? 0.35 : 0}
              roughness={0.35}
            />
          </mesh>
        );
      })}

      {/* Edge midpoint insert markers */}
      {midpoints.map((mid) => (
        <mesh
          key={`mid-${mid.insertIndex}`}
          position={[mid.x + centerOffset.x, markerY, mid.z + centerOffset.z]}
          onClick={(e) => {
            e.stopPropagation();
            addControlPoint({ x: mid.x, z: mid.z }, mid.insertIndex);
          }}
        >
          <octahedronGeometry args={[0.09, 0]} />
          <meshStandardMaterial color="#10b981" roughness={0.4} transparent opacity={0.85} />
        </mesh>
      ))}

      {/* XZ-plane TransformControls on selected freeform vertex */}
      {selectedMesh && selectedPointId && (
        <TransformControls
          object={selectedMesh}
          mode="translate"
          showY={false}
          size={0.55}
          onMouseDown={handleDragStart}
          onMouseUp={handleDragEnd}
          onObjectChange={handleObjectChange}
        />
      )}
    </group>
  );
}
