import * as THREE from 'three';
import { FACES, layout, type Width } from './outline';

export { layout, paint, type Width } from './outline';

function shapesOf(ch: string, width: Width): THREE.Shape[] {
  const g = FACES[width].g[ch];
  if (!g) return [];
  const path = new THREE.ShapePath();
  for (const m of g.d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    const n = m[2].trim().split(' ').map(Number);
    if (m[1] === 'M') path.moveTo(n[0], n[1]);
    else if (m[1] === 'L') path.lineTo(n[0], n[1]);
    else if (m[1] === 'Q') path.quadraticCurveTo(n[0], n[1], n[2], n[3]);
    else if (m[1] === 'C') path.bezierCurveTo(n[0], n[1], n[2], n[3], n[4], n[5]);
  }
  return path.toShapes();
}

export interface Letter {
  ch: string;
  /** Left edge, in capital heights. */
  x: number;
  w: number;
  geometry: THREE.ExtrudeGeometry;
}

/** Solid letters, each its own geometry, sitting on y = 0 with the front face toward +Z. */
export function letters(text: string, opts: { width?: Width; depth?: number; bevel?: number; tracking?: number; curves?: number } = {}): { letters: Letter[]; width: number } {
  const { width = 'mid', depth = 0.3, bevel = 0.02, tracking = 0.04, curves = 8 } = opts;
  const l = layout(text, width, tracking);
  return {
    width: l.width,
    letters: l.letters.map(({ ch, x, w }) => {
      const geometry = new THREE.ExtrudeGeometry(shapesOf(ch, width), {
        depth,
        curveSegments: curves,
        bevelEnabled: bevel > 0,
        bevelThickness: bevel,
        bevelSize: bevel * 0.8,
        bevelOffset: -bevel * 0.8,
        bevelSegments: 2,
      });
      geometry.translate(0, 0, -depth);
      return { ch, x, w, geometry };
    }),
  };
}
