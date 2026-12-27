import { STOP_COUNT } from '@/lib/stops';
import { FINALE } from './finale';
import { IDENTITY } from './identity';
import { OPEN } from './open';
import { RACK_SHOT } from './rack';
import { SOC } from './soc';
import { STREETS } from './streets';
import { TURN } from './turn';
import type { Shot } from './types';
import { VAPT } from './vapt';
import { VAULTS } from './vaults';
import { YARD_SHOTS } from './yard';

const all = { ...OPEN, ...STREETS, ...TURN, ...SOC, ...VAPT, ...IDENTITY, ...VAULTS, ...RACK_SHOT, ...YARD_SHOTS, ...FINALE };

/** Every camera position in the film, in order. */
export const SHOTS: Shot[] = Array.from({ length: STOP_COUNT }, (_, i) => all[i]);
