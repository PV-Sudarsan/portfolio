'use client';
import type { ReactNode } from 'react';
import { useStore } from '@/lib/store';

/** Opens a project. In the film the camera flies into its container first. */
export function OpenProject({ slug, className, children }: { slug: string; className?: string; children: ReactNode }) {
  const open = useStore((s) => s.open);
  const setHover = useStore((s) => s.setHover);
  return (
    <button
      data-project={slug}
      type="button"
      className={className}
      aria-haspopup="dialog"
      onClick={() => open(slug, useStore.getState().mode === 'flat')}
      onPointerEnter={() => setHover(slug)}
      onPointerLeave={() => setHover(null)}
      onFocus={() => setHover(slug)}
      onBlur={() => setHover(null)}
    >
      {children}
    </button>
  );
}
