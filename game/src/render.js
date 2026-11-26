// The renderer: a hand-built pseudo-3D chase view on one 2D canvas.
// No library, no images: sky, mountains, terrain bands, runway, rings and
// trees are all drawn from the seeded valley, then the Kestrel, its lit
// instruments and the HUD are painted on top.
import { PALETTE, PLANE, RINGS, VIEW, WORLD } from './config.js';
import { clamp, lerp } from './random.js';

const TAU = Math.PI * 2;
const FOCAL = 560; // pixels; ~65 degrees vertical field of view
const BANDS = [];
for (let d = 3; d <= 2100; d *= 1.16) BANDS.push(Math.round(d * 10) / 10);
const SAMPLES = 21;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = VIEW.width;
  const H = VIEW.height;
  // Fixed logical size: every draw call works in 1280x720 coordinates and
  // the CSS stretches the canvas to the window. Without this the backing
  // store is 300x150 and the whole scene renders zoomed and cropped.
  canvas.width = W;
  canvas.height = H;
  const CX = W / 2;
  const CY = H * 0.46;

  // Camera state, recomputed every frame from the plane.
  const cam = { x: 0, y: 0, z: 0, sinH: 0, cosH: 1, pitch: 0, roll: 0 };

  function updateCamera(state) {
    const h = state.heading;
    cam.sinH = Math.sin(h);
    cam.cosH = Math.cos(h);
    cam.x = state.x - cam.sinH * PLANE.cameraBack;
    cam.y = state.y + PLANE.cameraUp;
    cam.z = state.z - cam.cosH * PLANE.cameraBack;
    // Look at a point ahead of the plane: the camera pitches with the plane.
    const lookY = state.y + Math.sin(state.pitch * 0.55) * PLANE.cameraLookAhead;
    const lookDist = PLANE.cameraBack + PLANE.cameraLookAhead;
    cam.pitch = Math.atan2(lookY - cam.y, lookDist);
    cam.roll = state.roll * 0.85;
  }

  // World point -> screen point, or null when behind the camera.
  function project(px, py, pz) {
    const dx = px - cam.x;
    const dy = py - cam.y;
    const dz = pz - cam.z;
    let f = dx * cam.sinH + dz * cam.cosH;
    let r = dx * cam.cosH - dz * cam.sinH;
    let u = dy;
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    const f2 = f * cp + u * sp;
    const u2 = u * cp - f * sp;
    const cr = Math.cos(cam.roll);
    const sr = Math.sin(cam.roll);
    const r2 = r * cr - u2 * sr;
    const u3 = r * sr + u2 * cr;
    if (f2 < 2) return null;
    return { x: CX + (r2 / f2) * FOCAL, y: CY - (u3 / f2) * FOCAL, d: f2 };
  }

  function forwardPoint(dist, right) {
    return {
      x: cam.x + cam.sinH * dist + cam.cosH * right,
      z: cam.z + cam.cosH * dist - cam.sinH * right,
    };
  }

  function drawSky(state, terrain, time) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, PALETTE.skyTop);
    g.addColorStop(0.45, PALETTE.skyMid);
    g.addColorStop(0.62, PALETTE.skyHorizon);
    g.addColorStop(1, '#8a6f52');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Sun: fixed in the west, so it swings across the view as you turn.
    const sunDir = { x: -0.75, y: 0.42, z: 0.25 };
    const sun = project(
      cam.x + sunDir.x * 4000, cam.y + sunDir.y * 4000, cam.z + sunDir.z * 4000,
    );
    if (sun) {
      const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 150);
      glow.addColorStop(0, PALETTE.sunGlow);
      glow.addColorStop(1, 'rgba(255, 214, 130, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sun.x - 150, sun.y - 150, 300, 300);
      ctx.fillStyle = PALETTE.sun;
      ctx.beginPath();
      ctx.arc(sun.x, sun.y, 26, 0, TAU);
      ctx.fill();
    }

    // Horizon height for the ridge layers: project a far point at ground level.
    const horizonPt = project(cam.x + cam.sinH * 3000, 0, cam.z + cam.cosH * 3000);
    const horizonY = horizonPt ? horizonPt.y : CY;
    const colors = [PALETTE.mountainFar, PALETTE.mountainNear, '#3a4f6b'];
    terrain.ridges.forEach((ridge, li) => {
      const amp = 15 + li * 20;
      const shift = ((-state.heading * 0.9 + li * 0.35) % 1 + 1) % 1;
      ctx.fillStyle = colors[li];
      ctx.globalAlpha = 0.9 - li * 0.12;
      ctx.beginPath();
      ctx.moveTo(-10, horizonY + 80);
      for (let i = 0; i <= 48; i++) {
        const sx = ((i / 48 + shift) % 1) * (W + 20) - 10;
        const sy = horizonY - ridge.pts[i % ridge.pts.length] * amp;
        ctx.lineTo(sx, sy);
      }
      ctx.lineTo(W + 10, horizonY + 80);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    });

    // Clouds drift slowly across the sky.
    ctx.fillStyle = 'rgba(255, 250, 240, 0.85)';
    for (const c of terrain.clouds) {
      const drift = time * 2;
      const p = project(c.x + drift, c.y, c.z);
      if (!p || p.d > 2600) continue;
      const s = (c.size / p.d) * FOCAL * 0.5;
      if (s < 4) continue;
      ctx.globalAlpha = Math.min(0.85, 400 / p.d + 0.25);
      for (let k = 0; k < c.puffs; k++) {
        const ox = (k - c.puffs / 2) * s * 0.55;
        ctx.beginPath();
        ctx.ellipse(p.x + ox, p.y + Math.sin(k * 2.3) * s * 0.12, s * 0.55, s * 0.28, 0, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  function bandColor(kind, x, z, terrain, dist) {
    let rgb;
    switch (kind) {
      case 'river': rgb = [79, 143, 196]; break;
      case 'bank': rgb = [201, 176, 120]; break;
      case 'road': rgb = [138, 133, 120]; break;
      case 'runway': rgb = [90, 93, 99]; break;
      case 'forest': rgb = [62, 107, 52]; break;
      default: rgb = terrain.fieldColor(x, z);
    }
    // Aerial perspective: far ground fades toward the warm horizon haze.
    const t = clamp(dist / 1700, 0, 0.55);
    const r = Math.round(rgb[0] + (246 - rgb[0]) * t);
    const g = Math.round(rgb[1] + (201 - rgb[1]) * t);
    const b = Math.round(rgb[2] + (138 - rgb[2]) * t);
    return `rgb(${r},${g},${b})`;
  }

  function drawTerrain(terrain) {
    // Painter's algorithm: far bands first, each band a row of small quads
    // between this band's projected ground line and the previous band's.
    let prev = null;
    for (const dist of BANDS) {
      const spread = dist * 1.3;
      const pts = [];
      for (let i = 0; i <= SAMPLES; i++) {
        const right = -spread + (2 * spread * i) / SAMPLES;
        const wp = forwardPoint(dist, right);
        const y = terrain.heightAt(wp.x, wp.z);
        pts.push({ p: project(wp.x, y, wp.z), x: wp.x, z: wp.z });
      }
      if (prev) {
        for (let i = 0; i < SAMPLES; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const c = prev[i + 1];
          const d = prev[i];
          if (!a.p || !b.p || !c.p || !d.p) continue;
          const mx = (a.x + b.x) / 2;
          const mz = (a.z + b.z) / 2;
          ctx.fillStyle = bandColor(terrain.landKind(mx, mz), mx, mz, terrain, dist);
          ctx.beginPath();
          ctx.moveTo(a.p.x, a.p.y);
          ctx.lineTo(b.p.x, b.p.y);
          ctx.lineTo(c.p.x, c.p.y);
          ctx.lineTo(d.p.x, d.p.y);
          ctx.closePath();
          ctx.fill();
        }
      }
      prev = pts;
    }
    // Distance haze over the far ground.
    const haze = ctx.createLinearGradient(0, 0, 0, H * 0.62);
    haze.addColorStop(0, 'rgba(246, 201, 138, 0.34)');
    haze.addColorStop(1, 'rgba(246, 201, 138, 0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, W, H * 0.62);
  }

  function drawRunway(terrain) {
    const rw = WORLD.runway;
    // Concrete strip as a projected ribbon.
    const left = [];
    const right = [];
    for (let z = rw.z0; z <= rw.z1; z += 20) {
      left.push(project(-rw.halfWidth, terrain.heightAt(-rw.halfWidth, z), z));
      right.push(project(rw.halfWidth, terrain.heightAt(rw.halfWidth, z), z));
    }
    if (left[0] && right[0]) {
      ctx.fillStyle = 'rgba(40, 42, 48, 0.25)';
      ctx.beginPath();
      ctx.moveTo(left[0].x, left[0].y);
      for (const p of left) if (p) ctx.lineTo(p.x, p.y);
      for (let i = right.length - 1; i >= 0; i--) if (right[i]) ctx.lineTo(right[i].x, right[i].y);
      ctx.closePath();
      ctx.fill();
    }
    // Centreline dashes and threshold bars.
    ctx.fillStyle = PALETTE.runwayMark;
    for (let z = rw.z0 + 30; z < rw.z1 - 10; z += 40) {
      const a = project(-1.1, 0.4, z);
      const b = project(1.1, 0.4, z + 16);
      if (!a || !b) continue;
      ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x) + 1.5, Math.abs(b.y - a.y) + 1.5);
    }
    // Approach centreline: a dashed white guide running north from the
    // threshold so the final leg has something to line up on from far away.
    for (let z = rw.z1 + 40; z < 2000; z += 70) {
      const a = project(-1.4, 0.6, z);
      const b = project(1.4, 0.6, z + 26);
      if (!a || !b || a.d > 2200) continue;
      ctx.globalAlpha = clamp(1 - a.d / 2200, 0.25, 0.9);
      ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x) + 1.5, Math.abs(b.y - a.y) + 1.5);
      ctx.globalAlpha = 1;
    }
    // Edge lights, warm amber, glowing at dusk.
    for (let z = rw.z0 + 10; z <= rw.z1; z += 30) {
      for (const side of [-1, 1]) {
        const p = project(side * (rw.halfWidth + 2), 0.8, z);
        if (!p || p.d > 900) continue;
        const r = clamp(260 / p.d, 1, 5);
        ctx.fillStyle = 'rgba(255, 196, 107, 0.95)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TAU);
        ctx.fill();
      }
    }
    // Windsock beside the threshold.
    const sockTop = project(30, 9, 70);
    const sockBase = project(30, 0, 70);
    if (sockTop && sockBase) {
      ctx.strokeStyle = '#e8e8e8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sockBase.x, sockBase.y);
      ctx.lineTo(sockTop.x, sockTop.y);
      ctx.stroke();
      ctx.fillStyle = '#ff7a2e';
      ctx.beginPath();
      ctx.moveTo(sockTop.x, sockTop.y);
      ctx.lineTo(sockTop.x + 16, sockTop.y + 3);
      ctx.lineTo(sockTop.x, sockTop.y + 7);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawRing(ring, isNext, time) {
    const c = project(ring.x, ring.y, ring.z);
    if (!c || c.d < 4 || c.d > 1700) return;
    const rx = project(ring.x + ring.radius, ring.y, ring.z);
    const ry = project(ring.x, ring.y + ring.radius, ring.z);
    if (!rx || !ry) return;
    const radX = Math.abs(rx.x - c.x);
    const radY = Math.abs(ry.y - c.y);
    if (radX < 3 || radY < 3) return;
    const pulse = isNext ? 1 + 0.08 * Math.sin(time * 5) : 1;
    const color = ring.passed ? PALETTE.ringDone : isNext ? PALETTE.ringNext : PALETTE.ring;
    // Support posts down to the ground.
    ctx.strokeStyle = 'rgba(60, 50, 40, 0.85)';
    ctx.lineWidth = Math.max(1, 3 * (60 / c.d));
    for (const side of [-1, 1]) {
      const top = project(ring.x + side * ring.radius * 0.7, ring.y - ring.radius * 0.7, ring.z);
      const gy = terrainHeightAtRing(ring, side);
      const bot = project(ring.x + side * ring.radius * 0.7, gy, ring.z);
      if (top && bot) {
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(bot.x, bot.y);
        ctx.stroke();
      }
    }
    // Glow, then the torus itself.
    ctx.save();
    ctx.globalAlpha = isNext ? 0.5 : 0.3;
    ctx.strokeStyle = color;
    ctx.lineWidth = radX * 0.16 * pulse + 6;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, radX * pulse, radY * pulse, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#2c2417';
    ctx.lineWidth = Math.max(2, radX * 0.1);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, radX * pulse, radY * pulse, 0, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, radX * 0.055);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, radX * pulse, radY * pulse, 0, 0, TAU);
    ctx.stroke();
    if (isNext) {
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.max(12, Math.min(22, radX * 0.22))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('NEXT RING', c.x, c.y - radY * pulse - 12);
    }
  }

  // The posts stand on the terrain under the ring.
  let terrainRef = null;
  function terrainHeightAtRing(ring, side) {
    if (!terrainRef) return 0;
    return terrainRef.heightAt(ring.x + side * ring.radius * 0.7, ring.z);
  }

  function drawTrees(terrain, state) {
    const list = [];
    for (const t of terrain.trees) {
      const f = (t.x - cam.x) * cam.sinH + (t.z - cam.z) * cam.cosH;
      if (f < 6 || f > 1100) continue;
      const r = (t.x - cam.x) * cam.cosH - (t.z - cam.z) * cam.sinH;
      if (Math.abs(r) > f * 1.3 + 40) continue;
      list.push({ t, f });
    }
    list.sort((a, b) => b.f - a.f);
    for (const { t, f } of list.slice(0, 220)) {
      const p = project(t.x, t.y, t.z);
      if (!p) continue;
      const s = (t.size / f) * FOCAL * 0.55;
      if (s < 1.5) continue;
      ctx.fillStyle = '#4a3826';
      ctx.fillRect(p.x - s * 0.06, p.y - s * 0.28, s * 0.12, s * 0.3);
      ctx.fillStyle = t.pine ? '#2f5c2a' : '#4a7a33';
      ctx.beginPath();
      if (t.pine) {
        ctx.moveTo(p.x, p.y - s);
        ctx.lineTo(p.x - s * 0.42, p.y - s * 0.2);
        ctx.lineTo(p.x + s * 0.42, p.y - s * 0.2);
      } else {
        ctx.arc(p.x, p.y - s * 0.55, s * 0.36, 0, TAU);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  return {
    ctx, W, H, CX, CY, updateCamera, project, drawSky, drawTerrain,
    drawRunway, drawRing, drawTrees,
    setTerrainRef(t) { terrainRef = t; },
  };
}

// ---- Part 2: the aircraft, the lit instruments, the HUD and the screens. ----

import { SCORE } from './config.js';
import { SCREEN_CRASHED, SCREEN_FLY, SCREEN_LANDED, SCREEN_PAUSED, SCREEN_TITLE } from './flight.js';

export function createPainter(renderer, terrain) {
  const { ctx, W, H, CX, CY } = renderer;
  renderer.setTerrainRef(terrain);

  function drawShadow(state) {
    const ground = terrain.heightAt(state.x, state.z);
    if (!state.airborne || state.y - ground < 2) return;
    const p = renderer.project(state.x, ground + 0.6, state.z);
    if (!p || p.d > 400) return;
    const size = clamp(900 / p.d, 6, 90) * clamp(1 - (state.y - ground) / 260, 0.25, 1);
    ctx.fillStyle = 'rgba(20, 20, 20, 0.4)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, size * 1.6, size * 0.5, 0, 0, TAU);
    ctx.fill();
  }

  // The Kestrel SR-7 from behind: fuselage, wings, tail, canopy glint,
  // spinning prop disc and blinking nav lights. Banked by the roll.
  function drawPlane(state, time) {
    const px = CX;
    const py = CY + 128;
    const scale = 1.0;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(state.roll * 0.9);
    ctx.scale(scale, scale);
    // Propeller blur disc ahead of the nose (the nose points up-screen).
    const propA = 0.10 + 0.05 * Math.sin(time * 40);
    ctx.fillStyle = `rgba(220, 230, 240, ${propA})`;
    ctx.beginPath();
    ctx.ellipse(0, -118, 58, 10, 0, 0, TAU);
    ctx.fill();
    // Wings: high wing with slight dihedral, orange tips.
    ctx.fillStyle = '#c65a2e';
    ctx.beginPath();
    ctx.moveTo(-14, -58);
    ctx.lineTo(-168, -30);
    ctx.lineTo(-172, -14);
    ctx.lineTo(-14, -34);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(14, -58);
    ctx.lineTo(168, -30);
    ctx.lineTo(172, -14);
    ctx.lineTo(14, -34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8f3a1c';
    ctx.fillRect(-172, -30, 16, 16);
    ctx.fillRect(156, -30, 16, 16);
    // Tailplane and fin.
    ctx.fillStyle = '#b34a26';
    ctx.beginPath();
    ctx.moveTo(-10, 78);
    ctx.lineTo(-72, 92);
    ctx.lineTo(-72, 102);
    ctx.lineTo(-10, 92);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(10, 78);
    ctx.lineTo(72, 92);
    ctx.lineTo(72, 102);
    ctx.lineTo(10, 92);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c65a2e';
    ctx.beginPath();
    ctx.moveTo(0, 62);
    ctx.lineTo(-16, 96);
    ctx.lineTo(16, 96);
    ctx.closePath();
    ctx.fill();
    // Fuselage: cream body with a burnt-orange cheatline.
    const body = ctx.createLinearGradient(-20, 0, 20, 0);
    body.addColorStop(0, '#e8ddc4');
    body.addColorStop(0.5, '#fbf3dd');
    body.addColorStop(1, '#d9cba6');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -128);
    ctx.quadraticCurveTo(20, -90, 22, -20);
    ctx.quadraticCurveTo(22, 60, 12, 96);
    ctx.quadraticCurveTo(0, 106, -12, 96);
    ctx.quadraticCurveTo(-22, 60, -22, -20);
    ctx.quadraticCurveTo(-20, -90, 0, -128);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c65a2e';
    ctx.fillRect(-22, 8, 44, 7);
    // Canopy: blue glass with a sun glint.
    ctx.fillStyle = '#7fb8d8';
    ctx.beginPath();
    ctx.ellipse(0, -72, 13, 26, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-4, -82, 4, 9, 0.3, 0, TAU);
    ctx.fill();
    // Registration on the tail.
    ctx.fillStyle = '#3a2c1c';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SR-7', 0, 52);
    // Nav lights: red left, green right, blinking white tail strobe.
    const blink = Math.sin(time * 6) > 0;
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath(); ctx.arc(-172, -22, 4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#35e07a';
    ctx.beginPath(); ctx.arc(172, -22, 4, 0, TAU); ctx.fill();
    if (blink) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, 100, 3.5, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // ---- Instruments: a lit six-pack on the panel. ----
  function dial(x, y, r, label) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = PALETTE.dialFace;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(125, 255, 176, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, r - 5, 0, TAU); ctx.stroke();
    ctx.fillStyle = PALETTE.dialGlow;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, 0, -r + 15);
    ctx.restore();
  }

  function needle(x, y, r, angle, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = color || '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.lineTo(0, -r + 8);
    ctx.stroke();
    ctx.restore();
  }

  function drawAttitude(x, y, r, state) {
    dial(x, y, r, 'ATTITUDE');
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath(); ctx.arc(0, 0, r - 6, 0, TAU); ctx.clip();
    ctx.rotate(-state.roll);
    const pitchPx = clamp(state.pitch, -0.5, 0.5) * r * 1.6;
    ctx.fillStyle = '#3f7fc4';
    ctx.fillRect(-r, -r + pitchPx - r, r * 2, r);
    ctx.fillStyle = '#8a5a34';
    ctx.fillRect(-r, pitchPx, r * 2, r);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-r, pitchPx); ctx.lineTo(r, pitchPx); ctx.stroke();
    ctx.restore();
    // Fixed aircraft symbol.
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#ffb02e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-r + 10, 0); ctx.lineTo(-8, 0);
    ctx.moveTo(8, 0); ctx.lineTo(r - 10, 0);
    ctx.stroke();
    ctx.fillStyle = '#ffb02e';
    ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawPanel(state, readouts, time) {
    const panelY = H - 118;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, panelY, W, 118);
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(0, panelY, W, 3);
    const cy = panelY + 60;
    // Attitude, altimeter, airspeed, heading, vertical speed.
    drawAttitude(120, cy, 46, state);
    dial(250, cy, 40, 'ALT · FT');
    needle(250, cy, 40, ((readouts.feet % 1000) / 1000) * TAU - Math.PI / 2);
    ctx.fillStyle = PALETTE.dialGlow;
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(readouts.feet).padStart(4, '0'), 250, cy + 26);
    dial(370, cy, 40, 'AIRSPEED · KT');
    needle(370, cy, 40, clamp(readouts.knots / 160, 0, 1) * 1.5 * Math.PI - Math.PI * 0.75);
    ctx.fillStyle = PALETTE.dialGlow;
    ctx.font = 'bold 15px monospace';
    ctx.fillText(String(readouts.knots), 370, cy + 26);
    // Heading tape.
    dial(500, cy, 40, 'HEADING');
    ctx.save();
    ctx.translate(500, cy);
    ctx.fillStyle = PALETTE.dialGlow;
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    const hdg = String(readouts.headingDeg).padStart(3, '0');
    ctx.fillText(hdg + '°', 0, 6);
    ctx.font = '10px sans-serif';
    ctx.fillStyle = 'rgba(125,255,176,0.7)';
    ctx.fillText('N  E  S  W', 0, 26);
    ctx.restore();
    dial(620, cy, 40, 'VERT · FPM');
    const vsAngle = clamp(readouts.vsFpm / 2000, -1, 1) * 1.2 * Math.PI - Math.PI / 2;
    needle(620, cy, 40, vsAngle, readouts.vsFpm < -800 ? PALETTE.warn : '#ffffff');
    // Fuel gauge and throttle lever.
    ctx.fillStyle = PALETTE.dialGlow;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('FUEL', 700, panelY + 22);
    ctx.fillStyle = '#0a0f14';
    ctx.fillRect(700, panelY + 30, 150, 16);
    const fuelW = 150 * clamp(state.fuel / 100, 0, 1);
    ctx.fillStyle = state.fuel < 20 ? PALETTE.warn : PALETTE.dialGlow;
    ctx.fillRect(700, panelY + 30, fuelW, 16);
    ctx.fillStyle = PALETTE.dialGlow;
    ctx.fillText(`THROTTLE ${readouts.throttlePct}%`, 700, panelY + 66);
    ctx.fillStyle = '#0a0f14';
    ctx.fillRect(700, panelY + 74, 150, 10);
    ctx.fillStyle = PALETTE.dialAmber;
    ctx.fillRect(700, panelY + 74, 150 * (readouts.throttlePct / 100), 10);
    // Ring pips.
    ctx.fillStyle = PALETTE.dialGlow;
    ctx.fillText(`RINGS ${state.ringsHit}/${RINGS.count}`, 900, panelY + 22);
    for (let i = 0; i < RINGS.count; i++) {
      ctx.fillStyle = i < state.ringsHit ? PALETTE.ringDone : 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(908 + i * 20, panelY + 38, 7, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.dialGlow;
    ctx.font = 'bold 12px monospace';
    ctx.fillText(`SCORE ${state.score}`, 900, panelY + 66);
    ctx.fillText(`TIME ${Math.floor(state.time / 60)}:${String(Math.floor(state.time % 60)).padStart(2, '0')}`, 900, panelY + 86);
    ctx.fillText(`BEST ${state.best}`, 900, panelY + 106);
    // Mouse-steer hint, just above the panel on the right, clear of the
    // fuel and rings readouts that live inside the panel.
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('ARROWS / WASD fly · mouse steers · SHIFT throttle · P pause · M mute', W - 16, H - 126);
  }

  function drawHUD(state, readouts, nextRing, time) {
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.hudText;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 4;
    ctx.font = 'bold 26px monospace';
    ctx.fillText(`ALT ${String(readouts.feet).padStart(5, '0')} FT`, 18, 40);
    ctx.fillText(`SPD ${String(readouts.knots).padStart(3, '0')} KT`, 18, 74);
    ctx.fillText(`HDG ${String(readouts.headingDeg).padStart(3, '0')}°`, 18, 108);
    ctx.shadowBlur = 0;
    // Flight-path marker at screen centre.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(CX, CY, 12, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(CX - 20, CY); ctx.lineTo(CX - 12, CY);
    ctx.moveTo(CX + 12, CY); ctx.lineTo(CX + 20, CY);
    ctx.moveTo(CX, CY - 20); ctx.lineTo(CX, CY - 12);
    ctx.stroke();
    // Leg + objective banner.
    ctx.textAlign = 'center';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillStyle = 'rgba(20, 26, 34, 0.55)';
    const banner = nextRing
      ? `${state.ringsHit < 4 ? 'LEG 1 · RIDGE RUN' : 'LEG 2 · RIVER CANYON'}  —  FLY THROUGH RING ${state.ringsHit + 1} OF ${RINGS.count}`
      : 'LEG 3 · RETURN & LAND  —  LINE UP WITH RUNWAY 36';
    const bw = ctx.measureText(banner).width + 28;
    ctx.fillRect(CX - bw / 2, 14, bw, 26);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(banner, CX, 32);
    // Distance to next ring.
    if (nextRing) {
      const d = Math.max(0, Math.round(nextRing.z - state.z));
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px monospace';
      ctx.fillText(`NEXT RING ${d} M`, CX, 58);
    }
    // Message banner.
    if (state.message) {
      ctx.font = 'bold 17px sans-serif';
      ctx.fillStyle = 'rgba(20, 26, 34, 0.6)';
      const mw = ctx.measureText(state.message).width + 30;
      ctx.fillRect(CX - mw / 2, 76, mw, 30);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(state.message, CX, 96);
    }
    // Warnings, flashing.
    if (Math.sin(time * 10) > -0.2) {
      ctx.font = 'bold 30px sans-serif';
      if (state.warnPullUp) {
        ctx.fillStyle = PALETTE.warn;
        ctx.fillText('⚠ PULL UP', CX, CY - 130);
      } else if (state.warnStall) {
        ctx.fillStyle = PALETTE.warn;
        ctx.fillText('⚠ STALL', CX, CY - 130);
      } else if (state.warnFuel) {
        ctx.fillStyle = PALETTE.dialAmber;
        ctx.fillText('LOW FUEL', CX, CY - 130);
      }
    }
    ctx.textAlign = 'left';
  }

  function overlay(title, lines, accent, alpha = 0.62) {
    // A top-down gradient, not a flat wash: the title stays legible up top
    // while the runway and the parked plane below it stay bright.
    const wash = ctx.createLinearGradient(0, 0, 0, H);
    wash.addColorStop(0, `rgba(10, 14, 20, ${alpha})`);
    wash.addColorStop(0.55, `rgba(10, 14, 20, ${alpha * 0.6})`);
    wash.addColorStop(1, 'rgba(10, 14, 20, 0.08)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = 'bold 58px sans-serif';
    ctx.fillText(title, CX, 190);
    ctx.fillStyle = '#ffffff';
    ctx.font = '19px sans-serif';
    let y = 250;
    for (const line of lines) {
      ctx.fillText(line, CX, y);
      y += 32;
    }
  }

  function drawTitle(state) {
    overlay('SKYWARD RUN', [
      'A bush-plane sortie down the valley: take off from Runway 36,',
      'thread all 8 rings — ridge run, then river canyon — and bring her',
      'home for a landing. Rings pay 100 points and top up your fuel.',
      '',
      'ARROWS / WASD — pitch & bank      MOUSE — steer toward the pointer',
      'SHIFT / CTRL or WHEEL — throttle      0–9 — set throttle      P — pause',
      '',
      `BEST SCORE  ${state.best}`,
      '',
      'PRESS ENTER TO FLY',
    ], '#ffd76a', 0.5);
  }

  function drawCrashed(state) {
    overlay('DOWN IN THE VALLEY', [
      `Reason: ${state.crashReason}`,
      `Score ${state.score}   ·   Rings ${state.ringsHit}/${RINGS.count}   ·   Best ${state.best}`,
      '',
      'PRESS R TO FLY AGAIN',
    ], '#ff5a4e');
  }

  function drawLanded(state) {
    const fuelBonus = Math.round(state.fuel) * SCORE.fuelPerUnit;
    const timeBonus = Math.max(0, SCORE.timeBonusMax - Math.round(state.time));
    overlay('WHEELS DOWN — SORTIE COMPLETE', [
      `Landing +${SCORE.landing}    Fuel bonus +${fuelBonus}    Time bonus +${timeBonus}`,
      `TOTAL SCORE  ${state.score}   ·   BEST  ${state.best}`,
      '',
      'PRESS R TO FLY AGAIN',
    ], '#58d68d');
  }

  function drawPaused() {
    overlay('PAUSED', ['Press P to keep flying, R to restart the sortie.'], '#ffffff');
  }

  // ---- The one draw call: world, plane, panel, HUD, then the screen. ----
  function draw(state, readouts, terrain, nextRing, time) {
    renderer.updateCamera(state);
    renderer.drawSky(state, terrain, time);
    renderer.drawTerrain(terrain);
    renderer.drawRunway(terrain);
    renderer.drawTrees(terrain, state);
    for (const ring of terrain.rings) {
      renderer.drawRing(ring, ring === nextRing && state.screen === SCREEN_FLY, time);
    }
    drawShadow(state);
    drawPlane(state, time);
    drawPanel(state, readouts, time);
    if (state.screen === SCREEN_FLY || state.screen === SCREEN_PAUSED) {
      drawHUD(state, readouts, nextRing, time);
    }
    if (state.screen === SCREEN_TITLE) drawTitle(state);
    if (state.screen === SCREEN_CRASHED) drawCrashed(state);
    if (state.screen === SCREEN_LANDED) drawLanded(state);
    if (state.screen === SCREEN_PAUSED) drawPaused();
  }

  return { draw };
}
