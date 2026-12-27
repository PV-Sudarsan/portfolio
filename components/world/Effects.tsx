'use client';
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  BlendFunction,
  BloomEffect,
  ChromaticAberrationEffect,
  Effect,
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import * as THREE from 'three';
import { WIDE } from '@/lib/film';
import { SUMS } from '@/lib/glsl';
import { env, U } from '@/lib/world';
import { frame } from './Director';

const FRINGE = new THREE.Vector2(0.0006, 0.0004);

/* ------------------------------------------------------------------ */
/* Shafts of light                                                      */
/* ------------------------------------------------------------------ */

const cardVert = /* glsl */ `centroid varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

const STEP = 0.987;
const FADE = 0.955;

/** What is bright near the eclipse. Whatever stands in front of it is dark, and cuts the light. */
const brightFrag = /* glsl */ `
${SUMS}
uniform sampler2D uMap; uniform vec2 uAt, uShape; uniform float uSize;
centroid varying vec2 vUv;
/* the portrait has no alpha, and gives no light */
vec3 lamp(vec2 p){ vec4 t = texture2D(uMap, p); return sane(t.rgb, 6.) * sane(t.a, 1.); }
void main(){
  vec2 px = .25 / vec2(textureSize(uMap, 0)) * 4.;
  vec3 c = (lamp(vUv + px * vec2(1., 1.)) + lamp(vUv + px * vec2(-1., 1.)) + lamp(vUv + px * vec2(1., -1.)) + lamp(vUv - px)) * .25;
  float l = dot(c, vec3(.3, .4, .3));
  float d = length((vUv - uAt) * uShape) / uSize;   /* 1 on the rim */
  c *= smoothstep(.20, .85, l) * smoothstep(2.9, .9, d) * smoothstep(.55, .9, d);
  gl_FragColor = vec4(c, 1.);
}`;

/** Drags the light away from the middle of the eclipse. Each sample is closer to it by the same factor, so a second run that starts where the first one ends makes 64 even samples. */
const dragFrag = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uAt; uniform float uStep, uFade;
centroid varying vec2 vUv;
void main(){
  vec2 to = vUv - uAt;
  vec3 c = vec3(0.); float w = 1., all = 0.;
  float k = 1.;
  for (int i = 0; i < 8; i++) { c += texture2D(uMap, uAt + to * k).rgb * w; all += w; w *= uFade; k *= uStep; }
  gl_FragColor = vec4(c / all, 1.);
}`;

/**
 * Light from the eclipse, cut into shafts by towers, letters and shoulders. It
 * is worked out on a picture a quarter of the size, so it costs very little.
 * The alpha of the drawn picture is 0 where the portrait stands: no shaft ever
 * crosses the face.
 */
class Shafts extends Effect {
  private a = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, type: THREE.HalfFloatType });
  private b = this.a.clone();
  private scene = new THREE.Scene();
  private eye = new THREE.Camera();
  private card: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private bright = new THREE.ShaderMaterial({ vertexShader: cardVert, fragmentShader: brightFrag, depthTest: false, depthWrite: false, uniforms: { uMap: { value: null }, uAt: { value: new THREE.Vector2() }, uShape: { value: new THREE.Vector2(1, 1) }, uSize: { value: 1 } } });
  private drag = new THREE.ShaderMaterial({ vertexShader: cardVert, fragmentShader: dragFrag, depthTest: false, depthWrite: false, uniforms: { uMap: { value: null }, uAt: { value: new THREE.Vector2() }, uStep: { value: 0.01 }, uFade: { value: 0.96 } } });
  private at = new THREE.Vector3();

  constructor(private view: THREE.PerspectiveCamera) {
    super(
      'Shafts',
      /* glsl */ `
      uniform sampler2D uRays; uniform float uAmount, uLevel;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
        // less of it below the eclipse, where things stand in front of the haze
        vec3 r = texture2D(uRays, uv).rgb * mix(.34, 1., smoothstep(-.42, .02, uv.y - uLevel));
        // a pixel that is no number at all stays black
        vec3 c = inputColor.rgb;
        c = vec3(c.r > 0. ? c.r : 0., c.g > 0. ? c.g : 0., c.b > 0. ? c.b : 0.);
        outputColor = vec4(c + r * uAmount * clamp(inputColor.a, 0., 1.), inputColor.a);
      }`,
      {
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map<string, THREE.Uniform>([
          ['uRays', new THREE.Uniform(null)],
          ['uAmount', new THREE.Uniform(0)],
          ['uLevel', new THREE.Uniform(0.5)],
        ]),
      },
    );
    this.card = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bright);
    this.card.frustumCulled = false;
    this.scene.add(this.card);
    this.uniforms.get('uRays')!.value = this.b.texture;
  }

  private pass(gl: THREE.WebGLRenderer, m: THREE.ShaderMaterial, from: THREE.Texture, to: THREE.WebGLRenderTarget) {
    m.uniforms.uMap.value = from;
    this.card.material = m;
    gl.setRenderTarget(to);
    gl.render(this.scene, this.eye);
  }

  override update(gl: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget) {
    const { view, at } = this;
    // where the eclipse is in the picture
    at.copy(U.uSunDir.value).multiplyScalar(100).add(view.position).project(view);
    const ahead = view.getWorldDirection(new THREE.Vector3()).dot(U.uSunDir.value) > 0;
    const near = 1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(at.x), Math.abs(at.y)), 1.1, 1.9);
    const amount = ahead ? near * frame.shafts * Math.min(U.uSun.value * 0.85 + env.flash * 0.5, 1.5) : 0;
    this.uniforms.get('uAmount')!.value = amount;
    if (amount < 0.004) return;
    const x = at.x * 0.5 + 0.5;
    const y = at.y * 0.5 + 0.5;
    this.uniforms.get('uLevel')!.value = y;
    const size = (U.uSunR.value / Math.tan((view.fov * Math.PI) / 360)) * 0.5; // of the height of the picture
    this.bright.uniforms.uAt.value.set(x, y);
    this.bright.uniforms.uShape.value.set(input.width / input.height, 1);
    this.bright.uniforms.uSize.value = size;
    this.pass(gl, this.bright, input.texture, this.a);
    this.drag.uniforms.uAt.value.set(x, y);
    this.drag.uniforms.uStep.value = STEP;
    this.drag.uniforms.uFade.value = FADE;
    this.pass(gl, this.drag, this.a.texture, this.b);
    this.drag.uniforms.uStep.value = Math.pow(STEP, 8);
    this.drag.uniforms.uFade.value = Math.pow(FADE, 8);
    this.pass(gl, this.drag, this.b.texture, this.a);
    this.uniforms.get('uRays')!.value = this.a.texture;
    gl.setRenderTarget(null);
  }

  override setSize(width: number, height: number) {
    const w = Math.max(Math.ceil(width / 4), 1);
    const h = Math.max(Math.ceil(height / 4), 1);
    this.a.setSize(w, h);
    this.b.setSize(w, h);
  }

  override dispose() {
    super.dispose();
    this.a.dispose();
    this.b.dispose();
    this.bright.dispose();
    this.drag.dispose();
    this.card.geometry.dispose();
  }
}

/* ------------------------------------------------------------------ */
/* The grade                                                            */
/* ------------------------------------------------------------------ */

/** The last pass: vignette, film grain, the punch of an impact, and the black bars of the big moments. */
class Grade extends Effect {
  constructor() {
    super(
      'Grade',
      /* glsl */ `
      uniform float uT, uHit, uPunch, uBar, uBars;
      float gr(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
        vec3 c = inputColor.rgb;
        vec2 p = uv - .5;
        float v = smoothstep(.95, .28, length(p * vec2(1.05, .92)));
        c *= mix(.34, 1., v);
        // a little more contrast: shadows fall away sooner, and lean toward blue
        float l0 = dot(c, vec3(.3, .55, .15));
        // and a big hit pulls black and white further apart. The portrait has no alpha, and stays the photo it is
        float scene = clamp(texture2D(inputBuffer, uv).a, 0., 1.);
        c = mix(c, mix(c * vec3(.86, .92, 1.02), c, smoothstep(0., .22, l0)), scene);
        c = mix(c, c * c * (3. - 2. * c), (.20 + .55 * uPunch) * scene);
        // behind the menu even the eclipse burns down to violet, so the words on it stay readable
        c *= mix(vec3(1.), vec3(.13, .045, .26), smoothstep(1. - uBar * 1.9, 1. - uBar * .5, uv.y));
        // light on top of the picture: violet, and gone in a few frames, so blacks stay black
        float hit4 = uHit * uHit * uHit * uHit;
        c = 1. - (1. - min(c * (1. + uHit * .35), 1.)) * (1. - vec3(.50, .20, .95) * hit4 * .5);
        float n = gr(uv * vec2(1571., 983.) + fract(uT) * 71.) - .5;
        float l = dot(c, vec3(.3, .55, .15));
        c += n * (.005 + .022 * smoothstep(0., .3, l)) * (1. - .6 * l);
        c *= step(uBars, min(uv.y, 1. - uv.y));
        outputColor = vec4(max(c, 0.), inputColor.a);
      }`,
      {
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map<string, THREE.Uniform>([
          ['uT', new THREE.Uniform(0)],
          ['uHit', new THREE.Uniform(0)],
          ['uPunch', new THREE.Uniform(0)],
          ['uBar', new THREE.Uniform(0)],
          ['uBars', new THREE.Uniform(0)],
        ]),
      },
    );
  }
}

/** What the film is drawn through. Closed until every shader is ready, so nothing is compiled in the middle of a frame. */
export const lens: { composer: EffectComposer | null; open: boolean } = { composer: null, open: false };

const box = new THREE.Vector2();

/** Shafts, glow, a trace of colour fringe on capable machines, tone mapping and the grade, all in one pass. */
export function Effects({ full, rich }: { full: boolean; rich: boolean }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const grade = useRef<Grade>(null);

  useEffect(() => {
    const composer = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType });
    // the composer turns this off; the mirrors draw on their own and count on it
    gl.autoClear = true;
    const last = new Grade();
    const bloom = new BloomEffect({
      blendFunction: BlendFunction.ADD,
      mipmapBlur: true,
      intensity: full ? 0.8 : 0.72,
      luminanceThreshold: 0.72,
      luminanceSmoothing: 0.35,
      radius: full ? 0.74 : 0.7,
    });
    // the glow spreads what it finds over the whole picture: nothing without a number, or with far too big a one, gets in
    const bright = bloom.luminanceMaterial;
    bright.fragmentShader = SUMS + bright.fragmentShader.replace('float l=', 'texel=vec4(sane(texel.rgb,64.),sane(texel.a,1.));float l=');
    const fringe = full ? [new ChromaticAberrationEffect({ offset: FRINGE, radialModulation: true, modulationOffset: 0.4 })] : [];
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new EffectPass(camera, ...fringe, new Shafts(camera as THREE.PerspectiveCamera), bloom, new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), last));
    lens.composer = composer;
    grade.current = last;
    return () => {
      lens.composer = null;
      grade.current = null;
      composer.dispose();
    };
  }, [gl, scene, camera, full]);

  useEffect(() => {
    if (lens.composer) lens.composer.multisampling = rich ? 4 : 0;
  }, [rich, gl, scene, camera, full]);

  useEffect(() => {
    grade.current!.uniforms.get('uBar')!.value = window.matchMedia(WIDE).matches ? 72 / height : 0;
  }, [width, height, gl, scene, camera, full]);

  // a priority above zero takes the drawing over from React Three Fiber
  useFrame((_, dt) => {
    const { composer, open } = lens;
    if (!composer || !open) return;
    gl.getDrawingBufferSize(box);
    if (box.x !== composer.inputBuffer.width || box.y !== composer.inputBuffer.height) {
      gl.getSize(box);
      composer.setSize(box.x, box.y);
    }
    const u = grade.current!.uniforms;
    u.get('uT')!.value = env.real;
    u.get('uHit')!.value = env.impact >= 0 && env.impact < 1.2 ? env.flash : env.flash * 0.2;
    u.get('uPunch')!.value = Math.min(env.flash * 1.4, 1);
    // to the shape of a wide cinema screen, or a slim pair of bars where the window is that wide already
    u.get('uBars')!.value = frame.bars * Math.max((1 - width / height / 2.39) / 2, 0.045) * (width < height ? 0.35 : 1);
    composer.render(dt);
  }, 1);
  return null;
}
