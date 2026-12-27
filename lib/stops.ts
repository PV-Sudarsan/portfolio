import { site } from '@/content/site';

/**
 * The stops of the film, in page order. Each one matches an element with
 * `data-stop` in app/page.tsx: when that element is centred on screen, the
 * camera is exactly at that stop.
 */
export const PROJECTS = site.projects.length;

export const STOP = {
  top: 0,
  about: 1,
  build: 2,
  route: 3,
  blackout: 4,
  shield: 5,
  soc: 6,
  vapt: 7,
  identity: 8,
  vaults: 9,
  toolkit: 10,
  /** First project; the others follow, one stop each. */
  projects: 11,
  proof: 11 + PROJECTS,
  contact: 12 + PROJECTS,
} as const;

export const STOP_COUNT = STOP.contact + 1;
