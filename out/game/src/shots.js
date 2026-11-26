// Screenshot staging: ?shot=start|play|ring|land (with &seed=N) paints one
// fixed scene instead of running the loop, twice, then sets
// window.__shotReady so a screenshot tool knows the frame is settled.
import { SCREEN_CRASHED, SCREEN_FLY, SCREEN_LANDED, SCREEN_TITLE } from './flight.js';

export function stageShot(name, flight, terrain, renderer) {
  const state = flight.state;
  const shot = { screen: SCREEN_FLY, best: state.best };
  const ring = (i) => terrain.rings[i];

  if (name === 'start') {
    state.screen = SCREEN_TITLE;
    state.x = 0; state.y = 0; state.z = 60;
    state.heading = 0; state.pitch = 0; state.roll = 0;
    state.speed = 0; state.throttle = 0.55;
    shot.screen = SCREEN_TITLE;
  } else if (name === 'play') {
    state.screen = SCREEN_FLY;
    const r = ring(2);
    state.x = r.x - 90; state.y = r.y + 18; state.z = r.z - 320;
    state.heading = 0.12; state.pitch = 0.06; state.roll = 0.22;
    state.speed = 62; state.throttle = 0.72; state.fuel = 74;
    state.ringsHit = 2;
    ring(0).passed = true;
    ring(1).passed = true;
    state.score = 200;
    state.message = 'RING 2/8  +100  ·  FUEL +14';
    state.messageUntil = 99999;
  } else if (name === 'ring') {
    state.screen = SCREEN_FLY;
    const r = ring(5);
    state.x = r.x - 14; state.y = r.y - 4; state.z = r.z - 130;
    state.heading = -0.05; state.pitch = 0.02; state.roll = -0.12;
    state.speed = 68; state.throttle = 0.8; state.fuel = 58;
    state.ringsHit = 5;
    for (let i = 0; i < 5; i++) ring(i).passed = true;
    state.score = 500;
    state.message = '';
  } else if (name === 'land') {
    state.screen = SCREEN_FLY;
    state.x = 6; state.y = 26; state.z = -620;
    state.heading = 0.01; state.pitch = -0.06; state.roll = 0.02;
    state.speed = 48; state.throttle = 0.3; state.fuel = 31;
    state.ringsHit = 8;
    for (const g of terrain.rings) g.passed = true;
    state.score = 800;
    state.message = 'FINAL — RUNWAY 36 AHEAD, GEAR DOWN';
    state.messageUntil = 99999;
  } else if (name === 'end') {
    state.screen = SCREEN_LANDED;
    state.x = 0; state.y = 0; state.z = 300;
    state.heading = 0; state.pitch = 0; state.roll = 0;
    state.speed = 0; state.throttle = 0; state.fuel = 31;
    state.ringsHit = 8;
    for (const g of terrain.rings) g.passed = true;
    state.score = 1420;
    state.landingBonus = 620;
    shot.screen = SCREEN_LANDED;
  } else {
    return null;
  }
  return shot;
}
