'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { COMMON } from '@/lib/glsl';
import { env, seeded, U } from '@/lib/world';
import { STOP } from '@/lib/stops';

const BOX = new THREE.Vector3(70, 46, 70);

const vert = /* glsl */ `
attribute vec4 aDrop;
uniform float uFall, uLen, uFade, uSlow;
centroid varying float vA; centroid varying float vSide; centroid varying vec3 vW;
const vec3 BOX = vec3(${BOX.x.toFixed(1)}, ${BOX.y.toFixed(1)}, ${BOX.z.toFixed(1)});
void main(){
  /* the drops live in a box that wraps around the camera, so they stay put in the world */
  vec3 p = aDrop.xyz * BOX;
  p.y -= uFall * (.8 + aDrop.w * .5);
  p = mod(p - cameraPosition + BOX * .5, BOX) - BOX * .5;
  vec3 up = normalize(vec3(.10, 1., .04));
  vec3 side = normalize(cross(p, up));
  float d = length(p);
  float w = max(.013 + .012 * uSlow, d * .00085);
  vec3 q = p + side * position.x * w * 2. + up * position.y * uLen * (.6 + aDrop.w * .8);
  vSide = position.x * 2.;
  vA = smoothstep(1.2, 5., d) * smoothstep(34., 12., d) * min(1., .010 / w * 1.4) * uFade * (.35 + .65 * aDrop.w);
  vW = q + cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
}`;

const frag = /* glsl */ `
${COMMON}
centroid varying float vA; centroid varying float vSide; centroid varying vec3 vW;
void main(){
  vec3 d = normalize(vW - cameraPosition);
  float toward = pw(dot(d, SUN), 10.);
  vec3 c = mix(VIOLET, PALE, .55) * (.16 + 1.9 * toward * uSun + 2. * uFlash);
  c = mix(c, RED * .35, smoothstep(0., 60., uBreach) * step(uShield, 1.));
  gl_FragColor = vec4(c, vA * (1. - vSide * vSide));
}`;

/** Rain. In slow motion it turns into short bright threads. */
export function Rain({ count }: { count: number }) {
  const fall = useRef(0);
  const { geo, mat } = useMemo(() => {
    const quad = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    const rnd = seeded(77);
    const a = new Float32Array(count * 4).map(() => rnd());
    g.setAttribute('aDrop', new THREE.InstancedBufferAttribute(a, 4));
    g.instanceCount = count;
    const m = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: { ...U, uFall: { value: 0 }, uLen: { value: 1 }, uFade: { value: 1 }, uSlow: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geo: g, mat: m };
  }, [count]);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(() => {
    fall.current += env.dt * 34 * env.rain;
    mat.uniforms.uFall.value = fall.current;
    // short threads while time is slowed, long streaks at full speed
    mat.uniforms.uLen.value = 0.22 + 1.15 * env.rain * Math.min(env.rate, 1.5);
    mat.uniforms.uSlow.value = 1 - Math.min(env.rain * env.rate, 1);
    // it stops under a roof, and once the shield is up; and there is none before the stage appears
    const t = env.t;
    const dry = (t > STOP.shield + 0.35 && t < STOP.contact - 0.6) || env.intro < env.beats.cut;
    const u = mat.uniforms.uFade;
    u.value += ((dry ? 0 : 1) - u.value) * (env.dt > 0.2 ? 1 : Math.min(env.dt * 2.5, 1));
    if (mesh.current) mesh.current.visible = env.warm || u.value > 0.01;
  });
  // before the portrait (10), so no drop ever crosses the face
  return <mesh ref={mesh} geometry={geo} material={mat} frustumCulled={false} renderOrder={8} />;
}
