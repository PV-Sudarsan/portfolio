'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useStore } from '@/lib/store';
import { toFlat } from '@/lib/views';
import { env, Q, snapped } from '@/lib/world';
import { City } from './City';
import { Director } from './Director';
import { Effects, lens } from './Effects';
import { Ground } from './Ground';
import { fineness, levelsFor, Pace } from './Pace';
import { Rain } from './Rain';
import { Sky } from './Sky';
import { Studio } from './Studio';
import { Checkpoint } from './scenes/Checkpoint';
import { Control } from './scenes/Control';
import { Finale } from './scenes/Finale';
import { Hero } from './scenes/Hero';
import { Rack } from './scenes/Rack';
import { Streets } from './scenes/Streets';
import { Turn } from './scenes/Turn';
import { Vaults } from './scenes/Vaults';
import { Xray } from './scenes/Xray';
import { Yard } from './scenes/Yard';

const NIGHT = '#0A0414';
/** Previews skip edge smoothing unless asked: the test machine has no graphics card. */
const coarse = () => Boolean(snapped()) && !(window as unknown as { __fine?: boolean }).__fine;

/** In the order of the film. */
const SCENES = [Hero, Streets, Turn, Control, Xray, Checkpoint, Vaults, Rack, Yard, Finale];

/**
 * Builds the scenes and gets them ready behind the curtain, so nothing
 * stutters the first time it appears. One scene per frame, so the page never
 * freezes for long. Then the shaders are compiled side by side, and the whole
 * film is drawn once into a few pixels, which sends every shape and picture
 * to the graphics card.
 */
function Scenes({ full }: { full: boolean }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const setProgress = useStore((s) => s.setProgress);
  const [built, setBuilt] = useState(1);

  useEffect(() => {
    env.warm = true;
    lens.open = false;
    return () => void (lens.open = false);
  }, []);

  useEffect(() => {
    setProgress(0.35 + (0.4 * built) / SCENES.length);
    if (built < SCENES.length) {
      const next = requestAnimationFrame(() => setBuilt(built + 1));
      return () => cancelAnimationFrame(next);
    }
    let live = true;
    const ready = async () => {
      const buffer = lens.composer?.inputBuffer ?? null;
      // for the buffer the film is drawn into: shaders made for the screen itself would never be used
      gl.setRenderTarget(buffer);
      const compiled = gl.compileAsync(scene, camera);
      gl.setRenderTarget(null);
      await Promise.race([compiled, new Promise((r) => setTimeout(r, 6000))]).catch(() => {});
      if (!live) return;
      if (buffer && !snapped()) rehearse(gl, scene, camera, buffer);
      env.warm = false;
      lens.open = true;
      setProgress(1);
    };
    // two frames, so the last scene has shown itself
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(() => void ready())));
    return () => {
      live = false;
      cancelAnimationFrame(id);
    };
  }, [built, gl, scene, camera, setProgress]);

  return SCENES.slice(0, built).map((Scene, i) => <Scene key={i} full={full} />);
}

/** Draws everything once, even what is hidden or out of sight, into the corner of a buffer nobody sees. */
function rehearse(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, buffer: THREE.WebGLRenderTarget) {
  const hidden: THREE.Object3D[] = [];
  const culled: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (!o.visible) hidden.push(o);
    if (o.frustumCulled) culled.push(o);
    o.visible = true;
    o.frustumCulled = false;
  });
  buffer.scissor.set(0, 0, 4, 4);
  buffer.scissorTest = true;
  gl.setRenderTarget(buffer);
  gl.render(scene, camera);
  gl.setRenderTarget(null);
  buffer.scissor.set(0, 0, buffer.width, buffer.height);
  buffer.scissorTest = false;
  hidden.forEach((o) => (o.visible = false));
  culled.forEach((o) => (o.frustumCulled = true));
}

export default function Experience() {
  const mode = useStore((s) => s.mode);
  const full = mode === 'full';
  env.full = full;
  // an open project covers the film: hold the last frame and rest the graphics card
  const paused = useStore((s) => s.panel);
  const [at, setAt] = useState(0);
  const levels = useMemo(() => levelsFor(full ? 'full' : 'lite'), [full]);
  const level = levels[Math.min(at, levels.length - 1)];
  Q.uWet.target = level.mirror ? 1 : 0;
  Q.uRays.value = level.rays;

  return (
    <div className="world" aria-hidden="true">
      <Canvas
        flat
        frameloop={paused || snapped() ? 'never' : 'always'}
        dpr={fineness(level)}
        camera={{ fov: 30, near: 0.4, far: 1900, position: [0, 54.5, 134] }}
        gl={{ antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' }}
        style={{ touchAction: 'pan-y pinch-zoom' }}
        onCreated={(state) => {
          // asking for shader errors makes the browser wait for each one; the preview tools still ask
          state.gl.debug.checkShaderErrors = Boolean(snapped());
          state.scene.background = new THREE.Color(NIGHT);
          state.scene.fog = new THREE.FogExp2(NIGHT, 0.004);
          state.gl.domElement.addEventListener('webglcontextlost', toFlat, { once: true });
          if (snapped()) (window as unknown as { __three?: unknown }).__three = state;
        }}
      >
        <Pace levels={levels} at={at} onStep={setAt} />
        <Director />
        <Studio />
        <Sky />
        <City full={full} />
        <Ground wet={full} />
        <Suspense fallback={null}>
          <Scenes full={full} />
        </Suspense>
        <Rain count={full ? 3200 : 1100} />
        <Effects full={full} rich={level.smooth && !coarse()} />
      </Canvas>
    </div>
  );
}
