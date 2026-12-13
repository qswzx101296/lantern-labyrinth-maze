// Lantern Labyrinth — all drawing. Canvas 2D, no images: stone, moss,
// lantern light, shadow wisps and the filling map are painted from
// shapes and gradients every frame. Layout: a top HUD bar, the maze
// view on the left, and a map/stats panel on the right.
'use strict';

LL.Layout = {
  W: 1280, H: 720,
  hudH: 64,
  viewX: 0, viewY: 64, viewW: 940, viewH: 656,
  panelX: 940, panelW: 340,
  tile: 54
};

var FONT = 'Georgia, "Microsoft YaHei", "PingFang SC", serif';
var GOLD = '#d8b25a';
var PARCH = '#e8dcc0';

function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  var m = Math.floor(sec / 60), s = sec % 60;
  return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
}
LL.fmtTime = fmtTime;

function exploredPct(G) {
  if (!G.floorTiles) return 0;
  return Math.round(100 * G.exploredFloor / G.floorTiles);
}

// ------------------------------------------------------------ tiles ----
function drawFloorTile(ctx, G, tx, ty, px, py, T) {
  var h = LL.hash2(tx, ty, 11);
  var checker = (tx + ty) % 2 === 0;
  var g = ctx.createLinearGradient(px, py, px, py + T);
  if (checker) { g.addColorStop(0, '#3d4a63'); g.addColorStop(1, '#323e55'); }
  else { g.addColorStop(0, '#36435c'); g.addColorStop(1, '#2c3750'); }
  ctx.fillStyle = g;
  ctx.fillRect(px, py, T + 1, T + 1);
  ctx.strokeStyle = 'rgba(10,14,28,0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
  // speckles and the odd crack, stable per tile
  ctx.fillStyle = 'rgba(220,228,245,0.10)';
  for (var i = 0; i < 3; i++) {
    var sx = px + 6 + LL.hash2(tx, ty, 20 + i) * (T - 12);
    var sy = py + 6 + LL.hash2(tx, ty, 30 + i) * (T - 12);
    ctx.fillRect(sx, sy, 2.5, 2.5);
  }
  if (h > 0.86) {
    ctx.strokeStyle = 'rgba(12,16,30,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    var cx = px + T * (0.25 + h * 0.4), cy = py + 8;
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 7, cy + T * 0.35);
    ctx.lineTo(cx - 4, cy + T * 0.62);
    ctx.lineTo(cx + 5, py + T - 7);
    ctx.stroke();
  }
  if (h < 0.10) { // a tuft of moss in the corner
    ctx.fillStyle = 'rgba(84,140,92,0.5)';
    ctx.beginPath();
    ctx.ellipse(px + 9, py + T - 8, 8, 4.5, 0, 0, Math.PI * 2);
    ctx.ellipse(px + 16, py + T - 6, 6, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWallTile(ctx, G, tx, ty, px, py, T, now) {
  var h = LL.hash2(tx, ty, 7);
  var g = ctx.createLinearGradient(px, py, px, py + T);
  g.addColorStop(0, '#5a6a8c');
  g.addColorStop(0.18, '#46587a');
  g.addColorStop(1, '#2e3c5c');
  ctx.fillStyle = g;
  ctx.fillRect(px, py, T + 1, T + 1);
  // lit top face gives the walls a little height
  ctx.fillStyle = 'rgba(196,214,245,0.28)';
  ctx.fillRect(px, py, T + 1, 7);
  ctx.fillStyle = 'rgba(8,12,24,0.45)';
  ctx.fillRect(px, py + T - 5, T + 1, 5);
  // brick courses, offset on alternate rows
  ctx.strokeStyle = 'rgba(14,20,38,0.65)';
  ctx.lineWidth = 1.6;
  var rows = 3;
  for (var r = 1; r < rows; r++) {
    var yy = py + (T * r) / rows;
    ctx.beginPath(); ctx.moveTo(px, yy); ctx.lineTo(px + T, yy); ctx.stroke();
  }
  var off = (ty % 2 === 0) ? 0 : T / 4;
  for (r = 0; r < rows; r++) {
    var y0 = py + (T * r) / rows, y1 = py + (T * (r + 1)) / rows;
    for (var vx = off; vx < T; vx += T / 2) {
      ctx.beginPath(); ctx.moveTo(px + vx, y0); ctx.lineTo(px + vx, y1); ctx.stroke();
    }
  }
  if (h > 0.78) { // moss creeping down the stone
    ctx.fillStyle = 'rgba(76,132,88,0.55)';
    ctx.beginPath();
    ctx.ellipse(px + T * (0.2 + h * 0.5), py + 10, 11, 6, 0, 0, Math.PI * 2);
    ctx.ellipse(px + T * (0.3 + h * 0.4), py + 17, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (h < 0.055 && !G.maze.isSolidTile(tx, ty + 1)) {
    drawTorch(ctx, px + T / 2, py + T * 0.62, now, tx * 3 + ty);
  }
}

function drawTorch(ctx, x, y, now, phase) {
  var flick = 0.85 + 0.15 * Math.sin(now * 11 + phase * 1.7) *
    Math.sin(now * 5.3 + phase);
  var glow = ctx.createRadialGradient(x, y - 8, 2, x, y - 8, 52 * flick);
  glow.addColorStop(0, 'rgba(255,190,90,0.5)');
  glow.addColorStop(1, 'rgba(255,140,40,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 56, y - 64, 112, 112);
  ctx.fillStyle = '#5a4028';
  ctx.fillRect(x - 2.5, y - 2, 5, 16);
  ctx.fillStyle = '#2c2c34';
  ctx.beginPath();
  ctx.moveTo(x - 7, y - 4); ctx.lineTo(x + 7, y - 4); ctx.lineTo(x + 3, y + 3);
  ctx.lineTo(x - 3, y + 3); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff9d3c';
  ctx.beginPath();
  ctx.ellipse(x, y - 13, 6.5 * flick, 11 * flick, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd97a';
  ctx.beginPath();
  ctx.ellipse(x, y - 10, 3.4 * flick, 6.5 * flick, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawFogTile(ctx, G, tx, ty, px, py, T) {
  var h = LL.hash2(tx, ty, 41);
  ctx.fillStyle = G.maze.isSolidTile(tx, ty) ? '#182242' : '#0e152c';
  ctx.fillRect(px, py, T + 1, T + 1);
  if (h > 0.72) {
    ctx.fillStyle = 'rgba(120,140,190,0.07)';
    ctx.beginPath();
    ctx.ellipse(px + T * h, py + T * (1 - h), T * 0.42, T * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------- sprites ----
function drawGem(ctx, x, y, now, phase) {
  var bob = Math.sin(now * 2.6 + phase) * 4;
  var squash = 0.55 + 0.45 * Math.abs(Math.cos(now * 2.2 + phase));
  var glow = ctx.createRadialGradient(x, y + bob, 2, x, y + bob, 34);
  glow.addColorStop(0, 'rgba(110,230,255,0.55)');
  glow.addColorStop(1, 'rgba(110,230,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 36, y + bob - 36, 72, 72);
  ctx.strokeStyle = 'rgba(150,235,255,0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(x, y + 17, 15, 5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(squash, 1);
  ctx.beginPath();
  ctx.moveTo(0, -17); ctx.lineTo(12, -4); ctx.lineTo(0, 17); ctx.lineTo(-12, -4);
  ctx.closePath();
  var g = ctx.createLinearGradient(0, -17, 0, 17);
  g.addColorStop(0, '#c8f6ff'); g.addColorStop(0.5, '#4fd2f2'); g.addColorStop(1, '#1b7fb8');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(230,252,255,0.9)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-12, -4); ctx.lineTo(12, -4); ctx.moveTo(0, -17); ctx.lineTo(0, 17);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.stroke();
  ctx.restore();
}

function drawKey(ctx, x, y, now) {
  var bob = Math.sin(now * 2.2) * 4;
  var glow = ctx.createRadialGradient(x, y + bob, 2, x, y + bob, 44);
  glow.addColorStop(0, 'rgba(255,214,110,0.65)');
  glow.addColorStop(1, 'rgba(255,180,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - 46, y + bob - 46, 92, 92);
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(Math.sin(now * 1.6) * 0.22 - 0.5);
  ctx.strokeStyle = '#f2c14e';
  ctx.fillStyle = '#f2c14e';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(-11, 0, 9, 0, Math.PI * 2); ctx.stroke();
  ctx.fillRect(-3, -2.5, 26, 5);
  ctx.fillRect(15, 2, 5, 9);
  ctx.fillRect(23, 2, 5, 12);
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(-14, -4, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawGate(ctx, G, x, y, T, now) {
  var open = G.hasKey;
  var w = T * 1.5, h = T * 1.9;
  var x0 = x - w / 2, y0 = y - h + T * 0.55;
  // light spilling from the doorway
  var spill = ctx.createRadialGradient(x, y, 4, x, y, T * 2.1);
  spill.addColorStop(0, open ? 'rgba(140,255,190,0.5)' : 'rgba(255,214,110,0.34)');
  spill.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = spill;
  ctx.fillRect(x - T * 2.2, y - T * 2.2, T * 4.4, T * 4.4);
  // stone arch
  ctx.fillStyle = '#54658a';
  rr(ctx, x0, y0, w, h, 16); ctx.fill();
  ctx.fillStyle = '#42537a';
  rr(ctx, x0 + 7, y0 + 7, w - 14, h - 7, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(16,22,40,0.7)';
  ctx.lineWidth = 2;
  for (var i = 1; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(x0 + 4, y0 + (h * i) / 5);
    ctx.lineTo(x0 + 16, y0 + (h * i) / 5);
    ctx.moveTo(x0 + w - 16, y0 + (h * i) / 5);
    ctx.lineTo(x0 + w - 4, y0 + (h * i) / 5);
    ctx.stroke();
  }
  // doorway
  var dx = x0 + 16, dy = y0 + 20, dw = w - 32, dh = h - 20;
  ctx.beginPath();
  ctx.moveTo(dx, dy + dh);
  ctx.lineTo(dx, dy + 18);
  ctx.quadraticCurveTo(x, dy - 16, dx + dw, dy + 18);
  ctx.lineTo(dx + dw, dy + dh);
  ctx.closePath();
  if (open) {
    var pg = ctx.createLinearGradient(0, dy, 0, dy + dh);
    pg.addColorStop(0, '#d9ffe8');
    pg.addColorStop(0.55, '#63e6a4');
    pg.addColorStop(1, '#1d9e6b');
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    for (i = 0; i < 3; i++) {
      var yy = dy + dh - ((now * 46 + i * 34) % (dh + 20));
      ctx.beginPath();
      ctx.moveTo(dx + 4, yy);
      ctx.quadraticCurveTo(x, yy - 12, dx + dw - 4, yy);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    ctx.fillStyle = '#241a12';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#4a3421';
    for (i = 0; i < 4; i++) ctx.fillRect(dx + 3 + i * (dw / 4), dy - 6, dw / 4 - 5, dh + 8);
    ctx.fillStyle = '#2e2e38';
    ctx.fillRect(dx, dy + dh * 0.34, dw, 9);
    ctx.fillRect(dx, dy + dh * 0.72, dw, 9);
    ctx.restore();
    // padlock
    ctx.strokeStyle = '#f2c14e';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y - 6, 9, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#f2c14e';
    rr(ctx, x - 12, y - 7, 24, 20, 4); ctx.fill();
    ctx.fillStyle = '#5a3d10';
    ctx.beginPath(); ctx.arc(x, y + 1, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(x - 1.8, y + 1, 3.6, 7);
  }
  // EXIT sign (below the arch when the gate hugs the top of the view)
  var signY = (y0 - 26 < 72) ? y + T * 0.72 : y0 - 26;
  ctx.fillStyle = '#1c2745';
  rr(ctx, x - 34, signY, 68, 24, 6); ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.6;
  rr(ctx, x - 34, signY, 68, 24, 6); ctx.stroke();
  ctx.fillStyle = open ? '#8ff0b8' : GOLD;
  ctx.font = 'bold 15px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EXIT 出口', x, signY + 12);
}

function drawThorns(ctx, x, y, T, tx, ty) {
  ctx.strokeStyle = '#3f6b46';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  for (var i = 0; i < 7; i++) {
    var bx = x + 8 + LL.hash2(tx, ty, 60 + i) * (T - 16);
    var sway = (LL.hash2(tx, ty, 70 + i) - 0.5) * 14;
    ctx.beginPath();
    ctx.moveTo(bx, y + T - 6);
    ctx.quadraticCurveTo(bx + sway, y + T * 0.55, bx + sway * 1.6, y + 10 + (i % 3) * 5);
    ctx.stroke();
  }
  ctx.fillStyle = '#c94f6d';
  for (i = 0; i < 4; i++) {
    var fx = x + 10 + LL.hash2(tx, ty, 80 + i) * (T - 20);
    var fy = y + 14 + LL.hash2(tx, ty, 90 + i) * (T - 26);
    ctx.beginPath(); ctx.arc(fx, fy, 3, 0, Math.PI * 2); ctx.fill();
  }
}

function drawWisp(ctx, x, y, now, phase) {
  var bob = Math.sin(now * 3 + phase) * 4;
  var aura = ctx.createRadialGradient(x, y + bob, 2, x, y + bob, 46);
  aura.addColorStop(0, 'rgba(150,90,255,0.4)');
  aura.addColorStop(1, 'rgba(90,40,180,0)');
  ctx.fillStyle = aura;
  ctx.fillRect(x - 48, y + bob - 48, 96, 96);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(x, y + 22, 15, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  var g = ctx.createLinearGradient(0, y - 24 + bob, 0, y + 22 + bob);
  g.addColorStop(0, '#4b3577');
  g.addColorStop(1, 'rgba(38,24,70,0.92)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - 17, y + 14 + bob);
  ctx.quadraticCurveTo(x - 19, y - 16 + bob, x, y - 24 + bob);
  ctx.quadraticCurveTo(x + 19, y - 16 + bob, x + 17, y + 14 + bob);
  for (var i = 0; i < 4; i++) {
    var wx = x + 17 - (i + 0.5) * (34 / 4);
    var wy = y + 14 + bob + ((i % 2 === 0) ? 8 : 1) + Math.sin(now * 6 + phase + i) * 2.5;
    ctx.quadraticCurveTo(wx + 4, wy, wx - 4, y + 14 + bob);
  }
  ctx.closePath();
  ctx.fill();
  // glowing eyes
  var blink = (Math.sin(now * 0.9 + phase * 2) > 0.96) ? 0.15 : 1;
  ctx.fillStyle = '#ffdf6b';
  ctx.beginPath();
  ctx.ellipse(x - 6.5, y - 6 + bob, 3.2, 4.4 * blink, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 6.5, y - 6 + bob, 3.2, 4.4 * blink, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,150,190,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y + 4 + bob, 4.5, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
}

function drawPlayer(ctx, G, x, y, now) {
  var p = G.player;
  if (p.invuln > 0 && Math.floor(now * 14) % 2 === 0) ctx.globalAlpha = 0.45;
  var bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * 3.5 : Math.sin(now * 2.2) * 1.2;
  var face = p.dirX < -0.2 ? -1 : 1;
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(x, y + 21, 16, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // cloak
  var sway = p.moving ? Math.sin(p.walkPhase) * 3 : 0;
  var g = ctx.createLinearGradient(0, y - 26, 0, y + 22);
  g.addColorStop(0, '#2e8b8b');
  g.addColorStop(1, '#175e66');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - 15, y + 20);
  ctx.quadraticCurveTo(x - 17, y - 12 - bob, x, y - 24 - bob);
  ctx.quadraticCurveTo(x + 17, y - 12 - bob, x + 15, y + 20);
  ctx.quadraticCurveTo(x + 7 + sway, y + 14, x + sway, y + 20);
  ctx.quadraticCurveTo(x - 7 + sway, y + 14, x - 15, y + 20);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,40,44,0.6)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // hood and face
  ctx.fillStyle = '#1f6f74';
  ctx.beginPath();
  ctx.arc(x, y - 17 - bob, 13.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4c99b';
  ctx.beginPath();
  ctx.arc(x + face * 1.5, y - 15 - bob, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#233044';
  ctx.beginPath();
  ctx.arc(x + face * 1.5 - 3.4, y - 16 - bob, 1.7, 0, Math.PI * 2);
  ctx.arc(x + face * 1.5 + 3.4, y - 16 - bob, 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#a86a4a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x + face * 1.5, y - 11.5 - bob, 3.4, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.stroke();
  // red scarf
  ctx.fillStyle = '#c94f4f';
  rr(ctx, x - 10, y - 7 - bob, 20, 6.5, 3); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - face * 8, y - 3 - bob);
  ctx.lineTo(x - face * (16 + (p.moving ? 4 : 0)), y + 7 - bob + sway);
  ctx.lineTo(x - face * 5, y + 8 - bob);
  ctx.closePath();
  ctx.fill();
  // arm reaching to the lantern
  var lx = x + face * 24, ly = y + 2 - bob + Math.sin(now * 3.1) * 1.6;
  ctx.strokeStyle = '#1f6f74';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + face * 10, y - 2 - bob);
  ctx.lineTo(lx, ly - 8);
  ctx.stroke();
  // lantern
  ctx.strokeStyle = '#3a3a44';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(lx, ly - 10, 4.5, Math.PI, 0); ctx.stroke();
  var lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, 17);
  lg.addColorStop(0, '#fff6cf');
  lg.addColorStop(0.55, '#ffd97a');
  lg.addColorStop(1, '#ff9d3c');
  ctx.fillStyle = lg;
  rr(ctx, lx - 7.5, ly - 9, 15, 19, 4); ctx.fill();
  ctx.strokeStyle = '#4a3421';
  ctx.lineWidth = 2.2;
  rr(ctx, lx - 7.5, ly - 9, 15, 19, 4); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(lx, ly - 9); ctx.lineTo(lx, ly + 10);
  ctx.stroke();
  ctx.fillStyle = '#4a3421';
  ctx.fillRect(lx - 9, ly - 13, 18, 4.5);
  ctx.fillRect(lx - 9, ly + 10, 18, 4);
  ctx.globalAlpha = 1;
  return { lanternX: lx, lanternY: ly };
}

// ------------------------------------------------------------- view ----
function drawMazeView(ctx, G, now) {
  var L = LL.Layout, T = L.tile, maze = G.maze;
  ctx.save();
  ctx.beginPath();
  ctx.rect(L.viewX, L.viewY, L.viewW, L.viewH);
  ctx.clip();
  ctx.fillStyle = '#0a0f22';
  ctx.fillRect(L.viewX, L.viewY, L.viewW, L.viewH);

  var camX = G.camX, camY = G.camY;
  var toPx = function (wx) { return L.viewX + L.viewW / 2 + (wx - camX) * T; };
  var toPy = function (wy) { return L.viewY + L.viewH / 2 + (wy - camY) * T; };
  var tx0 = Math.max(0, Math.floor(camX - L.viewW / (2 * T)) - 1);
  var tx1 = Math.min(maze.tw - 1, Math.ceil(camX + L.viewW / (2 * T)) + 1);
  var ty0 = Math.max(0, Math.floor(camY - L.viewH / (2 * T)) - 1);
  var ty1 = Math.min(maze.th - 1, Math.ceil(camY + L.viewH / (2 * T)) + 1);
  var tx, ty, px, py;

  for (ty = ty0; ty <= ty1; ty++) {
    for (tx = tx0; tx <= tx1; tx++) {
      px = toPx(tx); py = toPy(ty);
      if (!G.explored[ty * maze.tw + tx]) { drawFogTile(ctx, G, tx, ty, px, py, T); continue; }
      if (maze.isSolidTile(tx, ty)) drawWallTile(ctx, G, tx, ty, px, py, T, now);
      else drawFloorTile(ctx, G, tx, ty, px, py, T);
    }
  }
  // start marker
  px = toPx(G.start.x); py = toPy(G.start.y);
  ctx.strokeStyle = 'rgba(216,178,90,0.75)';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(px, py, 17, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 13px ' + FONT;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('START', px, py + 30);

  for (var i = 0; i < G.thorns.length; i++) {
    var th = G.thorns[i];
    if (G.explored[th.ty * maze.tw + th.tx]) {
      drawThorns(ctx, toPx(th.tx), toPy(th.ty), T, th.tx, th.ty);
    }
  }
  // exit gate (drawn even through fog once its tile is explored)
  var ex = toPx(G.exit.x), ey = toPy(G.exit.y);
  if (G.explored[Math.floor(G.exit.y) * maze.tw + Math.floor(G.exit.x)]) {
    drawGate(ctx, G, ex, ey, T, now);
  }
  for (i = 0; i < G.gems.length; i++) {
    var gem = G.gems[i];
    if (!gem.taken && G.explored[Math.floor(gem.y) * maze.tw + Math.floor(gem.x)]) {
      drawGem(ctx, toPx(gem.x), toPy(gem.y), now, i * 1.7);
    }
  }
  if (!G.key.taken && G.explored[Math.floor(G.key.y) * maze.tw + Math.floor(G.key.x)]) {
    drawKey(ctx, toPx(G.key.x), toPy(G.key.y), now);
  }
  for (i = 0; i < G.wisps.length; i++) {
    var w = G.wisps[i];
    if (G.explored[Math.floor(w.y) * maze.tw + Math.floor(w.x)]) {
      drawWisp(ctx, toPx(w.x), toPy(w.y), now, w.phase);
    }
  }
  var pp = drawPlayer(ctx, G, toPx(G.player.x), toPy(G.player.y), now);

  // particles (pickup bursts, confetti, drifting spores)
  for (i = 0; i < G.particles.length; i++) {
    var pt = G.particles[i];
    ctx.globalAlpha = LL.clamp(pt.life / pt.maxLife, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(toPx(pt.x), toPy(pt.y), pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // lantern darkness: bright pool around the player, explored stone
  // fading into gloom at the edges of the view
  var lx = pp.lanternX, ly = pp.lanternY;
  var flick = 1 + 0.03 * Math.sin(now * 9.2) * Math.sin(now * 3.7);
  var dark = ctx.createRadialGradient(lx, ly, T * 1.1, lx, ly, T * 7.6 * flick);
  dark.addColorStop(0, 'rgba(6,8,20,0)');
  dark.addColorStop(0.45, 'rgba(6,8,20,0.05)');
  dark.addColorStop(0.78, 'rgba(6,8,20,0.34)');
  dark.addColorStop(1, 'rgba(4,6,16,0.68)');
  ctx.fillStyle = dark;
  ctx.fillRect(L.viewX, L.viewY, L.viewW, L.viewH);
  var warm = ctx.createRadialGradient(lx, ly, 2, lx, ly, T * 3.4 * flick);
  warm.addColorStop(0, 'rgba(255,196,96,0.30)');
  warm.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(lx - T * 3.6, ly - T * 3.6, T * 7.2, T * 7.2);

  // fireflies drifting in the gloom
  for (i = 0; i < 26; i++) {
    var fx = L.viewX + ((LL.hash2(i, 3, 5) * L.viewW + now * (6 + i % 5)) % L.viewW);
    var fy = L.viewY + ((LL.hash2(i, 8, 9) * L.viewH + Math.sin(now * 0.7 + i * 2.1) * 22 + L.viewH) % L.viewH);
    var tw = 0.35 + 0.65 * Math.abs(Math.sin(now * 1.4 + i * 1.93));
    ctx.fillStyle = 'rgba(255,226,150,' + (0.5 * tw).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(fx, fy, 2, 0, Math.PI * 2); ctx.fill();
  }

  // compass arrow toward the current objective
  if (G.state === 'play') {
    var target = G.hasKey ? G.exit : G.key;
    var ang = Math.atan2(target.y - G.player.y, target.x - G.player.x);
    var ax = toPx(G.player.x) + Math.cos(ang) * 46;
    var ay = toPy(G.player.y) + Math.sin(ang) * 46;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.fillStyle = G.hasKey ? 'rgba(143,240,184,0.95)' : 'rgba(242,193,78,0.95)';
    ctx.beginPath();
    ctx.moveTo(11, 0); ctx.lineTo(-7, -6.5); ctx.lineTo(-3, 0); ctx.lineTo(-7, 6.5);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// -------------------------------------------------------------- HUD ----
function drawHeart(ctx, x, y, full) {
  ctx.fillStyle = full ? '#e5536b' : 'rgba(120,130,160,0.35)';
  ctx.beginPath();
  ctx.moveTo(x, y + 9);
  ctx.bezierCurveTo(x - 13, y - 3, x - 7, y - 13, x, y - 5);
  ctx.bezierCurveTo(x + 7, y - 13, x + 13, y - 3, x, y + 9);
  ctx.fill();
  if (full) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.arc(x - 4.5, y - 6, 2.4, 0, Math.PI * 2); ctx.fill();
  }
}

function hudStat(ctx, x, label, value, color) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(200,212,238,0.75)';
  ctx.font = '12px ' + FONT;
  ctx.fillText(label, x, 18);
  ctx.fillStyle = color || '#ffffff';
  ctx.font = 'bold 24px ' + FONT;
  ctx.fillText(value, x, 43);
}

function drawHud(ctx, G) {
  var L = LL.Layout;
  var g = ctx.createLinearGradient(0, 0, 0, L.hudH);
  g.addColorStop(0, '#1d2a4d');
  g.addColorStop(1, '#121c36');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, L.W, L.hudH);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, L.hudH - 2, L.W, 2);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 21px ' + FONT;
  ctx.fillText('🏮 Lantern Labyrinth 提灯迷宫', 18, 32);

  hudStat(ctx, 418, 'TIME 计时', fmtTime(G.time), '#ffe9a8');
  hudStat(ctx, 522, 'STEPS 步数', String(G.steps));
  hudStat(ctx, 628, 'LEVEL 关卡', String(G.level));
  hudStat(ctx, 712, 'RUN 局数', String(G.runs));
  hudStat(ctx, 788, 'SCORE 分数', String(G.score), '#8ff0b8');

  // hearts, stamina, loot on the right of the bar
  for (var i = 0; i < 3; i++) drawHeart(ctx, 918 + i * 30, 24, i < G.hearts);
  ctx.fillStyle = 'rgba(200,212,238,0.75)';
  ctx.font = '12px ' + FONT;
  ctx.textAlign = 'left';
  ctx.fillText('STAMINA 体力', 902, 45);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  rr(ctx, 902, 52, 92, 7, 3.5); ctx.fill();
  ctx.fillStyle = G.stamina > 0.25 ? '#63e6a4' : '#e5536b';
  if (G.stamina > 0.01) { rr(ctx, 902, 52, 92 * G.stamina, 7, 3.5); ctx.fill(); }

  ctx.font = 'bold 19px ' + FONT;
  ctx.fillStyle = '#9beaff';
  ctx.fillText('◆ ' + G.gemsGot + '/' + G.gemsTotal, 1018, 24);
  ctx.fillStyle = G.hasKey ? '#f2c14e' : 'rgba(200,212,238,0.45)';
  ctx.fillText(G.hasKey ? '🔑 KEY ✓' : '🔑 KEY ?', 1018, 48);
  ctx.fillStyle = 'rgba(200,212,238,0.8)';
  ctx.font = '14px ' + FONT;
  ctx.textAlign = 'right';
  ctx.fillText(LL.Audio.isMuted() ? 'M 声音:关' : 'M 声音:开', 1262, 24);
  ctx.fillText('P 暂停 · R 重开', 1262, 47);
}

// --------------------------------------------------------- side panel ----
function drawPanel(ctx, G, now) {
  var L = LL.Layout, maze = G.maze;
  var x0 = L.panelX;
  var g = ctx.createLinearGradient(x0, L.hudH, x0 + L.panelW, L.H);
  g.addColorStop(0, '#182444');
  g.addColorStop(1, '#101830');
  ctx.fillStyle = g;
  ctx.fillRect(x0, L.hudH, L.panelW, L.H - L.hudH);
  ctx.fillStyle = 'rgba(216,178,90,0.6)';
  ctx.fillRect(x0, L.hudH, 2, L.H - L.hudH);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 20px ' + FONT;
  ctx.fillText('✦ MAP 地图', x0 + 22, L.hudH + 30);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8ff0b8';
  ctx.font = 'bold 20px ' + FONT;
  ctx.fillText(exploredPct(G) + '%', x0 + L.panelW - 22, L.hudH + 30);
  ctx.fillStyle = 'rgba(200,212,238,0.8)';
  ctx.font = '13px ' + FONT;
  ctx.fillText('explored 已探索', x0 + L.panelW - 22, L.hudH + 52);

  // minimap: only explored tiles are inked in, so the map visibly
  // fills as the lantern-bearer walks
  var mapX = x0 + 22, mapY = L.hudH + 68, mapW = L.panelW - 44, mapH = 308;
  ctx.fillStyle = '#0a1020';
  rr(ctx, mapX - 6, mapY - 6, mapW + 12, mapH + 12, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(216,178,90,0.55)';
  ctx.lineWidth = 1.6;
  rr(ctx, mapX - 6, mapY - 6, mapW + 12, mapH + 12, 10); ctx.stroke();
  var ts = Math.min(mapW / maze.tw, mapH / maze.th);
  var ox = mapX + (mapW - ts * maze.tw) / 2;
  var oy = mapY + (mapH - ts * maze.th) / 2;
  var tx, ty;
  for (ty = 0; ty < maze.th; ty++) {
    for (tx = 0; tx < maze.tw; tx++) {
      if (!G.explored[ty * maze.tw + tx]) continue;
      ctx.fillStyle = maze.isSolidTile(tx, ty) ? '#54658a' : '#cdbd93';
      ctx.fillRect(ox + tx * ts, oy + ty * ts, ts + 0.6, ts + 0.6);
    }
  }
  var dot = function (wx, wy, color, r) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + wx * ts, oy + wy * ts, r, 0, Math.PI * 2);
    ctx.fill();
  };
  var i;
  for (i = 0; i < G.gems.length; i++) {
    if (!G.gems[i].taken &&
        G.explored[Math.floor(G.gems[i].y) * maze.tw + Math.floor(G.gems[i].x)]) {
      dot(G.gems[i].x, G.gems[i].y, '#35c8ee', 3.4);
    }
  }
  if (!G.key.taken &&
      G.explored[Math.floor(G.key.y) * maze.tw + Math.floor(G.key.x)]) {
    dot(G.key.x, G.key.y, '#f2c14e', 4);
  }
  if (G.explored[Math.floor(G.exit.y) * maze.tw + Math.floor(G.exit.x)] || G.hasKey) {
    dot(G.exit.x, G.exit.y, '#2ee66b', 5);
    ctx.strokeStyle = 'rgba(46,230,107,0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(ox + G.exit.x * ts, oy + G.exit.y * ts, 8 + Math.sin(now * 4) * 1.6, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (i = 0; i < G.wisps.length; i++) {
    var w = G.wisps[i];
    if (G.explored[Math.floor(w.y) * maze.tw + Math.floor(w.x)]) {
      dot(w.x, w.y, '#b478ff', 3.6);
    }
  }
  dot(G.start.x, G.start.y, '#ffffff', 3);
  // player marker with a soft pulse
  ctx.fillStyle = 'rgba(255,217,122,0.35)';
  ctx.beginPath();
  ctx.arc(ox + G.player.x * ts, oy + G.player.y * ts, 9 + Math.sin(now * 4) * 2, 0, Math.PI * 2);
  ctx.fill();
  dot(G.player.x, G.player.y, '#ffd97a', 4.6);
  ctx.strokeStyle = '#7a5210';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(ox + G.player.x * ts, oy + G.player.y * ts, 4.6, 0, Math.PI * 2);
  ctx.stroke();

  // objective + legend + controls under the map
  var ly = mapY + mapH + 34;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 17px ' + FONT;
  var objective = G.hasKey
    ? '🔑 Got the key — reach the EXIT!'
    : '🔑 Find the golden key 金钥匙';
  ctx.fillText(objective, x0 + 22, ly);
  ctx.fillStyle = 'rgba(220,228,245,0.92)';
  ctx.font = '15px ' + FONT;
  ctx.fillText(G.hasKey
    ? '拿到钥匙了，去出口大门！'
    : '◆ Collect moon gems 月光宝石 ' + G.gemsGot + '/' + G.gemsTotal, x0 + 22, ly + 26);

  var legend = [
    ['#ffd97a', 'You 你'], ['#2ee66b', 'Exit 出口'],
    ['#f2c14e', 'Key 钥匙'], ['#35c8ee', 'Gem 宝石'],
    ['#b478ff', 'Shadow wisp 影怪'], ['#ffffff', 'Start 起点']
  ];
  ctx.font = '14px ' + FONT;
  for (i = 0; i < legend.length; i++) {
    var lx = x0 + 30 + (i % 2) * 158;
    var lyy = ly + 58 + Math.floor(i / 2) * 26;
    ctx.fillStyle = legend[i][0];
    ctx.beginPath(); ctx.arc(lx, lyy, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(220,228,245,0.92)';
    ctx.fillText(legend[i][1], lx + 12, lyy);
  }

  ctx.fillStyle = 'rgba(170,184,216,0.85)';
  ctx.font = '14px ' + FONT;
  var cy = ly + 148;
  ctx.fillText('WASD / ←↑↓→ 移动 · Shift 疾跑', x0 + 22, cy);
  ctx.fillText('Hold mouse 按住鼠标也可走动', x0 + 22, cy + 24);
  ctx.fillText('Avoid wisps & thorns 躲开影怪和荆棘', x0 + 22, cy + 48);
}

// ----------------------------------------------------------- overlays ----
function button(ctx, G, x, y, w, h, label, action, primary) {
  var m = LL.Input.mouse;
  var hover = m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
  var g = ctx.createLinearGradient(0, y, 0, y + h);
  if (primary) {
    g.addColorStop(0, hover ? '#f6d67c' : '#eec25e');
    g.addColorStop(1, hover ? '#e0aa3e' : '#c99634');
  } else {
    g.addColorStop(0, hover ? '#33477a' : '#26365e');
    g.addColorStop(1, hover ? '#26365e' : '#1b2949');
  }
  ctx.fillStyle = g;
  rr(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = primary ? '#8a6414' : 'rgba(216,178,90,0.7)';
  ctx.lineWidth = 1.8;
  rr(ctx, x, y, w, h, 12); ctx.stroke();
  ctx.fillStyle = primary ? '#3d2c07' : PARCH;
  ctx.font = 'bold 20px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  G.buttons.push({ x: x, y: y, w: w, h: h, action: action });
}

function panelBox(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(13,20,42,0.94)';
  rr(ctx, x, y, w, h, 20); ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.4;
  rr(ctx, x, y, w, h, 20); ctx.stroke();
  ctx.strokeStyle = 'rgba(216,178,90,0.35)';
  ctx.lineWidth = 1.2;
  rr(ctx, x + 8, y + 8, w - 16, h - 16, 15); ctx.stroke();
}

// Whole-maze backdrop for the cover: the labyrinth itself, dimmed,
// with the lantern's warm pool drifting over it.
function drawCoverBackdrop(ctx, G, now) {
  var L = LL.Layout, maze = G.maze;
  ctx.fillStyle = '#0a0f22';
  ctx.fillRect(0, 0, L.W, L.H);
  var ts = Math.min((L.W - 40) / maze.tw, (L.H - 40) / maze.th);
  var ox = (L.W - ts * maze.tw) / 2, oy = (L.H - ts * maze.th) / 2;
  var tx, ty;
  for (ty = 0; ty < maze.th; ty++) {
    for (tx = 0; tx < maze.tw; tx++) {
      var px = ox + tx * ts, py = oy + ty * ts;
      if (maze.isSolidTile(tx, ty)) {
        ctx.fillStyle = (tx + ty) % 2 ? '#4a5f8a' : '#52688f';
        ctx.fillRect(px, py, ts + 0.7, ts + 0.7);
        ctx.fillStyle = 'rgba(196,214,245,0.20)';
        ctx.fillRect(px, py, ts + 0.7, 3);
      } else {
        ctx.fillStyle = (tx + ty) % 2 ? '#222e4c' : '#273453';
        ctx.fillRect(px, py, ts + 0.7, ts + 0.7);
      }
    }
  }
  // exit + key + gems glinting in the dark
  var glint = function (wx, wy, color, r) {
    var gx = ox + wx * ts, gy = oy + wy * ts;
    var g = ctx.createRadialGradient(gx, gy, 1, gx, gy, r * 4);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(gx - r * 4, gy - r * 4, r * 8, r * 8);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(gx, gy, r, 0, Math.PI * 2); ctx.fill();
  };
  glint(G.exit.x, G.exit.y, 'rgba(80,255,150,0.95)', 6);
  glint(G.key.x, G.key.y, 'rgba(242,193,78,0.95)', 5);
  for (var i = 0; i < G.gems.length; i++) {
    glint(G.gems[i].x, G.gems[i].y, 'rgba(110,230,255,0.9)', 4.4);
  }
  glint(G.start.x, G.start.y, 'rgba(255,217,122,0.95)', 5.5);
  var driftX = L.W / 2 + Math.cos(now * 0.24) * 300;
  var driftY = L.H / 2 + Math.sin(now * 0.31) * 170;
  var warm = ctx.createRadialGradient(driftX, driftY, 10, driftX, driftY, 380);
  warm.addColorStop(0, 'rgba(255,196,96,0.20)');
  warm.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, L.W, L.H);
  var vig = ctx.createRadialGradient(L.W / 2, L.H / 2, 260, L.W / 2, L.H / 2, 820);
  vig.addColorStop(0, 'rgba(4,6,16,0.18)');
  vig.addColorStop(1, 'rgba(4,6,16,0.78)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, L.W, L.H);
}

function drawCover(ctx, G, now) {
  var L = LL.Layout;
  drawCoverBackdrop(ctx, G, now);
  var w = 660, h = 520, x = (L.W - w) / 2, y = (L.H - h) / 2;
  panelBox(ctx, x, y, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 58px ' + FONT;
  ctx.fillText('🏮 Lantern Labyrinth', L.W / 2, y + 72);
  ctx.fillStyle = PARCH;
  ctx.font = 'bold 34px ' + FONT;
  ctx.fillText('提 灯 迷 宫', L.W / 2, y + 126);
  ctx.fillStyle = 'rgba(220,228,245,0.95)';
  ctx.font = '19px ' + FONT;
  ctx.fillText('Carry your lantern into the stone maze.', L.W / 2, y + 172);
  ctx.fillText('Find the golden key, gather moon gems,', L.W / 2, y + 200);
  ctx.fillText('dodge the shadow wisps — and reach the EXIT gate.', L.W / 2, y + 228);
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '18px ' + FONT;
  ctx.fillText('提着灯笼走进石迷宫：找金钥匙、收集月光宝石，', L.W / 2, y + 264);
  ctx.fillText('躲开影怪，走到出口大门。地图会随探索一点点填满。', L.W / 2, y + 292);

  ctx.fillStyle = 'rgba(200,212,238,0.92)';
  ctx.font = '17px ' + FONT;
  var lines = [
    'WASD / Arrows 移动    Shift 疾跑（耗体力）',
    'Hold mouse 按住鼠标走动    P 暂停 · R 重开 · M 静音',
    'Every run is timed & step-counted  每局计时又计步'
  ];
  for (var i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], L.W / 2, y + 336 + i * 30);
  }
  button(ctx, G, L.W / 2 - 150, y + h - 78, 300, 54, '▶  Start 开始探索', 'start', true);
}

function statRows(ctx, rows, cx, y) {
  ctx.font = '20px ' + FONT;
  ctx.textBaseline = 'middle';
  for (var i = 0; i < rows.length; i++) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(200,212,238,0.85)';
    ctx.fillText(rows[i][0], cx - 16, y + i * 36);
    ctx.textAlign = 'left';
    ctx.fillStyle = rows[i][2] || '#ffffff';
    ctx.font = 'bold 22px ' + FONT;
    ctx.fillText(rows[i][1], cx + 16, y + i * 36);
    ctx.font = '20px ' + FONT;
  }
}

function drawClear(ctx, G, now) {
  var L = LL.Layout;
  ctx.fillStyle = 'rgba(4,8,18,0.55)';
  ctx.fillRect(0, L.hudH, L.viewW, L.viewH);
  var w = 560, h = 470;
  var x = (L.viewW - w) / 2, y = L.hudH + (L.viewH - h) / 2;
  panelBox(ctx, x, y, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#8ff0b8';
  ctx.font = 'bold 46px ' + FONT;
  ctx.fillText('🎉 Level ' + G.level + ' Clear!', x + w / 2, y + 58);
  ctx.fillStyle = PARCH;
  ctx.font = 'bold 26px ' + FONT;
  ctx.fillText('走出迷宫啦！', x + w / 2, y + 104);
  var s = G.clearStats || {};
  statRows(ctx, [
    ['Time 用时', fmtTime(G.time), '#ffe9a8'],
    ['Steps 步数', String(G.steps)],
    ['Gems 宝石', G.gemsGot + ' / ' + G.gemsTotal, '#9beaff'],
    ['Map explored 地图', exploredPct(G) + '%'],
    ['Hearts left 剩余生命', '♥'.repeat(Math.max(0, G.hearts)), '#e5536b'],
    ['Level score 本关得分', '+' + (s.levelScore || 0), '#8ff0b8'],
    ['Total score 总分', String(G.score), '#8ff0b8']
  ], x + w / 2, y + 152);
  button(ctx, G, x + w / 2 - 170, y + h - 76, 340, 54,
    'Next Level 下一关 ▶', 'next', true);
  var colors = ['#ffd97a', '#63e6a4', '#4fd2f2', '#ff8fab', '#b478ff'];
  for (var ci = 0; ci < 90; ci++) {
    var cxp = LL.hash2(ci, 4, 6) * L.viewW;
    var cyp = L.hudH + ((LL.hash2(ci, 9, 2) * L.viewH + now * (26 + (ci % 5) * 9)) % L.viewH);
    ctx.fillStyle = colors[ci % colors.length];
    ctx.save();
    ctx.translate(cxp, cyp);
    ctx.rotate(now * 2 + ci);
    ctx.fillRect(-4, -2, 8, 4);
    ctx.restore();
  }
}

function drawOver(ctx, G) {
  var L = LL.Layout;
  ctx.fillStyle = 'rgba(10,4,14,0.62)';
  ctx.fillRect(0, L.hudH, L.viewW, L.viewH);
  var w = 540, h = 420;
  var x = (L.viewW - w) / 2, y = L.hudH + (L.viewH - h) / 2;
  panelBox(ctx, x, y, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e5536b';
  ctx.font = 'bold 44px ' + FONT;
  ctx.fillText('🌑 Lantern Out', x + w / 2, y + 60);
  ctx.fillStyle = PARCH;
  ctx.font = 'bold 25px ' + FONT;
  ctx.fillText('灯灭了，影怪把你包围了…', x + w / 2, y + 108);
  statRows(ctx, [
    ['Reached level 到达关卡', String(G.level)],
    ['Time survived 坚持用时', fmtTime(G.time), '#ffe9a8'],
    ['Steps 步数', String(G.steps)],
    ['Map explored 地图', exploredPct(G) + '%'],
    ['Score 分数', String(G.score), '#8ff0b8']
  ], x + w / 2, y + 158);
  button(ctx, G, x + w / 2 - 160, y + h - 76, 320, 54, '↻ Try Again 再来一局', 'retry', true);
}

function drawPause(ctx, G) {
  var L = LL.Layout;
  ctx.fillStyle = 'rgba(4,8,18,0.6)';
  ctx.fillRect(0, L.hudH, L.viewW, L.viewH);
  var w = 440, h = 330;
  var x = (L.viewW - w) / 2, y = L.hudH + (L.viewH - h) / 2;
  panelBox(ctx, x, y, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 42px ' + FONT;
  ctx.fillText('⏸ Paused 暂停', x + w / 2, y + 62);
  ctx.fillStyle = 'rgba(220,228,245,0.92)';
  ctx.font = '18px ' + FONT;
  ctx.fillText('Time ' + fmtTime(G.time) + ' · Steps ' + G.steps +
    ' · Map ' + exploredPct(G) + '%', x + w / 2, y + 112);
  button(ctx, G, x + w / 2 - 140, y + 150, 280, 52, '▶ Resume 继续', 'resume', true);
  button(ctx, G, x + w / 2 - 140, y + 218, 280, 52, '↻ Restart 重开本关', 'restart', false);
}

function drawToast(ctx, G) {
  if (!G.toast || G.clock > G.toastUntil) return;
  var L = LL.Layout;
  ctx.font = 'bold 21px ' + FONT;
  var w = ctx.measureText(G.toast).width + 48;
  var x = (L.viewW - w) / 2, y = L.H - 74;
  ctx.fillStyle = 'rgba(13,20,42,0.92)';
  rr(ctx, x, y, w, 46, 12); ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.8;
  rr(ctx, x, y, w, 46, 12); ctx.stroke();
  ctx.fillStyle = '#ffe9a8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(G.toast, L.viewW / 2, y + 24);
}

// --------------------------------------------------------------- entry ----
LL.Render = {
  draw: function (ctx, G, now) {
    G.buttons = [];
    if (G.state === 'cover') {
      drawCover(ctx, G, now);
      return;
    }
    drawMazeView(ctx, G, now);
    drawHud(ctx, G);
    drawPanel(ctx, G, now);
    drawToast(ctx, G);
    if (G.state === 'clear') drawClear(ctx, G, now);
    else if (G.state === 'over') drawOver(ctx, G);
    else if (G.state === 'pause') drawPause(ctx, G);
  }
};
