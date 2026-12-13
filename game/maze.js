// Lantern Labyrinth — seeded maze generation and grid helpers.
// Everything hangs off the LL namespace so the game runs from plain
// static files (including file://) with no build step and no network.
'use strict';

var LL = window.LL || {};
window.LL = LL;

// ---------------------------------------------------------------- RNG ----
// mulberry32: tiny deterministic PRNG. The same seed always grows the
// same maze, which is what makes the screenshot scenes reproducible.
LL.makeRng = function (seed) {
  var a = (seed >>> 0) || 1;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Stable 2D hash in [0,1) for per-tile decoration (speckles, moss, cracks).
LL.hash2 = function (x, y, salt) {
  var h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) +
    Math.imul(salt | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

LL.clamp = function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
LL.lerp = function (a, b, t) { return a + (b - a) * t; };
LL.dist2 = function (ax, ay, bx, by) {
  var dx = ax - bx, dy = ay - by;
  return dx * dx + dy * dy;
};

// ------------------------------------------------------------- maze gen ----
// A maze is a cols x rows lattice of cells. Each cell remembers which of
// its four walls stand. Generation is an iterative recursive-backtracker
// (perfect maze), then a "braid" pass knocks out some extra walls so the
// labyrinth has loops to flee through instead of only dead ends.
//
// For movement and drawing the lattice is expanded to a tile grid of
// (2*cols+1) x (2*rows+1): odd/odd tiles are cell floors, the tiles
// between them are passages or wall blocks, even/even are always stone.
LL.generateMaze = function (cols, rows, seed) {
  var rng = LL.makeRng(seed);
  var cells = [];
  var x, y, i;
  for (y = 0; y < rows; y++) {
    for (x = 0; x < cols; x++) {
      cells.push({
        x: x, y: y, seen: false,
        n: true, e: true, s: true, w: true
      });
    }
  }
  var at = function (cx, cy) { return cells[cy * cols + cx]; };
  var dirs = [
    { dx: 0, dy: -1, wall: 'n', opp: 's' },
    { dx: 1, dy: 0, wall: 'e', opp: 'w' },
    { dx: 0, dy: 1, wall: 's', opp: 'n' },
    { dx: -1, dy: 0, wall: 'w', opp: 'e' }
  ];

  var stack = [at(0, rows - 1)];
  stack[0].seen = true;
  while (stack.length > 0) {
    var cur = stack[stack.length - 1];
    var options = [];
    for (i = 0; i < dirs.length; i++) {
      var nx = cur.x + dirs[i].dx, ny = cur.y + dirs[i].dy;
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && !at(nx, ny).seen) {
        options.push(dirs[i]);
      }
    }
    if (options.length === 0) { stack.pop(); continue; }
    var d = options[Math.floor(rng() * options.length)];
    var next = at(cur.x + d.dx, cur.y + d.dy);
    cur[d.wall] = false;
    next[d.opp] = false;
    next.seen = true;
    stack.push(next);
  }

  // Braid: remove ~14% of remaining internal walls to create loops.
  for (y = 0; y < rows; y++) {
    for (x = 0; x < cols; x++) {
      var c = at(x, y);
      if (x + 1 < cols && c.e && rng() < 0.14) { c.e = false; at(x + 1, y).w = false; }
      if (y + 1 < rows && c.s && rng() < 0.14) { c.s = false; at(x, y + 1).n = false; }
    }
  }

  var tw = cols * 2 + 1, th = rows * 2 + 1;
  var solid = new Uint8Array(tw * th).fill(1);
  for (y = 0; y < rows; y++) {
    for (x = 0; x < cols; x++) {
      var cell = at(x, y);
      solid[(2 * y + 1) * tw + (2 * x + 1)] = 0;
      if (!cell.e && x + 1 < cols) solid[(2 * y + 1) * tw + (2 * x + 2)] = 0;
      if (!cell.s && y + 1 < rows) solid[(2 * y + 2) * tw + (2 * x + 1)] = 0;
    }
  }

  return {
    cols: cols, rows: rows, cells: cells, seed: seed,
    tw: tw, th: th, solid: solid,
    cellAt: at,
    isSolidTile: function (tx, ty) {
      if (tx < 0 || ty < 0 || tx >= tw || ty >= th) return true;
      return solid[ty * tw + tx] === 1;
    }
  };
};

// Breadth-first distances over cells from a start cell. Returns an
// Int32Array indexed cy*cols+cx (-1 = unreachable, which a generated
// maze never produces) plus the farthest cell found.
LL.bfsCells = function (maze, sx, sy) {
  var cols = maze.cols, rows = maze.rows;
  var dist = new Int32Array(cols * rows).fill(-1);
  var prev = new Int32Array(cols * rows).fill(-1);
  var queue = [sy * cols + sx];
  dist[sy * cols + sx] = 0;
  var head = 0, far = queue[0];
  while (head < queue.length) {
    var idx = queue[head++];
    var cx = idx % cols, cy = Math.floor(idx / cols);
    var cell = maze.cellAt(cx, cy);
    var steps = [
      { open: !cell.n, nx: cx, ny: cy - 1 },
      { open: !cell.e, nx: cx + 1, ny: cy },
      { open: !cell.s, nx: cx, ny: cy + 1 },
      { open: !cell.w, nx: cx - 1, ny: cy }
    ];
    for (var i = 0; i < steps.length; i++) {
      var s = steps[i];
      if (!s.open || s.nx < 0 || s.ny < 0 || s.nx >= cols || s.ny >= rows) continue;
      var nidx = s.ny * cols + s.nx;
      if (dist[nidx] !== -1) continue;
      dist[nidx] = dist[idx] + 1;
      prev[nidx] = idx;
      queue.push(nidx);
      if (dist[nidx] > dist[far]) far = nidx;
    }
  }
  return {
    dist: dist, prev: prev,
    farX: far % cols, farY: Math.floor(far / cols),
    farDist: dist[far]
  };
};

// Reconstruct the cell path (start..target inclusive) from a bfsCells run.
LL.pathFromBfs = function (maze, bfs, tx, ty) {
  var cols = maze.cols;
  var idx = ty * cols + tx;
  if (bfs.dist[idx] < 0) return [];
  var path = [];
  while (idx !== -1) {
    path.push({ x: idx % cols, y: Math.floor(idx / cols) });
    idx = bfs.prev[idx];
  }
  path.reverse();
  return path;
};

// Shortest cell path between two cells (used by the shadow wisps).
LL.findPath = function (maze, sx, sy, tx, ty) {
  return LL.pathFromBfs(maze, LL.bfsCells(maze, sx, sy), tx, ty);
};

// Dead-end cells (three walls standing) — good hiding spots for loot.
LL.deadEnds = function (maze) {
  var out = [];
  for (var i = 0; i < maze.cells.length; i++) {
    var c = maze.cells[i];
    var walls = (c.n ? 1 : 0) + (c.e ? 1 : 0) + (c.s ? 1 : 0) + (c.w ? 1 : 0);
    if (walls >= 3) out.push(c);
  }
  return out;
};

// Cell coordinates -> tile-space centre of that cell.
LL.cellCenter = function (cx, cy) { return { x: 2 * cx + 1.5, y: 2 * cy + 1.5 }; };
// Tile-space position -> the cell it belongs to (clamped inside).
LL.cellOf = function (maze, px, py) {
  return {
    x: LL.clamp(Math.floor(px / 2), 0, maze.cols - 1),
    y: LL.clamp(Math.floor(py / 2), 0, maze.rows - 1)
  };
};
