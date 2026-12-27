import { site } from '@/content/site';
import { coverSvg } from '@/lib/covers';

export const dynamic = 'force-static';
export const dynamicParams = false;

const kinds = [...new Set(site.projects.map((p) => p.cover))];
export const generateStaticParams = () => kinds.map((k) => ({ file: `${k}.svg` }));

/** The project drawings, written out as plain SVG files at build time. */
export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const kind = kinds.find((k) => `${k}.svg` === file);
  if (!kind) return new Response(null, { status: 404 });
  return new Response(coverSvg(kind), { headers: { 'content-type': 'image/svg+xml' } });
}
