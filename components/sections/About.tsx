import { site } from '@/content/site';
import { STOP } from '@/lib/stops';

/** Splits a sentence into lines of about equal length. */
function lines(text: string, count: number) {
  const words = text.split(' ');
  const goal = text.length / count;
  const out = [''];
  for (const w of words) {
    const now = out[out.length - 1];
    if (now && out.length < count && now.length + w.length / 2 > goal) out.push(w);
    else out[out.length - 1] = now ? `${now} ${w}` : w;
  }
  return out;
}

export function About() {
  const rows = lines(site.about.heading, 3);
  return (
    <section id="about" className="about" data-stop>
      <div className="panel" data-from={STOP.about}>
        <h2>
          {rows.map((r) => (
            // on the flat page each line grows from narrow to wide as it nears the middle of the screen
            <span key={r} className="stretch" data-track>
              {r}{' '}
            </span>
          ))}
        </h2>
        <div className="about-text">
          {site.about.body.map((p) => (
            <p key={p.slice(0, 20)}>{p}</p>
          ))}
        </div>
      </div>
    </section>
  );
}
