// Safari test: shared browser compatibility and fatal-error reporting.
export function createGamepadReader(nav = globalThis.navigator) {
  let denied = false, warned = false;
  return () => {
    if (denied) return null;
    try {
      const pads = nav?.getGamepads?.();
      return pads ? Array.from(pads).find(Boolean) ?? null : null;
    } catch (error) {
      if (error?.name === 'SecurityError' || error?.name === 'NotAllowedError') denied = true;
      if (!warned) { warned = true; console.warn('[Safari test] Gamepad unavailable; keyboard/touch remain active.', error); }
      return null;
    }
  };
}
let readySent = false;
export function markGameReady() { if (!readySent) { readySent = true; dispatchEvent(new Event('localdeck-game-ready')); } }
export function reportGameFailure(error, stage) {
  console.error('[Safari test] ' + stage, error);
  dispatchEvent(new CustomEvent('localdeck-game-error', { detail: stage + ': ' + (error?.message || String(error)) }));
  if (document.getElementById('localdeck-game-error')) return;
  const box = document.createElement('div');
  box.id = 'localdeck-game-error';
  box.setAttribute('role', 'alert');
  Object.assign(box.style, { position:'fixed', inset:'0', zIndex:'2147483647', background:'#18202a', color:'#fff', padding:'24px', overflow:'auto', font:'16px system-ui' });
  const heading = document.createElement('h2'); heading.textContent = 'Game could not continue';
  const details = document.createElement('pre'); details.style.whiteSpace = 'pre-wrap'; details.textContent = stage + ': ' + (error?.message || String(error));
  const button = document.createElement('button'); button.textContent = 'Restart game'; button.onclick = () => location.reload();
  box.append(heading, details, button); document.body.append(box);
}
export function installGameDiagnostics() {
  addEventListener('error', event => { if (event.error || event.message) reportGameFailure(event.error || event.message, 'JavaScript runtime'); });
  addEventListener('unhandledrejection', event => reportGameFailure(event.reason, 'Unhandled promise rejection'));
}
export function safeRenderer(THREE, options) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer(options); }
  catch (first) {
    console.warn('[Safari test] Retrying WebGL with basic options', first);
    renderer = new THREE.WebGLRenderer({ antialias:false, powerPreference:'default' });
  }
  renderer.domElement.addEventListener('webglcontextlost', () => reportGameFailure(new Error('WebGL context lost. Try restarting with fewer tabs open.'), 'Graphics context'));
  return renderer;
}
