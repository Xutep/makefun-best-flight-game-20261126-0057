// The flight model: an arcade bush-plane simulation in fixed 1/60 s steps.
// Throttle sets target speed, pitch sets climb, bank turns the heading.
// Fuel, rings, terrain and the runway decide whether a sortie ends in a
// landing, a crash, or a long walk home.
import { FUEL, PLANE, RINGS, SCORE, STEP, WORLD } from './config.js';
import { clamp, lerp } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_FLY = 'fly';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_CRASHED = 'crashed';
export const SCREEN_LANDED = 'landed';

export const EVENT_NONE = 0;
export const EVENT_RING = 1;
export const EVENT_CRASH = 2;
export const EVENT_LANDED = 3;
export const EVENT_TOUCHDOWN = 4;

export function createFlight(terrain) {
  const state = freshState();

  function freshState() {
    return {
      screen: SCREEN_TITLE,
      // Position: x east, y altitude (m), z north along the course.
      x: 0, y: 0, z: 60,
      heading: 0, pitch: 0, roll: 0,
      speed: 0, throttle: 0,
      fuel: FUEL.start,
      score: 0, ringsHit: 0, leg: 0,
      time: 0, airborne: false, onGround: true, vspeed: 0,
      crashed: false, crashReason: '',
      landed: false, landingBonus: 0,
      message: '', messageUntil: 0,
      warnPullUp: false, warnStall: false, warnFuel: false,
      best: 0,
      events: [],
    };
  }

  function reset(best) {
    const keep = state.best;
    Object.assign(state, freshState());
    state.best = Math.max(keep, best || 0);
    for (const r of terrain.rings) r.passed = false;
  }

  function start() {
    state.screen = SCREEN_FLY;
    state.message = 'THROTTLE UP — ROTATE AT 80 KT';
    state.messageUntil = state.time + 6;
  }

  function nextRing() {
    return terrain.rings.find((r) => !r.passed) ?? null;
  }

  function legName() {
    if (state.ringsHit >= 8) return 'LEG 3 · RETURN & LAND';
    if (state.ringsHit >= 4) return 'LEG 2 · RIVER CANYON';
    return 'LEG 1 · RIDGE RUN';
  }

  function step(input, dt) {
    if (state.screen !== SCREEN_FLY) return;
    state.time += dt;
    const prevZ = state.z;

    // Throttle: W / Shift / wheel up, S / Ctrl / wheel down.
    state.throttle = clamp(state.throttle + input.throttleDelta * dt * 1.4, 0, 1);
    if (input.throttleSet !== null) state.throttle = input.throttleSet;

    // Pitch and roll targets from keys or mouse; the plane eases toward them.
    // input.pitch: +1 = pull up, -1 = push down. input.roll: +1 = bank right.
    const pitchTarget = input.pitch >= 0
      ? input.pitch * PLANE.maxPitchUp
      : input.pitch * -PLANE.maxPitchDown;
    const rollTarget = clamp(input.roll, -PLANE.maxBank, PLANE.maxBank);
    state.pitch += clamp(pitchTarget - state.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);
    state.roll += clamp(rollTarget - state.roll, -PLANE.rollRate * dt, PLANE.rollRate * dt);

    // Speed chases the throttle setting; climbing bleeds speed, diving gains it.
    const targetSpeed = 26 + state.throttle * (PLANE.maxSpeed - 26);
    let speed = state.speed + (targetSpeed - state.speed) * PLANE.accel * dt;
    speed -= Math.sin(state.pitch) * 14 * dt;
    state.speed = Math.max(0, speed);

    // Bank turns the heading; the turn bites harder with speed.
    // Positive roll is a right bank, and a right bank turns the nose right:
    // heading grows toward +x (east) as the forward vector (sin h, cos h) swings.
    const turnAuthority = clamp(state.speed / PLANE.cruiseSpeed, 0, 1.4);
    state.heading += Math.sin(state.roll) * PLANE.turnRate * turnAuthority * dt;

    const stalled = state.speed < PLANE.minFlySpeed && state.airborne;
    const sink = stalled ? PLANE.sinkStall : PLANE.sinkNormal;
    const climb = state.airborne ? state.speed * Math.sin(state.pitch) - sink : 0;
    state.vspeed = climb;
    const fwdX = Math.sin(state.heading);
    const fwdZ = Math.cos(state.heading);

    state.x += fwdX * state.speed * dt;
    state.z += fwdZ * state.speed * dt;
    if (state.airborne) state.y += climb * dt;

    // Takeoff: rotate once fast enough with the nose up.
    if (!state.airborne && state.speed > PLANE.takeoffSpeed && state.pitch > 0.08) {
      state.airborne = true;
      state.onGround = false;
      state.y = Math.max(state.y, terrain.heightAt(state.x, state.z) + 0.5);
      state.message = 'AIRBORNE — FLY THE RINGS';
      state.messageUntil = state.time + 4;
    }

    // Fuel: throttle burns it, rings top it up.
    state.fuel -= (FUEL.burnIdle + state.throttle * FUEL.burnFull) * dt;
    if (state.fuel <= 0) {
      state.fuel = 0;
      state.throttle = 0;
      if (state.airborne) state.message = 'FUEL EMPTY — GLIDE TO THE RUNWAY';
    }

    // Ceiling and course limits.
    if (state.y > WORLD.ceiling) {
      state.y = WORLD.ceiling;
      state.pitch = Math.min(state.pitch, 0);
    }

    // Ring crossings: crossing the ring's z-plane inside its circle scores.
    const ring = nextRing();
    if (ring && prevZ < ring.z && state.z >= ring.z) {
      const dx = state.x - ring.x;
      const dy = state.y - ring.y;
      if (Math.hypot(dx, dy) < ring.radius) {
        ring.passed = true;
        state.ringsHit += 1;
        state.score += SCORE.ring;
        state.fuel = Math.min(100, state.fuel + FUEL.ringBonus);
        state.events.push(EVENT_RING);
        state.message = state.ringsHit >= RINGS.count
          ? 'ALL RINGS — RETURN TO THE RUNWAY AND LAND'
          : `RING ${state.ringsHit}/${RINGS.count}  +${SCORE.ring}  ·  FUEL +${FUEL.ringBonus}`;
        state.messageUntil = state.time + 4;
        state.leg = state.ringsHit >= 4 ? (state.ringsHit >= 8 ? 2 : 1) : 0;
      }
    }

    // Warnings the HUD and the pilot both read.
    const ground = terrain.heightAt(state.x, state.z);
    state.warnPullUp = state.airborne && state.y - ground < 35 && climb < 2;
    state.warnStall = stalled;
    state.warnFuel = state.fuel < 20;

    // Terrain contact.
    if (state.y <= ground + 0.4) {
      // The whole flattened airfield is rollable grass, not just the strip:
      // drifting off the centreline while rolling is a bumpy taxi, not a crash.
      const onField =
        Math.abs(state.x) < 80 && state.z > -60 && state.z < 500;
      const onRunway =
        onField &&
        Math.abs(state.x) < WORLD.runway.halfWidth + 3 &&
        state.z > WORLD.runway.z0 - 20 && state.z < WORLD.runway.z1 + 60;
      // Heading is accumulated without wrapping (two right turns add up to
      // ~2*PI), so a gentle touchdown must be judged on the WRAPPED
      // heading — the nose's actual direction — not the raw total.
      const headingWrapped = Math.atan2(Math.sin(state.heading), Math.cos(state.heading));
      const gentle = Math.abs(climb) < 7 && state.speed < 75 && Math.abs(headingWrapped) < 0.35;
      if (onField && gentle) {
        // Touchdown: roll out on the runway (or the grass beside it).
        const wasAirborne = state.airborne;
        state.y = ground;
        state.airborne = false;
        state.onGround = true;
        // Brakes and a levelled nose belong to the rollout, never to the
        // takeoff roll: a plane accelerating for takeoff must be free to
        // rotate, or it would never leave the ground at all.
        const rollingOut = wasAirborne || state.speed < 20;
        if (rollingOut) {
          state.pitch = 0;
          state.roll *= 0.9;
          state.speed = Math.max(0, state.speed - 26 * dt);
        }
        if (onRunway && state.ringsHit >= RINGS.count && state.speed < 9 && !state.landed) {
          state.landed = true;
          state.landingBonus = SCORE.landing
            + Math.round(state.fuel) * SCORE.fuelPerUnit
            + Math.max(0, SCORE.timeBonusMax - Math.round(state.time));
          state.score += state.landingBonus;
          state.events.push(EVENT_LANDED);
          state.screen = SCREEN_LANDED;
          state.best = Math.max(state.best, state.score);
        } else if (wasAirborne && state.ringsHit < RINGS.count) {
          state.events.push(EVENT_TOUCHDOWN);
        }
      } else if (state.airborne || state.speed > 12) {
        crash(onRunway ? 'RAN OFF THE RUNWAY' : 'TERRAIN IMPACT');
      } else {
        state.y = ground;
        state.airborne = false;
        state.onGround = true;
      }
    }

    // Off the map entirely: the valley ends, the sortie is over.
    if (Math.abs(state.x) > WORLD.maxLateral + 400 || state.z > 8600 || state.z < -300) {
      crash('LOST — FLEW OUT OF THE VALLEY');
    }

    if (state.message && state.time > state.messageUntil) state.message = '';
  }

  function crash(reason) {
    state.crashed = true;
    state.crashReason = reason;
    state.screen = SCREEN_CRASHED;
    state.events.push(EVENT_CRASH);
    state.best = Math.max(state.best, state.score);
  }

  function drainEvents() {
    const out = state.events;
    state.events = [];
    return out;
  }

  // Readouts the HUD and instruments share (knots, feet, degrees).
  function readouts() {
    return {
      knots: Math.round(state.speed * 1.944),
      feet: Math.round(state.y * 3.281),
      headingDeg: ((Math.round((state.heading * 180) / Math.PI) % 360) + 360) % 360,
      vsFpm: Math.round(state.vspeed * 196.85),
      throttlePct: Math.round(state.throttle * 100),
    };
  }

  return { state, reset, start, step, nextRing, legName, drainEvents, readouts };
}
