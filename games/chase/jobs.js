// Missions: taxi shifts, deliveries, street races, a getaway, flying through rings and a boat course.
import * as THREE from 'three';
import { PLACES, heightAt, route } from './map.js';
import { drivingLine, follow } from './police.js';

const pick = list => list[Math.floor(Math.random() * list.length)];
const away = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const JOBS = [
  { id: 'taxi', icon: 'taxi', craft: 'car', de: ['Taxischicht', 'Hol Fahrgäste ab und bring sie schnell und ohne Beulen ans Ziel.'], en: ['Taxi shift', 'Pick up passengers and get them there quickly and without dents.'] },
  { id: 'delivery', icon: 'box', craft: 'car', de: ['Eilkurier', 'Fünf Pakete durch alle Städte, bevor die Uhr abläuft.'], en: ['Express courier', 'Five parcels across town before the clock runs out.'] },
  { id: 'race1', icon: 'flag', craft: 'car', de: ['Rennen: Cobalt-Ring', 'Drei Gegner, einmal um die Insel.'], en: ['Race: Cobalt ring', 'Three rivals, once round the island.'] },
  { id: 'race2', icon: 'flag', craft: 'car', de: ['Rennen: Neon-Nacht', 'Enge Blocks zwischen den Türmen.'], en: ['Race: Neon night', 'Tight blocks between the towers.'] },
  { id: 'race3', icon: 'flag', craft: 'car', de: ['Rennen: Dünenlauf', 'Küstenstraße und Staub in Sunset Beach.'], en: ['Race: Dune run', 'Coast road and dust at Sunset Beach.'] },
  { id: 'getaway', icon: 'shield', craft: 'car', de: ['Flucht mit vier Sternen', 'Überlebe zwei Minuten und häng sie ab.'], en: ['Four star getaway', 'Survive two minutes and shake them off.'] },
  { id: 'bounty', icon: 'target', craft: 'car', de: ['Kopfgeld', 'Drei Sterne: Schalte fünf Streifenwagen aus, bevor die Zeit abläuft. Waffen im Autohaus kaufen.'], en: ['Bounty', 'Three stars: take out five patrol cars before time runs out. Buy weapons at the dealer.'] },
  { id: 'warzone', icon: 'fire', craft: 'car', de: ['Straßenkrieg', 'Fünf Sterne. Überlebe 90 Sekunden und schalte drei Verfolger aus.'], en: ['Street war', 'Five stars. Survive 90 seconds and take out three pursuers.'] },
  { id: 'heli', icon: 'heli', craft: 'car', de: ['Hubschrauberjagd', 'Vier Sterne: Schieß den Hubschrauber ab, bis er abdreht.'], en: ['Helicopter hunt', 'Four stars: shoot the helicopter until it backs off.'] },
  { id: 'hotrun', icon: 'box', craft: 'car', de: ['Heiße Fracht', 'Vier Pakete mit zwei Sternen im Nacken.'], en: ['Hot cargo', 'Four parcels with a two star tail.'] },
  { id: 'nightrun', icon: 'flag', craft: 'car', de: ['Nachtjagd', 'Zehn Checkpoints quer über die Insel in vier Minuten.'], en: ['Night run', 'Ten checkpoints across the island in four minutes.'] },
  { id: 'flight', icon: 'plane', craft: 'plane', de: ['Ringflug', 'Starte am Flugplatz und flieg durch alle Ringe.'], en: ['Ring flight', 'Take off at the airfield and fly through every ring.'] },
  { id: 'boat', icon: 'boat', craft: 'boat', de: ['Bojenkurs', 'Mit dem Schnellboot um die Bojen.'], en: ['Buoy course', 'Take the speedboat round the buoys.'] },
];

const COURSES = {
  race1: [[-212, -388], [60, -402], [322, -345], [468, -185], [502, 42], [434, 252], [212, 362], [-58, 388], [-318, 378], [-482, 198], [-502, -72], [-452, -292], [-212, -388]],
  race2: [[900, -240], [1260, -240], [1260, 0], [1380, 0], [1380, 240], [1020, 240], [1020, 0], [900, 0], [900, -240]],
  race3: [[-240, 720], [-420, 742], [-430, 900], [-270, 1000], [0, 1016], [270, 975], [430, 830], [400, 724], [120, 720], [-120, 720]],
};
const RINGS = [[470, 262, 24], [640, 230, 46], [860, 90, 120], [1140, 30, 165], [1400, -200, 90], [1000, -460, 60], [500, -470, 45], [60, -520, 30], [-440, -420, 55], [-560, 100, 90], [-262, 330, 80], [120, 300, 45]];
const BUOYS = [[640, -250], [700, -420], [520, -470], [300, -520], [20, -525], [-320, -500], [-330, -515], [100, -510], [480, -400]];

export function createJobs({ scene, world, hooks, de }) {
  const t = (a, b) => (de ? a : b);
  const marker = world.marker(0x5fe0ff), next = world.marker(0x5fe0ff);
  next.scale.set(0.6, 0.6, 0.6);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(11, 0.8, 12, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.2, 3), transparent: true, opacity: 0.9 }));
  const buoy = new THREE.Group();
  buoy.add(new THREE.Mesh(new THREE.ConeGeometry(1.4, 4, 16).translate(0, 2, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.8, 0.1) })), new THREE.Mesh(new THREE.TorusGeometry(9, 0.35, 8, 40).rotateX(Math.PI / 2).translate(0, 0.3, 0), ring.material));
  scene.add(ring, buoy);
  const hide = () => { marker.visible = next.visible = ring.visible = buoy.visible = false; };
  hide();
  let job = null;

  const show = (m, at) => { m.visible = true; m.position.set(at.x, heightAt(at.x, at.z), at.z); };
  function finish(win, title, reward = 0, note = '') {
    const id = job.id;
    for (const racer of job.racers ?? []) hooks.removeCar(racer);
    job = null;
    hide();
    if (reward) hooks.pay(reward);
    hooks.popup(title, note || (reward ? `+ $${Math.round(reward)}` : ''));
    hooks.chime(win ? [60, 64, 67, 72, 76] : [67, 62, 57]);
    hooks.done(id, win);
  }

  function destination(from, min, max) {
    const options = PLACES.filter(p => { const d = away(p, from); return d > min && d < max; });
    return pick(options.length ? options : PLACES.filter(p => away(p, from) > min));
  }

  function newFare(p) {
    const start = destination(p, 60, 340);
    Object.assign(job, { phase: 'pickup', goal: start, wait: 0 });
    hooks.waypoint(start);
  }

  const MODES = {
    taxi: {
      start(p) { Object.assign(job, { fares: 0, earned: 0, comfort: 1, timer: 0 }); newFare(p); },
      update(dt, p) {
        const near = away(p, job.goal) < 7 && p.speed < 2.5;
        job.wait = near ? job.wait + dt : 0;
        if (job.phase === 'ride') job.timer -= dt;
        if (job.wait > 0.7) {
          if (job.phase === 'pickup') {
            const to = destination(job.goal, 200, 900), distance = away(job.goal, to);
            Object.assign(job, { phase: 'ride', goal: to, wait: 0, comfort: 1, timer: distance / 13 * hooks.slack() + 14, fare: 150 + distance * 1.8 });
            hooks.waypoint(to);
            hooks.popup(t('FAHRGAST AN BORD', 'PASSENGER ON BOARD'), `${t('Ziel', 'To')}: ${de ? to.de : to.en}`);
            hooks.chime([67, 74]);
          } else {
            const tip = job.timer > 0 ? job.fare * 0.5 * job.comfort : 0, total = (job.timer > 0 ? job.fare : job.fare * 0.5) + tip;
            job.fares++; job.earned += total;
            hooks.pay(total);
            hooks.popup(`+ $${Math.round(total)}`, tip ? `${t('mit Trinkgeld', 'including a tip of')} $${Math.round(tip)}` : t('Zu spät, nur der halbe Preis', 'Late, half the fare'));
            hooks.chime([60, 67, 72]);
            newFare(p);
          }
        }
        show(marker, job.goal);
        return { title: `${t('Taxi', 'Taxi')} · ${job.fares} ${t('Fahrten', 'fares')} · $${Math.round(job.earned)}`, text: job.phase === 'pickup' ? `${t('Abholen', 'Pick up')}: ${de ? job.goal.de : job.goal.en}` : `${de ? job.goal.de : job.goal.en} · ${t('Komfort', 'Comfort')} ${Math.round(job.comfort * 100)}%`, value: job.phase === 'ride' ? clock(Math.max(0, job.timer)) : '' };
      },
      hit(force) { if (job.phase === 'ride') job.comfort = Math.max(0, job.comfort - force * 0.035); },
    },
    delivery: {
      start(p) {
        const list = [];
        let from = p;
        for (let i = 0; i < 5; i++) { let to = destination(from, 180, 700); while (list.includes(to)) to = destination(from, 150, 1200); list.push(to); from = to; }
        let total = away(p, list[0]);
        for (let i = 1; i < list.length; i++) total += away(list[i - 1], list[i]);
        Object.assign(job, { list, at: 0, timer: total / 17 * hooks.slack() + 30, pay: 600 + total * 1.1 });
        hooks.waypoint(list[0]);
      },
      update(dt, p) {
        job.timer -= dt;
        const goal = job.list[job.at];
        show(marker, goal);
        if (away(p, goal) < 8) {
          job.at++;
          hooks.chime([72, 79]);
          if (job.at === job.list.length) return finish(true, t('ALLES GELIEFERT', 'ALL DELIVERED'), job.pay + job.timer * 20);
          hooks.waypoint(job.list[job.at]);
        }
        if (job.timer <= 0) return finish(false, t('ZEIT ABGELAUFEN', 'OUT OF TIME'));
        const to = job.list[job.at];
        return { title: `${t('Paket', 'Parcel')} ${job.at + 1} / 5`, text: de ? to.de : to.en, value: clock(job.timer) };
      },
    },
    race: {
      start() {
        const course = COURSES[job.id].map(([x, z]) => ({ x, z }));
        const line = [];
        for (let i = 1; i < course.length; i++) line.push(...route(course[i - 1].x, course[i - 1].z, course[i].x, course[i].z).slice(i > 1 ? 1 : 0, -1));
        const path = drivingLine(line);
        const [ax, az] = path[0], [bx, bz] = path[4], yaw = Math.atan2(bx - ax, bz - az);
        const spot = (back, side) => ({ x: ax - Math.sin(yaw) * back + Math.cos(yaw) * side, z: az - Math.cos(yaw) * back - Math.sin(yaw) * side, yaw });
        hooks.teleport(spot(9, 3));
        const skill = hooks.skill();
        job.racers = [[spot(0, 3), 0x1b4fae, 0.94], [spot(0, -3), 0xe9e9ee, 1], [spot(9, -3), 0x3d8c40, 1.06]].map(([at, color, pace]) => {
          const car = hooks.makeRacer(at, color, skill);
          car.race = { path, index: 0, passed: 0, pace: pace * skill, stuck: 0 };
          return car;
        });
        Object.assign(job, { course, passed: 1, countdown: 3.5, time: 0 });
        hooks.waypoint(course[1]);
      },
      update(dt, p) {
        const before = Math.ceil(job.countdown);
        job.countdown -= dt;
        if (job.countdown > 0) {
          if (Math.ceil(job.countdown) !== before && job.countdown < 3) { hooks.popup(String(Math.ceil(job.countdown))); hooks.chime([64]); }
          hooks.freeze();
        } else if (before > 0) { hooks.popup(t('LOS!', 'GO!')); hooks.chime([76, 88]); }
        if (job.countdown <= 0) job.time += dt;
        for (const car of job.racers) {
          const race = car.race;
          if (job.countdown > 0) { car.controls = { throttle: 0, brake: 0, steer: 0, handbrake: true, boost: false }; continue; }
          const lane = follow(race, car, Math.max(0, car.speed), 46 * race.pace);
          const error = Math.atan2(Math.sin(Math.atan2(lane.aim[0] - car.x, lane.aim[1] - car.z) - car.yaw), Math.cos(Math.atan2(lane.aim[0] - car.x, lane.aim[1] - car.z) - car.yaw));
          const wanted = lane.allowed * Math.min(1.08, race.pace), speed = car.speed;
          car.controls = { throttle: speed < wanted ? 1 : 0, brake: speed > wanted + 3 ? 0.8 : 0, steer: Math.max(-1, Math.min(1, -error * 2.2)), handbrake: false, boost: Math.abs(error) < 0.08 && wanted > 40 && race.pace > 1 };
          race.stuck = Math.abs(speed) < 1.5 ? race.stuck + dt : 0;
          if (race.stuck > 2.5) { const [x, z] = race.path[Math.min(race.path.length - 1, race.index + 2)], [nx, nz] = race.path[Math.min(race.path.length - 1, race.index + 4)]; car.vehicle.recover({ x, y: heightAt(x, z) - 0.35, z, yaw: Math.atan2(nx - x, nz - z) }); race.stuck = 0; }
          if (race.passed < job.course.length && away(car, job.course[race.passed]) < 20) race.passed++;
        }
        const goal = job.course[job.passed];
        show(marker, goal);
        if (job.course[job.passed + 1]) show(next, job.course[job.passed + 1]); else next.visible = false;
        if (away(p, goal) < 15) {
          job.passed++;
          hooks.chime([81]);
          const place = 1 + job.racers.filter(c => c.race.passed >= job.course.length).length;
          if (job.passed === job.course.length) {
            const reward = [9000, 5000, 2500, 800][place - 1] * (job.id === 'race1' ? 1.3 : 1);
            hooks.record(job.id, job.time);
            return finish(place === 1, `${t('PLATZ', 'PLACE')} ${place}`, reward, `${clock(job.time)} · + $${Math.round(reward)}`);
          }
          hooks.waypoint(job.course[job.passed]);
        }
        if (job.racers.filter(c => c.race.passed >= job.course.length).length === 3) return finish(false, t('LETZTER PLATZ', 'LAST PLACE'), 500);
        const score = c => c.passed * 10000 - away(c, job.course[Math.min(c.passed, job.course.length - 1)]);
        const place = 1 + job.racers.filter(c => score({ ...c, passed: c.race.passed }) > score({ x: p.x, z: p.z, passed: job.passed })).length;
        return { title: `${t('Platz', 'Place')} ${place} / 4`, text: `${t('Tor', 'Gate')} ${job.passed} / ${job.course.length - 1}`, value: clock(job.time) };
      },
    },
    getaway: {
      start() { job.timer = 120; hooks.stars(4); },
      update(dt) {
        job.timer -= dt;
        if (job.timer <= 0) { hooks.stars(0); return finish(true, t('ENTKOMMEN', 'YOU GOT AWAY'), 14000 * hooks.skill()); }
        return { title: t('Flucht', 'Getaway'), text: t('Lass dich nicht stellen', 'Do not get boxed in'), value: clock(job.timer) };
      },
    },
    bounty: {
      start() { Object.assign(job, { timer: 150, base: hooks.wrecks(), need: 5 }); hooks.stars(3); },
      update(dt) {
        job.timer -= dt;
        const got = hooks.wrecks() - job.base;
        if (got >= job.need) { hooks.stars(0); return finish(true, t('KOPFGELD KASSIERT', 'BOUNTY COLLECTED'), 11000 * hooks.skill(), `${got} / ${job.need}`); }
        if (job.timer <= 0) { hooks.stars(0); return finish(false, t('ZEIT ABGELAUFEN', 'OUT OF TIME'), got * 600); }
        return { title: t('Kopfgeld', 'Bounty'), text: `${t('Ausgeschaltet', 'Taken out')}: ${got} / ${job.need}`, value: clock(job.timer) };
      },
    },
    warzone: {
      start() { Object.assign(job, { timer: 90, base: hooks.wrecks(), need: 3 }); hooks.stars(5); },
      update(dt) {
        job.timer -= dt;
        const got = hooks.wrecks() - job.base;
        if (job.timer <= 0) {
          hooks.stars(0);
          return got >= job.need ? finish(true, t('KRIEG GEWONNEN', 'WAR WON'), 22000 * hooks.skill(), `${got} ${t('ausgeschaltet', 'taken out')}`) : finish(false, t('ZU WENIG ERLEDIGT', 'TOO FEW DOWN'), 2500, `${got} / ${job.need}`);
        }
        return { title: t('Straßenkrieg', 'Street war'), text: `${t('Ausgeschaltet', 'Taken out')}: ${got} / ${job.need}`, value: clock(job.timer) };
      },
    },
    heli: {
      start() { Object.assign(job, { timer: 150 }); hooks.stars(4); },
      update(dt) {
        job.timer -= dt;
        if (hooks.heliDown()) { hooks.stars(0); return finish(true, t('HUBSCHRAUBER ABGEWEHRT', 'HELICOPTER DRIVEN OFF'), 16000 * hooks.skill()); }
        if (job.timer <= 0) { hooks.stars(0); return finish(false, t('ZEIT ABGELAUFEN', 'OUT OF TIME')); }
        return { title: t('Hubschrauberjagd', 'Helicopter hunt'), text: t('Zielen und mit dem Haubenwerfer oder Raketen schießen', 'Aim and fire the blaster or rockets'), value: clock(job.timer) };
      },
    },
    hotrun: {
      start(p) {
        const list = []; let from = p;
        for (let i = 0; i < 4; i++) { let to = destination(from, 160, 650); while (list.includes(to)) to = destination(from, 120, 1200); list.push(to); from = to; }
        let total = away(p, list[0]); for (let i = 1; i < list.length; i++) total += away(list[i - 1], list[i]);
        Object.assign(job, { list, at: 0, timer: total / 19 * hooks.slack() + 25, pay: 5500 + total * 2.2 });
        hooks.waypoint(list[0]); hooks.stars(2);
      },
      update(dt, p) {
        job.timer -= dt;
        const goal = job.list[job.at];
        show(marker, goal);
        if (away(p, goal) < 9) {
          job.at++; hooks.chime([72, 79]);
          if (job.at === job.list.length) { hooks.stars(0); return finish(true, t('FRACHT ANGEKOMMEN', 'CARGO DELIVERED'), job.pay + job.timer * 30); }
          hooks.waypoint(job.list[job.at]);
        }
        if (job.timer <= 0) { hooks.stars(0); return finish(false, t('ZEIT ABGELAUFEN', 'OUT OF TIME')); }
        return { title: `${t('Fracht', 'Cargo')} ${job.at + 1} / ${job.list.length}`, text: de ? job.list[job.at].de : job.list[job.at].en, value: clock(job.timer) };
      },
    },
    nightrun: {
      start(p) {
        const list = []; let from = p;
        for (let i = 0; i < 10; i++) { let to = destination(from, 140, 900); let guard = 0; while (list.includes(to) && guard++ < 20) to = destination(from, 100, 1400); list.push(to); from = to; }
        Object.assign(job, { list, at: 0, timer: 240 });
        hooks.waypoint(list[0]);
      },
      update(dt, p) {
        job.timer -= dt;
        const goal = job.list[job.at];
        show(marker, goal);
        if (job.list[job.at + 1]) show(next, job.list[job.at + 1]); else next.visible = false;
        if (away(p, goal) < 12) {
          job.at++; hooks.chime([76, 83]);
          job.timer += 12;
          if (job.at === job.list.length) return finish(true, t('NACHTJAGD GESCHAFFT', 'NIGHT RUN DONE'), 9000 + job.timer * 25);
          hooks.waypoint(job.list[job.at]);
        }
        if (job.timer <= 0) return finish(false, t('ZEIT ABGELAUFEN', 'OUT OF TIME'), job.at * 300);
        return { title: `${t('Checkpoint', 'Checkpoint')} ${job.at + 1} / ${job.list.length}`, text: de ? job.list[job.at].de : job.list[job.at].en, value: clock(job.timer) };
      },
    },
    flight: {
      start() { hooks.board('plane'); Object.assign(job, { at: 0, time: 0 }); },
      update(dt, p) {
        job.time += dt;
        const [x, z, y] = RINGS[job.at], to = RINGS[job.at + 1] ?? RINGS[job.at - 1];
        ring.visible = true;
        ring.position.set(x, y, z);
        ring.rotation.y = Math.atan2(to[0] - x, to[1] - z);
        if (Math.hypot(p.x - x, p.y - y, p.z - z) < 14) {
          job.at++;
          hooks.chime([79, 86]);
          if (job.at === RINGS.length) { hooks.record('flight', job.time); return finish(true, t('ALLE RINGE', 'ALL RINGS'), 12000, `${clock(job.time)} · + $12000`); }
        }
        return { title: `${t('Ring', 'Ring')} ${job.at + 1} / ${RINGS.length}`, text: `${t('Höhe des Rings', 'Ring height')} ${y} m`, value: clock(job.time) };
      },
    },
    boat: {
      start() { hooks.board('boat'); Object.assign(job, { at: 0, time: 0 }); },
      update(dt, p) {
        job.time += dt;
        const [x, z] = BUOYS[job.at];
        buoy.visible = true;
        buoy.position.set(x, 0, z);
        if (Math.hypot(p.x - x, p.z - z) < 11) {
          job.at++;
          hooks.chime([74, 81]);
          if (job.at === BUOYS.length) { hooks.record('boat', job.time); return finish(true, t('KURS GESCHAFFT', 'COURSE DONE'), 7000, `${clock(job.time)} · + $7000`); }
        }
        return { title: `${t('Boje', 'Buoy')} ${job.at + 1} / ${BUOYS.length}`, text: t('Dem orangen Kegel folgen', 'Head for the orange cone'), value: clock(job.time) };
      },
    },
  };
  const mode = id => MODES[id.startsWith('race') ? 'race' : id];

  return {
    get active() { return job; },
    get racers() { return job?.racers ?? []; },
    /** Where the current job points, for the map. */
    get mark() {
      if (!job) return null;
      if (job.id === 'flight') return { x: RINGS[job.at]?.[0], z: RINGS[job.at]?.[1] };
      if (job.id === 'boat') return { x: BUOYS[job.at]?.[0], z: BUOYS[job.at]?.[1] };
      return job.goal ?? job.list?.[job.at] ?? job.course?.[job.passed] ?? null;
    },
    start(id, player) {
      this.stop();
      const info = JOBS.find(j => j.id === id);
      job = { id, craft: info.craft };
      mode(id).start(player);
      hooks.popup((de ? info.de[0] : info.en[0]).toUpperCase());
    },
    stop() {
      if (!job) return;
      for (const racer of job.racers ?? []) hooks.removeCar(racer);
      job = null;
      hide();
      hooks.waypoint(null);
    },
    /** Returns { title, text, value } for the screen, or null. */
    update(dt, player) {
      if (!job) return null;
      return mode(job.id).update(dt, player) ?? null;
    },
    hit(force) { if (job) mode(job.id).hit?.(force); },
  };
}
