// Only for checking the models while working on them. Not part of the app.
import * as THREE from 'three';
import { createBike } from '../downhill/bike.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fb8e6);
const env = new THREE.Scene();
env.background = new THREE.Color(0xbcd6f5);
const lamp = new THREE.Mesh(new THREE.SphereGeometry(3), new THREE.MeshBasicMaterial({ color: 0xffffff })); lamp.position.set(8, 12, 6); env.add(lamp);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, 0.04).texture;
scene.environmentIntensity = 0.6;
scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x5a4a36, 1.1));
const sun = new THREE.DirectionalLight(0xfff0d8, 3);
sun.position.set(4, 7, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 }); sun.shadow.bias = -0.0004;
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(4, 40), new THREE.MeshStandardMaterial({ color: 0x6f9c4a, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const bike = createBike();
scene.add(bike.root);
const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 50);
window.shot = (yaw, height = 1.2, distance = 4.2, rider = true) => {
  bike.rider.visible = rider;
  bike.update(0.1, { pedal: 0.6, speed: 4, stand: 0.4 });
  camera.position.set(Math.sin(yaw) * distance, height, Math.cos(yaw) * distance);
  camera.lookAt(0, 0.75, 0);
  renderer.render(scene, camera);
};
window.shot(Math.PI / 2 + 0.35);
