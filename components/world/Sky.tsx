'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { COMMON, NOISE } from '@/lib/glsl';
import { U } from '@/lib/world';

const vert = /* glsl */ `
centroid varying vec3 vDir;
void main(){ vDir = position; gl_Position = projectionMatrix * viewMatrix * vec4(position * 900. + cameraPosition, 1.); }`;

const frag = /* glsl */ `
${NOISE}
${COMMON}
uniform float uOpen;
centroid varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  vec3 c = skyBase(d);
  float ahead = dot(d, SUN);

  /* stars, only high up and away from the light */
  if (d.y > .12) {
    vec2 sp = d.xz / (d.y + .35) * 46.;
    float s = h21(floor(sp)); vec2 q = fract(sp) - .5;
    c += PALE * step(.982, s) * smoothstep(.16, .0, length(q)) * .5 * smoothstep(.12, .5, d.y) * (.6 + .4 * sin(uTime * 2. + s * 90.)) * uOpen;
  }

  if (ahead > 0.) {
    vec2 p = sunPlane(d);
    float R = uSunR;
    float l = length(p); vec2 n = p / max(l, 1e-4);
    float off = max(l - R, 0.), z = .172 / R;
    /* the corona: long streamers and fine threads, blown outward */
    float stream = fbm(n * 2.4 + vec2(uTime * .012, 3.7));
    float fine = fbm(n * 8.5 + vec2(9.1, uTime * .02) + off * 1.6);
    float reach = (46. - 34. * stream) * z / (.55 + .45 * uCorona);
    float corona = exp(-off * reach) * (.25 + 1.0 * fine);
    /* the rim: a hair of white fire, brighter on one side */
    float side = smoothstep(-.35, 1., dot(n, normalize(vec2(-.45, .85))));
    float rim = exp(-abs(l - R) * 230. * z) * (.22 + 1.2 * side) + exp(-abs(l - R) * 760. * z) * (1.6 + 2.4 * side * side);
    float disc = smoothstep(R - .002, R + .001, l);
    c = mix(VOID * .10, c, disc);
    c += (VIOLET * corona * .72 + HOT * corona * corona * 1.25) * uSun * uCorona * disc + PALE * rim * 2.0 * uSun;
    /* a bead of light breaks out where the moon lets go */
    vec2 b = p - normalize(vec2(.86, .51)) * R;
    float bl = length(b);
    vec2 bs = vec2(abs(b.x), abs(b.y));
    c += uBead * uSun * (vec3(1., .94, 1.) * exp(-bl * 150.) * 12. + mix(HOT, PALE, .5) * exp(-bl * 34.) * .7 + VIOLET * exp(-bl * 7.) * .32
      + mix(HOT, PALE, .6) * exp(-bs.y * 420.) * exp(-bs.x * 3.6) * 1.5 + mix(VIOLET, PALE, .4) * exp(-bs.x * 420.) * exp(-bs.y * 22.) * .7);
  }

  /* cloud bank along the horizon, lit from behind */
  float band = smoothstep(-.06, .03, d.y) * smoothstep(.34, .05, d.y) * uOpen;
  if (band > .001) {
    vec2 q = vec2(atan(d.x, -d.z) * 3.2, d.y * 15.);
    float w = fbm(q + vec2(uTime * .006, 0.));
    float cl = fbm(q * vec2(1., 1.25) + w * 1.6 + vec2(uTime * .010, 1.3));
    float body = smoothstep(.40, .74, cl) * band;
    float edge = smoothstep(.36, .52, cl) * smoothstep(.70, .52, cl) * band;
    float glow = pw(ahead, 9.) * uSun;
    vec3 cloud = mix(VOID, DEEP * .07, glow);
    c = mix(c, cloud, body * .88);
    c += HOT * edge * glow * .26 * (.7 + .3 * uCorona) + (PALE * edge * .30 + VIOLET * body * .16) * uFlash;
  }
  /* the sun sinks into haze before it meets the ground, so there is no hard horizon */
  c = mix(c, skyBase(d), smoothstep(.055, -.004, d.y) * uOpen);
  /* the glow of the streets, the same as haze() gives the far ground */
  float s = max(ahead, 0.);
  float lit = max(uPower * step(uDark, 300.), smoothstep(0., 240., uShield)) * (uWake >= 0. ? mix(.1, 1.2, uWake) : mix(1., .1, uWake + 1.));
  c += mix(DEEP, VIOLET, s * s) * (.012 + .034 * s * s * s) * lit * smoothstep(.15, .0, d.y) * uOpen;
  gl_FragColor = vec4(c, 1.);
}`;

/** 0..1: how much of the world is there. At the start of the entry there is only the ring. */
export const sky = { uOpen: { value: 1 } };

/** The night around everything: haze, clouds and the violet eclipse at the end of the avenue. */
export function Sky() {
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { ...U, ...sky }, side: THREE.BackSide, depthWrite: false, depthTest: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  // it surrounds the camera, so it can never be culled
  useFrame(() => void (mesh.current && (mesh.current.frustumCulled = false)));
  return (
    <mesh ref={mesh} material={mat} renderOrder={-1000} frustumCulled={false}>
      <sphereGeometry args={[1, 48, 32]} />
    </mesh>
  );
}
