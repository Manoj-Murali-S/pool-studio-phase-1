import { create } from 'zustand';
import {
  DEFAULT_POOL_CONFIGURATION,
  POOL_CONFIG_SCHEMA_VERSION,
  POOL_UNITS,
  PoolGeometryEngine,
  addFreeformPoint,
  clonePoolConfiguration,
  ensureUniqueFreeformPointIds,
  moveFreeformPoint,
  removeFreeformPoint,
  reorderFreeformPoints,
  type FreeformControlPoint,
  type GeometryError,
  type GeometryWarning,
  type LShapeCorner,
  type Point2D,
  type PoolConfiguration,
  type PoolDepth,
  type PoolDimensions,
  type PoolGeometryResult,
  type PoolShapeId,
} from '@/engine/pool-geometry';
import type { CameraPresetId } from '@/lib/cameraPresets';
import type { CopingPresetId, PoolTilePresetId } from '@/lib/textures';
import type { DisplayUnit } from '@/lib/units';

const MAX_HISTORY = 40;

/** Shared framework-agnostic geometry engine instance. */
const engine = new PoolGeometryEngine();

/** Preset configurations used when switching pool shape type. */
export function createShapePreset(
  shapeId: PoolShapeId,
  baseConfig: PoolConfiguration = DEFAULT_POOL_CONFIGURATION,
): PoolConfiguration {
  const depth = { ...baseConfig.depth };
  const wallThickness = baseConfig.dimensions.wallThickness;
  const floorThickness = baseConfig.dimensions.floorThickness;

  switch (shapeId) {
    case 'rectangle':
      return {
        schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
        id: 'studio-rectangle',
        name: 'Rectangular Pool',
        units: POOL_UNITS,
        shape: { type: 'rectangle', cornerRadius: 0.25 },
        dimensions: { length: 8, width: 4, wallThickness, floorThickness },
        depth,
      };
    case 'square':
      return {
        schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
        id: 'studio-square',
        name: 'Square Pool',
        units: POOL_UNITS,
        shape: { type: 'square', cornerRadius: 0.2 },
        dimensions: { length: 5, width: 5, wallThickness, floorThickness },
        depth,
      };
    case 'circle':
      return {
        schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
        id: 'studio-circle',
        name: 'Circular Pool',
        units: POOL_UNITS,
        shape: { type: 'circle', radius: 3, segments: 64, orientationDeg: 0 },
        dimensions: { length: 6, width: 6, wallThickness, floorThickness },
        depth,
      };
    case 'oval':
      return {
        schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
        id: 'studio-oval',
        name: 'Oval Pool',
        units: POOL_UNITS,
        shape: {
          type: 'oval',
          majorRadius: 4.5,
          minorRadius: 2.5,
          segments: 64,
          orientationDeg: 0,
        },
        dimensions: { length: 9, width: 5, wallThickness, floorThickness },
        depth,
      };
    case 'l-shape':
      return {
        schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
        id: 'studio-l-shape',
        name: 'L-Shaped Pool',
        units: POOL_UNITS,
        shape: {
          type: 'l-shape',
          legLength: 4,
          legWidth: 3,
          verticalArmWidth: 6,
          horizontalArmWidth: 3,
          corner: 'front-right',
        },
        dimensions: { length: 10, width: 6, wallThickness, floorThickness },
        depth,
      };
    case 'freeform':
      return {
        schemaVersion: POOL_CONFIG_SCHEMA_VERSION,
        id: 'studio-freeform',
        name: 'Freeform Pool',
        units: POOL_UNITS,
        shape: {
          type: 'freeform',
          curveType: 'polygon',
          controlPoints: ensureUniqueFreeformPointIds([
            { id: 'pt-1', x: -4.5, z: -2.5 },
            { id: 'pt-2', x: -3.5, z: 2.5 },
            { id: 'pt-3', x: -0.5, z: 1.2 },
            { id: 'pt-4', x: 3.5, z: 2.8 },
            { id: 'pt-5', x: 4.8, z: -0.8 },
            { id: 'pt-6', x: 2.2, z: -2.8 },
            { id: 'pt-7', x: -1.5, z: -1.9 },
          ]),
        },
        dimensions: { length: 9.3, width: 5.6, wallThickness, floorThickness },
        depth,
      };
  }
}

function computeFreeformBoundsDimensions(
  points: readonly FreeformControlPoint[],
  base: PoolDimensions,
): PoolDimensions {
  let minX = points[0].x;
  let maxX = points[0].x;
  let minZ = points[0].z;
  let maxZ = points[0].z;
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return {
    ...base,
    length: Math.max(0.5, Math.round((maxX - minX) * 1000) / 1000),
    width: Math.max(0.5, Math.round((maxZ - minZ) * 1000) / 1000),
  };
}

export type RenderMode = 'realistic' | 'technical';

export interface WaterOptions {
  visible: boolean;
  color: string;
  opacity: number;
  animated: boolean;
  waveStrength: number;
  /** Additional downward drop below the waterline datum (metres). */
  waterlineDrop: number;
}

export interface SectionViewOptions {
  enabled: boolean;
  axis: 'x' | 'z';
  /** Normalised slice position along axis [0.05, 0.95]. */
  positionRatio: number;
}

export interface MaterialOptions {
  tilePreset: PoolTilePresetId;
  copingPreset: CopingPresetId;
}

/** UI-only viewport display flags (changing these NEVER regenerates geometry). */
export interface ViewportOptions {
  showGrid: boolean;
  showAxes: boolean;
  showGround: boolean;
  showWireframe: boolean;
  showBoundaryOutlines: boolean;
  showDimensions: boolean;
  showDimensionHandles: boolean;
  addPointMode: boolean;
  isDraggingGizmo: boolean;
}

export interface PoolStudioState {
  config: PoolConfiguration;
  geometryResult: PoolGeometryResult;
  /** Temporary preview outline while dragging a freeform point (never corrupts `config`). */
  draftControlPoints: FreeformControlPoint[] | null;
  draftValid: boolean;
  validationErrors: GeometryError[];
  validationWarnings: GeometryWarning[];
  displayUnit: DisplayUnit;
  selectedPointId: string | null;
  boundaryClosed: boolean;
  renderMode: RenderMode;
  cameraPreset: CameraPresetId;
  /** Monotonic trigger counter telling CameraController to smoothly apply `cameraPreset`. */
  cameraRequestToken: number;
  waterOptions: WaterOptions;
  sectionView: SectionViewOptions;
  materialOptions: MaterialOptions;
  viewportOptions: ViewportOptions;
  historyPast: PoolConfiguration[];
  historyFuture: PoolConfiguration[];

  // Core config actions
  selectShape: (shapeId: PoolShapeId) => void;
  updateDimensions: (patch: Partial<PoolDimensions>, recordHistory?: boolean) => boolean;
  updateDepth: (patch: Partial<PoolDepth>, recordHistory?: boolean) => boolean;
  updateCornerRadius: (radius: number) => boolean;
  updateCircleParams: (patch: { radius?: number; segments?: number; orientationDeg?: number }) => boolean;
  updateOvalParams: (patch: {
    majorRadius?: number;
    minorRadius?: number;
    segments?: number;
    orientationDeg?: number;
  }) => boolean;
  updateLShapeParams: (patch: {
    verticalArmWidth?: number;
    horizontalArmWidth?: number;
    corner?: LShapeCorner;
  }) => boolean;

  // Freeform point editing actions
  selectControlPoint: (id: string | null) => void;
  addControlPoint: (pt: Point2D, insertIndex?: number) => boolean;
  deleteControlPoint: (id: string) => boolean;
  previewControlPointMove: (id: string, pt: Point2D) => boolean;
  commitControlPointMove: (id: string, pt: Point2D) => boolean;
  cancelControlPointDraft: () => void;
  moveControlPointNumeric: (id: string, pt: Point2D) => boolean;
  reorderControlPoint: (fromIndex: number, toIndex: number) => boolean;
  setBoundaryClosed: (closed: boolean) => void;
  regenerate: () => boolean;

  // History & UI-only actions
  undo: () => void;
  redo: () => void;
  reset: () => void;
  setDisplayUnit: (unit: DisplayUnit) => void;
  setRenderMode: (mode: RenderMode) => void;
  setCameraPreset: (preset: CameraPresetId) => void;
  setWaterOptions: (patch: Partial<WaterOptions>) => void;
  setSectionView: (patch: Partial<SectionViewOptions>) => void;
  setMaterialOptions: (patch: Partial<MaterialOptions>) => void;
  setViewportOption: <K extends keyof ViewportOptions>(key: K, value: ViewportOptions[K]) => void;
  clearValidationErrors: () => void;
}

const initialConfig = createShapePreset('rectangle');
const initialResult = engine.generate(initialConfig);

export const usePoolStudioStore = create<PoolStudioState>((set, get) => {
  /** Attempts to generate and commit a candidate configuration. Rejects invalid states cleanly. */
  const tryCommit = (
    candidate: PoolConfiguration,
    recordHistory = true,
  ): boolean => {
    const result = engine.generate(candidate);
    if (!result.ok) {
      set({
        validationErrors: result.errors,
        validationWarnings: result.warnings,
      });
      return false;
    }

    const prev = get();
    const past = recordHistory
      ? [...prev.historyPast.slice(-(MAX_HISTORY - 1)), clonePoolConfiguration(prev.config)]
      : prev.historyPast;

    set({
      config: clonePoolConfiguration(result.config ?? candidate),
      geometryResult: result,
      draftControlPoints: null,
      draftValid: true,
      validationErrors: [],
      validationWarnings: result.warnings,
      historyPast: past,
      historyFuture: recordHistory ? [] : prev.historyFuture,
    });
    return true;
  };

  return {
    config: initialConfig,
    geometryResult: initialResult,
    draftControlPoints: null,
    draftValid: true,
    validationErrors: [],
    validationWarnings: initialResult.warnings,
    displayUnit: 'm',
    selectedPointId: null,
    boundaryClosed: true,
    renderMode: 'realistic',
    cameraPreset: 'perspective',
    cameraRequestToken: 0,
    waterOptions: {
      visible: true,
      color: '#14b8e6',
      opacity: 0.62,
      animated: true,
      waveStrength: 0.6,
      waterlineDrop: 0.1,
    },
    sectionView: {
      enabled: false,
      axis: 'z',
      positionRatio: 0.5,
    },
    materialOptions: {
      tilePreset: 'ceramic-blue',
      copingPreset: 'travertine',
    },
    viewportOptions: {
      showGrid: false,
      showAxes: false,
      showGround: true,
      showWireframe: false,
      showBoundaryOutlines: false,
      showDimensions: false,
      showDimensionHandles: true,
      addPointMode: false,
      isDraggingGizmo: false,
    },
    historyPast: [],
    historyFuture: [],

    selectShape: (shapeId) => {
      const next = createShapePreset(shapeId, get().config);
      const ok = tryCommit(next, true);
      if (ok) {
        const firstPointId =
          next.shape.type === 'freeform' ? (next.shape.controlPoints[0]?.id ?? null) : null;
        set({
          selectedPointId: firstPointId,
          boundaryClosed: true,
          viewportOptions: { ...get().viewportOptions, addPointMode: false },
        });
      }
    },

    updateDimensions: (patch, recordHistory = true) => {
      const current = get().config;
      const nextDims: PoolDimensions = { ...current.dimensions, ...patch };
      let nextShape = current.shape;

      if (current.shape.type === 'square') {
        const side = patch.length ?? patch.width ?? nextDims.length;
        nextDims.length = side;
        nextDims.width = side;
      } else if (current.shape.type === 'circle') {
        const diam = patch.length ?? patch.width ?? nextDims.length;
        nextDims.length = diam;
        nextDims.width = diam;
        nextShape = { ...current.shape, radius: diam / 2 };
      } else if (current.shape.type === 'oval') {
        nextShape = {
          ...current.shape,
          majorRadius: nextDims.length / 2,
          minorRadius: nextDims.width / 2,
        };
      } else if (current.shape.type === 'l-shape') {
        const vArm =
          current.shape.verticalArmWidth ?? current.dimensions.length - current.shape.legLength;
        const hArm =
          current.shape.horizontalArmWidth ?? current.dimensions.width - current.shape.legWidth;
        const clampedV = Math.min(vArm, Math.max(0.5, nextDims.length - 0.5));
        const clampedH = Math.min(hArm, Math.max(0.5, nextDims.width - 0.5));
        nextShape = {
          ...current.shape,
          verticalArmWidth: clampedV,
          horizontalArmWidth: clampedH,
          legLength: Math.max(0.1, nextDims.length - clampedV),
          legWidth: Math.max(0.1, nextDims.width - clampedH),
        };
      }

      return tryCommit({ ...current, dimensions: nextDims, shape: nextShape }, recordHistory);
    },

    updateDepth: (patch, recordHistory = true) => {
      const current = get().config;
      const nextDepth: PoolDepth = { ...current.depth, ...patch };

      if (nextDepth.profile === 'flat') {
        const target = patch.deepDepth ?? patch.shallowDepth ?? nextDepth.shallowDepth;
        nextDepth.shallowDepth = target;
        nextDepth.deepDepth = target;
      } else if (nextDepth.deepDepth < nextDepth.shallowDepth) {
        if (patch.shallowDepth !== undefined) {
          nextDepth.deepDepth = nextDepth.shallowDepth;
        } else {
          nextDepth.shallowDepth = nextDepth.deepDepth;
        }
      }

      if (
        nextDepth.slopeStartRatio !== undefined &&
        nextDepth.slopeEndRatio !== undefined &&
        nextDepth.slopeEndRatio < nextDepth.slopeStartRatio
      ) {
        nextDepth.slopeEndRatio = nextDepth.slopeStartRatio;
      }

      return tryCommit({ ...current, depth: nextDepth }, recordHistory);
    },

    updateCornerRadius: (radius) => {
      const current = get().config;
      if (current.shape.type !== 'rectangle' && current.shape.type !== 'square') {
        return false;
      }
      return tryCommit({ ...current, shape: { ...current.shape, cornerRadius: radius } });
    },

    updateCircleParams: (patch) => {
      const current = get().config;
      if (current.shape.type !== 'circle') return false;
      const radius = patch.radius ?? current.shape.radius ?? current.dimensions.length / 2;
      const nextDiam = radius * 2;
      return tryCommit({
        ...current,
        dimensions: { ...current.dimensions, length: nextDiam, width: nextDiam },
        shape: { ...current.shape, ...patch, radius },
      });
    },

    updateOvalParams: (patch) => {
      const current = get().config;
      if (current.shape.type !== 'oval') return false;
      const major = patch.majorRadius ?? current.shape.majorRadius ?? current.dimensions.length / 2;
      const minor = patch.minorRadius ?? current.shape.minorRadius ?? current.dimensions.width / 2;
      return tryCommit({
        ...current,
        dimensions: { ...current.dimensions, length: major * 2, width: minor * 2 },
        shape: { ...current.shape, ...patch, majorRadius: major, minorRadius: minor },
      });
    },

    updateLShapeParams: (patch) => {
      const current = get().config;
      if (current.shape.type !== 'l-shape') return false;
      const vArm =
        patch.verticalArmWidth ??
        current.shape.verticalArmWidth ??
        current.dimensions.length - current.shape.legLength;
      const hArm =
        patch.horizontalArmWidth ??
        current.shape.horizontalArmWidth ??
        current.dimensions.width - current.shape.legWidth;
      return tryCommit({
        ...current,
        shape: {
          ...current.shape,
          corner: patch.corner ?? current.shape.corner,
          verticalArmWidth: vArm,
          horizontalArmWidth: hArm,
          legLength: current.dimensions.length - vArm,
          legWidth: current.dimensions.width - hArm,
        },
      });
    },

    selectControlPoint: (id) => set({ selectedPointId: id }),

    addControlPoint: (pt, insertIndex) => {
      const current = get().config;
      if (current.shape.type !== 'freeform') return false;

      const updatedPoints = addFreeformPoint(current.shape.controlPoints, pt, insertIndex);
      const nextDims = computeFreeformBoundsDimensions(updatedPoints, current.dimensions);
      const candidate: PoolConfiguration = {
        ...current,
        dimensions: nextDims,
        shape: { ...current.shape, controlPoints: updatedPoints },
      };

      const ok = tryCommit(candidate, true);
      if (ok) {
        const added =
          insertIndex !== undefined && insertIndex < updatedPoints.length
            ? updatedPoints[insertIndex]
            : updatedPoints[updatedPoints.length - 1];
        set({ selectedPointId: added.id, boundaryClosed: true });
      }
      return ok;
    },

    deleteControlPoint: (id) => {
      const current = get().config;
      if (current.shape.type !== 'freeform') return false;

      let updatedPoints: FreeformControlPoint[];
      try {
        updatedPoints = removeFreeformPoint(current.shape.controlPoints, id);
      } catch (err) {
        set({
          validationErrors: [
            {
              code: 'INVALID_BOUNDARY',
              canonicalCode: 'INVALID_BOUNDARY',
              severity: 'error',
              message: err instanceof Error ? err.message : String(err),
            },
          ],
        });
        return false;
      }

      const nextDims = computeFreeformBoundsDimensions(updatedPoints, current.dimensions);
      const ok = tryCommit(
        {
          ...current,
          dimensions: nextDims,
          shape: { ...current.shape, controlPoints: updatedPoints },
        },
        true,
      );
      if (ok && get().selectedPointId === id) {
        set({ selectedPointId: updatedPoints[0]?.id ?? null });
      }
      return ok;
    },

    previewControlPointMove: (id, pt) => {
      const current = get().config;
      if (current.shape.type !== 'freeform') return false;

      const draftPoints = moveFreeformPoint(current.shape.controlPoints, id, pt);
      const nextDims = computeFreeformBoundsDimensions(draftPoints, current.dimensions);
      const check = engine.generate({
        ...current,
        dimensions: nextDims,
        shape: { ...current.shape, controlPoints: draftPoints },
      });

      set({
        draftControlPoints: draftPoints,
        draftValid: check.ok,
        validationErrors: check.ok ? [] : check.errors,
        validationWarnings: check.warnings,
      });
      return check.ok;
    },

    commitControlPointMove: (id, pt) => {
      const current = get().config;
      if (current.shape.type !== 'freeform') return false;

      const nextPoints = moveFreeformPoint(current.shape.controlPoints, id, pt);
      const nextDims = computeFreeformBoundsDimensions(nextPoints, current.dimensions);
      const ok = tryCommit(
        {
          ...current,
          dimensions: nextDims,
          shape: { ...current.shape, controlPoints: nextPoints },
        },
        true,
      );

      if (!ok) {
        // Revert ghost draft while retaining validation error feedback.
        set({ draftControlPoints: null, draftValid: false });
      }
      return ok;
    },

    cancelControlPointDraft: () =>
      set({
        draftControlPoints: null,
        draftValid: true,
        validationErrors: [],
      }),

    moveControlPointNumeric: (id, pt) => {
      return get().commitControlPointMove(id, pt);
    },

    reorderControlPoint: (fromIndex, toIndex) => {
      const current = get().config;
      if (current.shape.type !== 'freeform') return false;
      try {
        const reordered = reorderFreeformPoints(
          current.shape.controlPoints,
          fromIndex,
          toIndex,
        );
        return tryCommit({
          ...current,
          shape: { ...current.shape, controlPoints: reordered },
        });
      } catch (err) {
        set({
          validationErrors: [
            {
              code: 'INVALID_BOUNDARY',
              canonicalCode: 'INVALID_BOUNDARY',
              severity: 'error',
              message: err instanceof Error ? err.message : String(err),
            },
          ],
        });
        return false;
      }
    },

    setBoundaryClosed: (closed) => set({ boundaryClosed: closed }),

    regenerate: () => {
      const current = get().config;
      set({ boundaryClosed: true });
      return tryCommit(current, false);
    },

    undo: () => {
      const { historyPast, historyFuture, config } = get();
      if (historyPast.length === 0) return;
      const previous = historyPast[historyPast.length - 1];
      const result = engine.generate(previous);
      set({
        config: clonePoolConfiguration(previous),
        geometryResult: result,
        draftControlPoints: null,
        draftValid: true,
        validationErrors: result.errors,
        validationWarnings: result.warnings,
        historyPast: historyPast.slice(0, -1),
        historyFuture: [clonePoolConfiguration(config), ...historyFuture.slice(0, MAX_HISTORY - 1)],
      });
    },

    redo: () => {
      const { historyPast, historyFuture, config } = get();
      if (historyFuture.length === 0) return;
      const next = historyFuture[0];
      const result = engine.generate(next);
      set({
        config: clonePoolConfiguration(next),
        geometryResult: result,
        draftControlPoints: null,
        draftValid: true,
        validationErrors: result.errors,
        validationWarnings: result.warnings,
        historyPast: [...historyPast.slice(-(MAX_HISTORY - 1)), clonePoolConfiguration(config)],
        historyFuture: historyFuture.slice(1),
      });
    },

    reset: () => {
      const next = createShapePreset('rectangle');
      tryCommit(next, true);
      set({
        selectedPointId: null,
        boundaryClosed: true,
        viewportOptions: { ...get().viewportOptions, addPointMode: false },
      });
    },

    setDisplayUnit: (unit) => set({ displayUnit: unit }),

    setRenderMode: (mode) =>
      set((state) => ({
        renderMode: mode,
        viewportOptions:
          mode === 'technical'
            ? {
                ...state.viewportOptions,
                showGrid: true,
                showAxes: true,
                showWireframe: true,
                showBoundaryOutlines: true,
                showDimensions: true,
              }
            : {
                ...state.viewportOptions,
                showGrid: false,
                showAxes: false,
                showWireframe: false,
                showBoundaryOutlines: false,
                showDimensions: false,
              },
      })),

    setCameraPreset: (preset) =>
      set((state) => ({
        cameraPreset: preset,
        cameraRequestToken: state.cameraRequestToken + 1,
      })),

    setWaterOptions: (patch) =>
      set((state) => ({
        waterOptions: { ...state.waterOptions, ...patch },
      })),

    setSectionView: (patch) =>
      set((state) => ({
        sectionView: { ...state.sectionView, ...patch },
      })),

    setMaterialOptions: (patch) =>
      set((state) => ({
        materialOptions: { ...state.materialOptions, ...patch },
      })),

    setViewportOption: (key, value) =>
      set((state) => ({
        viewportOptions: { ...state.viewportOptions, [key]: value },
      })),

    clearValidationErrors: () => set({ validationErrors: [] }),
  };
});
