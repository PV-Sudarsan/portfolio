import { site } from '@/content/site';
import { STOP } from '@/lib/stops';

/** Everything on the shelf, one blade per group. */
export function Toolkit() {
  return (
    <section id="skills" className="toolkit" data-stop>
      <div className="panel" data-from={STOP.toolkit}>
        <h2>{site.toolkit.heading}</h2>
        <ul className="rack">
          {site.toolkit.groups.map((g) => (
            <li key={g.name} className="blade" data-live>
              <h3>{g.name}</h3>
              <ul>
                {g.items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
              <span className="leds" aria-hidden="true" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
