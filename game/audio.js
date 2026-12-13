// Lantern Labyrinth — all sound is synthesized with WebAudio.
// No audio files, no network: soft chimes for loot, a low thud for
// shadow wisps, footsteps, and a slow ambient pad under everything.
'use strict';

LL.Audio = (function () {
  var ctx = null;
  var master = null;
  var muted = false;
  var ambientNodes = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return true;
  }

  // One enveloped oscillator note. freqEnd glides the pitch.
  function tone(freq, dur, type, vol, delay, freqEnd) {
    if (!ensure()) return;
    var t0 = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  // Filtered noise burst (footsteps, thorns, gate rumble).
  function noise(dur, vol, filterFreq, delay) {
    if (!ensure()) return;
    var t0 = ctx.currentTime + (delay || 0);
    var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    var buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq || 800;
    var gain = ctx.createGain();
    gain.gain.setValueAtTime(vol || 0.15, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0);
  }

  // Slow two-oscillator drone with a gentle LFO, started on first input.
  function startAmbient() {
    if (!ensure() || ambientNodes) return;
    var gain = ctx.createGain();
    gain.gain.value = 0.0;
    gain.gain.linearRampToValueAtTime(0.045, ctx.currentTime + 2.5);
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    var o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = 110; // A2
    var o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = 164.81; // E3
    var lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    var lfoGain = ctx.createGain();
    lfoGain.gain.value = 130;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    o1.connect(filter);
    o2.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    o1.start(); o2.start(); lfo.start();
    ambientNodes = { gain: gain, oscs: [o1, o2, lfo] };
  }

  return {
    unlock: function () { if (ensure()) startAmbient(); },
    toggleMute: function () {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted: function () { return muted; },
    click: function () { tone(660, 0.08, 'triangle', 0.12); },
    step: function (sprint) { noise(0.07, sprint ? 0.07 : 0.045, 500); },
    bump: function () { noise(0.09, 0.08, 300); },
    gem: function (n) {
      var base = 880 * Math.pow(1.122, n || 0);
      tone(base, 0.35, 'sine', 0.22);
      tone(base * 1.5, 0.45, 'sine', 0.14, 0.07);
    },
    key: function () {
      tone(1318, 0.3, 'triangle', 0.2);
      tone(1760, 0.5, 'triangle', 0.18, 0.1);
      tone(2637, 0.6, 'sine', 0.1, 0.2);
    },
    locked: function () {
      tone(196, 0.18, 'square', 0.07);
      tone(147, 0.24, 'square', 0.07, 0.12);
      noise(0.12, 0.06, 900, 0.02);
    },
    gate: function () {
      noise(0.9, 0.16, 220);
      tone(98, 1.0, 'triangle', 0.2, 0, 65);
      tone(523, 0.7, 'sine', 0.12, 0.35);
      tone(784, 0.9, 'sine', 0.12, 0.55);
    },
    hurt: function () {
      tone(220, 0.35, 'sawtooth', 0.14, 0, 82);
      noise(0.25, 0.12, 600);
    },
    thorn: function () { noise(0.15, 0.1, 2400); tone(340, 0.15, 'square', 0.05, 0, 180); },
    wispNear: function () { tone(1175, 0.5, 'sine', 0.035, 0, 880); },
    win: function () {
      var notes = [523, 659, 784, 1047, 784, 1047, 1319];
      for (var i = 0; i < notes.length; i++) {
        tone(notes[i], 0.55, 'triangle', 0.18, i * 0.13);
      }
      noise(0.8, 0.05, 6000, 0.2);
    },
    lose: function () {
      var notes = [392, 330, 262, 196];
      for (var i = 0; i < notes.length; i++) {
        tone(notes[i], 0.6, 'triangle', 0.16, i * 0.22);
      }
    }
  };
})();
