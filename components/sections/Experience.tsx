import { securityHeading, site } from '@/content/site';
import { STOP } from '@/lib/stops';
import { Breach } from '../flat/Breach';
import { RaiseShield } from '../hud/RaiseShield';
import { Pipeline } from '../flat/Pipeline';
import { Slam } from '../flat/Slam';

/** Building, studying, the attack, and the turn to security. */
export function Experience() {
  const { build, route, blackout, shield } = site;
  return (
    <div id="experience">
      <section className="build" data-stop>
        <div className="panel" data-from={STOP.build}>
          <h2>{build.heading}</h2>
          <p className="lead">{build.intro}</p>
          <Pipeline />
          <dl className="points">
            {build.points.map((p) => (
              <div key={p.name}>
                <dt>{p.name}</dt>
                <dd>{p.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="route" data-stop>
        <div className="panel" data-from={STOP.route}>
          <h2>{route.heading}</h2>
          <ol className="stations">
            {route.stations.map((s) => (
              <li key={s.title} data-track>
                <span className="year" aria-hidden="true">
                  {s.year}
                </span>
                <div>
                  <h3>{s.title}</h3>
                  <p className="where">
                    {s.place}
                    <span>{s.period}</span>
                  </p>
                  <p>{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="blackout" data-stop data-track>
        <Breach />
        <div className="panel" data-from={STOP.blackout}>
          <h2>{blackout.heading}</h2>
          <p className="lead">{blackout.body}</p>
          <RaiseShield />
        </div>
      </section>

      <section className="shield" data-stop data-live>
        <Slam />
        <div className="panel" data-from={STOP.shield}>
          <h2>{shield.heading}</h2>
          <p className="lead">{shield.body}</p>
          <div className="job">
            <h3>{securityHeading()}</h3>
            <p className="where">
              {shield.job.company}
              <span>{shield.job.period}</span>
            </p>
            <ul>
              {shield.job.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
