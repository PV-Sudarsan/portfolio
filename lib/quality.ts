import type { Mode } from './store';

const KEY = 'sp-view';

export function savedView(): '3d' | 'flat' | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === '3d' || v === 'flat' ? v : null;
  } catch {
    return null;
  }
}

export function saveView(v: '3d' | 'flat') {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* storage is blocked: the choice lasts for this visit */
  }
}

/** True the first time the film opens in this tab. After that the entry starts just before its big moment. */
export function firstShow() {
  try {
    const seen = sessionStorage.getItem('sp-seen');
    sessionStorage.setItem('sp-seen', '1');
    return !seen;
  } catch {
    return true;
  }
}

/** The name of the graphics card, as far as the browser tells it. */
export function card(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
}

function graphics(): { ok: boolean; software: boolean } {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { ok: false, software: false };
    const name = card(gl);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { ok: true, software: /swiftshader|llvmpipe|software|basic render/i.test(name) };
  } catch {
    return { ok: false, software: false };
  }
}

/** Phones, tablets and small machines get the lighter 3D. */
export function tier(): 'full' | 'lite' {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const small = window.matchMedia('(max-width: 820px), (pointer: coarse)').matches;
  const weak = (nav.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4;
  return small || weak ? 'lite' : 'full';
}

/** Which view to open with. A saved choice wins, as long as the device can draw it. */
export function detectMode(): Mode {
  const gl = graphics();
  const saved = savedView();
  if (!gl.ok || saved === 'flat') return 'flat';
  if (saved === '3d') return tier();
  if (gl.software || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'flat';
  return tier();
}

/**
 * The most pictures a second this screen shows. Phones and laptops that save their battery often stop at 30. It is found out
 * behind the curtain, because once the film runs a screen that is held back and a film that is too slow look the same.
 */
export const display = { rate: 60 };

/** `gaps`: milliseconds from one picture to the next while little was going on. */
export function learnDisplay(gaps: number[]) {
  if (gaps.length < 24) return;
  // work only ever makes a gap longer, so the short ones tell. If even they differ, the machine was busy and nobody knows
  const short = [...gaps].sort((a, b) => a - b).slice(0, gaps.length >> 2);
  const middle = short[short.length >> 1];
  if (middle - short[0] < 2 && short[short.length - 1] - middle < 2) display.rate = 1000 / middle;
}
