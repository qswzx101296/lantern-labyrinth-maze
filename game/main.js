// Lantern Labyrinth — game state, movement, shadow-wisp AI, pickups,
// level flow and the deterministic screenshot scenes (?shot=...&seed=1).
// A run is timed and step-counted; the map inks in as you explore.
'use strict';

(function () {
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  LL.Input.attach(canvas);

  var params = new URLSearchParams(window.location.search);
  var shotName = params.get('shot');
  var baseSeed = parseInt(params.get('seed') || '', 10);
  if (!isFinite(baseSeed)) baseSeed = Math.floor(Math.random() * 1000000000);

  var G = {
    state: 'cover',
    shotMode: !!shotName,
    level: 1,
    runs: 1,
    score: 0,
    scoreAtLevelStart: 0,
    hearts: 3,
    stamina: 1,
    exhausted: false,
    time: 0,
    steps: 0,
    distance: 0,
    clock: 0,
    maze: null,
    explored: null,
    exploredFloor: 0,
    floorTiles: 0,
    player: { x: 1.5, y: 1.5, dirX: 1, dirY: 0, moving: false, walkPhase: 0, invuln: 0 },
    start: { x: 1.5, y: 1.5 },
    exit: { x: 1.5, y: 1.5, cx: 0, cy: 0 },
    key: { x: 1.5, y: 1.5, taken: false },
    hasKey: false,
    gems: [],
    gemsGot: 0,
    gemsTotal: 3,
    wisps: [],
    thorns: [],
    particles: [],
    buttons: [],
    camX: 8,
    camY: 6,
    toast: '',
    toastUntil: 0,
    clearStats: null,
    seedOffset: 0,
    lockedCooldown: 0,
    bumpCooldown: 0,
    thornCooldown: 0,
    stepSoundAt: 0
  };

  // ---------------------------------------------------------- setup ----
  function levelShape(level) {
    return {
      cols: Math.min(13 + 2 * (level - 1), 25),
      rows: Math.min(9 + (level - 1), 15),
      gems: Math.min(3 + Math.floor((level - 1) / 2), 6),
      wisps: Math.min(2 + Math.floor(level / 2), 6),
      thorns: 4 + level * 2
    };
  }

  function markTile(tx, ty) {
    var maze = G.maze;
    if (tx < 0 || ty < 0 || tx >= maze.tw || ty >= maze.th) return;
    var idx = ty * maze.tw + tx;
    if (G.explored[idx]) return;
    G.explored[idx] = 1;
    if (!maze.solid[idx]) G.exploredFloor++;
  }

  function revealAround(px, py, radius) {
    var r = Math.ceil(radius);
    var cx = Math.floor(px), cy = Math.floor(py);
    for (var ty = cy - r; ty <= cy + r; ty++) {
      for (var tx = cx - r; tx <= cx + r; tx++) {
        if (LL.dist2(tx + 0.5, ty + 0.5, px, py) <= radius * radius) markTile(tx, ty);
      }
    }
  }

  // Ink in every cell whose walking distance from the start is within
  // the given fraction of the longest route (screenshot staging).
  function revealByDistance(bfs, frac) {
    var maze = G.maze;
    var limit = bfs.farDist * frac;
    for (var cy = 0; cy < maze.rows; cy++) {
      for (var cx = 0; cx < maze.cols; cx++) {
        if (bfs.dist[cy * maze.cols + cx] > limit) continue;
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) markTile(2 * cx + 1 + dx, 2 * cy + 1 + dy);
        }
      }
    }
  }

  function setupLevel(level) {
    var shape = levelShape(level);
    var seed = baseSeed + level * 1013 + G.seedOffset;
    var maze = LL.generateMaze(shape.cols, shape.rows, seed);
    var rng = LL.makeRng(seed ^ 0x9e3779b9);
    G.maze = maze;
    G.level = level;
    G.explored = new Uint8Array(maze.tw * maze.th);
    G.exploredFloor = 0;
    G.floorTiles = 0;
    for (var i = 0; i < maze.solid.length; i++) if (!maze.solid[i]) G.floorTiles++;

    var startCell = { x: 0, y: maze.rows - 1 };
    var bfs = LL.bfsCells(maze, startCell.x, startCell.y);
    G.bfs = bfs;
    G.start = LL.cellCenter(startCell.x, startCell.y);
    G.exit = LL.cellCenter(bfs.farX, bfs.farY);
    G.exit.cx = bfs.farX;
    G.exit.cy = bfs.farY;
    G.solution = LL.pathFromBfs(maze, bfs, bfs.farX, bfs.farY);

    var used = {};
    var claim = function (cx, cy) { used[cx + ',' + cy] = true; };
    claim(startCell.x, startCell.y);
    claim(bfs.farX, bfs.farY);
    var free = function (cx, cy) { return !used[cx + ',' + cy]; };
    var distOf = function (cx, cy) { return bfs.dist[cy * maze.cols + cx]; };

    // Golden key: a far dead end, away from the exit door.
    var keyCell = null, bestScore = -1;
    var ends = LL.deadEnds(maze);
    for (i = 0; i < ends.length; i++) {
      var c = ends[i];
      if (!free(c.x, c.y)) continue;
      var score = distOf(c.x, c.y) +
        0.7 * Math.abs(c.x - bfs.farX) + 0.7 * Math.abs(c.y - bfs.farY) +
        rng() * 4;
      if (score > bestScore) { bestScore = score; keyCell = c; }
    }
    if (!keyCell) keyCell = { x: maze.cols - 1, y: 0 };
    claim(keyCell.x, keyCell.y);
    G.key = LL.cellCenter(keyCell.x, keyCell.y);
    G.key.taken = false;
    G.hasKey = false;

    // Moon gems: spread over mid-to-far cells, kept apart from each other.
    var candidates = [];
    for (var cy = 0; cy < maze.rows; cy++) {
      for (var cx = 0; cx < maze.cols; cx++) {
        if (free(cx, cy) && distOf(cx, cy) >= bfs.farDist * 0.3) {
          candidates.push({ x: cx, y: cy, d: distOf(cx, cy) + rng() * 8 });
        }
      }
    }
    candidates.sort(function (a, b) { return b.d - a.d; });
    G.gems = [];
    for (i = 0; i < candidates.length && G.gems.length < shape.gems; i++) {
      var cand = candidates[i];
      var tooClose = G.gems.some(function (g) {
        return Math.abs(g.cx - cand.x) + Math.abs(g.cy - cand.y) < 5;
      });
      if (tooClose) continue;
      claim(cand.x, cand.y);
      var centre = LL.cellCenter(cand.x, cand.y);
      G.gems.push({ x: centre.x, y: centre.y, cx: cand.x, cy: cand.y, taken: false });
    }
    G.gemsGot = 0;
    G.gemsTotal = G.gems.length;

    // Shadow wisps patrol far from the start.
    G.wisps = [];
    var guard = 0;
    while (G.wisps.length < shape.wisps && guard++ < 400) {
      var wx = Math.floor(rng() * maze.cols);
      var wy = Math.floor(rng() * maze.rows);
      if (distOf(wx, wy) < 9) continue;
      var wc = LL.cellCenter(wx, wy);
      G.wisps.push({
        x: wc.x, y: wc.y, phase: rng() * Math.PI * 2,
        path: [], pathIdx: 0, repathIn: rng() * 0.5,
        speed: Math.min(1.5 + level * 0.08, 2.25)
      });
    }

    // Thorn patches on ordinary floor cells.
    G.thorns = [];
    guard = 0;
    while (G.thorns.length < shape.thorns && guard++ < 400) {
      var tx = Math.floor(rng() * maze.cols);
      var ty = Math.floor(rng() * maze.rows);
      if (!free(tx, ty) || distOf(tx, ty) < 4) continue;
      claim(tx, ty);
      G.thorns.push({ tx: 2 * tx + 1, ty: 2 * ty + 1 });
    }

    G.player.x = G.start.x;
    G.player.y = G.start.y;
    G.player.dirX = 1;
    G.player.dirY = 0;
    G.player.moving = false;
    G.player.invuln = 0;
    G.hearts = 3;
    G.stamina = 1;
    G.exhausted = false;
    G.time = 0;
    G.steps = 0;
    G.distance = 0;
    G.particles = [];
    G.toast = '';
    G.clearStats = null;
    G.scoreAtLevelStart = G.score;
    revealAround(G.player.x, G.player.y, 3.1);
    snapCamera();
  }

  function snapCamera() {
    G.camX = G.player.x;
    G.camY = G.player.y;
    clampCamera();
  }

  function clampCamera() {
    var L = LL.Layout;
    var vw = L.viewW / L.tile, vh = L.viewH / L.tile;
    if (G.maze.tw <= vw) G.camX = G.maze.tw / 2;
    else G.camX = LL.clamp(G.camX, vw / 2, G.maze.tw - vw / 2);
    if (G.maze.th <= vh) G.camY = G.maze.th / 2;
    else G.camY = LL.clamp(G.camY, vh / 2, G.maze.th - vh / 2);
  }

  function toast(msg, seconds) {
    G.toast = msg;
    G.toastUntil = G.clock + (seconds || 2.6);
  }

  function burst(x, y, color, n, speed, size) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var v = speed * (0.35 + Math.random() * 0.85);
      G.particles.push({
        x: x, y: y,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.7,
        life: 0.9 + Math.random() * 0.7,
        maxLife: 1.6,
        size: size * (0.6 + Math.random() * 0.9),
        color: color, grav: 2.2
      });
    }
  }

  function confetti(x, y, n) {
    var colors = ['#ffd97a', '#63e6a4', '#4fd2f2', '#ff8fab', '#b478ff', '#ffffff'];
    for (var i = 0; i < n; i++) {
      G.particles.push({
        x: x + (Math.random() - 0.5) * 7,
        y: y - 1 - Math.random() * 4,
        vx: (Math.random() - 0.5) * 1.6,
        vy: 0.6 + Math.random() * 1.4,
        life: 2.4 + Math.random() * 2.2,
        maxLife: 4.6,
        size: 2.4 + Math.random() * 3.2,
        color: colors[i % colors.length],
        grav: -0.25
      });
    }
  }

  // ------------------------------------------------------- movement ----
  // Circle vs solid tiles, resolved one axis at a time so the player
  // slides along walls instead of sticking to them.
  function movePlayer(dx, dy) {
    var p = G.player, r = 0.32, maze = G.maze;
    var hit = false;
    function blocked(nx, ny) {
      var x0 = Math.floor(nx - r), x1 = Math.floor(nx + r);
      var y0 = Math.floor(ny - r), y1 = Math.floor(ny + r);
      for (var ty = y0; ty <= y1; ty++) {
        for (var tx = x0; tx <= x1; tx++) {
          if (!maze.isSolidTile(tx, ty)) continue;
          var nearX = LL.clamp(nx, tx, tx + 1);
          var nearY = LL.clamp(ny, ty, ty + 1);
          if (LL.dist2(nx, ny, nearX, nearY) < r * r) return true;
        }
      }
      return false;
    }
    if (dx !== 0) {
      if (!blocked(p.x + dx, p.y)) p.x += dx;
      else {
        var step = dx > 0 ? 0.02 : -0.02;
        while (!blocked(p.x + step, p.y)) p.x += step;
        hit = true;
      }
    }
    if (dy !== 0) {
      if (!blocked(p.x, p.y + dy)) p.y += dy;
      else {
        var stepY = dy > 0 ? 0.02 : -0.02;
        while (!blocked(p.x, p.y + stepY)) p.y += stepY;
        hit = true;
      }
    }
    return hit;
  }

  function onThorns() {
    var tx = Math.floor(G.player.x), ty = Math.floor(G.player.y);
    return G.thorns.some(function (t) { return t.tx === tx && t.ty === ty; });
  }

  function updatePlayer(dt) {
    var p = G.player;
    var v = LL.Input.moveVector();
    var m = LL.Input.mouse;
    var L = LL.Layout;
    if (v.x === 0 && v.y === 0 && m.down && m.x < L.viewW && m.y > L.hudH) {
      var sx = L.viewW / 2 + (p.x - G.camX) * L.tile;
      var sy = L.hudH + L.viewH / 2 + (p.y - G.camY) * L.tile;
      var dx = m.x - sx, dy = m.y - sy;
      var len = Math.hypot(dx, dy);
      if (len > 26) { v = { x: dx / len, y: dy / len }; }
    }
    var wantSprint = LL.Input.sprintHeld() && !G.exhausted && G.stamina > 0.02;
    var sprinting = wantSprint && (v.x !== 0 || v.y !== 0);
    if (sprinting) {
      G.stamina = Math.max(0, G.stamina - dt * 0.3);
      if (G.stamina <= 0.02) G.exhausted = true;
    } else {
      G.stamina = Math.min(1, G.stamina + dt * 0.17);
      if (G.exhausted && G.stamina > 0.3) G.exhausted = false;
    }
    var thorny = onThorns();
    if (thorny) {
      G.stamina = Math.max(0, G.stamina - dt * 0.22);
      if (G.clock > G.thornCooldown) {
        G.thornCooldown = G.clock + 1.6;
        LL.Audio.thorn();
        toast('🌿 Thorns! 荆棘扎脚，体力在掉');
      }
    }
    var speed = (sprinting ? 5.3 : 3.45) * (thorny ? 0.55 : 1);
    p.moving = v.x !== 0 || v.y !== 0;
    if (p.moving) {
      p.dirX = v.x;
      p.dirY = v.y;
      var beforeX = p.x, beforeY = p.y;
      var hit = movePlayer(v.x * speed * dt, v.y * speed * dt);
      var moved = Math.hypot(p.x - beforeX, p.y - beforeY);
      G.distance += moved;
      G.steps = Math.floor(G.distance * 1.6);
      p.walkPhase += moved * 5.2;
      if (moved > 0.001 && G.distance > G.stepSoundAt) {
        G.stepSoundAt = G.distance + (sprinting ? 0.55 : 0.42);
        LL.Audio.step(sprinting);
      }
      if (hit && moved < speed * dt * 0.25 && G.clock > G.bumpCooldown) {
        G.bumpCooldown = G.clock + 0.45;
        LL.Audio.bump();
      }
    }
    if (p.invuln > 0) p.invuln -= dt;
    revealAround(p.x, p.y, 3.1);
  }

  // ---------------------------------------------------------- wisps ----
  function wispRepath(w) {
    var maze = G.maze;
    var from = LL.cellOf(maze, w.x, w.y);
    var toPlayer = LL.cellOf(maze, G.player.x, G.player.y);
    var near = Math.hypot(w.x - G.player.x, w.y - G.player.y) < 5.2;
    var target;
    if (near) {
      target = toPlayer;
      if (Math.random() < 0.25) LL.Audio.wispNear();
    } else {
      target = {
        x: Math.floor(Math.random() * maze.cols),
        y: Math.floor(Math.random() * maze.rows)
      };
    }
    var cells = LL.findPath(maze, from.x, from.y, target.x, target.y);
    w.path = cells.slice(1).map(function (c) { return LL.cellCenter(c.x, c.y); });
    w.pathIdx = 0;
    w.repathIn = near ? 0.55 : 2.5 + Math.random() * 2;
  }

  function updateWisps(dt) {
    for (var i = 0; i < G.wisps.length; i++) {
      var w = G.wisps[i];
      w.repathIn -= dt;
      if (w.repathIn <= 0 || w.pathIdx >= w.path.length) wispRepath(w);
      var wp = w.path[w.pathIdx];
      if (!wp) continue;
      var dx = wp.x - w.x, dy = wp.y - w.y;
      var len = Math.hypot(dx, dy);
      if (len < 0.12) { w.pathIdx++; continue; }
      w.x += (dx / len) * w.speed * dt;
      w.y += (dy / len) * w.speed * dt;
      if (G.player.invuln <= 0 &&
          LL.dist2(w.x, w.y, G.player.x, G.player.y) < 0.55 * 0.55) {
        hurtPlayer(w);
      }
    }
  }

  function hurtPlayer(w) {
    G.hearts--;
    G.player.invuln = 1.7;
    G.score = Math.max(0, G.score - 50);
    LL.Audio.hurt();
    burst(G.player.x, G.player.y, '#b478ff', 22, 2.6, 3.4);
    var dx = G.player.x - w.x, dy = G.player.y - w.y;
    var len = Math.hypot(dx, dy) || 1;
    movePlayer((dx / len) * 0.9, (dy / len) * 0.9);
    if (G.hearts <= 0) {
      G.state = 'over';
      LL.Audio.lose();
    } else {
      toast('👻 Shadow wisp! 被影怪撞了 ♥×' + G.hearts);
    }
  }

  // --------------------------------------------------------- pickups ----
  function updatePickups() {
    var p = G.player;
    for (var i = 0; i < G.gems.length; i++) {
      var gem = G.gems[i];
      if (!gem.taken && LL.dist2(p.x, p.y, gem.x, gem.y) < 0.55 * 0.55) {
        gem.taken = true;
        G.gemsGot++;
        G.score += 150;
        LL.Audio.gem(G.gemsGot);
        burst(gem.x, gem.y, '#6ee6ff', 20, 2.2, 3.2);
        toast('◆ Moon gem 月光宝石 ' + G.gemsGot + '/' + G.gemsTotal + '  +150');
      }
    }
    if (!G.key.taken && LL.dist2(p.x, p.y, G.key.x, G.key.y) < 0.6 * 0.6) {
      G.key.taken = true;
      G.hasKey = true;
      G.score += 300;
      LL.Audio.key();
      burst(G.key.x, G.key.y, '#ffd97a', 30, 2.8, 3.6);
      toast('🔑 Golden key! 拿到金钥匙，去出口大门 +300', 3.4);
    }
    if (LL.dist2(p.x, p.y, G.exit.x, G.exit.y) < 0.62 * 0.62) {
      if (G.hasKey) clearLevel();
      else if (G.clock > G.lockedCooldown) {
        G.lockedCooldown = G.clock + 2.2;
        LL.Audio.locked();
        toast('🔒 Locked! 出口锁着，先找金钥匙');
      }
    }
  }

  function clearLevel() {
    var explored = Math.round(100 * G.exploredFloor / G.floorTiles);
    var timeBonus = Math.max(0, Math.round(700 - G.time * 2.5));
    var bonus = 1000 + G.hearts * 200 + explored * 5 + timeBonus;
    G.score += bonus;
    G.clearStats = { levelScore: bonus, timeBonus: timeBonus };
    G.state = 'clear';
    LL.Audio.gate();
    LL.Audio.win();
    confetti(G.exit.x, G.exit.y, 130);
    burst(G.exit.x, G.exit.y, '#8ff0b8', 36, 3.2, 3.6);
  }

  function updateParticles(dt) {
    for (var i = G.particles.length - 1; i >= 0; i--) {
      var pt = G.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { G.particles.splice(i, 1); continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += (pt.grav || 0) * dt;
      pt.vx *= 0.985;
    }
  }

  // ------------------------------------------------------------ flow ----
  function doAction(action) {
    LL.Audio.click();
    if (action === 'start') {
      G.score = 0;
      G.runs = 1;
      G.seedOffset = 0;
      setupLevel(1);
      G.state = 'play';
      toast('🏮 Find the golden key 找金钥匙！', 3);
    } else if (action === 'next') {
      setupLevel(G.level + 1);
      G.state = 'play';
      toast('🏮 Level ' + G.level + ' — bigger maze! 迷宫变大了', 3);
    } else if (action === 'retry' || action === 'restart') {
      G.runs++;
      G.seedOffset += 77;
      G.score = G.scoreAtLevelStart;
      setupLevel(G.level);
      G.state = 'play';
      toast('↻ Run ' + G.runs + ' — try again 再来一局', 2.6);
    } else if (action === 'resume') {
      G.state = 'play';
    }
  }

  function handleKeys() {
    var pressed = LL.Input.takePressed();
    for (var i = 0; i < pressed.length; i++) {
      var code = pressed[i];
      if (code === 'KeyM') {
        toast(LL.Audio.toggleMute() ? '🔇 Sound off 声音关' : '🔊 Sound on 声音开', 1.6);
      } else if (G.state === 'cover' && (code === 'Enter' || code === 'Space')) {
        doAction('start');
      } else if (G.state === 'play' && (code === 'KeyP' || code === 'Escape')) {
        G.state = 'pause';
      } else if (G.state === 'pause' && (code === 'KeyP' || code === 'Escape' || code === 'Enter')) {
        G.state = 'play';
      } else if ((G.state === 'play' || G.state === 'pause') && code === 'KeyR') {
        doAction('restart');
      } else if (G.state === 'clear' && (code === 'Enter' || code === 'Space')) {
        doAction('next');
      } else if (G.state === 'over' && (code === 'Enter' || code === 'Space' || code === 'KeyR')) {
        doAction('retry');
      }
    }
    if (LL.Input.takeClick()) {
      var m = LL.Input.mouse;
      for (var j = 0; j < G.buttons.length; j++) {
        var b = G.buttons[j];
        if (m.x >= b.x && m.x <= b.x + b.w && m.y >= b.y && m.y <= b.y + b.h) {
          doAction(b.action);
          break;
        }
      }
    }
  }

  // ------------------------------------------- screenshot staging ----
  // ?shot=cover|play|exit|win&seed=1 stages a deterministic, good-looking
  // moment: part-filled map, believable timer/steps, loot in hand.
  function placeOnSolution(frac) {
    var idx = Math.min(G.solution.length - 1,
      Math.max(0, Math.round(frac * (G.solution.length - 1))));
    var cell = G.solution[idx];
    var centre = LL.cellCenter(cell.x, cell.y);
    G.player.x = centre.x;
    G.player.y = centre.y;
    var next = G.solution[Math.min(idx + 1, G.solution.length - 1)];
    G.player.dirX = Math.sign(next.x - cell.x) || 1;
    G.player.dirY = Math.sign(next.y - cell.y);
    return idx;
  }

  function stageShot(name) {
    if (name === 'cover') {
      setupLevel(2);
      G.state = 'cover';
      return;
    }
    setupLevel(2);
    G.runs = 2;
    if (name === 'play') {
      revealByDistance(G.bfs, 0.7);
      var idx = placeOnSolution(0.45);
      revealAround(G.player.x, G.player.y, 3.4);
      G.time = 83;
      G.steps = 214;
      G.score = 450;
      G.stamina = 0.72;
      G.gems[0].taken = true;
      if (G.gems[1]) G.gems[1].taken = true;
      G.gemsGot = Math.min(2, G.gemsTotal);
      var ahead = G.solution[Math.min(idx + 3, G.solution.length - 1)];
      var ac = LL.cellCenter(ahead.x, ahead.y);
      if (G.wisps[0]) { G.wisps[0].x = ac.x; G.wisps[0].y = ac.y; revealAround(ac.x, ac.y, 2.6); }
      toast('◆ Moon gem 月光宝石 ' + G.gemsGot + '/' + G.gemsTotal + '  +150', 9999);
      G.state = 'play';
    } else if (name === 'exit') {
      revealByDistance(G.bfs, 0.86);
      placeOnSolution(1);
      // step back two cells from the gate so it frames nicely
      var back = G.solution[Math.max(0, G.solution.length - 3)];
      var bc = LL.cellCenter(back.x, back.y);
      G.player.x = bc.x;
      G.player.y = bc.y;
      var last = G.solution[G.solution.length - 1];
      G.player.dirX = Math.sign(last.x - back.x) || 1;
      G.player.dirY = Math.sign(last.y - back.y);
      revealAround(G.player.x, G.player.y, 4.2);
      revealAround(G.exit.x, G.exit.y, 3.2);
      G.hasKey = true;
      G.key.taken = true;
      G.gems.forEach(function (g) { g.taken = true; });
      G.gemsGot = G.gemsTotal;
      G.time = 147;
      G.steps = 386;
      G.score = 1250;
      G.stamina = 0.85;
      toast('🔑 The gate is open! 出口大门开了', 9999);
      G.state = 'play';
    } else if (name === 'win') {
      revealByDistance(G.bfs, 0.92);
      placeOnSolution(1);
      revealAround(G.exit.x, G.exit.y, 4);
      G.hasKey = true;
      G.key.taken = true;
      G.gems.forEach(function (g) { g.taken = true; });
      G.gemsGot = G.gemsTotal;
      G.time = 158;
      G.steps = 402;
      G.score = 2990;
      G.clearStats = { levelScore: 1740, timeBonus: 305 };
      confetti(G.exit.x, G.exit.y, 150);
      G.state = 'clear';
    } else {
      G.state = 'cover';
    }
    snapCamera();
  }

  // ------------------------------------------------------------- loop ----
  setupLevel(1);
  if (shotName) stageShot(shotName);

  var last = performance.now();
  function frame(nowMs) {
    var dt = Math.min(0.033, (nowMs - last) / 1000);
    last = nowMs;
    G.clock += dt;
    handleKeys();
    if (G.state === 'play' && !G.shotMode) {
      G.time += dt;
      updatePlayer(dt);
      updateWisps(dt);
      updatePickups();
      // camera eases after the player
      G.camX += (G.player.x - G.camX) * Math.min(1, dt * 6);
      G.camY += (G.player.y - G.camY) * Math.min(1, dt * 6);
      clampCamera();
    }
    if (G.state !== 'pause' && G.state !== 'cover' && !G.shotMode) {
      updateParticles(dt);
    }
    LL.Render.draw(ctx, G, nowMs / 1000);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
