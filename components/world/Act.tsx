'use client';
import { useRef, type ReactNode } from 'react';
import { useFrame, type RootState } from '@react-three/fiber';
import * as THREE from 'three';
import { env } from '@/lib/world';

/**
 * Shows its children only while the film is between two stops, so scenes
 * the camera cannot see cost nothing. Everything is visible for one pass at
 * the start, while the shaders compile.
 */
export function Act({ from, to, children, position }: { from: number; to: number; children: ReactNode; position?: [number, number, number] }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (g.current) g.current.visible = env.warm || (env.t >= from && env.t <= to);
  }, -5);
  return (
    <group ref={g} position={position}>
      {children}
    </group>
  );
}

/** Per-frame work that only runs while the film is between two stops. */
export function useAct(from: number, to: number, fn: (state: RootState) => void, when = 0) {
  useFrame((state) => {
    if (env.warm || (env.t >= from && env.t <= to)) fn(state);
  }, when);
}
