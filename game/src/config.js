// Skyward Run — every tuning number and colour in one place.
// The playfield is a 1280x720 logical canvas; the renderer scales it to the
// window, so no rule below depends on the screen size.
export const VIEW = { width: 1280, height: 720 };

// World units are metres. The course runs north (+z) from the runway at z=0.
export const WORLD = {
  seed: 20261126,
  runway: { x: 0, z0: 0, z1: 420, halfWidth: 14 },
  courseLength: 7200,
  ceiling: 620,
  maxLateral: 1100,
};

// The aircraft: a single-prop bush plane, "Kestrel SR-7".
export const PLANE = {
  maxSpeed: 92, // m/s at full throttle, level flight
  minFlySpeed: 30, // below this the wing stops flying (stall)
  cruiseSpeed: 55,
  takeoffSpeed: 42,
  accel: 0.55, // 1/s approach rate toward target speed
  pitchRate: 1.5, // rad/s toward target pitch
  rollRate: 2.4, // rad/s toward target roll
  maxPitchUp: 0.42,
  maxPitchDown: -0.38,
  maxBank: 0.95,
  turnRate: 0.5, // rad/s at full bank
  climbFactor: 1.0,
  sinkStall: 9, // m/s sink when stalled
  sinkNormal: 0.6,
  cameraBack: 16, // chase camera metres behind the plane
  cameraUp: 4.5,
  cameraLookAhead: 46,
};

export const FUEL = {
  start: 100,
  burnIdle: 0.22, // per second
  burnFull: 0.7, // per second at full throttle
  ringBonus: 14,
};

export const RINGS = {
  count: 8,
  radius: 26,
  // Legs: 1-4 "Ridge Run" over the valley, 5-8 "River Canyon" low and tight.
  legs: [
    { name: 'LEG 1 · RIDGE RUN', rings: [0, 1, 2, 3] },
    { name: 'LEG 2 · RIVER CANYON', rings: [4, 5, 6, 7] },
    { name: 'LEG 3 · RETURN & LAND', rings: [] },
  ],
};

export const SCORE = {
  ring: 100,
  landing: 500,
  fuelPerUnit: 5,
  timeBonusMax: 600,
};

export const STEP = 1 / 60;

export const BEST_KEY = 'skyward-run-best';

// Late-afternoon palette: one warm style for sky, terrain and instruments.
export const PALETTE = {
  skyTop: '#2f5d8f',
  skyMid: '#7fb0d6',
  skyHorizon: '#f6c98a',
  sun: '#fff3c4',
  sunGlow: 'rgba(255, 214, 130, 0.55)',
  mountainFar: '#6d84a8',
  mountainNear: '#4d6484',
  field: ['#7fae56', '#8fb45e', '#6d9c4a', '#86a854', '#5f8f4e', '#93a94f', '#7fae56', '#a8a05e'],
  forest: '#3e6b34',
  river: '#4f8fc4',
  riverBank: '#c9b078',
  road: '#8a8578',
  runway: '#5a5d63',
  runwayMark: '#f2f2e8',
  ring: '#ffb02e',
  ringNext: '#ffd76a',
  ringDone: '#58d68d',
  panel: '#141a22',
  panelEdge: '#2c3644',
  dialFace: '#10161d',
  dialGlow: '#7dffb0',
  dialAmber: '#ffc46b',
  hudText: '#ffffff',
  warn: '#ff5a4e',
};
