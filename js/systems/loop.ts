import * as THREE from 'three';
import { scene, camera, renderer } from '../core/scene.ts';
import { update } from './update.ts';

const clock = new THREE.Clock();

// FPS counter (#fpsCounter, hidden unless the SHOW FPS option is on). Refreshed twice a second.
const fpsEl = document.getElementById('fpsCounter') as HTMLElement;
let frames = 0;
let fpsSince = performance.now();

export function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  renderer.render(scene, camera);

  frames++;
  const now = performance.now();
  const span = now - fpsSince;
  if (span >= 500) {
    if (fpsEl && !fpsEl.hidden) fpsEl.textContent = Math.round((frames * 1000) / span) + ' FPS';
    frames = 0;
    fpsSince = now;
  }
}

addEventListener('resize', (): void => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
