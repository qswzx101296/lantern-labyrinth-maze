// Lantern Labyrinth — keyboard and mouse input.
// Held keys live in a set for smooth movement; discrete presses are
// queued so menus never miss a tap between frames. The mouse can steer
// the lantern-bearer (hold to walk toward the pointer) and click the
// on-screen buttons that render.js lays out each frame.
'use strict';

LL.Input = (function () {
  var held = {};
  var pressedQueue = [];
  var mouse = { x: 640, y: 360, down: false, clicked: false };
  var canvas = null;

  var PREVENT = {
    ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Space: 1
  };

  function toCanvas(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height)
    };
  }

  function attach(el) {
    canvas = el;
    window.addEventListener('keydown', function (e) {
      if (PREVENT[e.code]) e.preventDefault();
      if (!e.repeat) pressedQueue.push(e.code);
      held[e.code] = true;
      LL.Audio.unlock();
    });
    window.addEventListener('keyup', function (e) { held[e.code] = false; });
    window.addEventListener('blur', function () {
      held = {};
      mouse.down = false;
    });
    canvas.addEventListener('mousemove', function (e) {
      var p = toCanvas(e);
      mouse.x = p.x; mouse.y = p.y;
    });
    canvas.addEventListener('mousedown', function (e) {
      var p = toCanvas(e);
      mouse.x = p.x; mouse.y = p.y;
      mouse.down = true;
      mouse.clicked = true;
      LL.Audio.unlock();
    });
    window.addEventListener('mouseup', function () { mouse.down = false; });
    canvas.addEventListener('touchstart', function (e) {
      e.preventDefault();
      var p = toCanvas(e.touches[0]);
      mouse.x = p.x; mouse.y = p.y;
      mouse.down = true;
      mouse.clicked = true;
      LL.Audio.unlock();
    }, { passive: false });
    canvas.addEventListener('touchmove', function (e) {
      e.preventDefault();
      var p = toCanvas(e.touches[0]);
      mouse.x = p.x; mouse.y = p.y;
    }, { passive: false });
    canvas.addEventListener('touchend', function (e) {
      e.preventDefault();
      mouse.down = false;
    }, { passive: false });
  }

  // Movement vector from WASD / arrows, normalised; {x:0,y:0} when idle.
  function moveVector() {
    var x = 0, y = 0;
    if (held.KeyA || held.ArrowLeft) x -= 1;
    if (held.KeyD || held.ArrowRight) x += 1;
    if (held.KeyW || held.ArrowUp) y -= 1;
    if (held.KeyS || held.ArrowDown) y += 1;
    if (x !== 0 && y !== 0) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    return { x: x, y: y };
  }

  return {
    attach: attach,
    moveVector: moveVector,
    mouse: mouse,
    sprintHeld: function () { return !!(held.ShiftLeft || held.ShiftRight); },
    // Drain discrete presses accumulated since the last frame.
    takePressed: function () {
      var out = pressedQueue;
      pressedQueue = [];
      return out;
    },
    // True once per physical click; reading it consumes the click.
    takeClick: function () {
      var c = mouse.clicked;
      mouse.clicked = false;
      return c;
    }
  };
})();
