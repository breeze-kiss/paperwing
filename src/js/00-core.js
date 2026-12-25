/* =========================================================================
   PAPERWING · 00-core.js
   小工具、存档、音效合成。没有依赖。
   ========================================================================= */
var PW = {};

(function () {
  'use strict';

  /* ---------- 数学 ---------- */
  PW.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  PW.lerp = function (a, b, t) { return a + (b - a) * t; };
  PW.smooth = function (t) { return t * t * (3 - 2 * t); };
  PW.damp = function (cur, target, lambda, dt) {
    return cur + (target - cur) * (1 - Math.exp(-lambda * dt));
  };
  PW.rad = function (d) { return d * Math.PI / 180; };
  PW.easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };
  PW.now = function () { return performance.now() / 1000; };

  /* ---------- 存档 ---------- */
  var KEY = 'paperwing.v1';
  var fallback = { best: 0, flights: [], designs: [], seen: false, sound: true, achievements: [] };
  PW.store = {
    data: null,
    load: function () {
      var d = null;
      try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { d = null; }
      if (!d || typeof d !== 'object') d = JSON.parse(JSON.stringify(fallback));
      ['best', 'flights', 'designs', 'achievements'].forEach(function (k) {
        if (!d[k]) d[k] = (k === 'best') ? 0 : [];
      });
      this.data = d;
      return d;
    },
    save: function () {
      try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* 隐身模式 */ }
    },
    get: function (k, dv) {
      var d = this.data || this.load();
      return d[k] === undefined ? dv : d[k];
    },
    set: function (k, v) {
      var d = this.data || this.load();
      d[k] = v; this.save();
    }
  };
  PW.store.load();

  /* ---------- 音效（全部程序合成，无外部文件） ---------- */
  var Sfx = PW.sfx = {
    ctx: null, master: null, on: PW.store.get('sound', true), started: false,
    noise: null, wind: null, flutterNode: null, flutterGain: null, flutterOn: false,

    boot: function () {
      if (this.ctx) return;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = this.ctx = new AC();
      var master = this.master = ctx.createGain();
      master.gain.value = this.on ? 0.34 : 0;
      master.connect(ctx.destination);

      // 2 秒白噪声，所有气动声都由它滤出来
      var len = Math.floor(ctx.sampleRate * 2);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;

      // 远处的风
      var wind = ctx.createBufferSource();
      wind.buffer = buf; wind.loop = true;
      var wf = ctx.createBiquadFilter();
      wf.type = 'lowpass'; wf.frequency.value = 420; wf.Q.value = 0.4;
      var wg = ctx.createGain();
      wg.gain.value = 0.05;
      wind.connect(wf); wf.connect(wg); wg.connect(master);
      wind.start();
      this.wind = wg;
      this.started = true;
    },

    resume: function () {
      this.boot();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },

    setOn: function (on) {
      this.on = on;
      PW.store.set('sound', on);
      if (this.master) {
        var t = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(t);
        this.master.gain.linearRampToValueAtTime(on ? 0.34 : 0, t + 0.08);
      }
    },

    _noiseBurst: function (freq, q, dur, vol, type, sweepTo) {
      if (!this.ctx || !this.on) return;
      var ctx = this.ctx, t = ctx.currentTime;
      var s = ctx.createBufferSource(); s.buffer = this.noise;
      s.playbackRate.value = 1;
      var f = ctx.createBiquadFilter();
      f.type = type || 'bandpass'; f.frequency.setValueAtTime(freq, t);
      if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
      f.Q.value = q || 1;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(this.master);
      s.start(t, Math.random() * 1.2, dur + 0.05);
    },

    click: function () {
      if (!this.ctx || !this.on) return;
      var ctx = this.ctx, t = ctx.currentTime;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(660, t);
      o.frequency.exponentialRampToValueAtTime(420, t + 0.06);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.07, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.1);
    },

    snap: function () {
      this._noiseBurst(2600, 1.4, 0.12, 0.14);
      if (!this.ctx || !this.on) return;
      var ctx = this.ctx, t = ctx.currentTime;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(180, t);
      o.frequency.exponentialRampToValueAtTime(90, t + 0.1);
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.14);
    },

    rustle: function () { this._noiseBurst(3200, 0.8, 0.22, 0.05, 'bandpass', 1800); },

    whoosh: function (power) {
      this._noiseBurst(260, 0.7, 0.5 + 0.2 * power, 0.16 + 0.08 * power, 'bandpass', 1500);
    },

    thud: function () {
      this._noiseBurst(160, 0.5, 0.18, 0.2, 'lowpass');
      if (!this.ctx || !this.on) return;
      var ctx = this.ctx, t = ctx.currentTime;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(120, t);
      o.frequency.exponentialRampToValueAtTime(48, t + 0.16);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.24);
    },

    flutter: function (on) {
      if (!this.ctx || !this.on) return;
      if (on && !this.flutterOn) {
        var ctx = this.ctx;
        var s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
        var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.9;
        var g = ctx.createGain(); g.gain.value = 0.0;
        var lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 11;
        var lg = ctx.createGain(); lg.gain.value = 0.045;
        lfo.connect(lg); lg.connect(g.gain);
        g.gain.setValueAtTime(0.0, ctx.currentTime);
        g.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 0.15);
        s.connect(f); f.connect(g); g.connect(this.master);
        s.start(); lfo.start();
        this.flutterNode = { s: s, lfo: lfo, g: g };
        this.flutterOn = true;
      } else if (!on && this.flutterOn && this.flutterNode) {
        var ctx2 = this.ctx, t2 = ctx2.currentTime;
        this.flutterNode.g.gain.cancelScheduledValues(t2);
        this.flutterNode.g.gain.linearRampToValueAtTime(0.0001, t2 + 0.2);
        var n = this.flutterNode, stopAt = t2 + 0.25;
        try { n.s.stop(stopAt); n.lfo.stop(stopAt); } catch (e) {}
        this.flutterNode = null; this.flutterOn = false;
      }
    }
  };

  /* ---------- DOM ---------- */
  PW.$ = function (sel, root) { return (root || document).querySelector(sel); };
  PW.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  PW.el = function (tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };

  /* ---------- 格式化 ---------- */
  PW.m = function (v) { return (Math.round(v * 10) / 10).toFixed(1); };
  PW.sec = function (v) { return (Math.round(v * 10) / 10).toFixed(1) + 's'; };

  /* ---------- 评级 ---------- */
  PW.gradeOf = function (d) {
    if (d >= 40) return { k: 6, name: '传说', note: '这一架可以裱起来' };
    if (d >= 32) return { k: 5, name: '远航', note: '超过大多数人的手' };
    if (d >= 25) return { k: 4, name: '优秀', note: '配平已经很讲究了' };
    if (d >= 18) return { k: 3, name: '及格', note: '能飞，但还浪费了不少力' };
    if (d >= 10) return { k: 2, name: '勉强', note: '它飞了，只是不太远' };
    return { k: 1, name: '落地', note: '还没飞起来' };
  };

  /* ---------- 诊断：把飞行过程翻译成一句人话 ---------- */
  PW.diagnose = function (r) {
    var a = r.aero, s = [], good = [];
    if (r.outOfField) return { tone: 'good', text: '直接飞出了场地边界。换更长的场地，或者去挑战更远的设计。' };
    if (r.stallTime > 0.8) {
      s.push({ tone: 'warn', text: '抬头失速 ' + PW.sec(r.stallTime) + '：机头偏轻或升降舵翘太多。加一枚回形针，或把升降舵收回 2°。' });
    }
    if (r.impact < -38) {
      s.push({ tone: 'warn', text: '以 ' + Math.round(-r.impact) + '° 扎进地面：机头太重。减一枚配重，或把机翼往前挪一点。' });
    } else if (r.impact > -12 && r.dist < 24) {
      s.push({ tone: 'warn', text: '几乎是平拍落地：升力不够撑住它。换更大的翼，或者机身别这么重。' });
    }
    if (r.airTime < 1.6 && r.dist < 18) {
      s.push({ tone: 'warn', text: '出手就掉：升力接不住这一掷。试试更大面积的机翼，或者把机翼往机身中间挪。' });
    }
    if (r.dist > 26 && r.stallTime < 0.3) {
      good.push({ tone: 'good', text: '全程没有失速，配平相当干净。可以试着减重，或者让翼展再长一点。' });
    }
    if (r.flutterTime > 0.5) {
      s.push({ tone: 'warn', text: '高速段抖了 ' + PW.sec(r.flutterTime) + '：加一道折痕加固，或减小出手力度。' });
    }
    if (!s.length) {
      if (r.dist < 12) s.push({ tone: 'warn', text: '整体能量不够：先加大力度，再考虑换零件。' });
      else good.push({ tone: 'good', text: '这一架飞得很顺。微调 1–2 度的升降舵，常常还能再远一点。' });
    }
    return s[0] || good[0];
  };

  /* ---------- 成就 ---------- */
  PW.ACHIEVEMENTS = [
    { id: 'first10', name: '第一次越过 10 米', test: function (r) { return r.dist >= 10; } },
    { id: 'line20', name: '越过 20 米线', test: function (r) { return r.dist >= 20; } },
    { id: 'line30', name: '越过 30 米线', test: function (r) { return r.dist >= 30; } },
    { id: 'line40', name: '越过 40 米线', test: function (r) { return r.dist >= 40; } },
    { id: 'clean', name: '零失速的一次飞行', test: function (r) { return r.dist > 22 && r.stallTime < 0.15; } },
    { id: 'notail', name: '无尾也能飞 20 米', test: function (r) { return r.dist >= 20 && r.design.tail === 'none'; } },
    { id: 'light', name: '空头飞过 18 米', test: function (r) { return r.dist >= 18 && r.design.nose === 'none'; } }
  ];
})();
