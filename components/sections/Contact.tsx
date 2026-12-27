import { site } from '@/content/site';
import { STOP } from '@/lib/stops';
import { Dusk } from '../flat/Dusk';

export function Contact() {
  const { contact, finale } = site;
  return (
    <section id="contact" className="contact" data-stop>
      <Dusk />
      <div className="panel" data-from={STOP.contact}>
        <h2>{finale.heading}</h2>
        <p className="lead">{finale.body}</p>
        <p className="mail">
          <a href={`mailto:${contact.email}`}>{contact.email}</a>
        </p>
        <p className="contact-go">
          {contact.phone && (
            <a className="btn" href={`tel:${contact.phone.replace(/[^+\d]/g, '')}`}>
              Call {contact.phone}
            </a>
          )}
          <a className="btn" href={contact.linkedin} target="_blank" rel="noreferrer">
            LinkedIn
          </a>
          <a className="btn btn-quiet" href={contact.resume} download>
            Download resume
          </a>
        </p>
      </div>
    </section>
  );
}
