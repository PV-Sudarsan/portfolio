'use client';
import { useEffect, useRef, useState } from 'react';
import { site } from '@/content/site';
import { setSoundEnabled } from '@/lib/audio';
import { saveView, tier } from '@/lib/quality';
import { scroll, useStore } from '@/lib/store';
import { keepPlace, PAGES, toFlat } from '@/lib/views';

/** Name, sections, sound, and the switch between the two views. Always on screen. */
export function Header() {
  const active = useStore((s) => s.active);
  const mode = useStore((s) => s.mode);
  const sound = useStore((s) => s.sound);
  const setSound = useStore((s) => s.setSound);
  const premiere = useStore((s) => s.premiere);
  const [menu, setMenu] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLElement>(null);
  const isFilm = mode === 'full' || mode === 'lite';

  useEffect(() => {
    if (!menu) return;
    const close = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenu(false);
      button.current?.focus();
    };
    window.addEventListener('keydown', close);
    // the list stands before its button in the page, so the next Tab would lead behind it
    list.current?.focus();
    return () => window.removeEventListener('keydown', close);
  }, [menu]);

  const swap = () => {
    saveView(isFilm ? 'flat' : '3d');
    setMenu(false);
    if (isFilm) return toFlat();
    keepPlace();
    premiere(tier());
  };

  return (
    <header
      className={`bar${menu ? ' is-open' : ''}`}
      // tabbing past the last button leads into the page, which the open list covers
      onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node) && setMenu(false)}
    >
      <a href="#top" className="bar-name" onClick={() => setMenu(false)}>
        {site.name}
      </a>
      <nav ref={list} id="pages" className="bar-pages" aria-label="Sections" tabIndex={-1}>
        <ul>
          {PAGES.map((p) => (
            <li key={p.id}>
              <a href={`#${p.id}`} aria-current={active >= p.from && active <= p.to ? 'true' : undefined} onClick={() => setMenu(false)}>
                {p.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="bar-tools">
        {isFilm && (
          <button
            type="button"
            className="tool tool-sound"
            aria-pressed={sound}
            onClick={() => {
              // at the title it plays the entry again, this time with the drums
              const again = !sound && scroll.t < 0.3 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
              setSoundEnabled(!sound, again);
              setSound(!sound);
              if (again) useStore.getState().replay();
            }}
          >
            <span className={`eq${sound ? ' is-on' : ''}`} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>Sound</span>
          </button>
        )}
        {/* there from the start, so the header does not jump when the view is known */}
        <button type="button" className="tool tool-view" onClick={swap} disabled={mode === 'pending'}>
          {isFilm ? 'Flat' : '3D'}
          <span> view</span>
        </button>
        <button ref={button} type="button" className="tool tool-menu" aria-expanded={menu} aria-controls="pages" onClick={() => setMenu(!menu)}>
          Menu
        </button>
      </div>
    </header>
  );
}
