import type { Project } from '@/content/site';

/** A project's drawing. Decorative: the name and description are always next to it. */
export function Cover({ kind, className }: { kind: Project['cover']; className?: string }) {
  return <img className={className} src={`/covers/${kind}.svg`} alt="" width={640} height={400} loading="lazy" decoding="async" />;
}
