'use strict';

// ================= Canvas setup =================
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 800;
const H = 600;
canvas.width = W;
canvas.height = H;

const TAU = Math.PI * 2;
const GREEN = '#39ff14';
const BRIGHT = '#b6ffc8';

// ================= Audio =================
let audioCtx = null;
let engineOsc = null;
let engineGain = null;

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return true;
}

function tone(freq, dur, type, vol, slideTo, delay) {
  if (!audioCtx) return;
  const t = audioCtx.currentTime + (delay || 0);
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function shootSound() { tone(850, 0.08, 'square', 0.045, 250); }
function ufoShootSound() { tone(500, 0.1, 'square', 0.04, 180); }
function ufoSpawnSound() { tone(300, 0.5, 'sine', 0.035, 600); }
function hyperOutSound() { tone(1200, 0.16, 'sine', 0.05, 150); }
function hyperInSound() { tone(150, 0.16, 'sine', 0.05, 1200); }
function waveFanfare() {
  tone(523, 0.12, 'square', 0.05, null, 0);
  tone(659, 0.12, 'square', 0.05, null, 0.12);
  tone(784, 0.12, 'square', 0.05, null, 0.24);
  tone(1047, 0.25, 'square', 0.05, null, 0.36);
}
function explosionSound() { tone(220, 0.4, 'sawtooth', 0.09, 35); }
function extraLifeSound() { tone(660, 0.12, 'square', 0.05, 1320); }

function engineStart() {
  if (engineOsc || !ensureAudio()) return;
  engineOsc = audioCtx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 80;
  engineGain = audioCtx.createGain();
  engineGain.gain.value = 0.025;
  engineOsc.connect(engineGain);
  engineGain.connect(audioCtx.destination);
  engineOsc.start();
}

function engineStop() {
  if (!engineOsc) return;
  engineOsc.stop();
  engineOsc.disconnect();
  engineOsc = null;
  engineGain = null;
}

// ================= Game state =================
const STATE = { MENU: 'menu', PLAYING: 'playing', GAMEOVER: 'gameover' };
let state = STATE.MENU;
let paused = false;
let score = 0;
let hiScore = 0;
let lives = 3;
let nextExtraLife = 10000;

const ship = {
  pos: { x: W / 2, y: H / 2 },
  vel: { x: 0, y: 0 },
  angle: -Math.PI / 2,
  alive: false,
  thrusting: false,
  invuln: 0,
};

let bullets = [];
let asteroids = [];
let particles = [];
let ufos = [];
let enemyBullets = [];
let ufoTimer = 8;
const stars = [];

for (let i = 0; i < 90; i++) {
  stars.push({
    x: Math.random() * W,
    y: Math.random() * H,
    vx: (Math.random() - 0.5) * 12,
    vy: (Math.random() - 0.5) * 6,
    a: 0.25 + Math.random() * 0.75,
  });
}

let fireCooldown = 0;
let wave = 1;
let waveClearTimer = 0;
let waveBonus = 0;
let hyperspaceCooldown = 0;
let hyperTimer = 0;
const HYPER_COOLDOWN = 2;
let last = performance.now();

// ================= Entities =================
function makeAsteroid(r, size, speed) {
  const sp = speed || 40;
  const verts = [];
  const n = 9 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const rad = r * (0.7 + Math.random() * 0.65);
    verts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
  }
  return {
    pos: {
      x: r + Math.random() * Math.max(10, W - r * 2),
      y: r + Math.random() * Math.max(10, H - r * 2),
    },
    vel: { x: (Math.random() - 0.5) * sp, y: (Math.random() - 0.5) * sp },
    r,
    verts,
    size,
  };
}

function spawnUfo() {
  const small = Math.random() < 0.3 + Math.min(0.3, score / 20000);
  const fromLeft = Math.random() < 0.5;
  const r = small ? 10 : 18;
  ufos.push({
    pos: { x: fromLeft ? -r - 4 : W + r + 4, y: 60 + Math.random() * (H - 120) },
    vel: { x: (fromLeft ? 1 : -1) * (small ? 110 : 75), y: 0 },
    r,
    small,
    fireTimer: 1 + Math.random(),
    zigTimer: 0,
  });
  ufoSpawnSound();
}

function explodeAt(x, y, r) {
  const count = 8 + Math.floor(r / 3);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * TAU;
    const sp = 40 + Math.random() * 120;
    particles.push({
      pos: { x, y },
      vel: { x: Math.cos(a) * sp, y: Math.sin(a) * sp },
      life: 0.4 + Math.random() * 0.5,
      max: 0.9,
      size: 1 + Math.random() * 2,
      color: Math.random() < 0.5 ? GREEN : BRIGHT,
    });
  }
}

// ================= Game flow =================
function startWave(n) {
  const count = Math.min(11, 3 + n);
  const speed = Math.min(95, 40 + n * 6);
  asteroids = [];
  for (let i = 0; i < count; i++) {
    asteroids.push(makeAsteroid(26 + Math.random() * 8, 2, speed));
  }
  enemyBullets = [];
  ufoTimer = Math.max(4, 10 - n);
  ship.invuln = Math.max(ship.invuln, 1.5);
}

function startGame() {
  ensureAudio();
  state = STATE.PLAYING;
  paused = false;
  score = 0;
  lives = 3;
  nextExtraLife = 10000;
  bullets = [];
  particles = [];
  ufos = [];
  enemyBullets = [];
  ufoTimer = 8;
  ship.pos = { x: W / 2, y: H / 2 };
  ship.vel = { x: 0, y: 0 };
  ship.angle = -Math.PI / 2;
  ship.alive = true;
  ship.thrusting = false;
  ship.invuln = 2;
  fireCooldown = 0;
  hyperspaceCooldown = 0;
  hyperTimer = 0;
  wave = 1;
  waveClearTimer = 0;
  waveBonus = 0;
  startWave(1);
}

function hitShip() {
  lives--;
  engineStop();
  ship.alive = false;
  explodeAt(ship.pos.x, ship.pos.y, 14);
  explosionSound();
  if (lives <= 0) {
    state = STATE.GAMEOVER;
    if (score > hiScore) {
      hiScore = score;
      try { localStorage.setItem('asteroids-hiscore', String(hiScore)); } catch (e) {}
    }
  } else {
    ship.pos = { x: W / 2, y: H / 2 };
    ship.vel = { x: 0, y: 0 };
    ship.angle = -Math.PI / 2;
    ship.invuln = 2;
  }
}

function addScore(pts) {
  score += pts;
  if (score >= nextExtraLife) {
    lives++;
    nextExtraLife += 10000;
    extraLifeSound();
  }
  if (score > hiScore) {
    hiScore = score;
    try { localStorage.setItem('asteroids-hiscore', String(hiScore)); } catch (e) {}
  }
}

// ================= Input =================
const keys = {};
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'Enter' && (state === STATE.MENU || state === STATE.GAMEOVER)) startGame();
  if ((e.code === 'KeyP' || e.code === 'Escape') && state === STATE.PLAYING) {
    paused = !paused;
    if (paused) { engineStop(); ship.thrusting = false; }
  }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
  if (state === STATE.PLAYING) { paused = true; engineStop(); ship.thrusting = false; }
});

// ================= Update =================
function update(dt) {
  // starfield drifts in every state
  for (const s of stars) {
    s.x -= s.vx * dt;
    s.y -= s.vy * dt;
    if (s.x < 0) s.x = W; if (s.x > W) s.x = 0;
    if (s.y < 0) s.y = H; if (s.y > H) s.y = 0;
  }

  if (state !== STATE.PLAYING || paused) return;

  // wave progression: destroy every asteroid for a clear bonus, then next wave
  if (waveClearTimer > 0) {
    waveClearTimer -= dt;
    if (waveClearTimer <= 0) {
      wave++;
      startWave(wave);
    }
  } else if (asteroids.length === 0) {
    waveBonus = 500 * wave;
    addScore(waveBonus);
    waveClearTimer = 2.5;
    waveFanfare();
  }

  // hyperspace (emergency teleport): vanish, then reappear at a random spot
  hyperspaceCooldown -= dt;
  if (hyperTimer > 0) {
    hyperTimer -= dt;
    if (hyperTimer <= 0) {
      ship.pos.x = 40 + Math.random() * (W - 80);
      ship.pos.y = 40 + Math.random() * (H - 80);
      ship.vel.x = 0;
      ship.vel.y = 0;
      ship.invuln = Math.max(ship.invuln, 0.5); // brief grace, still risky
      explodeAt(ship.pos.x, ship.pos.y, 8);
      hyperInSound();
    }
  } else if (ship.alive && hyperspaceCooldown <= 0 &&
             (keys['ArrowDown'] || keys['ShiftLeft'] || keys['ShiftRight'])) {
    hyperspaceCooldown = HYPER_COOLDOWN;
    hyperTimer = 0.25;
    ship.thrusting = false;
    engineStop();
    explodeAt(ship.pos.x, ship.pos.y, 8);
    hyperOutSound();
  }

  // ship controls & physics
  if (ship.alive && hyperTimer <= 0) {
    if (keys['ArrowLeft'] || keys['KeyA']) ship.angle -= 2.8 * dt;
    if (keys['ArrowRight'] || keys['KeyD']) ship.angle += 2.8 * dt;

    if (keys['ArrowUp'] || keys['KeyW']) {
      ship.thrusting = true;
      engineStart();
      ship.vel.x += Math.cos(ship.angle) * 380 * dt;
      ship.vel.y += Math.sin(ship.angle) * 380 * dt;
    } else {
      ship.thrusting = false;
    }

    ship.pos.x += ship.vel.x * dt;
    ship.pos.y += ship.vel.y * dt;

    const spd = Math.hypot(ship.vel.x, ship.vel.y);
    if (spd > 340) {
      ship.vel.x = (ship.vel.x / spd) * 340;
      ship.vel.y = (ship.vel.y / spd) * 340;
    }

    ship.pos.x = (ship.pos.x + W) % W;
    ship.pos.y = (ship.pos.y + H) % H;

    if (ship.invuln > 0) ship.invuln -= dt;
  }

  // firing
  fireCooldown -= dt;
  if (keys['Space'] && fireCooldown <= 0 && ship.alive && hyperTimer <= 0) {
    fireCooldown = 0.18;
    bullets.push({
      pos: { x: ship.pos.x + Math.cos(ship.angle) * 14, y: ship.pos.y + Math.sin(ship.angle) * 14 },
      vel: { x: Math.cos(ship.angle) * 560, y: Math.sin(ship.angle) * 560 },
      life: 0.7,
    });
    shootSound();
  }

  // bullets
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.pos.x += b.vel.x * dt;
    b.pos.y += b.vel.y * dt;
    b.life -= dt;
    if (b.life <= 0 || b.pos.x < -20 || b.pos.x > W + 20 || b.pos.y < -20 || b.pos.y > H + 20) {
      bullets.splice(i, 1);
      continue;
    }
    let consumed = false;
    for (let j = asteroids.length - 1; j >= 0; j--) {
      const a = asteroids[j];
      const dx = b.pos.x - a.pos.x;
      const dy = b.pos.y - a.pos.y;
      const rr = 2 + a.r;
      if (dx * dx + dy * dy < rr * rr) {
        consumed = true;
        asteroids.splice(j, 1);
        explodeAt(a.pos.x, a.pos.y, a.r);
        explosionSound();
        addScore([0, 25, 50, 100][a.size + 1]);
        if (a.size > 0) {
          const base = Math.atan2(a.vel.y, a.vel.x);
          const sp = Math.max(40, Math.hypot(a.vel.x, a.vel.y) * 1.45);
          for (const da of [-0.7, 0.7]) {
            const child = makeAsteroid(a.r * (a.size === 2 ? 0.55 : 0.5), a.size - 1);
            child.vel.x = Math.cos(base + da) * sp;
            child.vel.y = Math.sin(base + da) * sp;
            child.pos.x = a.pos.x + Math.cos(base + da) * a.r * 0.8;
            child.pos.y = a.pos.y + Math.sin(base + da) * a.r * 0.8;
            asteroids.push(child);
          }
        }
        break;
      }
    }
    if (consumed) { bullets.splice(i, 1); continue; }
    for (let j = ufos.length - 1; j >= 0; j--) {
      const u = ufos[j];
      const dx = b.pos.x - u.pos.x;
      const dy = b.pos.y - u.pos.y;
      const rr = 2 + u.r;
      if (dx * dx + dy * dy < rr * rr) {
        consumed = true;
        ufos.splice(j, 1);
        explodeAt(u.pos.x, u.pos.y, u.r * 1.4);
        explosionSound();
        addScore(u.small ? 1000 : 200);
        break;
      }
    }
    if (consumed) bullets.splice(i, 1);
  }

  // asteroids drift & wrap
  for (const a of asteroids) {
    a.pos.x = (a.pos.x + a.vel.x * dt + W) % W;
    a.pos.y = (a.pos.y + a.vel.y * dt + H) % H;
  }

  // UFOs: one at a time, enters from a side, zigzags, shoots at the player
  if (ufos.length === 0 && waveClearTimer <= 0) {
    ufoTimer -= dt;
    if (ufoTimer <= 0) {
      ufoTimer = Math.max(7, 20 - score * 0.0012) + Math.random() * 8;
      spawnUfo();
    }
  }
  for (let i = ufos.length - 1; i >= 0; i--) {
    const u = ufos[i];
    u.pos.x += u.vel.x * dt;
    u.pos.y += u.vel.y * dt;
    u.zigTimer -= dt;
    if (u.zigTimer <= 0) {
      u.zigTimer = 1 + Math.random() * 1.5;
      u.vel.y = (Math.random() - 0.5) * 90;
    }
    if (u.pos.y < 40) { u.pos.y = 40; u.vel.y = Math.abs(u.vel.y); }
    if (u.pos.y > H - 40) { u.pos.y = H - 40; u.vel.y = -Math.abs(u.vel.y); }
    if ((u.vel.x > 0 && u.pos.x > W + u.r + 12) || (u.vel.x < 0 && u.pos.x < -u.r - 12)) {
      ufos.splice(i, 1);
      continue;
    }
    u.fireTimer -= dt;
    if (u.fireTimer <= 0 && ship.alive) {
      u.fireTimer = (u.small ? 1.1 : 1.6) + Math.random() * 0.9;
      let a = Math.atan2(ship.pos.y - u.pos.y, ship.pos.x - u.pos.x);
      if (!u.small) a += (Math.random() - 0.5) * 0.9; // large UFOs are inaccurate
      enemyBullets.push({
        pos: { x: u.pos.x, y: u.pos.y },
        vel: { x: Math.cos(a) * 300, y: Math.sin(a) * 300 },
        life: 2.4,
      });
      ufoShootSound();
    }
  }

  // enemy bullets
  for (let i = enemyBullets.length - 1; i >= 0; i--) {
    const b = enemyBullets[i];
    b.pos.x += b.vel.x * dt;
    b.pos.y += b.vel.y * dt;
    b.life -= dt;
    if (b.life <= 0 || b.pos.x < -20 || b.pos.x > W + 20 || b.pos.y < -20 || b.pos.y > H + 20) {
      enemyBullets.splice(i, 1);
      continue;
    }
    if (ship.alive && ship.invuln <= 0 && hyperTimer <= 0) {
      const dx = ship.pos.x - b.pos.x;
      const dy = ship.pos.y - b.pos.y;
      if (dx * dx + dy * dy < 14 * 14) {
        enemyBullets.splice(i, 1);
        hitShip();
      }
    }
  }

  // ship vs asteroid
  if (ship.alive && ship.invuln <= 0 && hyperTimer <= 0) {
    for (const a of asteroids) {
      const dx = ship.pos.x - a.pos.x;
      const dy = ship.pos.y - a.pos.y;
      const rr = 12 + a.r;
      if (dx * dx + dy * dy < rr * rr) {
        hitShip();
        break;
      }
    }
  }

  // ship vs ufo (ramming kills both)
  if (ship.alive && ship.invuln <= 0 && hyperTimer <= 0) {
    for (let j = ufos.length - 1; j >= 0; j--) {
      const u = ufos[j];
      const dx = ship.pos.x - u.pos.x;
      const dy = ship.pos.y - u.pos.y;
      const rr = 12 + u.r;
      if (dx * dx + dy * dy < rr * rr) {
        ufos.splice(j, 1);
        explodeAt(u.pos.x, u.pos.y, u.r * 1.4);
        explosionSound();
        hitShip();
        break;
      }
    }
  }

  // particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.pos.x += p.vel.x * dt;
    p.pos.y += p.vel.y * dt;
    p.vel.x *= 0.98;
    p.vel.y *= 0.98;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

// ================= Render =================
function drawShip(x, y, angle, scale, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(-7, 8);
  ctx.lineTo(-7, -8);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function render() {
  ctx.fillStyle = '#020502';
  ctx.fillRect(0, 0, W, H);

  // starfield
  for (const s of stars) {
    ctx.globalAlpha = s.a;
    ctx.fillStyle = BRIGHT;
    ctx.fillRect(s.x, s.y, 2, 2);
  }
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.shadowBlur = 14;
  ctx.shadowColor = GREEN;
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';

  if (state === STATE.PLAYING) {
    // asteroids
    for (const a of asteroids) {
      ctx.beginPath();
      ctx.moveTo(a.pos.x + a.verts[0].x, a.pos.y + a.verts[0].y);
      for (let i = 1; i < a.verts.length; i++) {
        ctx.lineTo(a.pos.x + a.verts[i].x, a.pos.y + a.verts[i].y);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // ship (hidden while in hyperspace, blinks while invulnerable)
    if (ship.alive && hyperTimer <= 0) {
      const blink = ship.invuln > 0 && Math.floor(performance.now() / 150) % 2 === 0;
      ctx.save();
      ctx.translate(ship.pos.x, ship.pos.y);
      ctx.rotate(ship.angle);
      ctx.globalAlpha = blink ? 0.3 : 1;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-7, 8);
      ctx.lineTo(-7, -8);
      ctx.closePath();
      ctx.stroke();
      if (ship.thrusting) {
        const flame = 6 + Math.abs(Math.sin(performance.now() / 50)) * 6;
        ctx.beginPath();
        ctx.moveTo(-7 - flame, 0);
        ctx.lineTo(-7 - flame * 0.45, 2.5);
        ctx.lineTo(-7 - flame * 0.45, -2.5);
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    }

    // UFOs (classic saucer: dome + brim + hull)
    for (const u of ufos) {
      ctx.save();
      ctx.translate(u.pos.x, u.pos.y);
      ctx.scale(u.small ? 0.6 : 1, u.small ? 0.6 : 1);
      ctx.beginPath();
      ctx.arc(0, -3, 7, Math.PI, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-16, -3);
      ctx.lineTo(16, -3);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-16, -3);
      ctx.lineTo(-9, 5);
      ctx.lineTo(9, 5);
      ctx.lineTo(16, -3);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-7, -3);
      ctx.lineTo(-7, 5);
      ctx.moveTo(7, -3);
      ctx.lineTo(7, 5);
      ctx.stroke();
      ctx.restore();
    }

    // enemy bullets (red)
    ctx.strokeStyle = '#ff6b6b';
    ctx.shadowColor = '#ff2020';
    for (const b of enemyBullets) {
      ctx.beginPath();
      ctx.arc(b.pos.x, b.pos.y, 2.5, 0, TAU);
      ctx.stroke();
    }
    ctx.shadowColor = GREEN;

    // bullets
    ctx.strokeStyle = BRIGHT;
    for (const b of bullets) {
      ctx.beginPath();
      ctx.arc(b.pos.x, b.pos.y, 2, 0, TAU);
      ctx.stroke();
    }

    // particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.pos.x, p.pos.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // HUD
    ctx.save();
    ctx.shadowBlur = 8;
    ctx.shadowColor = GREEN;
    ctx.fillStyle = GREEN;
    ctx.font = 'bold 20px "Courier New", monospace';
    ctx.fillText(String(score).padStart(6, '0'), 16, 30);
    ctx.font = 'bold 14px "Courier New", monospace';
    ctx.fillText('HI ' + String(hiScore).padStart(6, '0'), 16, 50);
    ctx.textAlign = 'center';
    ctx.fillText('WAVE ' + wave, W / 2, 30);
    ctx.textAlign = 'left';
    for (let i = 0; i < lives; i++) {
      drawShip(W - 30 - i * 28, 28, -Math.PI / 2, 0.8, 1);
    }

    // hyperspace charge meter
    const ready = Math.max(0, Math.min(1, 1 - hyperspaceCooldown / HYPER_COOLDOWN));
    ctx.font = '11px "Courier New", monospace';
    ctx.fillText(ready >= 1 ? 'HYPERSPACE READY  [DOWN]' : 'HYPERSPACE CHARGING', 16, H - 34);
    ctx.lineWidth = 1;
    ctx.strokeRect(16.5, H - 26.5, 103, 11);
    ctx.globalAlpha = ready >= 1 ? 1 : 0.45;
    ctx.fillRect(18, H - 25, 100 * ready, 8);
    ctx.globalAlpha = 1;
    ctx.restore();

    if (waveClearTimer > 0) {
      ctx.save();
      ctx.shadowBlur = 16;
      ctx.shadowColor = GREEN;
      ctx.fillStyle = GREEN;
      ctx.textAlign = 'center';
      ctx.font = 'bold 40px "Courier New", monospace';
      ctx.fillText('WAVE ' + wave + ' CLEARED', W / 2, H / 2 - 10);
      ctx.font = 'bold 24px "Courier New", monospace';
      ctx.fillText('BONUS +' + waveBonus, W / 2, H / 2 + 28);
      ctx.restore();
    }

    if (paused) {
      ctx.save();
      ctx.shadowBlur = 14;
      ctx.shadowColor = GREEN;
      ctx.fillStyle = GREEN;
      ctx.font = 'bold 36px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', W / 2, H / 2);
      ctx.font = '16px "Courier New", monospace';
      ctx.fillText('press P to resume', W / 2, H / 2 + 30);
      ctx.restore();
    }
  } else {
    ctx.restore();
    // menu / game over screens
    ctx.save();
    ctx.shadowBlur = 16;
    ctx.shadowColor = GREEN;
    ctx.fillStyle = GREEN;
    ctx.textAlign = 'center';

    if (state === STATE.MENU) {
      ctx.font = 'bold 64px "Courier New", monospace';
      ctx.fillText('ASTEROIDS', W / 2, H / 2 - 80);
      ctx.font = '18px "Courier New", monospace';
      ctx.fillText('ARROWS / WASD  -  MOVE', W / 2, H / 2 - 10);
      ctx.fillText('SPACE  -  FIRE', W / 2, H / 2 + 20);
      ctx.fillText('DOWN / SHIFT  -  HYPERSPACE', W / 2, H / 2 + 50);
      ctx.fillText('P  -  PAUSE', W / 2, H / 2 + 80);
      if (Math.floor(performance.now() / 500) % 2 === 0) {
        ctx.font = 'bold 24px "Courier New", monospace';
        ctx.fillText('PRESS ENTER TO START', W / 2, H / 2 + 120);
      }
      ctx.font = '14px "Courier New", monospace';
      ctx.fillText('HI-SCORE  ' + String(hiScore).padStart(6, '0'), W / 2, H / 2 + 170);
    } else {
      ctx.font = 'bold 56px "Courier New", monospace';
      ctx.fillText('GAME OVER', W / 2, H / 2 - 60);
      ctx.font = 'bold 24px "Courier New", monospace';
      ctx.fillText('SCORE  ' + String(score).padStart(6, '0'), W / 2, H / 2);
      ctx.font = '18px "Courier New", monospace';
      ctx.fillText('HI-SCORE  ' + String(hiScore).padStart(6, '0'), W / 2, H / 2 + 36);
      if (Math.floor(performance.now() / 500) % 2 === 0) {
        ctx.font = 'bold 22px "Courier New", monospace';
        ctx.fillText('PRESS ENTER TO PLAY AGAIN', W / 2, H / 2 + 110);
      }
    }
    ctx.restore();
  }
}

// ================= Main loop =================
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

try { hiScore = parseInt(localStorage.getItem('asteroids-hiscore') || '0', 10) || 0; } catch (e) {}

requestAnimationFrame(loop);
