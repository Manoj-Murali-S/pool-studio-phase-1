import { beforeEach, describe, expect, it } from 'vitest';
import { usePoolStudioStore } from './poolStudioStore';

describe('usePoolStudioStore — Phase 6 state & validation integration', () => {
  beforeEach(() => {
    usePoolStudioStore.getState().reset();
    usePoolStudioStore.setState({ historyPast: [], historyFuture: [], validationErrors: [] });
  });

  it('switches cleanly across all 6 pool shapes with valid geometry results', () => {
    const shapes = ['rectangle', 'square', 'circle', 'oval', 'l-shape', 'freeform'] as const;
    for (const s of shapes) {
      usePoolStudioStore.getState().selectShape(s);
      const state = usePoolStudioStore.getState();
      expect(state.config.shape.type).toBe(s);
      expect(state.geometryResult.ok).toBe(true);
      expect(state.validationErrors).toEqual([]);
    }
  });

  it('keeps UI-only toggles from regenerating geometry', () => {
    const before = usePoolStudioStore.getState().geometryResult;
    usePoolStudioStore.getState().setDisplayUnit('ft-in');
    usePoolStudioStore.getState().setViewportOption('showWireframe', true);
    usePoolStudioStore.getState().setViewportOption('showGrid', false);
    const after = usePoolStudioStore.getState().geometryResult;

    expect(after).toBe(before); // exact same object reference — no regeneration!
    expect(usePoolStudioStore.getState().config.units).toBe('m'); // canonical storage stays metres
  });

  it('synchronises square side length and circle diameter/radius automatically', () => {
    usePoolStudioStore.getState().selectShape('square');
    expect(usePoolStudioStore.getState().updateDimensions({ length: 7 })).toBe(true);
    expect(usePoolStudioStore.getState().config.dimensions.width).toBe(7);

    usePoolStudioStore.getState().selectShape('circle');
    expect(usePoolStudioStore.getState().updateCircleParams({ radius: 4 })).toBe(true);
    expect(usePoolStudioStore.getState().config.dimensions.length).toBe(8);
    expect(usePoolStudioStore.getState().config.dimensions.width).toBe(8);
  });

  it('blocks invalid dimensions without corrupting committed configuration', () => {
    const beforeLength = usePoolStudioStore.getState().config.dimensions.length;
    const ok = usePoolStudioStore.getState().updateDimensions({ wallThickness: 1.99 });
    expect(ok).toBe(false);
    expect(usePoolStudioStore.getState().config.dimensions.length).toBe(beforeLength);
    expect(usePoolStudioStore.getState().config.dimensions.wallThickness).toBe(0.2);
    expect(usePoolStudioStore.getState().validationErrors.length).toBeGreaterThan(0);
  });

  it('supports freeform point add, live invalid drag preview, revert, commit, reorder, and delete', () => {
    usePoolStudioStore.getState().selectShape('freeform');
    const initialCount =
      usePoolStudioStore.getState().config.shape.type === 'freeform'
        ? (usePoolStudioStore.getState().config.shape as { controlPoints: unknown[] }).controlPoints.length
        : 0;
    expect(initialCount).toBe(7);

    // Add a valid point along the left edge between pt-1 (-4.5, -2.5) and pt-2 (-3.5, 2.5)
    expect(usePoolStudioStore.getState().addControlPoint({ x: -4.2, z: 0.0 }, 1)).toBe(true);
    const shapeAfterAdd = usePoolStudioStore.getState().config.shape;
    if (shapeAfterAdd.type !== 'freeform') throw new Error('Expected freeform');
    expect(shapeAfterAdd.controlPoints).toHaveLength(8);

    const addedId = shapeAfterAdd.controlPoints[1].id!;
    const originalX = shapeAfterAdd.controlPoints[1].x;

    // Preview a wildly invalid self-intersecting move -> draftValid=false, committed config unchanged!
    const validPreview = usePoolStudioStore.getState().previewControlPointMove(addedId, { x: 5, z: 4 });
    expect(validPreview).toBe(false);
    expect(usePoolStudioStore.getState().draftValid).toBe(false);

    // Attempting to commit that invalid drag fails and reverts draft cleanly
    const committedBad = usePoolStudioStore.getState().commitControlPointMove(addedId, { x: 5, z: 4 });
    expect(committedBad).toBe(false);
    expect(usePoolStudioStore.getState().draftControlPoints).toBeNull();
    const shapeAfterRevert = usePoolStudioStore.getState().config.shape;
    if (shapeAfterRevert.type !== 'freeform') throw new Error('Expected freeform');
    expect(shapeAfterRevert.controlPoints[1].x).toBe(originalX);

    // Valid numeric reposition commits cleanly
    expect(usePoolStudioStore.getState().moveControlPointNumeric(addedId, { x: -4.8, z: 0.0 })).toBe(true);

    // Delete restores original 7-point perimeter
    expect(usePoolStudioStore.getState().deleteControlPoint(addedId)).toBe(true);
    const finalShape = usePoolStudioStore.getState().config.shape;
    if (finalShape.type !== 'freeform') throw new Error('Expected freeform');
    expect(finalShape.controlPoints).toHaveLength(7);
  });

  it('supports undo and redo snapshots', () => {
    usePoolStudioStore.getState().updateDimensions({ length: 12 });
    expect(usePoolStudioStore.getState().config.dimensions.length).toBe(12);

    usePoolStudioStore.getState().undo();
    expect(usePoolStudioStore.getState().config.dimensions.length).toBe(8);

    usePoolStudioStore.getState().redo();
    expect(usePoolStudioStore.getState().config.dimensions.length).toBe(12);
  });

  it('preserves config, geometryResult, and undo history when switching Realistic/Technical mode or view settings', () => {
    const beforeConfig = usePoolStudioStore.getState().config;
    const beforeResult = usePoolStudioStore.getState().geometryResult;
    const beforePastLen = usePoolStudioStore.getState().historyPast.length;

    usePoolStudioStore.getState().setRenderMode('technical');
    expect(usePoolStudioStore.getState().renderMode).toBe('technical');
    expect(usePoolStudioStore.getState().viewportOptions.showWireframe).toBe(true);
    expect(usePoolStudioStore.getState().viewportOptions.showDimensions).toBe(true);
    expect(usePoolStudioStore.getState().viewportOptions.showBoundaryOutlines).toBe(true);

    usePoolStudioStore.getState().setCameraPreset('top');
    usePoolStudioStore.getState().setWaterOptions({ color: '#0ea5e9', opacity: 0.45, waterlineDrop: 0.2 });
    usePoolStudioStore.getState().setMaterialOptions({ tilePreset: 'emerald-resort', copingPreset: 'bluestone' });
    usePoolStudioStore.getState().setSectionView({ enabled: true, axis: 'x', positionRatio: 0.45 });
    usePoolStudioStore.getState().setRenderMode('realistic');

    const after = usePoolStudioStore.getState();
    expect(after.config).toBe(beforeConfig); // exact same reference
    expect(after.geometryResult).toBe(beforeResult); // zero geometry regeneration!
    expect(after.historyPast.length).toBe(beforePastLen);
  });
});
