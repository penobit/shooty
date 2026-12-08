import * as THREE from 'three';
import { makePlateGeometry } from '../models/armor-plate.ts';

// Shared geometry/materials for every armor pickup (cheap to create many).
// Looks like a Call of Duty armor plate: a shooter's-cut ceramic plate in a
// rugged coyote-tan cover, with a dark inner panel, stitched ridges and a soft rim glow.
const plateGeo = makePlateGeometry(0.34, 0.44, 0.07, 0.014);
const panelGeo = makePlateGeometry(0.25, 0.34, 0.03, 0.008);
const ridgeGeo = new THREE.BoxGeometry(0.2, 0.012, 0.012);
const rimGeo = makePlateGeometry(0.4, 0.5, 0.1, 0.02);

const coverMat = new THREE.MeshStandardMaterial({
  color: 0x8a7650,
  roughness: 0.85,
  metalness: 0.05,
});
const panelMat = new THREE.MeshStandardMaterial({
  color: 0x23282c,
  roughness: 0.4,
  metalness: 0.55,
});
const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x6d5d3f, roughness: 0.9, metalness: 0 });
const rimMat = new THREE.MeshBasicMaterial({
  color: 0x39d6ff,
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

// A floating armor plate. Origin is the pickup's centre; the caller positions it.
export function createArmorPickupMesh(): THREE.Group {
  const group = new THREE.Group();

  group.add(new THREE.Mesh(plateGeo, coverMat));

  const panel = new THREE.Mesh(panelGeo, panelMat);
  panel.position.z = 0.04;
  group.add(panel);

  // back panel so the plate looks solid from behind too
  const back = new THREE.Mesh(panelGeo, panelMat);
  back.position.z = -0.04;
  group.add(back);

  for (let i = -1; i <= 1; i++) {
    const ridge = new THREE.Mesh(ridgeGeo, ridgeMat);
    ridge.position.set(0, i * 0.07, 0.058);
    group.add(ridge);
  }

  group.add(new THREE.Mesh(rimGeo, rimMat));
  return group;
}
