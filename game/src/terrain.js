// The valley: terrain height, the river, the road, the runway flattening,
// the ring course and the scattered trees and clouds. Everything derives
// from the seed, so the same seed always builds the same valley.
import { PALETTE, RINGS, WORLD } from './config.js';
import { createRandom, hash2, smooth } from './random.js';

const TAU = Math.PI * 2;

function ridgeNoise(x, z, seed) {
  // A few layered sine ridges: rolling hills that rise toward the valley sides.
  const s1 = Math.sin(x * 0.0042 + z * 0.0016 + seed * 0.013);
  const s2 = Math.sin(x * 0.0013 - z * 0.0029 + seed * 0.007);
  const s3 = Math.sin((x + z) * 0.0009 + seed * 0.021);
  const side = Math.abs(x) / 900; // valley walls rise to the east and west
  return 26 * s1 + 34 * s2 + 22 * s3 + 150 * side * side + 18 * side;
}

// The river meanders down the valley floor.
export function riverX(z) {
  return 210 * Math.sin(z * 0.00042 + 1.2) + 90 * Math.sin(z * 0.0011 + 0.4);
}

export function roadX(z) {
  return -260 + 120 * Math.sin(z * 0.00035 + 2.0);
}

export function createTerrain(seed) {
  const rng = createRandom(seed);

  function heightAt(x, z) {
    let h = ridgeNoise(x, z, seed);
    // Carve the river channel.
    const dRiver = Math.abs(x - riverX(z));
    h -= 26 * (1 - smooth(dRiver / 70));
    // Flatten the airfield around the runway so takeoffs and landings are fair.
    const inField =
      Math.abs(x) < 90 && z > -120 && z < 560
        ? smooth((90 - Math.abs(x)) / 40) * smooth((z + 120) / 120) * smooth((560 - z) / 120)
        : 0;
    h = h * (1 - inField);
    // A flat approach corridor north of the runway, so the final leg is a
    // fair descent down the valley floor instead of a slalom over ridges.
    const inCorridor =
      Math.abs(x) < 90 && z > 380 && z < 2400
        ? smooth((90 - Math.abs(x)) / 40) * smooth((z - 380) / 120) * smooth((2400 - z) / 300)
        : 0;
    if (inCorridor > 0) {
      const ceiling = 10 + Math.max(0, z - 420) * 0.025;
      h = h * (1 - inCorridor) + Math.min(h, ceiling) * inCorridor;
    }
    // Keep the far north (the return leg) flyable, not a wall: the turnaround
    // zone past the last ring flattens out so a pilot can swing around low.
    if (z > 6600) h *= 1 - 0.7 * smooth((z - 6600) / 600);
    return Math.max(0, h);
  }

  function landKind(x, z) {
    if (Math.abs(x) < WORLD.runway.halfWidth && z > 0 && z < WORLD.runway.z1) return 'runway';
    if (Math.abs(x - riverX(z)) < 16) return 'river';
    if (Math.abs(x - riverX(z)) < 24) return 'bank';
    if (Math.abs(x - roadX(z)) < 5) return 'road';
    const cell = hash2(Math.floor(x / 110), Math.floor(z / 110), seed);
    if (cell < 0.16) return 'forest';
    return 'field';
  }

  function fieldColor(x, z) {
    const ix = Math.floor(x / 60);
    const iz = Math.floor(z / 60);
    const pick = hash2(ix, iz, seed);
    const shade = 0.94 + 0.12 * hash2(ix + 31, iz + 17, seed);
    const base = PALETTE.field[Math.floor(pick * PALETTE.field.length) % PALETTE.field.length];
    return shadeRgb(base, shade);
  }

  // The ring course: a winding line of gates down the valley and back.
  const rings = [];
  for (let i = 0; i < RINGS.count; i++) {
    const z = 750 + i * 780;
    const t = i / (RINGS.count - 1);
    const x = i < 4
      ? -160 + 320 * Math.sin(i * 0.9 + 0.6)
      : riverX(z) + 60 * Math.sin(i * 1.7);
    const y = i < 4
      ? 165 + 30 * Math.sin(i * 1.3)
      : Math.max(55, heightAt(x, z) + 55 + 20 * Math.sin(i * 2.1));
    rings.push({ x, y, z, radius: RINGS.radius, passed: false, index: i });
  }

  // Trees: pines on the hillsides, kept off the runway, road and river.
  const trees = [];
  for (let i = 0; i < 900; i++) {
    const x = (rng() * 2 - 1) * 1000;
    const z = rng() * 7600 - 100;
    const kind = landKind(x, z);
    if (kind === 'runway' || kind === 'river' || kind === 'road' || kind === 'bank') continue;
    if (kind === 'forest' || rng() < 0.25) {
      trees.push({ x, z, y: heightAt(x, z), size: 7 + rng() * 9, pine: rng() < 0.7 });
    }
  }
  trees.sort((a, b) => a.z - b.z);

  // Clouds: soft billboards high above the valley.
  const clouds = [];
  for (let i = 0; i < 26; i++) {
    clouds.push({
      x: (rng() * 2 - 1) * 1600,
      y: 420 + rng() * 160,
      z: rng() * 8000,
      size: 120 + rng() * 220,
      puffs: 3 + Math.floor(rng() * 3),
    });
  }

  // Distant ridge silhouettes for the horizon (parallax layers).
  const ridges = [];
  for (let layer = 0; layer < 3; layer++) {
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      pts.push(0.5 + 0.5 * Math.sin(i * 0.28 + layer * 2.1 + seed * 0.004) * (0.5 + layer * 0.2)
        + 0.22 * Math.sin(i * 0.85 + layer));
    }
    ridges.push({ layer, pts });
  }

  return { heightAt, landKind, fieldColor, rings, trees, clouds, ridges };
}

function shadeRgb(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  return [
    Math.min(255, Math.round(((n >> 16) & 255) * f)),
    Math.min(255, Math.round(((n >> 8) & 255) * f)),
    Math.min(255, Math.round((n & 255) * f)),
  ];
}
