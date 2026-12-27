import * as THREE from 'three';
import { distances } from '@/lib/distance';
import { paint, type Width } from '@/lib/glyphs';

/**
 * What the big steel words share: SUDARSAN, DEVSECOPS and 1000. A distance
 * field of the word gives the chiselled slope of the faces, the light lines
 * along the edges, and the shadows and reflections on the floor.
 */
export interface Field {
  /** Metres inside the letters; red is one group of letters, green the other. */
  uField: { value: THREE.DataTexture };
  /** Left, bottom, and one over the width and height, all in metres. */
  uBox: { value: THREE.Vector4 };
}

export interface Part {
  text: string;
  /** Left end and capital height, in metres. */
  at: number;
  cap: number;
  /** 0 for red, 1 for green. */
  group: 0 | 1;
}

/** `box` is left, right and top in metres; the bottom is 0. `scale` is pixels per metre. */
export function makeField(parts: Part[], face: Width, tracking: number, box: [number, number, number], scale: number, margin = 4): Field {
  const x0 = box[0] - margin;
  const w = Math.ceil((box[1] - box[0] + margin * 2) * scale);
  const h = Math.ceil((box[2] + margin * 2) * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const half = new Uint16Array(w * h * 2);
  for (const group of [0, 1] as const) {
    const mine = parts.filter((p) => p.group === group);
    ctx.clearRect(0, 0, w, h);
    mine.forEach((p) => paint(ctx, p.text, (p.at - x0) * scale, h - margin * scale, p.cap * scale, face, tracking));
    const far = mine.length ? distances(ctx.getImageData(0, 0, w, h).data, w, h) : null;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) half[(y * w + x) * 2 + group] = THREE.DataUtils.toHalfFloat(far ? far[(h - 1 - y) * w + x] / scale : -margin);
    }
  }
  const map = new THREE.DataTexture(half, w, h, THREE.RGFormat, THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return { uField: { value: map }, uBox: { value: new THREE.Vector4(x0, -margin, scale / w, scale / h) } };
}

/**
 * Turns a standard metal into chiselled steel. Letters are built in metres with
 * capitals about 9 m high; scale the mesh for any other size. In `surface` and
 * `light` the shader knows: vP (place in the word), vWp (place in the world),
 * dIn (metres inside the letter), plate / wall / bevel (which part of the letter
 * this is), rimmed (inside the flat frame) and brushed (the grain).
 */
export function chisel(
  m: THREE.MeshStandardMaterial,
  own: Record<string, { value: unknown }>,
  o: {
    /** Declarations, and a function `float inside(vec2 p)`: metres inside the letters. */
    head: string;
    /** Extra vertex attributes and varyings, and code that may move `transformed`. */
    attributes?: string;
    move?: string;
    /** How wide the flat frame round each letter is, in metres: from, to. */
    frame: string;
    /** How steep the ridges are. */
    ridge: string;
    surface: string;
    light: string;
  },
) {
  // three.js tells programs apart by the text of the function below, which is the same for every word
  const key = Object.values(o).join('\n');
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vP; centroid varying vec3 vPn; centroid varying vec3 vWp;\n${o.attributes ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvP = position; vPn = normal;\n${o.move ?? ''}\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vP; centroid varying vec3 vPn; centroid varying vec3 vWp;\nuniform mat3 normalMatrix;\n${o.head}`)
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float dIn = inside(vP.xy);
        vec2 slope = vec2(inside(vP.xy + vec2(.12, 0.)) - inside(vP.xy - vec2(.12, 0.)), inside(vP.xy + vec2(0., .12)) - inside(vP.xy - vec2(0., .12))) / .24;
        float plate = step(.93, vPn.z);
        float wall = 1. - smoothstep(.04, .2, abs(vPn.z));
        float bevel = (1. - plate) * (1. - wall) * step(0., vPn.z);
        vec2 frame = ${o.frame};
        float rimmed = smoothstep(frame.x, frame.y, dIn) * plate;
        /* brushed steel: each grain fades out before it gets finer than a pixel */
        float fine = fwidth(vP.y) * 38., soft = fwidth(vP.y) * 9.;
        float brushed = .5 + (vnoise(vec2(vP.x * 2.4, vP.y * 38.)) - .5) * .5 * smoothstep(.8, .3, fine)
          + (vnoise(vec2(vP.x * .9 + 7., vP.y * 9.)) - .5) * .45 * smoothstep(.8, .3, soft) + (vnoise(vP.xy * vec2(.5, .3)) - .5) * .5;
        roughnessFactor = clamp(roughnessFactor + (brushed - .5) * .26, .14, .9);
        ${o.surface}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        /* round the curved walls, and chisel the front: every stroke is a ridge */
        normal = normalize(mix(normal, normalize(normalMatrix * vec3(-slope - 1e-4, 0.)), wall));
        normal = normalize(normal - normalMatrix * vec3(slope * rimmed * (${o.ridge}), 0.));`,
      )
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nvec3 e = vec3(0.);\n${o.light}\ntotalEmissiveRadiance += e;`)
      // a lamp mirrored in one pixel of polished steel would flicker through the glow: bright, but not without limit
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = sane(gl_FragColor.rgb, 16.);');
  };
}
