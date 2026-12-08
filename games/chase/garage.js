// The car dealer: what there is to buy, what you own, and the saved game.
import { icon } from '../shared/icons.js';

export const CARS = [
  { id: 'falke', name: 'Falke GT', shape: 'sport', price: 0, mass: 1450, power: 1, top: 75, armour: 1, grip: 1, color: 0xa80f14, de: 'Dein erster Wagen: ausgewogen und treu.', en: 'Your first car: balanced and loyal.' },
  { id: 'mira', name: 'Mira 1.6', shape: 'compact', price: 6000, mass: 1120, power: 0.8, top: 58, armour: 0.85, grip: 1.08, color: 0x1f8a8a, de: 'Klein, wendig, passt durch jede Gasse.', en: 'Small, nimble, fits every alley.' },
  { id: 'nova', name: 'Nova Executive', shape: 'sedan', price: 16000, mass: 1600, power: 1.1, top: 72, armour: 1.15, grip: 1, color: 0x1d1f24, de: 'Ruhige Limousine, Fahrgäste lieben sie.', en: 'A calm saloon, passengers love it.' },
  { id: 'ranger', name: 'Ranger 4x4', shape: 'pickup', price: 28000, mass: 1900, power: 1.12, top: 62, armour: 1.4, grip: 1.12, color: 0x4d6b3a, de: 'Für Dünen und Feldwege.', en: 'Made for dunes and dirt tracks.' },
  { id: 'atlas', name: 'Atlas XL', shape: 'suv', price: 42000, mass: 2200, power: 1.2, top: 66, armour: 1.8, grip: 1.04, color: 0x2c3340, de: 'Schwer und zäh. Streifenwagen prallen ab.', en: 'Heavy and tough. Patrol cars bounce off.' },
  { id: 'brute', name: 'Brute 440', shape: 'muscle', price: 68000, mass: 1650, power: 1.32, top: 82, armour: 1.25, grip: 0.96, color: 0xd9690f, de: 'Viel Drehmoment, lange Haube.', en: 'Torque and a long bonnet.' },
  { id: 'vento', name: 'Vento S', shape: 'super', price: 185000, mass: 1380, power: 1.65, top: 96, armour: 0.95, grip: 1.14, color: 0xf2c70f, de: 'Das Schnellste auf drei Inseln.', en: 'The fastest thing on three islands.' },
];
export const COLORS = [0xa80f14, 0xd9690f, 0xf2c70f, 0x3d8c40, 0x1f8a8a, 0x1b4fae, 0x5a2d91, 0xb91d6f, 0xe9e9ee, 0x6b7077, 0x1d1f24];
export const UPGRADES = [
  { id: 'engine', icon: 'bolt', de: 'Motor', en: 'Engine', price: 7000 },
  { id: 'tyres', icon: 'reset', de: 'Reifen', en: 'Tyres', price: 4000 },
  { id: 'armour', icon: 'shield', de: 'Panzerung', en: 'Armour', price: 6000 },
  { id: 'nitro', icon: 'fire', de: 'Nitro', en: 'Nitro', price: 3500 },
];
export const GADGETS = [
  { id: 'blaster', icon: 'target', de: 'Haubenwerfer', en: 'Bonnet blaster', amount: 80, price: 2500, text: ['Schießt nach vorn auf Verfolger und Hubschrauber.', 'Fires ahead at pursuers and helicopters.'] },
  { id: 'oil', icon: 'waves', de: 'Ölspur', en: 'Oil slick', amount: 4, price: 1500, text: ['Verfolger verlieren die Haftung.', 'Pursuers lose their grip.'] },
  { id: 'nails', icon: 'bolt', de: 'Nagelteppich', en: 'Nail carpet', amount: 3, price: 2200, text: ['Zersticht Streifenreifen.', 'Shreds police tyres.'] },
  { id: 'emp', icon: 'light', de: 'EMP-Impuls', en: 'EMP pulse', amount: 2, price: 6000, text: ['Legt alle Motoren in der Nähe lahm.', 'Stalls every engine nearby.'] },
  { id: 'shotgun', icon: 'target', de: 'Schrotflinte', en: 'Shotgun', amount: 12, price: 3200, text: ['Streuschuss auf kurze Distanz, sprengt Reifen.', 'Wide blast at close range, bursts tyres.'] },
  { id: 'rockets', icon: 'fire', de: 'Zielsuchraketen', en: 'Homing rockets', amount: 4, price: 7500, text: ['Verfolgt Streifenwagen und sprengt sie.', 'Chases a patrol car and blows it up.'] },
  { id: 'mines', icon: 'shield', de: 'Minen', en: 'Road mines', amount: 3, price: 4200, text: ['Explodieren, wenn ein Verfolger drüberfährt.', 'Explode when a pursuer drives over them.'] },
  { id: 'smoke', icon: 'cloud', de: 'Rauchwand', en: 'Smoke screen', amount: 3, price: 3800, text: ['Verfolger verlieren dich aus den Augen.', 'Pursuers lose sight of you.'] },
];

export function createGarage() {
  const save = { cash: 8000, owned: ['falke'], car: 'falke', colors: {}, upgrades: {}, gadgets: { blaster: 40, oil: 2, nails: 0, emp: 0, shotgun: 6, rockets: 2, mines: 1, smoke: 1 }, best: 0, records: {} };
  try {
    const stored = JSON.parse(localStorage.getItem('np-save') || '{}');
    for (const key of Object.keys(save)) if (typeof stored[key] === typeof save[key]) save[key] = stored[key];
  } catch { /* fresh start */ }
  const keep = () => { try { localStorage.setItem('np-save', JSON.stringify(save)); } catch { /* no storage */ } };

  const level = (id, upgrade) => save.upgrades[id]?.[upgrade] ?? 0;
  /** The car you drive, with its upgrades applied. */
  function current() {
    const car = CARS.find(c => c.id === save.car) ?? CARS[0];
    return {
      ...car,
      color: save.colors[car.id] ?? car.color,
      power: car.power * (1 + level(car.id, 'engine') * 0.09),
      top: car.top * (1 + level(car.id, 'engine') * 0.04),
      grip: car.grip * (1 + level(car.id, 'tyres') * 0.05),
      armour: car.armour * (1 + level(car.id, 'armour') * 0.25),
      nitro: 1 + level(car.id, 'nitro') * 0.35,
    };
  }
  const spend = price => { if (save.cash < price) return false; save.cash -= price; keep(); return true; };

  /** Fills the dealer panel. onChange is called after anything was bought or picked. */
  function render(container, de, money, onChange, onPreview) {
    const t = (a, b) => (de ? a : b);
    const again = () => { onChange(); render(container, de, money, onChange); };
    const scroll = container.scrollTop;
    container.textContent = '';
    const el = (tag, className, html) => { const node = document.createElement(tag); if (className) node.className = className; if (html) node.innerHTML = html; return node; };
    const button = (parent, html, onclick, disabled, className) => { const b = el('button', className, html); b.type = 'button'; b.disabled = Boolean(disabled); b.onclick = onclick; parent.append(b); return b; };
    const heading = text => container.append(el('h3', '', text));

    const car = current();
    const mine = el('div', 'tile active', `<h3>${icon('car')}${car.name}</h3><p>${t('Farbe', 'Paint')}</p>`);
    const swatches = el('div', 'swatches');
    for (const color of COLORS) {
      const b = button(swatches, '', () => { save.colors[car.id] = color; keep(); again(); });
      b.style.background = `#${color.toString(16).padStart(6, '0')}`;
      b.setAttribute('aria-pressed', String(color === car.color));
      b.setAttribute('aria-label', t('Lackfarbe', 'Paint colour'));
    }
    mine.append(swatches);
    for (const u of UPGRADES) {
      const have = level(car.id, u.id), price = u.price * (have + 1);
      const full = have >= 3;
      button(mine, `${icon(u.icon, 17)}<span>${t(u.de, u.en)} ${have}/3 ${full ? '' : `· ${money(price)}`}</span>`, () => {
        if (!spend(price)) return;
        (save.upgrades[car.id] ??= {})[u.id] = have + 1; keep(); again();
      }, full || save.cash < price, 'quiet');
    }
    container.append(mine);

    heading(t('Fahrzeuge', 'Cars'));
    const cards = el('div', 'cards');
    for (const c of CARS) {
      const owned = save.owned.includes(c.id), active = save.car === c.id;
      const bar = (label, share) => `<div class="stat"><span>${label}</span><div class="bar"><i style="width:${Math.round(share * 100)}%"></i></div></div>`;
      const tile = el('div', `tile${active ? ' active' : ''}`, `<h3>${icon('car')}${c.name}</h3><p>${t(c.de, c.en)}</p>${bar('Tempo', c.top / 96)}${bar(t('Antritt', 'Pull'), c.power / 1.65 * 1450 / c.mass)}${bar(t('Haftung', 'Grip'), c.grip - 0.25)}${bar(t('Härte', 'Armour'), c.armour / 1.8)}<p class="price">${owned ? t('Gehört dir', 'Yours') : money(c.price)}</p>`);
      button(tile, active ? `${icon('check', 17)}<span>${t('Fährst du', 'Driving it')}</span>` : owned ? `<span>${t('Einsteigen', 'Take it')}</span>` : `${icon('cash', 17)}<span>${t('Kaufen', 'Buy')}</span>`, () => {
        if (!owned) { if (!spend(c.price)) return; save.owned.push(c.id); }
        save.car = c.id; keep(); again();
      }, active || (!owned && save.cash < c.price));
      // TEST: Night Pursuit car preview: a visual preview never purchases a car.
      if (onPreview) button(tile, `<span>${t('Vorschau', 'Preview')}</span>`, () => onPreview(c), false, 'quiet').dataset.previewCar = c.id;
      cards.append(tile);
    }
    container.append(cards);

    heading(t('Ausrüstung', 'Equipment'));
    const gear = el('div', 'cards');
    for (const g of GADGETS) {
      const tile = el('div', 'tile', `<h3>${icon(g.icon)}${t(g.de, g.en)}</h3><p>${t(...g.text)}</p><p>${t('Vorrat', 'In stock')}: ${save.gadgets[g.id] ?? 0}</p>`);
      button(tile, `<span>+${g.amount} · ${money(g.price)}</span>`, () => {
        if (!spend(g.price)) return;
        save.gadgets[g.id] = (save.gadgets[g.id] ?? 0) + g.amount; keep(); again();
      }, save.cash < g.price);
      gear.append(tile);
    }
    container.append(gear);
    container.scrollTop = scroll;
  }

  return { save, keep, current, render, earn(amount) { save.cash += Math.round(amount); keep(); } };
}
