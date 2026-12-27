'use client';
import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * What metal reflects: a dark room with a few strips of violet and white
 * light. It is drawn once in memory, so there is no image to download.
 */
export function Studio() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const room = new THREE.Scene();
    const made: { dispose: () => void }[] = [];
    const box = new THREE.BoxGeometry(1, 1, 1);
    const panel = (color: string, gain: number, pos: [number, number, number], size: [number, number, number], back = false) => {
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), side: back ? THREE.BackSide : THREE.FrontSide });
      const mesh = new THREE.Mesh(box, m);
      mesh.position.set(...pos);
      mesh.scale.set(...size);
      room.add(mesh);
      made.push(m);
    };
    panel('#0B0518', 1, [0, 0, 0], [40, 30, 40], true); // walls
    panel('#8F1FFF', 3.2, [-12, 5, 13], [5, 9, 0.2]); // broad violet, front left
    panel('#F1E6FF', 26, [5, 6, 15], [0.7, 12, 0.2]); // a thin white tube
    panel('#B45CFF', 16, [9, 3, 14], [1.3, 14, 0.2]);
    panel('#F1E6FF', 14, [-4, 11, 14], [10, 0.5, 0.2]); // white bar, high
    panel('#6A1BFF', 12, [17, 2, -4], [0.2, 10, 12]);
    panel('#8F1FFF', 7, [0, 14, -4], [18, 0.2, 16]); // ceiling
    panel('#C9A6FF', 9, [-17, 1, -6], [0.2, 14, 1.4]);
    panel('#3A0F8C', 3, [0, -14, 0], [30, 0.2, 30]); // floor bounce
    const pm = new THREE.PMREMGenerator(gl);
    const target = pm.fromScene(room, 0.02);
    scene.environment = target.texture;
    return () => {
      scene.environment = null;
      target.dispose();
      pm.dispose();
      box.dispose();
      made.forEach((m) => m.dispose());
    };
  }, [gl, scene]);
  return null;
}
