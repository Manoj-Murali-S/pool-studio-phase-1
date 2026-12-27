'use client';

import dynamic from 'next/dynamic';
import { StudioInspector } from './StudioInspector';

const PoolViewport = dynamic(
  () => import('@/components/viewport/PoolViewport').then((mod) => mod.PoolViewport),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full flex-1 items-center justify-center bg-slate-950 text-xs text-slate-400">
        Initializing 3D Viewport…
      </div>
    ),
  },
);

export function PoolStudioApp() {
  return (
    <main className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 md:flex-row">
      <StudioInspector />
      <PoolViewport />
    </main>
  );
}
