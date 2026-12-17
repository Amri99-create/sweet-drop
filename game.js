/* Sweet Drop - an original HTML5 canvas game.
   Catch candies, dodge bombs, build combos. No external assets. */
(function () {
  'use strict';

  var W = 1280, H = 720;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  // ---------- Scaling (16:9 canvas that fits any screen) ----------
  var viewScale = 1;
  function resize() {
    var s = Math.min(window.innerWidth / W, window.innerHeight / H);
    if (!isFinite(s) || s <= 0) s = 1;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = Math.floor(W * s) + 'px';
    canvas.style.height = Math.floor(H * s) + 'px';
    canvas.width = Math.max(1, Math.floor(W * s * dpr));
    canvas.height = Math.max(1, Math.floor(H * s * dpr));
    viewScale = canvas.width / W;
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 200); });
  resize();

  // ---------- Storage ----------
  function load(key, def) {
    try { var v = localStorage.getItem(key); return v === null ? def : v; } catch (e) { return def; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, String(val)); } catch (e) { /* ignore */ }
  }
  var best = parseInt(load('sweetdrop_best', '0'), 10) || 0;
  var muted = load('sweetdrop_muted', '0') === '1';

  // ---------- Audio (generated, no files) ----------
  var AC = null;
  function initAudio() {
    if (!AC) {
      try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; }
    }
    if (AC && AC.state === 'suspended') AC.resume();
  }
  function tone(f, d, type, v, slide, delay) {
    if (muted || !AC) return;
    var t0 = AC.currentTime + (delay || 0);
    var o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t0 + d);
    g.gain.setValueAtTime(v || 0.12, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + d);
    o.connect(g); g.connect(AC.destination);
    o.start(t0); o.stop(t0 + d + 0.03);
  }
  function noise(d, v) {
    if (muted || !AC) return;
    var len = Math.floor(AC.sampleRate * d);
    var buf = AC.createBuffer(1, len, AC.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = AC.createBufferSource(); src.buffer = buf;
    var filt = AC.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 900;
    var g = AC.createGain(); g.gain.value = v || 0.3;
    src.connect(filt); filt.connect(g); g.connect(AC.destination);
    src.start();
  }
  function sfx(name, n) {
    switch (name) {
      case 'catch': tone(520 + Math.min(n || 0, 20) * 35, 0.12, 'triangle', 0.14, 260); break;
      case 'gold': tone(880, 0.1, 'square', 0.08); tone(1320, 0.18, 'square', 0.08, 0, 0.08); break;
      case 'bomb': noise(0.5, 0.45); tone(130, 0.4, 'sawtooth', 0.15, -90); break;
      case 'heart': tone(660, 0.12, 'sine', 0.14); tone(880, 0.12, 'sine', 0.14, 0, 0.1); tone(1180, 0.2, 'sine', 0.14, 0, 0.2); break;
      case 'clock': tone(900, 0.3, 'sine', 0.12, -600); break;
      case 'miss': tone(200, 0.15, 'sine', 0.1, -80); break;
      case 'life': tone(300, 0.3, 'sawtooth', 0.1, -160); break;
      case 'level': tone(523, 0.1, 'square', 0.07); tone(659, 0.1, 'square', 0.07, 0, 0.1); tone(784, 0.2, 'square', 0.07, 0, 0.2); break;
      case 'over': tone(400, 0.25, 'triangle', 0.15, -200); tone(300, 0.25, 'triangle', 0.15, -150, 0.25); tone(200, 0.5, 'triangle', 0.15, -100, 0.5); break;
      case 'start': tone(440, 0.1, 'triangle', 0.12); tone(660, 0.15, 'triangle', 0.12, 0, 0.1); break;
      case 'click': tone(600, 0.05, 'square', 0.05); break;
    }
  }

  // ---------- Helpers ----------
  var COLORS = ['#ff4d6d', '#ffa62b', '#3ddc97', '#4cc9f0', '#b388ff'];
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function text(str, x, y, size, color, align, stroke) {
    ctx.font = 'bold ' + size + 'px "Trebuchet MS","Segoe UI",Arial,sans-serif';
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    if (stroke) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(4, size * 0.16);
      ctx.strokeStyle = stroke;
      ctx.strokeText(str, x, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function heartPath(x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.35);
    ctx.bezierCurveTo(x - s * 0.1, y + s * 0.2, x - s * 0.5, y + s * 0.05, x - s * 0.5, y - s * 0.2);
    ctx.bezierCurveTo(x - s * 0.5, y - s * 0.45, x - s * 0.15, y - s * 0.55, x, y - s * 0.28);
    ctx.bezierCurveTo(x + s * 0.15, y - s * 0.55, x + s * 0.5, y - s * 0.45, x + s * 0.5, y - s * 0.2);
    ctx.bezierCurveTo(x + s * 0.5, y + s * 0.05, x + s * 0.1, y + s * 0.2, x, y + s * 0.35);
    ctx.closePath();
  }

  function starPath(x, y, r) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5;
      var rr = i % 2 === 0 ? r : r * 0.48;
      var px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // ---------- Game state ----------
  var state = 'menu'; // menu | play | pause | over
  var basket = { x: W / 2, y: H - 92, w: 150, h: 64 };
  var targetX = W / 2;
  var keys = { left: false, right: false };
  var G = null;
  var overT = 0;
  var clouds = [];
  var menuItems = [];
  var menuSpawn = 0;
  var time = 0;
  var pointerPos = { x: 0, y: 0 };

  for (var ci = 0; ci < 7; ci++) {
    clouds.push({ x: rnd(0, W), y: rnd(40, 330), s: rnd(0.6, 1.4), v: rnd(6, 18) });
  }

  function reset() {
    G = {
      score: 0, lives: 3, combo: 0, maxCombo: 0, misses: 0, elapsed: 0, level: 1,
      spawn: 0.6, slow: 0, caught: 0, items: [], parts: [], texts: [],
      shake: 0, flash: 0, banner: 0, newBest: false, bump: 0
    };
    basket.x = W / 2;
    targetX = W / 2;
  }
  reset();

  function startGame() {
    reset();
    state = 'play';
    sfx('start');
  }

  function gameOver() {
    state = 'over';
    overT = 0;
    if (G.score > best) {
      best = G.score;
      G.newBest = true;
      save('sweetdrop_best', best);
    }
    sfx('over');
  }

  function togglePause() {
    if (state === 'play') state = 'pause';
    else if (state === 'pause') state = 'play';
  }

  function toggleMute() {
    muted = !muted;
    save('sweetdrop_muted', muted ? '1' : '0');
    if (!muted) { initAudio(); sfx('click'); }
  }

  // ---------- Spawning ----------
  function spawnItem(list, decorative) {
    var lvl = decorative ? 1 : G.level;
    var r = Math.random();
    var bombP = decorative ? 0 : Math.min(0.10 + lvl * 0.025, 0.36);
    var type = 'candy';
    if (!decorative) {
      if (r < bombP) type = 'bomb';
      else if (r < bombP + 0.03 && G.lives < 5) type = 'heart';
      else if (r < bombP + 0.06 && G.slow <= 0) type = 'clock';
      else if (r < bombP + 0.13) type = 'gold';
    }
    var speed = Math.min(200 + lvl * 32, 640) * rnd(0.85, 1.15);
    if (decorative) speed = rnd(120, 220);
    var x0 = rnd(60, W - 60);
    list.push({
      type: type, x0: x0, x: x0, y: -40, vy: speed,
      r: type === 'gold' ? 30 : (type === 'bomb' ? 28 : 26),
      rot: rnd(0, 6.28), vr: rnd(-2.5, 2.5),
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      age: rnd(0, 6), f: rnd(1.5, 3),
      amp: (!decorative && lvl >= 4 && type !== 'bomb') ? rnd(0, Math.min(25 + lvl * 5, 90)) : 0
    });
  }

  function burst(x, y, color, n, power) {
    for (var i = 0; i < n; i++) {
      var a = rnd(0, 6.283), sp = rnd(60, power || 320);
      G.parts.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80,
        life: rnd(0.4, 0.9), max: 0.9, c: color, s: rnd(3, 7)
      });
    }
  }

  function floatText(str, x, y, color, size) {
    G.texts.push({ s: str, x: x, y: y, c: color, size: size || 30, life: 1 });
  }

  function mult() { return Math.min(1 + Math.floor(G.combo / 5), 8); }

  function loseLife() {
    G.lives--;
    G.shake = 0.5;
    G.flash = 0.35;
    G.combo = 0;
    if (G.lives <= 0) { G.lives = 0; gameOver(); }
  }

  // ---------- Update ----------
  function updateMenu(dt) {
    menuSpawn -= dt;
    if (menuSpawn <= 0) { spawnItem(menuItems, true); menuSpawn = 0.35; }
    for (var i = menuItems.length - 1; i >= 0; i--) {
      var it = menuItems[i];
      it.y += it.vy * dt; it.rot += it.vr * dt;
      if (it.y > H + 60) menuItems.splice(i, 1);
    }
  }

  function updatePlay(dt) {
    G.elapsed += dt;
    var lvl = 1 + Math.floor(G.elapsed / 12);
    if (lvl > G.level) { G.level = lvl; G.banner = 2; sfx('level'); }
    G.slow = Math.max(0, G.slow - dt);
    var ts = G.slow > 0 ? 0.5 : 1;

    // basket movement
    var dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (dir) targetX = clamp(targetX + dir * 1000 * dt, basket.w / 2, W - basket.w / 2);
    basket.x += (targetX - basket.x) * Math.min(1, dt * 20);
    basket.x = clamp(basket.x, basket.w / 2, W - basket.w / 2);

    // spawning
    G.spawn -= dt * ts;
    if (G.spawn <= 0) {
      spawnItem(G.items, false);
      G.spawn = Math.max(0.28, 0.9 - G.level * 0.055) * rnd(0.7, 1.3);
    }

    // items
    for (var i = G.items.length - 1; i >= 0; i--) {
      var it = G.items[i];
      it.age += dt * ts;
      it.y += it.vy * dt * ts;
      it.x = clamp(it.x0 + Math.sin(it.age * it.f) * it.amp, 30, W - 30);
      it.rot += it.vr * dt * ts;

      var inX = Math.abs(it.x - basket.x) < basket.w / 2 + it.r * 0.4;
      var inY = it.y + it.r >= basket.y + 4 && it.y - it.r < basket.y + 34;
      if (inX && inY) {
        G.items.splice(i, 1);
        catchItem(it);
        if (state !== 'play') return;
        continue;
      }
      if (it.y > H + 50) {
        G.items.splice(i, 1);
        if (it.type === 'candy') {
          G.combo = 0;
          G.misses++;
          floatText('Miss!', it.x, H - 60, '#ffffff', 26);
          sfx('miss');
          if (G.misses >= 5) {
            G.misses = 0;
            sfx('life');
            floatText('-1 life', W / 2, H / 2, '#ff6b6b', 44);
            loseLife();
            if (state !== 'play') return;
          }
        }
      }
    }

    // particles
    for (var p = G.parts.length - 1; p >= 0; p--) {
      var pt = G.parts[p];
      pt.life -= dt;
      if (pt.life <= 0) { G.parts.splice(p, 1); continue; }
      pt.vy += 700 * dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    }
    for (var t = G.texts.length - 1; t >= 0; t--) {
      var tx = G.texts[t];
      tx.life -= dt * 1.2; tx.y -= 50 * dt;
      if (tx.life <= 0) G.texts.splice(t, 1);
    }
    G.shake = Math.max(0, G.shake - dt);
    G.flash = Math.max(0, G.flash - dt);
    G.banner = Math.max(0, G.banner - dt);
    G.bump = Math.max(0, G.bump - dt * 4);
  }

  function catchItem(it) {
    var m;
    if (it.type === 'candy') {
      G.combo++; G.caught++; G.maxCombo = Math.max(G.maxCombo, G.combo);
      m = mult();
      var pts = 10 * m;
      G.score += pts; G.bump = 1;
      burst(it.x, it.y, it.color, 10);
      floatText('+' + pts, it.x, it.y - 20, '#fff', 28);
      if (G.combo > 0 && G.combo % 5 === 0) floatText('COMBO x' + mult() + '!', basket.x, basket.y - 80, '#ffe066', 36);
      sfx('catch', G.combo);
    } else if (it.type === 'gold') {
      G.combo++; G.caught++; G.maxCombo = Math.max(G.maxCombo, G.combo);
      m = mult();
      var gp = 50 * m;
      G.score += gp; G.bump = 1;
      burst(it.x, it.y, '#ffd60a', 18, 400);
      floatText('+' + gp + ' GOLD!', it.x, it.y - 20, '#ffd60a', 34);
      sfx('gold');
    } else if (it.type === 'heart') {
      G.lives = Math.min(5, G.lives + 1);
      burst(it.x, it.y, '#ff4d6d', 14);
      floatText('+1 life', it.x, it.y - 20, '#ff8fa3', 32);
      sfx('heart');
    } else if (it.type === 'clock') {
      G.slow = 5;
      burst(it.x, it.y, '#4cc9f0', 16);
      floatText('SLOW-MO!', it.x, it.y - 20, '#9be7ff', 34);
      sfx('clock');
    } else if (it.type === 'bomb') {
      burst(it.x, it.y, '#ff6b35', 28, 460);
      burst(it.x, it.y, '#444', 14, 300);
      floatText('BOOM!', it.x, it.y - 30, '#ff6b35', 44);
      sfx('bomb');
      loseLife();
    }
  }

  // ---------- Drawing ----------
  function drawBackground() {
    var h = (210 + (G ? G.level : 1) * 16) % 360;
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'hsl(' + h + ',65%,52%)');
    g.addColorStop(1, 'hsl(' + ((h + 40) % 360) + ',80%,82%)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (var i = 0; i < clouds.length; i++) {
      var c = clouds[i];
      var cx = c.x, cy = c.y, s = c.s;
      ctx.beginPath();
      ctx.arc(cx, cy, 36 * s, 0, 6.283);
      ctx.arc(cx + 38 * s, cy + 8 * s, 30 * s, 0, 6.283);
      ctx.arc(cx - 38 * s, cy + 10 * s, 28 * s, 0, 6.283);
      ctx.arc(cx + 10 * s, cy + 18 * s, 32 * s, 0, 6.283);
      ctx.fill();
    }

    // ground
    ctx.fillStyle = 'rgba(40,20,70,0.55)';
    ctx.fillRect(0, H - 34, W, 34);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (var k = 0; k < W; k += 80) ctx.fillRect(k + ((time * 0) | 0), H - 34, 40, 34);
  }

  function drawItem(it) {
    ctx.save();
    ctx.translate(it.x, it.y);
    var r = it.r;
    if (it.type === 'candy') {
      ctx.rotate(it.rot);
      ctx.fillStyle = it.color;
      // wrapper ends
      ctx.beginPath();
      ctx.moveTo(r * 0.7, 0); ctx.lineTo(r * 1.5, -r * 0.6); ctx.lineTo(r * 1.5, r * 0.6); ctx.closePath();
      ctx.moveTo(-r * 0.7, 0); ctx.lineTo(-r * 1.5, -r * 0.6); ctx.lineTo(-r * 1.5, r * 0.6); ctx.closePath();
      ctx.fill();
      // body
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283);
      ctx.fillStyle = it.color; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.6, 0.3, 3.4); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.4, r * 0.22, 0, 6.283); ctx.fill();
    } else if (it.type === 'gold') {
      var pulse = 1 + Math.sin(it.age * 8) * 0.08;
      ctx.scale(pulse, pulse);
      ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 24;
      ctx.rotate(Math.sin(it.age * 3) * 0.3);
      starPath(0, 0, r);
      ctx.fillStyle = '#ffd60a'; ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 3; ctx.strokeStyle = '#ff9f1c'; ctx.stroke();
      starPath(-3, -3, r * 0.4);
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
    } else if (it.type === 'bomb') {
      ctx.rotate(Math.sin(it.age * 4) * 0.25);
      ctx.fillStyle = '#23202e';
      ctx.beginPath(); ctx.arc(0, 4, r, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.2, r * 0.25, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#555'; ctx.fillRect(-7, -r - 4, 14, 12);
      ctx.strokeStyle = '#c9a66b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -r - 4); ctx.quadraticCurveTo(12, -r - 18, 20, -r - 14); ctx.stroke();
      var blink = Math.sin(it.age * 18) > 0;
      ctx.fillStyle = blink ? '#ffdd57' : '#ff6b35';
      ctx.beginPath(); ctx.arc(20, -r - 14, 6, 0, 6.283); ctx.fill();
      // angry face
      ctx.fillStyle = '#ff4d4d';
      ctx.fillRect(-12, 0, 8, 5); ctx.fillRect(4, 0, 8, 5);
    } else if (it.type === 'heart') {
      var hp = 1 + Math.sin(it.age * 6) * 0.1;
      ctx.scale(hp, hp);
      ctx.shadowColor = '#ff4d6d'; ctx.shadowBlur = 16;
      heartPath(0, 0, r * 2);
      ctx.fillStyle = '#ff4d6d'; ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
    } else if (it.type === 'clock') {
      ctx.shadowColor = '#4cc9f0'; ctx.shadowBlur = 16;
      ctx.fillStyle = '#4cc9f0';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, 6.283); ctx.fill();
      ctx.strokeStyle = '#1b6ca8'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      var a = it.age * 4;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r * 0.55);
      ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4); ctx.stroke();
    }
    ctx.restore();
  }

  function drawBasket() {
    var x = basket.x, y = basket.y, w = basket.w, h = basket.h;
    var sq = 1 + G.bump * 0.08;
    ctx.save();
    ctx.translate(x, y + h);
    ctx.scale(1 / sq, sq);
    ctx.translate(-x, -(y + h));
    // body
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y + 8);
    ctx.lineTo(x + w / 2, y + 8);
    ctx.lineTo(x + w / 2 - 18, y + h);
    ctx.lineTo(x - w / 2 + 18, y + h);
    ctx.closePath();
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#e0a458'); g.addColorStop(1, '#a8672b');
    ctx.fillStyle = g; ctx.fill();
    // weave
    ctx.save(); ctx.clip();
    ctx.strokeStyle = 'rgba(90,45,10,0.35)'; ctx.lineWidth = 3;
    for (var i = -w; i < w; i += 22) {
      ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i + 40, y + h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + i + 40, y); ctx.lineTo(x + i, y + h); ctx.stroke();
    }
    ctx.restore();
    // rim
    roundRect(x - w / 2 - 8, y, w + 16, 16, 8);
    ctx.fillStyle = '#ff6b9d'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.restore();
  }

  function drawHUD() {
    // score
    text(String(G.score), 28, 44, 52, '#fff', 'left', 'rgba(40,10,80,0.6)');
    text('BEST ' + best, 30, 88, 22, 'rgba(255,255,255,0.9)', 'left', 'rgba(40,10,80,0.5)');

    // combo
    var m = mult();
    if (G.combo >= 2) {
      text('x' + m + '  COMBO ' + G.combo, 30, 124, 24, m >= 4 ? '#ffe066' : '#fff', 'left', 'rgba(40,10,80,0.5)');
    }
    // progress to next multiplier
    if (m < 8) {
      var prog = (G.combo % 5) / 5;
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; roundRect(30, 142, 140, 10, 5); ctx.fill();
      if (prog > 0) { ctx.fillStyle = '#ffe066'; roundRect(30, 142, 140 * prog, 10, 5); ctx.fill(); }
    }

    // level
    text('LEVEL ' + G.level, W / 2, 34, 30, '#fff', 'center', 'rgba(40,10,80,0.6)');

    // lives
    for (var i = 0; i < G.lives; i++) {
      ctx.save();
      heartPath(W / 2 - (G.lives - 1) * 20 + i * 40, 78, 34);
      ctx.fillStyle = '#ff4d6d'; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.restore();
    }

    // misses pips
    text('MISSES', W / 2 - 42, 116, 14, 'rgba(255,255,255,0.85)', 'right');
    for (var j = 0; j < 5; j++) {
      ctx.beginPath();
      ctx.arc(W / 2 - 28 + j * 18, 116, 6, 0, 6.283);
      ctx.fillStyle = j < G.misses ? '#ffb703' : 'rgba(0,0,0,0.25)';
      ctx.fill();
    }

    // slow-mo bar
    if (G.slow > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; roundRect(W / 2 - 80, 136, 160, 12, 6); ctx.fill();
      ctx.fillStyle = '#4cc9f0'; roundRect(W / 2 - 80, 136, 160 * (G.slow / 5), 12, 6); ctx.fill();
      text('SLOW-MO', W / 2, 164, 16, '#d7f6ff', 'center', 'rgba(40,10,80,0.5)');
    }

    drawButtons();
  }

  var BTN_SOUND = { x: W - 64, y: 18, w: 46, h: 46 };
  var BTN_PAUSE = { x: W - 120, y: 18, w: 46, h: 46 };

  function drawButtons() {
    var b = BTN_SOUND;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
    // speaker icon
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(b.x + 11, b.y + 18); ctx.lineTo(b.x + 18, b.y + 18); ctx.lineTo(b.x + 26, b.y + 11);
    ctx.lineTo(b.x + 26, b.y + 35); ctx.lineTo(b.x + 18, b.y + 28); ctx.lineTo(b.x + 11, b.y + 28);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    if (!muted) {
      ctx.beginPath(); ctx.arc(b.x + 27, b.y + 23, 7, -0.9, 0.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(b.x + 27, b.y + 23, 13, -0.9, 0.9); ctx.stroke();
    } else {
      ctx.strokeStyle = '#ff6b6b';
      ctx.beginPath(); ctx.moveTo(b.x + 31, b.y + 17); ctx.lineTo(b.x + 41, b.y + 29);
      ctx.moveTo(b.x + 41, b.y + 17); ctx.lineTo(b.x + 31, b.y + 29); ctx.stroke();
    }
    if (state === 'play' || state === 'pause') {
      var p = BTN_PAUSE;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(p.x, p.y, p.w, p.h, 12); ctx.fill();
      ctx.fillStyle = '#fff';
      if (state === 'play') {
        ctx.fillRect(p.x + 14, p.y + 12, 6, 22); ctx.fillRect(p.x + 26, p.y + 12, 6, 22);
      } else {
        ctx.beginPath(); ctx.moveTo(p.x + 15, p.y + 11); ctx.lineTo(p.x + 36, p.y + 23); ctx.lineTo(p.x + 15, p.y + 35); ctx.closePath(); ctx.fill();
      }
    }
  }

  function hit(b, x, y) { return x >= b.x - 6 && x <= b.x + b.w + 6 && y >= b.y - 6 && y <= b.y + b.h + 6; }

  function drawWorld() {
    var i;
    for (i = 0; i < G.items.length; i++) drawItem(G.items[i]);
    drawBasket();
    for (i = 0; i < G.parts.length; i++) {
      var p = G.parts[i];
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (i = 0; i < G.texts.length; i++) {
      var t = G.texts[i];
      ctx.globalAlpha = clamp(t.life, 0, 1);
      text(t.s, t.x, t.y, t.size, t.c, 'center', 'rgba(40,10,80,0.7)');
    }
    ctx.globalAlpha = 1;
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(27,16,56,0.78)';
    roundRect(x, y, w, h, 28); ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke();
  }

  function pulseAlpha(speed) { return 0.55 + 0.45 * Math.sin(time * speed); }

  function drawMenu() {
    var i;
    for (i = 0; i < menuItems.length; i++) drawItem(menuItems[i]);

    panel(240, 60, 800, 600);
    // title
    ctx.save();
    ctx.translate(W / 2, 140);
    ctx.rotate(Math.sin(time * 1.5) * 0.03);
    text('SWEET DROP', 0, 0, 96, '#ffe066', 'center', '#b0286b');
    ctx.restore();
    text('Catch the candy. Dodge the bombs!', W / 2, 218, 30, '#fff', 'center');

    // legend
    var rows = [
      ['candy', 'Candy: +10 points. Build a combo for big multipliers'],
      ['gold', 'Gold star: +50 points'],
      ['bomb', 'Bomb: lose a life. Avoid it!'],
      ['heart', 'Heart: +1 life'],
      ['clock', 'Clock: slows time for 5 seconds']
    ];
    for (i = 0; i < rows.length; i++) {
      var y = 282 + i * 52;
      drawItem({ type: rows[i][0], x: 330, y: y, r: 18, rot: 0.4, color: COLORS[i % 5], age: time, f: 2, amp: 0 });
      text(rows[i][1], 372, y, 24, '#fff', 'left');
    }
    text('Miss 5 candies and you lose a life too.', W / 2, 548, 22, '#ffd6e8', 'center');

    ctx.globalAlpha = pulseAlpha(4);
    text('TAP or press SPACE to play', W / 2, 596, 38, '#7CFFB2', 'center', 'rgba(0,0,0,0.4)');
    ctx.globalAlpha = 1;
    text('Move: Arrow keys / A D  |  Mouse or touch: drag', W / 2, 636, 20, 'rgba(255,255,255,0.8)', 'center');
    if (best > 0) text('BEST SCORE: ' + best, W / 2, 30, 26, '#fff', 'center', 'rgba(40,10,80,0.6)');
    drawButtons();
  }

  function drawPause() {
    ctx.fillStyle = 'rgba(10,5,30,0.6)'; ctx.fillRect(0, 0, W, H);
    text('PAUSED', W / 2, H / 2 - 20, 92, '#fff', 'center', '#5a2d9c');
    ctx.globalAlpha = pulseAlpha(4);
    text('Tap or press P / SPACE to resume', W / 2, H / 2 + 60, 32, '#7CFFB2', 'center');
    ctx.globalAlpha = 1;
  }

  function drawOver() {
    ctx.fillStyle = 'rgba(10,5,30,0.55)'; ctx.fillRect(0, 0, W, H);
    panel(300, 100, 680, 520);
    text('GAME OVER', W / 2, 180, 80, '#ff6b81', 'center', '#4a0e2e');
    text('SCORE', W / 2, 262, 26, 'rgba(255,255,255,0.8)', 'center');
    text(String(G.score), W / 2, 322, 84, '#fff', 'center', 'rgba(40,10,80,0.6)');
    if (G.newBest) {
      ctx.save(); ctx.translate(W / 2, 384); ctx.rotate(Math.sin(time * 6) * 0.04);
      text('NEW BEST SCORE!', 0, 0, 38, '#ffe066', 'center', '#b0286b');
      ctx.restore();
    } else {
      text('Best: ' + best, W / 2, 384, 32, '#ffe066', 'center');
    }
    text('Level reached: ' + G.level + '   Candies caught: ' + G.caught, W / 2, 440, 26, '#fff', 'center');
    text('Best combo: ' + G.maxCombo, W / 2, 478, 26, '#fff', 'center');
    if (overT > 0.7) {
      ctx.globalAlpha = pulseAlpha(4);
      text('TAP or press SPACE to play again', W / 2, 552, 34, '#7CFFB2', 'center', 'rgba(0,0,0,0.4)');
      ctx.globalAlpha = 1;
    }
  }

  function render() {
    ctx.setTransform(viewScale, 0, 0, viewScale, 0, 0);
    ctx.clearRect(0, 0, W, H);

    ctx.save();
    if (G.shake > 0 && state === 'play') {
      ctx.translate(rnd(-1, 1) * G.shake * 22, rnd(-1, 1) * G.shake * 22);
    }
    drawBackground();
    if (state === 'menu') {
      drawMenu();
    } else {
      drawWorld();
      drawHUD();
    }
    ctx.restore();

    if (G.flash > 0 && state !== 'menu') {
      ctx.fillStyle = 'rgba(255,60,60,' + (G.flash * 1.1) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (G.banner > 0 && state === 'play') {
      var a = clamp(G.banner, 0, 1);
      ctx.globalAlpha = a;
      text('LEVEL ' + G.level, W / 2, H / 2 - 40, 96 + (1 - a) * 30, '#fff', 'center', '#5a2d9c');
      text('Faster and trickier!', W / 2, H / 2 + 30, 32, '#ffe066', 'center', 'rgba(40,10,80,0.6)');
      ctx.globalAlpha = 1;
    }
    if (state === 'pause') drawPause();
    if (state === 'over') drawOver();
  }

  // ---------- Main loop ----------
  var last = 0;
  function frame(ts) {
    var dt = Math.min(0.05, (ts - last) / 1000 || 0.016);
    last = ts;
    time += dt;
    for (var i = 0; i < clouds.length; i++) {
      var c = clouds[i];
      c.x += c.v * dt;
      if (c.x > W + 120) { c.x = -120; c.y = rnd(40, 330); }
    }
    if (state === 'menu') updateMenu(dt);
    else if (state === 'play') updatePlay(dt);
    else if (state === 'over') {
      overT += dt;
      // keep particles animating
      for (var p = G.parts.length - 1; p >= 0; p--) {
        var pt = G.parts[p]; pt.life -= dt;
        if (pt.life <= 0) { G.parts.splice(p, 1); continue; }
        pt.vy += 700 * dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      }
      G.flash = Math.max(0, G.flash - dt);
    }
    render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- Input ----------
  function toGame(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
  }

  function action() {
    // main "go" action: start / restart / resume
    initAudio();
    if (state === 'menu') startGame();
    else if (state === 'over') { if (overT > 0.7) startGame(); }
    else if (state === 'pause') state = 'play';
  }

  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    initAudio();
    var p = toGame(e);
    pointerPos = p;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (hit(BTN_SOUND, p.x, p.y)) { toggleMute(); return; }
    if ((state === 'play' || state === 'pause') && hit(BTN_PAUSE, p.x, p.y)) { togglePause(); return; }
    if (state === 'play') { targetX = clamp(p.x, basket.w / 2, W - basket.w / 2); return; }
    action();
  });

  canvas.addEventListener('pointermove', function (e) {
    var p = toGame(e);
    pointerPos = p;
    if (state === 'play') targetX = clamp(p.x, basket.w / 2, W - basket.w / 2);
  });

  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  window.addEventListener('keydown', function (e) {
    var k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { keys.left = true; e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.right = true; e.preventDefault(); }
    else if (k === ' ' || k === 'Enter') { e.preventDefault(); if (!e.repeat) action(); }
    else if (k === 'p' || k === 'P' || k === 'Escape') { if (!e.repeat) togglePause(); }
    else if (k === 'm' || k === 'M') { if (!e.repeat) toggleMute(); }
    initAudio();
  });

  window.addEventListener('keyup', function (e) {
    var k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false;
  });

  window.addEventListener('blur', function () { keys.left = keys.right = false; if (state === 'play') state = 'pause'; });
  document.addEventListener('visibilitychange', function () { if (document.hidden && state === 'play') state = 'pause'; });
})();
