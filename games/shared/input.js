// One state for keyboard, touch, tilt and gamepad.
import { createGamepadReader } from './safariCompat.js';
// Touch: drag anywhere on the left half to steer, the round buttons on the right do the rest.

const KEYS = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  jump: ['Space'], boost: ['ShiftLeft', 'ShiftRight'], reset: ['KeyR'], camera: ['KeyC'], pause: ['KeyP', 'Escape'],
  horn: ['KeyH'], lights: ['KeyL'], back: ['KeyV'], map: ['KeyM'], radio: ['KeyN'], gearbox: ['KeyT'], gearUp: ['KeyE'], gearDown: ['KeyQ'],
  leanBack: ['KeyQ'], leanFwd: ['KeyE'], frontBrake: ['KeyF'], enter: ['KeyF', 'Enter'], fire: ['KeyX', 'KeyJ'], gadget: ['KeyG'],
};

export function createInput({ buttons = [] } = {}) {
  const down = new Set(), pressed = new Set(), held = new Set();
  const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  let stick = null, stickX = 0, stickY = 0, tilt = null, tiltZero = null, padPrev = null;
  const readGamepad = createGamepadReader(); // Safari test: guarded controller polling

  addEventListener('keydown', event => {
    if (!down.has(event.code)) pressed.add(event.code);
    down.add(event.code);
    if (/^(Arrow|Space)/.test(event.code) && !(event.target instanceof HTMLInputElement)) event.preventDefault();
  });
  addEventListener('keyup', event => down.delete(event.code));
  addEventListener('blur', () => { down.clear(); held.clear(); stick = null; stickX = stickY = 0; });

  const layer = document.createElement('div');
  layer.className = 'touch';
  layer.innerHTML = `<div class="zone"></div><div class="stick"><i></i></div><div class="pads">${buttons.map(b => `<button data-k="${b.key}" class="pad pad-${b.key}" aria-label="${b.label}">${b.text}</button>`).join('')}</div>`;
  document.body.append(layer);
  if (!touch) layer.classList.add('off');
  const ring = layer.querySelector('.stick'), knob = ring.firstElementChild, zone = layer.querySelector('.zone');

  const move = event => {
    if (!stick || event.pointerId !== stick.id) return;
    const dx = event.clientX - stick.x, dy = event.clientY - stick.y;
    stickX = Math.max(-1, Math.min(1, dx / 55)); stickY = Math.max(-1, Math.min(1, dy / 55));
    knob.style.transform = `translate(${stickX * 38}px, ${stickY * 38}px)`;
  };
  zone.addEventListener('pointerdown', event => {
    stick = { id: event.pointerId, x: event.clientX, y: event.clientY };
    zone.setPointerCapture(event.pointerId);
    ring.style.left = `${event.clientX}px`; ring.style.top = `${event.clientY}px`; ring.classList.add('on');
  });
  zone.addEventListener('pointermove', move);
  const end = event => { if (stick && event.pointerId === stick.id) { stick = null; stickX = stickY = 0; ring.classList.remove('on'); knob.style.transform = ''; } };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  for (const button of layer.querySelectorAll('.pad')) {
    const key = button.dataset.k;
    button.addEventListener('pointerdown', event => { event.preventDefault(); button.setPointerCapture(event.pointerId); held.add(key); pressed.add(`touch:${key}`); button.classList.add('on'); });
    const up = () => { held.delete(key); button.classList.remove('on'); };
    button.addEventListener('pointerup', up); button.addEventListener('pointercancel', up);
  }
  addEventListener('contextmenu', event => event.preventDefault());

  const key = name => KEYS[name].some(code => down.has(code)) || held.has(name);
  const hit = name => KEYS[name].some(code => pressed.has(code)) || pressed.has(`touch:${name}`);

  return {
    touch,
    /** Steering by tilting the phone. Resolves false when the device or browser does not allow it. */
    async setTilt(on) {
      if (!on) { tilt = null; tiltZero = null; return false; }
      try {
        const Event = window.DeviceOrientationEvent;
        if (!Event) return false;
        if (Event.requestPermission && await Event.requestPermission() !== 'granted') return false;
        let seen = false;
        addEventListener('deviceorientation', event => {
          if (event.beta === null) return;
          const angle = (screen.orientation?.angle ?? window.orientation ?? 0);
          const raw = angle === 90 ? event.beta : angle === -90 || angle === 270 ? -event.beta : event.gamma;
          tiltZero ??= raw;
          tilt = Math.max(-1, Math.min(1, (raw - tiltZero) / 22));
          seen = true;
        });
        await new Promise(resolve => setTimeout(resolve, 600));
        return seen;
      } catch { return false; }
    },
    read() {
      let x = (key('right') ? 1 : 0) - (key('left') ? 1 : 0);
      let up = key('up') ? 1 : 0, back = key('down') ? 1 : 0;
      let jump = hit('jump'), boost = key('boost'), reset = hit('reset'), camera = hit('camera'), pause = hit('pause'), jumpHeld = key('jump');
      let horn = key('horn'), back2 = key('back'), lights = hit('lights'), map = hit('map'), radio = hit('radio'), gearbox = hit('gearbox'), gearUp = hit('gearUp'), gearDown = hit('gearDown');
      let enter = hit('enter'), fire = hit('fire'), gadget = hit('gadget'), fireHeld = key('fire');
      // body weight: -1 back, 1 forward (keys, dragging the stick up or down, right stick of a gamepad)
      let lean = (key('leanFwd') ? 1 : 0) - (key('leanBack') ? 1 : 0), front = key('frontBrake') ? 1 : 0;
      if (!lean && Math.abs(stickY) > 0.45) lean = -Math.sign(stickY);
      if (Math.abs(stickX) > 0.08) x = stickX;
      if (tilt !== null && Math.abs(tilt) > 0.06 && !stick) x = tilt;
      const pad = readGamepad();
      if (pad) {
        if (Math.abs(pad.axes[0]) > 0.15) x = pad.axes[0];
        const b = i => pad.buttons[i]?.pressed, edge = i => b(i) && padPrev !== null && !padPrev[i];
        up = Math.max(up, pad.buttons[7]?.value ?? 0, b(12) ? 1 : 0); back = Math.max(back, pad.buttons[6]?.value ?? 0, b(13) ? 1 : 0);
        jump ||= edge(0); jumpHeld ||= b(0); boost ||= b(1) || b(5); reset ||= edge(3); camera ||= edge(2); pause ||= edge(9);
        horn ||= b(10); back2 ||= b(11); map ||= edge(8); radio ||= edge(14); lights ||= edge(15);
        if (Math.abs(pad.axes[3] ?? 0) > 0.3) lean = -pad.axes[3];
        front = Math.max(front, pad.buttons[4]?.value ?? 0);
        enter ||= edge(4); fire ||= edge(5); fireHeld ||= b(5); gadget ||= edge(12);
        padPrev = pad.buttons.map(button => button.pressed);
      } else { padPrev = null; } // Safari test: reconnect starts with fresh state
      const state = { lean, front, steer: x, up, down: back, jump, jumpHeld, boost, reset, camera, pause, stickY, horn, lookBack: back2, lights, map, radio, gearbox, gearUp, gearDown, enter, fire, fireHeld, gadget, any: pressed.size > 0 };
      pressed.clear();
      return state;
    },
  };
}
