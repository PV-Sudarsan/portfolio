import { setSoundEnabled } from './audio';
import { film } from './film';
import { STOP } from './stops';
import { useStore } from './store';

/** The sections in the header, and the stops of the film that belong to each. */
export const PAGES = [
  { id: 'about', label: 'About', from: STOP.about, to: STOP.about },
  { id: 'experience', label: 'Experience', from: STOP.build, to: STOP.shield },
  { id: 'security', label: 'Security', from: STOP.soc, to: STOP.vaults },
  { id: 'skills', label: 'Skills', from: STOP.toolkit, to: STOP.toolkit },
  { id: 'projects', label: 'Projects', from: STOP.projects, to: STOP.proof - 1 },
  { id: 'contact', label: 'Contact', from: STOP.contact, to: STOP.contact },
];

/** Remembers the section on screen, so the other view opens at the same subject. */
export function keepPlace() {
  const { active } = useStore.getState();
  film.place = PAGES.find((p) => active >= p.from && active <= p.to)?.id ?? (active === STOP.proof ? 'certificates' : 'top');
}

/** Ends the film, whoever asks for it: the visitor, a crash, or a graphics card that gave up. */
export function toFlat() {
  const s = useStore.getState();
  if (s.mode === 'flat') return;
  keepPlace();
  setSoundEnabled(false);
  s.setSound(false);
  // on the way into a project: there is no camera to arrive any more. One that is open stays open
  if (!s.panel) s.close();
  // the flat page has its own shield to raise
  s.setRaise(0, false);
  s.setMode('flat');
}
