import { FlatMotion } from '@/components/flat/FlatMotion';
import { About } from '@/components/sections/About';
import { Contact } from '@/components/sections/Contact';
import { Experience } from '@/components/sections/Experience';
import { Guard } from '@/components/sections/Guard';
import { Hero } from '@/components/sections/Hero';
import { Projects } from '@/components/sections/Projects';
import { Proof } from '@/components/sections/Proof';
import { Toolkit } from '@/components/sections/Toolkit';
import { Shell } from '@/components/Shell';

/**
 * One page, two views. The words are the same HTML in both; app/film.css lays
 * them over the 3D film, app/flat.css turns them into the flat page. The order
 * of the [data-stop] elements has to match lib/stops.ts.
 */
export default function Page() {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Shell />
      <FlatMotion />
      <main id="main" tabIndex={-1}>
        <Hero />
        <About />
        <Experience />
        <Guard />
        <Toolkit />
        <Projects />
        <Proof />
        <Contact />
      </main>
    </>
  );
}
