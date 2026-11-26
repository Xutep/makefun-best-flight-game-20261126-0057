// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens:
// title, fly, paused, crashed and landed.
//
// ?seed=N fixes the valley. ?shot=start|play|ring|land|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createTerrain } from './terrain.js';
import { createFlight, EVENT_CRASH, EVENT_LANDED, EVENT_RING, EVENT_TOUCHDOWN, SCREEN_CRASHED, SCREEN_FLY, SCREEN_LANDED, SCREEN_PAUSED, SCREEN_TITLE } from './flight.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, createPainter } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261126;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const terrain = createTerrain(seed);
const flight = createFlight(terrain);
const renderer = createRenderer(canvas);
const painter = createPainter(renderer, terrain);
const input = createInput(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

flight.state.best = readBest();

// Test hook: lets a headless playtest read the live flight state and steer.
// It reads nothing from outside the game and changes nothing about it.
window.__skyward = { flight, terrain, input };

function runShot(name) {
  const staged = stageShot(name, flight, terrain, renderer);
  if (!staged) return;
  let painted = 0;
  function paint() {
    painter.draw(flight.state, flight.readouts(), terrain, flight.nextRing(), 1.6);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

if (shot) {
  runShot(shot);
} else {
  let last = performance.now();
  let acc = 0;
  let time = 0;

  function frame(now) {
    const dt = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    time += dt;
    const acts = input.actions();
    const state = flight.state;

    if (acts.mute) audio.toggleMute();
    audio.resume();

    if (state.screen === SCREEN_TITLE && acts.confirm) {
      flight.start();
      audio.resume();
    } else if (state.screen === SCREEN_FLY && acts.pause) {
      state.screen = SCREEN_PAUSED;
    } else if (state.screen === SCREEN_PAUSED && acts.pause) {
      state.screen = SCREEN_FLY;
    } else if ((state.screen === SCREEN_CRASHED || state.screen === SCREEN_LANDED) && acts.restart) {
      flight.reset(readBest());
      flight.start();
    } else if (state.screen === SCREEN_PAUSED && acts.restart) {
      flight.reset(readBest());
      flight.start();
    }

    if (state.screen === SCREEN_FLY) {
      acc += dt;
      while (acc >= STEP) {
        flight.step(input.read(), STEP);
        acc -= STEP;
      }
      for (const ev of flight.drainEvents()) {
        if (ev === EVENT_RING) audio.ring();
        if (ev === EVENT_CRASH) audio.crash();
        if (ev === EVENT_TOUCHDOWN || ev === EVENT_LANDED) audio.touchdown();
      }
      if (state.screen === SCREEN_CRASHED || state.screen === SCREEN_LANDED) {
        saveBest(state.best);
      }
    }

    audio.update(state);
    painter.draw(state, flight.readouts(), terrain, flight.nextRing(), time);
    status.textContent = `Skyward Run: ${state.screen}, score ${state.score}, rings ${state.ringsHit} of 8, altitude ${flight.readouts().feet} feet.`;
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
