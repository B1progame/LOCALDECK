// Line icons, 24 x 24. Used instead of emojis, which look different on every system.
const PATHS = {
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4.5 19 12 7 19.5Z',
  camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  radio: 'M4 9h16v11H4zM6 9l12-5M8.5 17a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM14 13h3M14 16h3',
  light: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.3 1.1 2.2h5c.1-.9.5-1.7 1.1-2.2A6 6 0 0 0 12 3Z',
  reset: 'M4 12a8 8 0 1 0 2.5-5.8M4 3v4.5h4.5',
  sound: 'M4 9h4l5-4v14l-5-4H4zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11',
  muted: 'M4 9h4l5-4v14l-5-4H4zM17 9.5l5 5M22 9.5l-5 5',
  gear: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM19 12l2-1.4-1.6-3.6-2.4.5-1.4-1.4.5-2.4L12.5 2h-1L9.9 3.7l.5 2.4L9 7.5 6.6 7 5 10.6 7 12l-2 1.4L6.6 17l2.4-.5 1.4 1.4-.5 2.4 1.6 1.7h1l1.6-1.7-.5-2.4 1.4-1.4 2.4.5 1.6-3.6Z',
  star: 'M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8Z',
  car: 'M3 15v-3l2.2-5h13.6L21 12v3zM3 12h18M6.5 18.5v-3M17.5 18.5v-3M6.5 13.5h1M16.5 13.5h1',
  bike: 'M5.5 20a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM18.5 20a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM5.5 16.5 9 9h6l3.5 7.5M9 9l3 7.5h-6.5M14 6h3',
  plane: 'M12 2.5c1 0 1.6 1 1.6 2.2V9l7.4 4.5v2L13.6 13v4.5l2.4 2v1.5l-4-1.2L8 21v-1.5l2.4-2V13L3 15.5v-2L10.4 9V4.7c0-1.2.6-2.2 1.6-2.2Z',
  heli: 'M3 5h18M12 5v4M6 9h8a6 6 0 0 1 6 6H9a4 4 0 0 1-4-4zM5 11H2M8 19h12M11 15v4M16 15v4',
  boat: 'M3 15h18l-3 5H6zM6 15V9h9l3 6M10 9V4',
  walk: 'M13 5.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6ZM9 21l2.5-7-1-5 3-1 2 3.5 3 1M13.5 14l2 3v4M10.5 9 7.5 11l-.5 3',
  store: 'M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0ZM10 20v-5h4v5',
  flag: 'M5 21V4M5 4h13l-3 4.5 3 4.5H5',
  taxi: 'M3 17v-3l2.2-5h13.6L21 14v3zM9 9l1-4h4l1 4M3 14h18M6.5 20v-3M17.5 20v-3',
  box: 'M3 7.5 12 3l9 4.5v9L12 21l-9-4.5zM3 7.5 12 12l9-4.5M12 12v9',
  bank: 'M3 9l9-5 9 5zM5 9v8M9.5 9v8M14.5 9v8M19 9v8M3 20h18',
  help: 'M9.2 9a3 3 0 1 1 4.4 2.7c-1 .5-1.6 1.3-1.6 2.3v.5M12 18.5v.5M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z',
  back: 'M10 5l-7 7 7 7M3 12h18',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  lock: 'M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11',
  unlock: 'M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 6.8-1.2',
  check: 'M4 12.5l5 5L20 6.5',
  cash: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 9v6M18 9v6',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 1v4M12 19v4M1 12h4M19 12h4',
  bolt: 'M13 2 4 14h6l-1 8 9-12h-6z',
  shield: 'M12 3l8 3v6c0 5-3.4 8-8 9.5C7.4 20 4 17 4 12V6z',
  cloud: 'M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 9a4.5 4.5 0 0 0 1 9Z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3.5 2',
  trophy: 'M8 4h8v6a4 4 0 0 1-8 0zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 14v4M8 21h8M10 18h4',
  fire: 'M12 21a6.5 6.5 0 0 1-6.5-6.5c0-4 3.5-5.5 4-10.5 3 2 4.5 4.5 4.5 7 1-.5 1.7-1.5 2-2.8 1.6 1.7 2.5 3.8 2.5 6.3A6.5 6.5 0 0 1 12 21Z',
  leaf: 'M5 19C4 10 10 4 20 4c0 10-6 16-15 15ZM5 19l8-8',
  rain: 'M7 14h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 5a4.5 4.5 0 0 0 1 9ZM8 17l-1 3M13 17l-1 3M18 17l-1 3',
  waves: 'M3 7c3-3 6 3 9 0s6 3 9 0M3 12c3-3 6 3 9 0s6 3 9 0M3 17c3-3 6 3 9 0s6 3 9 0',
};

export const icon = (name, size = 20) => `<svg class="ic" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name] ?? PATHS.help}"/></svg>`;

/** Puts the picture into every element that asks for one with data-icon. */
export function fillIcons(root = document) {
  for (const node of root.querySelectorAll('[data-icon]')) {
    if (node.firstElementChild?.classList?.contains('ic')) continue;
    node.insertAdjacentHTML('afterbegin', icon(node.dataset.icon, Number(node.dataset.size) || 20));
  }
}
