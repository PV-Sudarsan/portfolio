import { site } from '@/content/site';
import { Word } from '@/components/flat/Word';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main className="lost">
      <Word text="404" width="wide" className="lost-number" />
      <h1>This street has no houses on it.</h1>
      <p>There is no page at this address. It may have moved, or it was never built.</p>
      <p>
        {/* a full load on purpose, so the opening plays */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="btn" href="/">
          Go to {site.name}
        </a>
      </p>
    </main>
  );
}
