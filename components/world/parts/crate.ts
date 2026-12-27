import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { layout, paint, type Width } from '@/lib/glyphs';
import { seeded } from '@/lib/world';

/**
 * A shipping container. Length runs along X, the origin is the middle of its
 * floor. Material group 0 is the two painted long sides (uv 0..1 across each),
 * group 1 is the frame, roof, floor and ends.
 */
export function crateGeometry(l = 12, h = 4.4, d = 4.4): THREE.BufferGeometry {
  const post = 0.2;
  const deep = 0.1;
  const inner = l - post * 2;
  const ribs = Math.max(6, Math.round(inner / 0.46));
  const step = inner / ribs;
  // one rib seen from above: flat, slope in, flat, slope out
  const profile: [number, number][] = [];
  for (let i = 0; i < ribs; i++) {
    const x = -inner / 2 + i * step;
    profile.push([x, 0], [x + step * 0.32, 0], [x + step * 0.5, -deep], [x + step * 0.82, -deep]);
  }
  profile.push([inner / 2, 0]);
  const side = (front: boolean) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const s = front ? 1 : -1;
    for (let i = 0; i < profile.length - 1; i++) {
      const [x0, z0] = profile[i];
      const [x1, z1] = profile[i + 1];
      const y0 = post;
      const y1 = h - post;
      const a = [x0 * s, y0, (d / 2 + z0) * s];
      const b = [x1 * s, y0, (d / 2 + z1) * s];
      const c = [x1 * s, y1, (d / 2 + z1) * s];
      const e = [x0 * s, y1, (d / 2 + z0) * s];
      pos.push(...a, ...b, ...c, ...a, ...c, ...e);
      const u0 = x0 / inner + 0.5;
      const u1 = x1 / inner + 0.5;
      uv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };
  const block = (w: number, hh: number, dd: number, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(w, hh, dd).toNonIndexed();
    g.translate(x, y, z);
    return g;
  };
  const frame: THREE.BufferGeometry[] = [];
  for (const z of [d / 2 - post / 2, -d / 2 + post / 2]) {
    frame.push(block(l, post, post, 0, post / 2, z), block(l, post, post, 0, h - post / 2, z));
    for (const x of [l / 2 - post / 2, -l / 2 + post / 2]) frame.push(block(post, h, post * 1.05, x, h / 2, z));
  }
  frame.push(block(l - 0.04, 0.06, d - 0.04, 0, h - 0.08, 0), block(l - 0.04, 0.06, d - 0.04, 0, 0.08, 0));
  for (const x of [l / 2 - 0.08, -l / 2 + 0.08]) {
    frame.push(block(0.08, h - 0.1, d - 0.1, x, h / 2, 0));
    // door bars on the ends
    for (const z of [-0.3, -0.12, 0.12, 0.3]) frame.push(block(0.1, h * 0.86, 0.07, x + Math.sign(x) * 0.07, h / 2, z * d));
  }
  const painted = mergeGeometries([side(true), side(false)]);
  const rest = mergeGeometries(frame);
  const out = mergeGeometries([painted, rest], true);
  return out;
}

/**
 * Paint for the long sides. `map` is the colour, `glow` is white where the
 * lettering is, for use as an emissive map. `tone` is a dark violet steel.
 */
export function cratePaint(o: { text: string; note?: string; tone?: string; ink?: string; width?: Width; px?: number; seed?: number; ratio?: number }) {
  const { text, note = '', tone = '#2B1550', ink = '#EBDDFF', px = 1536, seed = 1, ratio = 2.9 } = o;
  const w = px;
  const h = Math.round(px / ratio);
  const rnd = seeded(seed * 7919 + 13);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  x.fillStyle = tone;
  x.fillRect(0, 0, w, h);
  // sun-faded top, dirty bottom, streaks running down from the roof rail
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(190,150,255,.16)');
  g.addColorStop(0.35, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(3,0,12,.62)');
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const sx = rnd() * w;
    const sh = h * (0.15 + rnd() * 0.75);
    const s = x.createLinearGradient(0, 0, 0, sh);
    const dark = rnd() > 0.35;
    s.addColorStop(0, dark ? `rgba(4,0,14,${0.1 + rnd() * 0.26})` : `rgba(214,190,255,${0.03 + rnd() * 0.07})`);
    s.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = s;
    x.fillRect(sx, 0, 1 + rnd() * w * 0.006, sh);
  }
  // the widest cut of the title face that still fits
  const pad = w * 0.055;
  const cut: Width = o.width ?? (text.length <= 7 ? 'wide' : text.length <= 10 ? 'mid' : 'tower');
  const size = Math.min(((w - pad * 2) / layout(text, cut, 0.05).width), h * (note ? 0.5 : 0.56));
  const tw = layout(text, cut, 0.05).width * size;
  const base = h * (note ? 0.6 : 0.5) + (note ? 0 : size / 2);
  const mask = document.createElement('canvas');
  mask.width = w >> 1;
  mask.height = h >> 1;
  const m = mask.getContext('2d')!;
  m.scale(0.5, 0.5);
  m.fillStyle = '#fff';
  x.fillStyle = ink;
  for (const k of [x, m]) {
    paint(k, text, (w - tw) / 2, base, size, cut, 0.05);
    if (note) {
      const n = Math.min(h * 0.105, (w - pad * 2) / layout(note, 'mid', 0.08).width);
      paint(k, note, (w - tw) / 2, h * 0.84, n, 'mid', 0.08);
    }
  }
  // worn paint: chips take the lettering back to steel
  x.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 420; i++) {
    x.fillStyle = `rgba(20,8,44,${0.2 + rnd() * 0.5})`;
    const r = 0.6 + rnd() * rnd() * w * 0.0032;
    x.fillRect(rnd() * w, rnd() * h, r * (1 + rnd() * 3), r);
  }
  x.globalCompositeOperation = 'source-over';
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const glow = new THREE.CanvasTexture(mask);
  glow.anisotropy = 4;
  return { map, glow };
}
