// TEST: Night Pursuit wanted level and navigation
// Arcade mission timer; not derived from the cash balance or real-world routing.
export const STAR_SECONDS = 20;
export const BLUE = '#38bdf8';
const THRESHOLDS = [0, 0, 5000, 25000, 70000, 150000];
export const freshWanted = () => ({ wantedHeat: 0, wantedTime: 0, wantedRams: 0, wantedCheckpoint: null });
const clampStars = n => Math.max(0, Math.min(5, n));
export function lootStars(amount) {
  let level = amount > 0 ? 1 : 0;
  for (let n = 2; n <= 5; n++) if (amount >= THRESHOLDS[n]) level = n;
  return level;
}
// Fixed fictional map nodes. No police positions or visibility are used in navigation.
export function checkpointFor(x, z) {
  if (x > 700) return { x: 1140, z: 0 };
  if (z > 540) return { x: 0, z: 830 };
  return { x: 120, z: 80 };
}
export function collectLoot(game, amount, x, z) {
  game.loot += amount;
  game.wantedHeat = clampStars(Math.max(game.wantedHeat, lootStars(game.loot)));
  game.wantedTime = 0;
  game.wantedRams = Math.floor(game.rammed / 3);
  game.wantedCheckpoint = checkpointFor(x, z);
  game.routeIn = 0;
}
/** watched: a patrol or helicopter can see you right now. The countdown only runs while you are out of sight; being seen pushes it back. */
export function advanceWanted(game, dt, jobActive = false, watched = false) {
  const rams = Math.floor(game.rammed / 3);
  // Preserve the original separate mission/collision behavior when carrying no loot.
  if (jobActive || !game.loot) return clampStars(Math.max(game.forced, rams));
  const added = Math.max(0, rams - game.wantedRams);
  game.wantedRams = rams;
  if (added) {
    game.wantedHeat = clampStars(game.wantedHeat + added);
    game.wantedTime = 0;
  }
  // This is a deterministic in-game countdown, driven by the existing unpaused simulation clock.
  // Carrying cash alone never re-raises a star. New collection/collision events can.
  if (game.wantedHeat > 0 && watched) {
    game.wantedTime = Math.max(0, game.wantedTime - dt * 1.5);
  } else if (game.wantedHeat > 0) {
    game.wantedTime += Math.max(0, dt);
    while (game.wantedTime + 1e-8 >= STAR_SECONDS && game.wantedHeat > 0) {
      game.wantedTime = Math.max(0, game.wantedTime - STAR_SECONDS);
      game.wantedHeat--;
    }
  }
  if (!game.wantedHeat) game.wantedTime = 0;
  return game.wantedHeat;
}
export function lootTarget(game, home, jobActive = false) {
  if (jobActive || !game.loot) return null;
  if (game.wantedHeat > 0 || game.stars > 0) {
    return { ...(game.wantedCheckpoint || home), kind: 'wanted-checkpoint' };
  }
  return { ...home, kind: 'wanted-home' };
}
export function objectiveColor(target, fallback = '#ffbf2f') {
  return target?.kind === 'wanted-checkpoint' || target?.kind === 'wanted-home' ? BLUE : fallback;
}
export function bankLoot(game, garage) {
  if (!game.loot || game.stars !== 0 || game.wantedHeat !== 0) return 0;
  const amount = game.loot;
  garage.earn(amount);
  game.loot = 0;
  Object.assign(game, freshWanted());
  game.routeIn = 0;
  return amount;
}
