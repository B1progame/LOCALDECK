import test from 'node:test';
import assert from 'node:assert/strict';
import { createGamepadReader } from '../games/shared/safariCompat.js';
test('Safari test: blocked Gamepad API does not break keyboard or rendering loop', () => {
  let calls = 0;
  const read = createGamepadReader({ getGamepads() { calls++; throw new DOMException('Denied','SecurityError'); } });
  assert.equal(read(),null); assert.equal(read(),null); assert.equal(calls,1);
});
test('Safari test: missing, empty, connected and disconnected controller', () => {
  assert.equal(createGamepadReader({})(),null);
  const pad = { buttons:[] }; let pads = [null,pad];
  const read = createGamepadReader({getGamepads:()=>pads});
  assert.equal(read(),pad); pads=[]; assert.equal(read(),null);
});
