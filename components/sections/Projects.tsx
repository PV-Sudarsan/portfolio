import type { CSSProperties } from 'react';
import { site } from '@/content/site';
import { layout, type Width } from '@/lib/outline';
import { STOP } from '@/lib/stops';
import { Word } from '../flat/Word';
import { Cover } from './Cover';
import { OpenProject } from './OpenProject';

/** Widths of the containers on the flat page, in twelfths of a row. */
const SPAN = [5, 4, 3, 3, 4, 5, 4, 4, 4, 6, 6];

/** The projects, each one a shipping container you can open. */
export function Projects() {
  return (
    <section id="projects" className="yard" aria-labelledby="projects-title">
      <header className="yard-head">
        <h2 id="projects-title">{site.yard.heading}</h2>
        <p className="lead">{site.yard.body}</p>
      </header>
      <ol className="crates">
        {site.projects.map((p, i) => {
          const span = SPAN[i % SPAN.length];
          // the widest cut of the title face that still leaves the letters a good height
          const cut: Width = layout(p.paint, 'wide').width < span * 1.75 ? 'wide' : layout(p.paint, 'mid').width < span * 1.9 ? 'mid' : 'tower';
          return (
            <li key={p.slug} id={`project-${p.slug}`} data-stop style={{ '--span': span, '--i': i } as CSSProperties}>
              <div className="panel" data-from={STOP.projects + i}>
                <h3>{p.name}</h3>
                <p className="line">{p.line}</p>
                <OpenProject slug={p.slug} className="crate">
                  <span className="sr-only">Open {p.name}</span>
                  <span className="crate-in" aria-hidden="true">
                    <Cover kind={p.cover} />
                  </span>
                  <span className="crate-side" aria-hidden="true">
                    <Word text={p.paint} width={cut} start />
                    <span className="crate-note">{p.field}</span>
                  </span>
                  <span className="btn crate-open" aria-hidden="true">
                    Open
                  </span>
                </OpenProject>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
