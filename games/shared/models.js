// Decodes the models made with Forma (games/models) into three.js meshes.
import * as THREE from 'three';

const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

/** Returns { group name: THREE.Group }. `tune(material, name)` may change colours or glow. */
export function loadModel(parts, tune) {
  const groups = {}, cache = new Map();
  for (const part of parts) {
    const positions = new Int16Array(bytes(part.p).buffer), normals = new Int8Array(bytes(part.n).buffer);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(positions, v => v / 4000), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(normals, v => v / 127), 3));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(part.i).buffer), 1));
    const key = `${part.k}|${part.c}`;
    let material = cache.get(key);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...part.c), metalness: part.m, roughness: part.r });
      material.name = part.k;
      tune?.(material, part.k);
      cache.set(key, material);
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    (groups[part.g] ??= new THREE.Group()).add(mesh);
  }
  return groups;
}
