'use client';

import * as THREE from 'three';

export type PoolTilePresetId =
  | 'ceramic-blue'
  | 'aqua-glass'
  | 'emerald-resort'
  | 'charcoal-slate';

export type CopingPresetId = 'travertine' | 'concrete' | 'bluestone';

export const POOL_TILE_PRESETS: Record<
  PoolTilePresetId,
  { label: string; base: string; accent: string; grout: string; defaultWater: string }
> = {
  'ceramic-blue': {
    label: 'Ceramic Blue',
    base: '#1d7db8',
    accent: '#2b9ad6',
    grout: '#cfe8f7',
    defaultWater: '#14b8e6',
  },
  'aqua-glass': {
    label: 'Aqua Glass',
    base: '#0d94a8',
    accent: '#22b8cf',
    grout: '#c8f1f5',
    defaultWater: '#22d3ee',
  },
  'emerald-resort': {
    label: 'Emerald',
    base: '#0f766e',
    accent: '#14b8a6',
    grout: '#c7ece8',
    defaultWater: '#10b981',
  },
  'charcoal-slate': {
    label: 'Charcoal Slate',
    base: '#334155',
    accent: '#475569',
    grout: '#64748b',
    defaultWater: '#0284c7',
  },
};

export const COPING_PRESETS: Record<
  CopingPresetId,
  { label: string; base: string; grain: string; roughness: number }
> = {
  travertine: { label: 'Travertine', base: '#dfd5c3', grain: '#cbbda5', roughness: 0.72 },
  concrete: { label: 'Concrete', base: '#b8bec7', grain: '#9aa3af', roughness: 0.85 },
  bluestone: { label: 'Bluestone', base: '#626d7a', grain: '#4d5764', roughness: 0.78 },
};

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function configureRepeat(tex: THREE.CanvasTexture, repeatX: number, repeatY: number, isColor: boolean) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Generates procedural pool mosaic tile albedo + bump CanvasTextures. */
export function createPoolTileTextures(
  presetId: PoolTilePresetId,
  repeatX = 4,
  repeatY = 4,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const preset = POOL_TILE_PRESETS[presetId];
  const size = 256;
  const cells = 8;
  const step = size / cells;
  const rand = mulberry32(42);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  ctx.fillStyle = preset.grout;
  ctx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#383838'; // recessed grout lines
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const shade = rand();
      ctx.fillStyle = shade > 0.55 ? preset.accent : preset.base;
      ctx.globalAlpha = 0.85 + shade * 0.15;
      ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
      bCtx.fillStyle = `rgb(${215 + Math.round(shade * 30)},${215 + Math.round(shade * 30)},${215 + Math.round(shade * 30)})`;
      bCtx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
    }
  }
  ctx.globalAlpha = 1;

  return {
    map: configureRepeat(new THREE.CanvasTexture(colorCanvas), repeatX, repeatY, true),
    bumpMap: configureRepeat(new THREE.CanvasTexture(bumpCanvas), repeatX, repeatY, false),
  };
}

/** Generates procedural stone/concrete albedo + bump CanvasTextures. */
export function createStoneTextures(
  baseHex: string,
  grainHex: string,
  repeatX = 3,
  repeatY = 3,
  seed = 17,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const rand = mulberry32(seed);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#a0a0a0';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.5;
    ctx.fillStyle = grainHex;
    ctx.globalAlpha = 0.08 + rand() * 0.14;
    ctx.fillRect(x, y, r, r);

    const g = 110 + Math.round(rand() * 80);
    bCtx.fillStyle = `rgb(${g},${g},${g})`;
    bCtx.globalAlpha = 0.35;
    bCtx.fillRect(x, y, r, r);
  }
  ctx.globalAlpha = 1;
  bCtx.globalAlpha = 1;

  return {
    map: configureRepeat(new THREE.CanvasTexture(colorCanvas), repeatX, repeatY, true),
    bumpMap: configureRepeat(new THREE.CanvasTexture(bumpCanvas), repeatX, repeatY, false),
  };
}

/** Generates a lightweight procedural tileable water ripple normal map. */
export function createWaterNormalMap(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const heightAt = (u: number, v: number) => {
    const a = u * Math.PI * 2;
    const b = v * Math.PI * 2;
    return (
      0.45 * Math.sin(a * 3 + b * 2) +
      0.3 * Math.cos(a * 2 - b * 5) +
      0.2 * Math.sin(a * 6 + b * 4) +
      0.15 * Math.cos(a * 5 - b * 3)
    );
  };

  const eps = 1 / size;
  const strength = 2.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const dx = (heightAt(u + eps, v) - heightAt(u - eps, v)) * strength;
      const dy = (heightAt(u, v + eps) - heightAt(u, v - eps)) * strength;
      const nz = 1.0;
      const len = Math.hypot(dx, dy, nz);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return configureRepeat(new THREE.CanvasTexture(canvas), 3, 3, false);
}

/** Generates a warm patio/lawn ground texture for Realistic mode. */
export function createGroundDeckTexture(): THREE.CanvasTexture {
  const size = 256;
  const rand = mulberry32(99);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c8c3b8';
  ctx.fillRect(0, 0, size, size);

  // Large architectural patio pavers
  ctx.strokeStyle = '#a8a296';
  ctx.lineWidth = 2;
  for (let p = 0; p < 4; p++) {
    const pos = p * 64;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
  }

  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rand() > 0.5 ? '#d8d3c8' : '#b2aca0';
    ctx.globalAlpha = 0.25;
    ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2 + rand() * 3);
  }
  ctx.globalAlpha = 1;

  return configureRepeat(new THREE.CanvasTexture(canvas), 18, 18, true);
}
