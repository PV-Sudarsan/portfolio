import { site } from '@/content/site';
import { STOP } from '@/lib/stops';
import { Skyline } from '../flat/Skyline';

export function Hero() {
  return (
    <section id="top" className="hero" data-stop data-track="hero">
      <Skyline />
      <div className="panel hero-in" data-from={STOP.top}>
        <h1 className="hero-role">
          <span className="sr-only">{site.name}, </span>
          {site.role}
        </h1>
        <p className="sr-only">Photo: {site.portrait.alt}.</p>
        <div className="hero-side">
          <p className="hero-tag">
            {site.tagline.map((line) => (
              <span key={line}>{line} </span>
            ))}
          </p>
          <p className="hero-go">
            <a className="btn" href="#contact">
              Contact me
            </a>
            <a className="btn btn-quiet" href={site.contact.resume} download>
              Download resume
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}
