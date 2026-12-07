// The inside of the car, for the first person view: dashboard, instruments, wheel, hands, pillars and mirrors.
// Car coordinates: +z is forward, the driver sits on the left, which is +x.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const EYE = new THREE.Vector3(0.36, 0.6, -0.32);

export function createCockpit() {
  const group = new THREE.Group();
  const std = options => new THREE.MeshStandardMaterial(options);
  const leather = std({ color: 0x17171a, roughness: 0.62 }), soft = std({ color: 0x24242a, roughness: 0.92 }), metal = std({ color: 0xb9bec6, roughness: 0.25, metalness: 0.95 });
  const glove = std({ color: 0x3a2a20, roughness: 0.8 }), sleeve = std({ color: 0x14161c, roughness: 0.9 }), stitch = std({ color: 0xb3261e, roughness: 0.6 });
  const paint = new THREE.MeshPhysicalMaterial({ color: 0xa80f14, metalness: 0.6, roughness: 0.34, clearcoat: 1 });
  const add = (geometry, material, x = 0, y = 0, z = 0, parent = group) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.receiveShadow = true; parent.add(m); return m; };

  // the bonnet seen through the windscreen
  const hood = new THREE.PlaneGeometry(1.72, 1.5, 24, 12).rotateX(-Math.PI / 2), p = hood.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const across = p.getX(i) / 0.86, along = (p.getZ(i) + 0.75) / 1.5;
    p.setY(i, -across * across * 0.12 - along * along * 0.2 + Math.max(0, 0.05 - Math.abs(Math.abs(across) - 0.62)) * 0.6);
    p.setX(i, p.getX(i) * (1 - along * 0.22));
  }
  hood.computeVertexNormals();
  add(hood, paint, 0, 0.27, 1.35);

  // dashboard
  add(new RoundedBoxGeometry(1.72, 0.16, 0.42, 4, 0.07), leather, 0, 0.27, 0.5);
  add(new RoundedBoxGeometry(1.7, 0.3, 0.2, 3, 0.05), soft, 0, 0.1, 0.42);
  add(new THREE.BoxGeometry(1.66, 0.012, 0.012), stitch, 0, 0.352, 0.31);
  add(new RoundedBoxGeometry(0.46, 0.12, 0.2, 4, 0.06), leather, 0.36, 0.37, 0.38);
  for (const x of [-0.72, -0.05, 0.05, 0.74]) add(new THREE.TorusGeometry(0.038, 0.007, 8, 24), metal, x, 0.27, 0.285);

  // instruments and the navigation screen, drawn on canvases
  const screen = (w, h) => { const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return { canvas, g: canvas.getContext('2d'), texture }; };
  const dials = screen(384, 128), navi = screen(256, 160);
  add(new THREE.PlaneGeometry(0.36, 0.12), new THREE.MeshBasicMaterial({ map: dials.texture }), 0.36, 0.368, 0.272).rotation.set(0.12, Math.PI, 0);
  add(new RoundedBoxGeometry(0.34, 0.23, 0.03, 3, 0.012), leather, -0.13, 0.34, 0.3);
  add(new THREE.PlaneGeometry(0.31, 0.2), new THREE.MeshBasicMaterial({ map: navi.texture }), -0.13, 0.34, 0.282).rotation.y = Math.PI;

  // the wheel with two hands on it
  const column = new THREE.Group();
  column.position.set(0.36, 0.185, 0.16);
  column.rotation.x = 0.36;
  const wheel = new THREE.Group();
  column.add(wheel);
  add(new THREE.TorusGeometry(0.17, 0.022, 14, 48), leather, 0, 0, 0, wheel);
  for (const angle of [Math.PI / 2, -Math.PI / 2, Math.PI]) add(new RoundedBoxGeometry(0.036, 0.15, 0.022, 2, 0.008).translate(0, 0.085, 0), metal, 0, 0, 0, wheel).rotation.z = angle;
  add(new THREE.CylinderGeometry(0.052, 0.056, 0.035, 24).rotateX(Math.PI / 2), soft, 0, 0, -0.005, wheel);
  add(new THREE.BoxGeometry(0.014, 0.03, 0.05), stitch, 0, 0.17, 0, wheel);
  for (const side of [-1, 1]) {
    add(new RoundedBoxGeometry(0.075, 0.095, 0.07, 3, 0.03), glove, side * 0.158, 0.07, -0.012, wheel);
    const arm = add(new THREE.CylinderGeometry(0.036, 0.05, 0.4, 10), sleeve, side * 0.2, -0.06, -0.18, wheel);
    arm.rotation.set(1.05, 0, side * 0.3);
  }
  group.add(column);

  // frame of the cabin
  for (const side of [-1, 1]) {
    const pillar = add(new RoundedBoxGeometry(0.075, 0.66, 0.09, 2, 0.03), leather, side * 0.76, 0.6, 0.36);
    pillar.rotation.set(-0.72, 0, side * 0.2);
    add(new RoundedBoxGeometry(0.14, 0.16, 1.5, 3, 0.05), soft, side * 0.85, 0.2, -0.35);
    add(new RoundedBoxGeometry(0.1, 0.06, 1.2, 2, 0.025), leather, side * 0.68, 0.86, -0.4);
    // wing mirrors
    add(new RoundedBoxGeometry(0.2, 0.12, 0.09, 3, 0.04), paint, side * 0.98, 0.36, 0.52);
    add(new THREE.PlaneGeometry(0.16, 0.085), metal, side * 0.98, 0.36, 0.473).rotation.y = Math.PI;
  }
  add(new RoundedBoxGeometry(1.45, 0.07, 0.1, 2, 0.03), leather, 0, 0.87, 0.13);
  add(new THREE.PlaneGeometry(1.4, 1.1).rotateX(Math.PI / 2), soft, 0, 0.9, -0.45);
  add(new RoundedBoxGeometry(0.24, 0.07, 0.03, 3, 0.012), leather, 0, 0.8, 0.14);
  add(new THREE.PlaneGeometry(0.215, 0.052), metal, 0, 0.8, 0.122).rotation.y = Math.PI;
  add(new RoundedBoxGeometry(0.26, 0.12, 0.8, 3, 0.04), leather, 0, 0.0, 0.0);
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 10), metal, -0.02, 0.11, 0.1);
  add(new THREE.SphereGeometry(0.036, 14, 10), leather, -0.02, 0.18, 0.1);

  let drawn = 0;
  function dial(g, cx, share, label, value) {
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 9;
    g.beginPath(); g.arc(cx, 68, 50, Math.PI * 0.75, Math.PI * 2.25); g.stroke();
    g.strokeStyle = share > 0.85 ? '#ff4030' : '#5fe0ff';
    g.beginPath(); g.arc(cx, 68, 50, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * Math.min(1, share))); g.stroke();
    g.fillStyle = '#fff'; g.font = 'italic 800 34px system-ui, sans-serif'; g.fillText(value, cx, 68);
    g.font = '700 12px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.6)'; g.fillText(label, cx, 96);
  }

  return {
    group, paint,
    /** state: { steer, kmh, rpm, gear, map (the minimap canvas) }  */
    update(state, time) {
      wheel.rotation.z = state.steer * 2.1;
      if (time - drawn < 0.08) return;
      drawn = time;
      const g = dials.g;
      g.fillStyle = '#070b12'; g.fillRect(0, 0, 384, 128);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      dial(g, 80, state.rpm / 7600, 'U/MIN', (state.rpm / 1000).toFixed(1));
      dial(g, 304, state.kmh / 300, 'KM/H', Math.round(state.kmh));
      g.fillStyle = '#ffbf2f'; g.font = '800 48px system-ui, sans-serif'; g.fillText(state.gear, 192, 66);
      dials.texture.needsUpdate = true;
      if (state.map) {
        navi.g.fillStyle = '#070b12'; navi.g.fillRect(0, 0, 256, 160);
        navi.g.drawImage(state.map, 48, 0, 160, 160);
        navi.texture.needsUpdate = true;
      }
    },
  };
}
