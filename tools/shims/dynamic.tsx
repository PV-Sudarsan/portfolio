import { lazy, Suspense, type ComponentType } from 'react';

/** Stand-in for next/dynamic in tools/page.mjs. */
export default function dynamic(load: () => Promise<{ default: ComponentType }>) {
  const Lazy = lazy(load);
  return function Dynamic() {
    return (
      <Suspense fallback={null}>
        <Lazy />
      </Suspense>
    );
  };
}
