'use client';
import { Fragment, useEffect, useRef } from 'react';
import { site } from '@/content/site';
import { cue } from '@/lib/audio';
import { film, goToStop, stay } from '@/lib/film';
import { STOP } from '@/lib/stops';
import { useStore } from '@/lib/store';
import { Cover } from '../sections/Cover';

/** One open project: its drawing, what it is, and its link when there is one. */
export function ProjectPanel() {
  const slug = useStore((s) => s.slug);
  const panel = useStore((s) => s.panel);
  const open = useStore((s) => s.open);
  const close = useStore((s) => s.close);
  const ref = useRef<HTMLDialogElement>(null);
  /** The project shown last. Its own button gets the focus when the panel closes. */
  const last = useRef<string | null>(null);
  const stepped = useRef(false);
  /** The moment of the film it was opened at. */
  const from = useRef(film.at);
  const i = site.projects.findIndex((p) => p.slug === slug);
  const project = site.projects[i];

  useEffect(() => {
    if (slug && !last.current) cue('open');
    if (slug) last.current = slug;
  }, [slug]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (panel && !d.open) {
      from.current = film.at;
      d.showModal();
    }
    if (!panel && d.open) d.close();
    if (!panel && !slug && last.current) {
      const button = document.querySelector<HTMLElement>(`[data-project="${last.current}"]`);
      const at = site.projects.findIndex((p) => p.slug === last.current);
      last.current = null;
      button?.focus({ preventScroll: true });
      if (useStore.getState().mode === 'flat') button?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      // closing a dialog hands the focus to the button that opened it, and the camera follows. Call it back
      else if (stepped.current) goToStop(STOP.projects + at, true);
      // some browsers let a swipe over the project move the page behind it. The film goes on where it stopped
      else {
        film.at = from.current;
        stay();
      }
      stepped.current = false;
    }
  }, [panel, slug]);

  const step = (n: number) => {
    const at = (i + n + site.projects.length) % site.projects.length;
    stepped.current = true;
    open(site.projects[at].slug, true);
    // the camera waits at the same container, for when this closes
    if (useStore.getState().mode !== 'flat') goToStop(STOP.projects + at, true);
  };

  return (
    <dialog
      ref={ref}
      className="project"
      data-lenis-prevent
      aria-labelledby="project-name"
      onCancel={(e) => {
        e.preventDefault();
        cue('close');
        close();
      }}
      onClick={(e) => {
        // a click on the backdrop lands on the dialog itself
        if (e.target === ref.current) close();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') step(1);
        if (e.key === 'ArrowLeft') step(-1);
      }}
    >
      {project && (
        <div className="project-in">
          <Cover key={project.slug} kind={project.cover} className="project-cover" />
          <div className="project-text">
            <p className="project-field">{project.field}</p>
            <h2 id="project-name">
              {/* words stay whole, so "E-commerce" never breaks at its hyphen */}
              {project.name.split(' ').map((w, i) => (
                <Fragment key={i}>
                  {i > 0 && ' '}
                  <span>{w}</span>
                </Fragment>
              ))}
            </h2>
            <p className="project-line">{project.line}</p>
            {project.link && (
              <a className="btn" href={project.link} target="_blank" rel="noreferrer">
                Visit {project.name}
              </a>
            )}
          </div>
          <div className="project-nav">
            <button type="button" className="tool" onClick={() => step(-1)}>
              Previous
            </button>
            <button type="button" className="tool" onClick={() => step(1)}>
              Next
            </button>
            <button
              type="button"
              className="tool project-close"
              onClick={() => {
                cue('close');
                close();
              }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
