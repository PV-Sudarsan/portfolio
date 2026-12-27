import { site } from '@/content/site';
import { STOP } from '@/lib/stops';
import { Score } from '../flat/Score';

export function Proof() {
  const { proof } = site;
  return (
    <section id="certificates" className="proof" data-stop data-live>
      <Score />
      <div className="panel" data-from={STOP.proof}>
        <h2>{proof.heading}</h2>
        <p className="lead">{proof.body}</p>
        <ul className="papers">
          {proof.certificates.map((c) => (
            <li key={c.name}>
              <h3>{c.name}</h3>
              <p>{c.by}</p>
            </li>
          ))}
        </ul>
        <ul className="awards">
          {proof.awards.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
