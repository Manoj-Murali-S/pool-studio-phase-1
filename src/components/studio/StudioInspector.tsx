'use client';

import { useState } from 'react';
import type {
  LShapeCorner,
  PoolDepthProfile,
  PoolShapeId,
  PoolSlopeDirection,
} from '@/engine/pool-geometry';
import type { CameraPresetId } from '@/lib/cameraPresets';
import {
  COPING_PRESETS,
  POOL_TILE_PRESETS,
  type CopingPresetId,
  type PoolTilePresetId,
} from '@/lib/textures';
import {
  DISPLAY_UNITS,
  formatArea,
  formatVolume,
  type DisplayUnit,
} from '@/lib/units';
import { usePoolStudioStore } from '@/store';
import { UnitInput } from './UnitInput';

const SHAPE_OPTIONS: ReadonlyArray<{ id: PoolShapeId; label: string }> = [
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'square', label: 'Square' },
  { id: 'circle', label: 'Circle' },
  { id: 'oval', label: 'Oval' },
  { id: 'l-shape', label: 'L-Shape' },
  { id: 'freeform', label: 'Freeform' },
];

const DEPTH_PROFILES: ReadonlyArray<{ id: PoolDepthProfile; label: string }> = [
  { id: 'flat', label: 'Flat' },
  { id: 'linear-slope', label: 'Linear' },
  { id: 'shallow-to-deep', label: 'Shallow → Deep' },
  { id: 'hopper', label: 'Hopper' },
];

const SLOPE_DIRECTIONS: ReadonlyArray<PoolSlopeDirection> = ['+x', '-x', '+z', '-z'];

const L_CORNERS: ReadonlyArray<{ id: LShapeCorner; label: string }> = [
  { id: 'front-left', label: 'Front Left' },
  { id: 'front-right', label: 'Front Right' },
  { id: 'back-left', label: 'Back Left' },
  { id: 'back-right', label: 'Back Right' },
];

const WATER_SWATCHES = ['#14b8e6', '#22d3ee', '#0ea5e9', '#10b981', '#0284c7'] as const;

const CAMERA_OPTIONS: ReadonlyArray<{ id: CameraPresetId; label: string }> = [
  { id: 'perspective', label: 'Perspective' },
  { id: 'orthographic', label: 'Orthographic' },
  { id: 'top', label: 'Top Plan' },
  { id: 'front', label: 'Front Elev.' },
  { id: 'side', label: 'Side Elev.' },
  { id: 'free', label: 'Free Camera' },
];

function SectionHeader({ title }: { title: string }) {
  return (
    <h2 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
      {title}
    </h2>
  );
}

export function StudioInspector() {
  const [activeTab, setActiveTab] = useState<'design' | 'view'>('design');

  const config = usePoolStudioStore((s) => s.config);
  const geometryResult = usePoolStudioStore((s) => s.geometryResult);
  const validationErrors = usePoolStudioStore((s) => s.validationErrors);
  const validationWarnings = usePoolStudioStore((s) => s.validationWarnings);
  const displayUnit = usePoolStudioStore((s) => s.displayUnit);
  const selectedPointId = usePoolStudioStore((s) => s.selectedPointId);
  const boundaryClosed = usePoolStudioStore((s) => s.boundaryClosed);
  const renderMode = usePoolStudioStore((s) => s.renderMode);
  const cameraPreset = usePoolStudioStore((s) => s.cameraPreset);
  const waterOptions = usePoolStudioStore((s) => s.waterOptions);
  const sectionView = usePoolStudioStore((s) => s.sectionView);
  const materialOptions = usePoolStudioStore((s) => s.materialOptions);
  const viewportOptions = usePoolStudioStore((s) => s.viewportOptions);
  const canUndo = usePoolStudioStore((s) => s.historyPast.length > 0);
  const canRedo = usePoolStudioStore((s) => s.historyFuture.length > 0);

  const selectShape = usePoolStudioStore((s) => s.selectShape);
  const updateDimensions = usePoolStudioStore((s) => s.updateDimensions);
  const updateDepth = usePoolStudioStore((s) => s.updateDepth);
  const updateCornerRadius = usePoolStudioStore((s) => s.updateCornerRadius);
  const updateCircleParams = usePoolStudioStore((s) => s.updateCircleParams);
  const updateOvalParams = usePoolStudioStore((s) => s.updateOvalParams);
  const updateLShapeParams = usePoolStudioStore((s) => s.updateLShapeParams);
  const selectControlPoint = usePoolStudioStore((s) => s.selectControlPoint);
  const addControlPoint = usePoolStudioStore((s) => s.addControlPoint);
  const deleteControlPoint = usePoolStudioStore((s) => s.deleteControlPoint);
  const moveControlPointNumeric = usePoolStudioStore((s) => s.moveControlPointNumeric);
  const reorderControlPoint = usePoolStudioStore((s) => s.reorderControlPoint);
  const regenerate = usePoolStudioStore((s) => s.regenerate);
  const setDisplayUnit = usePoolStudioStore((s) => s.setDisplayUnit);
  const setRenderMode = usePoolStudioStore((s) => s.setRenderMode);
  const setCameraPreset = usePoolStudioStore((s) => s.setCameraPreset);
  const setWaterOptions = usePoolStudioStore((s) => s.setWaterOptions);
  const setSectionView = usePoolStudioStore((s) => s.setSectionView);
  const setMaterialOptions = usePoolStudioStore((s) => s.setMaterialOptions);
  const setViewportOption = usePoolStudioStore((s) => s.setViewportOption);
  const undo = usePoolStudioStore((s) => s.undo);
  const redo = usePoolStudioStore((s) => s.redo);
  const reset = usePoolStudioStore((s) => s.reset);
  const clearValidationErrors = usePoolStudioStore((s) => s.clearValidationErrors);

  const { shape, dimensions, depth } = config;
  const isFlat = depth.profile === 'flat';

  return (
    <aside className="flex h-full w-full flex-col border-r border-slate-800 bg-slate-900/95 text-slate-100 md:w-[340px] md:min-w-[340px]">
      {/* Studio Header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div>
          <h1 className="text-sm font-semibold tracking-tight text-white">Pool Studio</h1>
          <p className="text-[11px] text-slate-400">3D Configurator &amp; CAD Inspector</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canUndo}
            onClick={undo}
            title="Undo"
            className="rounded border border-slate-700/80 px-2 py-1 text-[11px] text-slate-200 transition hover:bg-slate-800 disabled:opacity-35"
          >
            Undo
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={redo}
            title="Redo"
            className="rounded border border-slate-700/80 px-2 py-1 text-[11px] text-slate-200 transition hover:bg-slate-800 disabled:opacity-35"
          >
            Redo
          </button>
          <button
            type="button"
            onClick={reset}
            title="Reset to default pool"
            className="rounded border border-slate-700/80 px-2 py-1 text-[11px] text-slate-300 transition hover:bg-slate-800"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Inspector Tabs: Design vs View & Render */}
      <div className="grid grid-cols-2 border-b border-slate-800 bg-slate-950/50 text-xs font-medium">
        <button
          type="button"
          onClick={() => setActiveTab('design')}
          className={`border-b-2 py-2 transition ${
            activeTab === 'design'
              ? 'border-sky-400 text-sky-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Design &amp; Geometry
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('view')}
          className={`border-b-2 py-2 transition ${
            activeTab === 'view'
              ? 'border-amber-400 text-amber-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Render &amp; View
        </button>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {/* Units Selector (always accessible) */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <SectionHeader title="Display Units" />
            <span className="font-mono text-[10px] text-slate-500">stored: m</span>
          </div>
          <select
            aria-label="Display Units"
            value={displayUnit}
            onChange={(e) => setDisplayUnit(e.target.value as DisplayUnit)}
            className="w-full rounded-md border border-slate-700/80 bg-slate-950/70 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500"
          >
            {DISPLAY_UNITS.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label} ({u.shortLabel})
              </option>
            ))}
          </select>
        </section>

        {validationErrors.length > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/50 bg-rose-950/50 p-3 text-xs text-rose-100"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="font-semibold text-rose-300">
                {validationErrors[0].canonicalCode ?? validationErrors[0].code}
              </span>
              <button
                type="button"
                onClick={clearValidationErrors}
                className="text-[10px] text-rose-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-rose-200">
              {validationErrors[0].message}
            </p>
          </div>
        )}

        {activeTab === 'design' ? (
          <>
            {/* Shape Selector */}
            <section className="space-y-2">
              <SectionHeader title="Pool Shape" />
              <div className="grid grid-cols-3 gap-1.5">
                {SHAPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => selectShape(opt.id)}
                    className={`rounded-md px-2 py-2 text-[11px] font-medium transition ${
                      shape.type === opt.id
                        ? 'bg-sky-500 text-slate-950 shadow-sm'
                        : 'border border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </section>

            {/* Primary Dimensions */}
            <section className="space-y-2.5 border-t border-slate-800/80 pt-4">
              <SectionHeader title="Dimensions" />
              <div className="grid grid-cols-2 gap-2.5">
                {shape.type === 'square' ? (
                  <div className="col-span-2">
                    <UnitInput
                      id="dim-side"
                      label="Side Length"
                      valueMetres={dimensions.length}
                      unit={displayUnit}
                      minMetres={0.5}
                      maxMetres={200}
                      onChangeMetres={(v) => updateDimensions({ length: v, width: v })}
                    />
                  </div>
                ) : shape.type === 'circle' ? (
                  <div className="col-span-2">
                    <UnitInput
                      id="dim-diameter"
                      label="Diameter"
                      valueMetres={dimensions.length}
                      unit={displayUnit}
                      minMetres={0.5}
                      maxMetres={200}
                      onChangeMetres={(v) => updateDimensions({ length: v, width: v })}
                    />
                  </div>
                ) : shape.type === 'freeform' ? (
                  <>
                    <UnitInput
                      id="dim-bounds-l"
                      label="Envelope Length (X)"
                      valueMetres={dimensions.length}
                      unit={displayUnit}
                      disabled
                      onChangeMetres={() => {}}
                    />
                    <UnitInput
                      id="dim-bounds-w"
                      label="Envelope Width (Z)"
                      valueMetres={dimensions.width}
                      unit={displayUnit}
                      disabled
                      onChangeMetres={() => {}}
                    />
                  </>
                ) : (
                  <>
                    <UnitInput
                      id="dim-length"
                      label="Length (X)"
                      valueMetres={dimensions.length}
                      unit={displayUnit}
                      minMetres={0.5}
                      maxMetres={200}
                      onChangeMetres={(v) => updateDimensions({ length: v })}
                    />
                    <UnitInput
                      id="dim-width"
                      label="Width (Z)"
                      valueMetres={dimensions.width}
                      unit={displayUnit}
                      minMetres={0.5}
                      maxMetres={200}
                      onChangeMetres={(v) => updateDimensions({ width: v })}
                    />
                  </>
                )}

                <UnitInput
                  id="dim-wall"
                  label="Wall Thickness"
                  valueMetres={dimensions.wallThickness}
                  unit={displayUnit}
                  minMetres={0.05}
                  maxMetres={2.0}
                  onChangeMetres={(v) => updateDimensions({ wallThickness: v })}
                />
                <UnitInput
                  id="dim-floor"
                  label="Floor Thickness"
                  valueMetres={dimensions.floorThickness}
                  unit={displayUnit}
                  minMetres={0.05}
                  maxMetres={2.0}
                  onChangeMetres={(v) => updateDimensions({ floorThickness: v })}
                />
              </div>
            </section>

            {/* Shape-Specific Parameters */}
            {shape.type !== 'freeform' && (
              <section className="space-y-2.5 border-t border-slate-800/80 pt-4">
                <SectionHeader title="Shape Parameters" />

                {(shape.type === 'rectangle' || shape.type === 'square') && (
                  <UnitInput
                    id="param-corner-radius"
                    label="Corner Radius"
                    valueMetres={shape.cornerRadius ?? 0}
                    unit={displayUnit}
                    minMetres={0}
                    maxMetres={Math.min(dimensions.length, dimensions.width) / 2}
                    onChangeMetres={(v) => updateCornerRadius(v)}
                  />
                )}

                {shape.type === 'circle' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <UnitInput
                      id="param-radius"
                      label="Radius"
                      valueMetres={shape.radius ?? dimensions.length / 2}
                      unit={displayUnit}
                      minMetres={0.25}
                      maxMetres={100}
                      onChangeMetres={(v) => updateCircleParams({ radius: v })}
                    />
                    <div className="space-y-1">
                      <label htmlFor="param-segments" className="block text-[11px] font-medium text-slate-400">
                        Segments
                      </label>
                      <input
                        id="param-segments"
                        type="number"
                        min={8}
                        max={256}
                        step={4}
                        value={shape.segments ?? 64}
                        onChange={(e) => updateCircleParams({ segments: Number(e.target.value) })}
                        className="w-full rounded-md border border-slate-700/80 bg-slate-950/70 px-2.5 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>
                )}

                {shape.type === 'oval' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <UnitInput
                      id="param-major"
                      label="Major Radius (X)"
                      valueMetres={shape.majorRadius ?? dimensions.length / 2}
                      unit={displayUnit}
                      minMetres={0.25}
                      maxMetres={100}
                      onChangeMetres={(v) => updateOvalParams({ majorRadius: v })}
                    />
                    <UnitInput
                      id="param-minor"
                      label="Minor Radius (Z)"
                      valueMetres={shape.minorRadius ?? dimensions.width / 2}
                      unit={displayUnit}
                      minMetres={0.25}
                      maxMetres={100}
                      onChangeMetres={(v) => updateOvalParams({ minorRadius: v })}
                    />
                  </div>
                )}

                {shape.type === 'l-shape' && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <UnitInput
                        id="l-v-arm"
                        label="Vertical Arm (X)"
                        valueMetres={shape.verticalArmWidth ?? dimensions.length - shape.legLength}
                        unit={displayUnit}
                        minMetres={0.5}
                        maxMetres={dimensions.length - 0.5}
                        onChangeMetres={(v) => updateLShapeParams({ verticalArmWidth: v })}
                      />
                      <UnitInput
                        id="l-h-arm"
                        label="Horizontal Arm (Z)"
                        valueMetres={shape.horizontalArmWidth ?? dimensions.width - shape.legWidth}
                        unit={displayUnit}
                        minMetres={0.5}
                        maxMetres={dimensions.width - 0.5}
                        onChangeMetres={(v) => updateLShapeParams({ horizontalArmWidth: v })}
                      />
                    </div>
                    <select
                      aria-label="Cutout Corner"
                      value={shape.corner}
                      onChange={(e) => updateLShapeParams({ corner: e.target.value as LShapeCorner })}
                      className="w-full rounded-md border border-slate-700/80 bg-slate-950/70 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500"
                    >
                      {L_CORNERS.map((c) => (
                        <option key={c.id} value={c.id}>
                          Cutout: {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </section>
            )}

            {/* Freeform Point Editor */}
            {shape.type === 'freeform' && (
              <section className="space-y-2.5 border-t border-slate-800/80 pt-4">
                <div className="flex items-center justify-between">
                  <SectionHeader title={`Control Points (${shape.controlPoints.length})`} />
                  <span className="text-[10px] text-slate-500">
                    {boundaryClosed ? 'Closed' : 'Open'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setViewportOption('addPointMode', !viewportOptions.addPointMode)}
                    className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition ${
                      viewportOptions.addPointMode
                        ? 'bg-emerald-500 text-slate-950'
                        : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    {viewportOptions.addPointMode ? 'Adding…' : '+ Place on Deck'}
                  </button>
                  <button
                    type="button"
                    onClick={() => regenerate()}
                    className="rounded-md border border-sky-500/50 bg-sky-500/15 px-2 py-1.5 text-[11px] font-medium text-sky-300 transition hover:bg-sky-500/25"
                  >
                    Close &amp; Rebuild
                  </button>
                </div>
                <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                  {shape.controlPoints.map((pt, idx) => {
                    const id = pt.id ?? `idx-${idx}`;
                    const isSelected = id === selectedPointId;
                    return (
                      <div
                        key={id}
                        onClick={() => pt.id && selectControlPoint(pt.id)}
                        className={`rounded-md border p-2 transition ${
                          isSelected
                            ? 'border-amber-400/70 bg-amber-500/10'
                            : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between text-[10px]">
                          <span className="font-mono font-semibold text-slate-300">
                            #{idx + 1} · {id}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                reorderControlPoint(idx, idx - 1);
                              }}
                              className="rounded px-1 text-slate-400 hover:bg-slate-800 disabled:opacity-25"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              disabled={idx === shape.controlPoints.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                reorderControlPoint(idx, idx + 1);
                              }}
                              className="rounded px-1 text-slate-400 hover:bg-slate-800 disabled:opacity-25"
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              disabled={shape.controlPoints.length <= 3}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (pt.id) deleteControlPoint(pt.id);
                              }}
                              className="rounded px-1 text-rose-400 hover:bg-rose-950/80 disabled:opacity-25"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <UnitInput
                            label="X"
                            valueMetres={pt.x}
                            unit={displayUnit}
                            onChangeMetres={(x) => pt.id && moveControlPointNumeric(pt.id, { x, z: pt.z })}
                          />
                          <UnitInput
                            label="Z"
                            valueMetres={pt.z}
                            unit={displayUnit}
                            onChangeMetres={(z) => pt.id && moveControlPointNumeric(pt.id, { x: pt.x, z })}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const pts = shape.controlPoints;
                    const a = pts[pts.length - 1];
                    const b = pts[0];
                    addControlPoint({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
                  }}
                  className="w-full rounded-md border border-dashed border-slate-700 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-emerald-500/60 hover:text-emerald-300"
                >
                  + Add Midpoint Vertex
                </button>
              </section>
            )}

            {/* Depth Profile */}
            <section className="space-y-2.5 border-t border-slate-800/80 pt-4">
              <SectionHeader title="Depth Profile" />
              <div className="grid grid-cols-2 gap-1.5">
                {DEPTH_PROFILES.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateDepth({ profile: opt.id })}
                    className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition ${
                      depth.profile === opt.id
                        ? 'bg-emerald-500 text-slate-950'
                        : 'border border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <UnitInput
                  id="depth-shallow"
                  label={isFlat ? 'Constant Depth' : 'Shallow Depth'}
                  valueMetres={depth.shallowDepth}
                  unit={displayUnit}
                  minMetres={0.2}
                  maxMetres={15}
                  onChangeMetres={(v) => updateDepth({ shallowDepth: v })}
                />
                {!isFlat && (
                  <UnitInput
                    id="depth-deep"
                    label="Deep Depth"
                    valueMetres={depth.deepDepth}
                    unit={displayUnit}
                    minMetres={depth.shallowDepth}
                    maxMetres={15}
                    onChangeMetres={(v) => updateDepth({ deepDepth: v })}
                  />
                )}
              </div>
              {!isFlat && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Slope Dir:</span>
                  {SLOPE_DIRECTIONS.map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => updateDepth({ slopeDirection: dir })}
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-medium transition ${
                        (depth.slopeDirection ?? '+x') === dir
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {dir}
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : (
          <>
            {/* Visualisation Mode */}
            <section className="space-y-2">
              <SectionHeader title="Visualisation Mode" />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setRenderMode('realistic')}
                  className={`rounded-md py-2 text-xs font-medium transition ${
                    renderMode === 'realistic'
                      ? 'bg-sky-500 text-slate-950'
                      : 'border border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  Realistic PBR
                </button>
                <button
                  type="button"
                  onClick={() => setRenderMode('technical')}
                  className={`rounded-md py-2 text-xs font-medium transition ${
                    renderMode === 'technical'
                      ? 'bg-amber-400 text-slate-950'
                      : 'border border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  Technical CAD
                </button>
              </div>
              <p className="text-[10px] text-slate-500">
                Switching modes preserves your exact configuration and geometry.
              </p>
            </section>

            {/* Camera Presets */}
            <section className="space-y-2 border-t border-slate-800/80 pt-4">
              <SectionHeader title="Camera Presets" />
              <div className="grid grid-cols-2 gap-1.5">
                {CAMERA_OPTIONS.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => setCameraPreset(cam.id)}
                    className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition ${
                      cameraPreset === cam.id
                        ? 'bg-slate-100 text-slate-950'
                        : 'border border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>
            </section>

            {/* Realistic Materials */}
            <section className="space-y-2.5 border-t border-slate-800/80 pt-4">
              <SectionHeader title="Pool Materials" />
              <div className="space-y-1.5">
                <span className="block text-[11px] text-slate-400">Interior Tile</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(POOL_TILE_PRESETS) as PoolTilePresetId[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setMaterialOptions({ tilePreset: id });
                        setWaterOptions({ color: POOL_TILE_PRESETS[id].defaultWater });
                      }}
                      className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] transition ${
                        materialOptions.tilePreset === id
                          ? 'border-sky-400 bg-sky-500/15 text-white'
                          : 'border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-sm"
                        style={{ backgroundColor: POOL_TILE_PRESETS[id].base }}
                      />
                      {POOL_TILE_PRESETS[id].label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="block text-[11px] text-slate-400">Coping Stone</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(Object.keys(COPING_PRESETS) as CopingPresetId[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMaterialOptions({ copingPreset: id })}
                      className={`rounded-md border px-1.5 py-1.5 text-[10px] transition ${
                        materialOptions.copingPreset === id
                          ? 'border-sky-400 bg-sky-500/15 text-white'
                          : 'border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {COPING_PRESETS[id].label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Water Surface Settings */}
            <section className="space-y-2.5 border-t border-slate-800/80 pt-4">
              <div className="flex items-center justify-between">
                <SectionHeader title="Water Surface" />
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={waterOptions.visible}
                    onChange={(e) => setWaterOptions({ visible: e.target.checked })}
                  />
                  Visible
                </label>
              </div>
              <div className="flex items-center gap-1.5">
                {WATER_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Water color ${hex}`}
                    onClick={() => setWaterOptions({ color: hex })}
                    className={`h-6 w-6 rounded-full border-2 transition ${
                      waterOptions.color === hex ? 'border-white scale-110' : 'border-slate-700'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom water color"
                  value={waterOptions.color}
                  onChange={(e) => setWaterOptions({ color: e.target.value })}
                  className="ml-1 h-6 w-8 cursor-pointer rounded border border-slate-700 bg-transparent"
                />
              </div>
              <div className="space-y-1">
                <label className="flex justify-between text-[10px] text-slate-400">
                  <span>Opacity</span>
                  <span className="font-mono">{Math.round(waterOptions.opacity * 100)}%</span>
                </label>
                <input
                  type="range"
                  min={0.15}
                  max={0.92}
                  step={0.02}
                  value={waterOptions.opacity}
                  onChange={(e) => setWaterOptions({ opacity: Number(e.target.value) })}
                  className="w-full accent-sky-400"
                />
              </div>
              <div className="space-y-1">
                <label className="flex justify-between text-[10px] text-slate-400">
                  <span>Waterline Drop</span>
                  <span className="font-mono">{Math.round(waterOptions.waterlineDrop * 100)} cm</span>
                </label>
                <input
                  type="range"
                  min={0.02}
                  max={0.4}
                  step={0.02}
                  value={waterOptions.waterlineDrop}
                  onChange={(e) => setWaterOptions({ waterlineDrop: Number(e.target.value) })}
                  className="w-full accent-sky-400"
                />
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={waterOptions.animated}
                  onChange={(e) => setWaterOptions({ animated: e.target.checked })}
                />
                Surface wave movement
              </label>
            </section>

            {/* Technical & Section View Controls */}
            <section className="space-y-2.5 border-t border-slate-800/80 pt-4">
              <div className="flex items-center justify-between">
                <SectionHeader title="Section View &amp; CAD" />
                <label className="flex items-center gap-1.5 text-[11px] text-amber-300">
                  <input
                    type="checkbox"
                    checked={sectionView.enabled}
                    onChange={(e) => setSectionView({ enabled: e.target.checked })}
                  />
                  Slice
                </label>
              </div>
              {sectionView.enabled && (
                <div className="space-y-2 rounded-md border border-amber-500/30 bg-amber-950/20 p-2.5">
                  <div className="flex gap-1.5">
                    {(['x', 'z'] as const).map((axis) => (
                      <button
                        key={axis}
                        type="button"
                        onClick={() => setSectionView({ axis })}
                        className={`flex-1 rounded py-1 font-mono text-[11px] font-medium transition ${
                          sectionView.axis === axis
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        Axis {axis.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1">
                    <label className="flex justify-between text-[10px] text-slate-400">
                      <span>Cut Position</span>
                      <span className="font-mono">{Math.round(sectionView.positionRatio * 100)}%</span>
                    </label>
                    <input
                      type="range"
                      min={0.05}
                      max={0.95}
                      step={0.02}
                      value={sectionView.positionRatio}
                      onChange={(e) => setSectionView({ positionRatio: Number(e.target.value) })}
                      className="w-full accent-amber-400"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                {(
                  [
                    ['showDimensions', 'Dimensions'],
                    ['showBoundaryOutlines', 'Outlines'],
                    ['showWireframe', 'Wireframe'],
                    ['showGrid', 'Grid'],
                    ['showAxes', 'Axes'],
                    ['showGround', 'Ground/Patio'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={viewportOptions[key]}
                      onChange={(e) => setViewportOption(key, e.target.checked)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </section>
          </>
        )}

        {/* Engineering Summary (always visible at bottom) */}
        {geometryResult.ok && geometryResult.boundary && geometryResult.metrics && (
          <section className="space-y-2 border-t border-slate-800/80 pt-4">
            <SectionHeader title="Geometry Summary" />
            <dl className="grid grid-cols-2 gap-x-2 gap-y-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-3 font-mono text-[11px]">
              <dt className="text-slate-400">Status</dt>
              <dd className="text-right text-emerald-400">{geometryResult.stage}</dd>
              <dt className="text-slate-400">Outer Area</dt>
              <dd className="text-right">{formatArea(geometryResult.boundary.outerArea, displayUnit)}</dd>
              <dt className="text-slate-400">Water Area</dt>
              <dd className="text-right text-sky-400">
                {formatArea(geometryResult.boundary.innerArea, displayUnit)}
              </dd>
              <dt className="text-slate-400">Water Vol</dt>
              <dd className="text-right text-emerald-400">
                {formatVolume(geometryResult.metrics.waterVolume, displayUnit)}
              </dd>
              <dt className="text-slate-400">Shell Concrete</dt>
              <dd className="text-right">
                {formatVolume(geometryResult.metrics.shellConcreteVolume, displayUnit)}
              </dd>
            </dl>
          </section>
        )}

        {validationWarnings.length > 0 && (
          <div className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-950/40 p-2.5 text-[11px] text-amber-200">
            {validationWarnings.map((w, i) => (
              <p key={i}>⚠ {w.message}</p>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
