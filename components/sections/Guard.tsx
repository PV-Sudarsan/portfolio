import { site } from '@/content/site';
import { STOP } from '@/lib/stops';
import { BadgeGate, Doors, HouseTour, ScreenWall } from '../flat/guard';

/** What the security work is about, in four scenes. */
export function Guard() {
  const { soc, vapt, identity, vaults } = site.guard;
  return (
    <section id="security" className="guard" aria-labelledby="security-title">
      <h2 id="security-title" className="sr-only">
        Security work
      </h2>

      <article className="plate plate-soc" data-stop data-live data-tilt>
        <ScreenWall />
        <div className="panel" data-from={STOP.soc}>
          <h3>{soc.heading}</h3>
          <p className="what">{soc.name}</p>
          <p>{soc.body}</p>
          <p className="fine">{soc.demo}</p>
        </div>
      </article>

      <article className="plate plate-vapt" data-stop data-live data-tilt>
        <HouseTour tools={vapt.tools} />
        <div className="panel" data-from={STOP.vapt}>
          <h3>{vapt.heading}</h3>
          <p className="what">{vapt.name}</p>
          <p>{vapt.body}</p>
          <p className="fine">Tools: {new Intl.ListFormat('en-GB').format(vapt.tools)}.</p>
        </div>
      </article>

      <article className="plate plate-identity" data-stop data-live data-tilt>
        <BadgeGate />
        <div className="panel" data-from={STOP.identity}>
          <h3>{identity.heading}</h3>
          <p className="what">{identity.name}</p>
          <p>{identity.body}</p>
        </div>
      </article>

      <article className="plate plate-vaults" data-stop data-live data-tilt>
        <Doors names={vaults.doors} />
        <div className="panel" data-from={STOP.vaults}>
          <h3>{vaults.heading}</h3>
          <p className="what">{vaults.name}</p>
          <p>{vaults.body}</p>
        </div>
      </article>
    </section>
  );
}
