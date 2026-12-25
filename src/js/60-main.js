/* =========================================================================
   PAPERWING · 60-main.js
   状态机：标题 → 工坊 → 瞄准 → 飞行 → 结果
   物理结果是提前算好的（2.5D 刚体积分），这里负责把它演出来。
   ========================================================================= */
(function () {
  'use strict';

  var state = 'title';
  var lastT = 0;
  var elapsed = 0;

  var planeBench = null, planeField = null, fieldDirty = true;

  var charge = { active: false, t: 0, v: 0 };
  var CH_SWEEP = 1.15;             // 力量条单程时间（秒）

  var flight = null;               // { r, t, pos, prev, landed }
  var settle = 0;
  var resultTimer = 0;
  var pendingResult = false;

  var fpsAcc = 0, fpsN = 0, qualityChecked = false;

  var DESIGN = null;

  /* ---------------- 工具 ---------------- */
  function designName() {
    return getBody(PW.design.body).name + ' · ' + getWing(PW.design.wing).name;
  }

  function buildFieldPlane() {
    if (planeField) {
      PW.View.field.holder.remove(planeField);
      PW.disposeTree(planeField);
      planeField = null;
    }
    planeField = PW.buildPlane(PW.design, aeroOf(PW.design));
    planeField.position.set(0, 1.45, 0);
    PW.View.mountPlane(planeField, 'field');
    fieldDirty = false;
  }

  /* ---------------- 重建（改零件/滑块时） ---------------- */
  PW.app = {};
  PW.app.rebuild = function () {
    if (planeBench) {
      PW.View.bench.holder.remove(planeBench);
      PW.disposeTree(planeBench);
    }
    planeBench = PW.buildPlane(PW.design, aeroOf(PW.design));
    planeBench.position.set(0, 0.175, 0);
    PW.View.mountPlane(planeBench, 'bench');
    PW.View.needsRender = true;
    fieldDirty = true;
    PW.store.set('design', cloneDesign(PW.design));
  };

  /* ---------------- 屏幕 ---------------- */
  PW.app.start = function () {
    PW.sfx.boot();
    PW.sfx.resume();
    PW.UI.flash(280);
    setTimeout(function () {
      PW.UI.show('screen-bench');
      PW.View.titleMode = false;
      PW.View.setOrbit(0.46, 0.55, 0.74);
      PW.View.showBench();
      PW.View.bench.intro = 0;
      state = 'bench';
      PW.UI.partsPanelCollapse(false);
      if (!PW.store.get('seen', false)) {
        PW.store.set('seen', true);
        setTimeout(function () { PW.UI.toast('挑好零件，点「去试飞」'); }, 900);
      }
    }, 120);
  };

  PW.app.toBench = function () {
    PW.sfx.click();
    PW.UI.flash(200);
    setTimeout(function () {
      state = 'bench';
      PW.UI.show('screen-bench');
      PW.View.showBench();
      PW.View.bench.intro = 1;
      PW.UI.hudOff();
      PW.UI.refreshTune();
    }, 90);
  };

  PW.app.toAim = function () {
    PW.sfx.click();
    if (fieldDirty) buildFieldPlane();
    PW.UI.flash(220);
    setTimeout(function () {
      state = 'aim';
      PW.UI.show('screen-aim');
      PW.UI.hudOff();
      PW.View.showField();
      PW.View.resetField();
      PW.View.resetFlightCam();
      PW.View.setAim(PW.aimElevation);
      PW.UI.setAngle(PW.aimElevation);
      PW.UI.setCharging(false);
      PW.UI.setGauge(0);
      charge.active = false;
      charge.t = 0;
      charge.v = 0;
      // 回到起掷点时飞机应该在原地
      if (planeField) {
        planeField.position.set(0, 1.45, 0);
        planeField.rotation.set(0, 0, PW.rad(PW.aimElevation));
        planeField.visible = true;
      }
    }, 100);
  };

  /* ---------------- 出手 ---------------- */
  function beginCharge() {
    if (state !== 'aim' || charge.active) return;
    PW.sfx.boot();
    charge.active = true;
    charge.t = 0;
    charge.v = 0;
    PW.UI.setCharging(true);
    PW.UI.setHint('正在蓄力——<b>到红线松手</b>');
  }

  function releaseCharge() {
    if (!charge.active) return;
    charge.active = false;
    var power = Math.max(0.08, charge.v);
    PW.UI.setCharging(false);
    launch(power);
  }

  function launch(power) {
    var r = simulateFlight(PW.design, { power: power, elevation: PW.aimElevation });
    r.design = cloneDesign(PW.design);
    r.power = power;

    if (fieldDirty) buildFieldPlane();
    flight = {
      r: r, t: 0, idx: 0,
      pos: { x: 0, y: 1.45, th: PW.rad(PW.aimElevation) },
      prev: { x: 0, y: 1.45 },
      trailT: 0, landed: false
    };
    settle = 0;
    pendingResult = false;
    resultTimer = 0;

    state = 'fly';
    PW.UI.show('');                 // 收起所有面板
    PW.UI.hudOn();
    PW.View.showField();
    PW.View.resetField();
    PW.View.clearTrail();
    PW.UI.setHud(0, 1.45, 0, r.aero ? 0 : 0);

    PW.sfx.whoosh(power);
    if (planeField) {
      planeField.position.set(0, 1.45, 0);
      planeField.rotation.set(0, 0, PW.rad(PW.aimElevation));
      planeField.visible = true;
    }
    PW.View.flightCamera(0, 1.45, 8, 1, 0.016, false);
  }

  /* ---------------- 每帧 ---------------- */
  function updateCharge(dt) {
    if (!charge.active) return;
    charge.t += dt;
    var cyc = (charge.t / CH_SWEEP) % 2;
    charge.v = cyc < 1 ? cyc : 2 - cyc;
    PW.UI.setGauge(charge.v);
  }

  function trackAt(t) {
    var tr = flight.r.track;
    var n = tr.length;
    if (t <= tr[0][0]) return { x: tr[0][1], y: tr[0][2], th: tr[0][3] };
    if (t >= tr[n - 1][0]) return { x: tr[n - 1][1], y: tr[n - 1][2], th: tr[n - 1][3] };
    // 顺序查找（track 很短，线性足够）
    var i = 0;
    while (i < n - 2 && tr[i + 1][0] < t) i++;
    var a = tr[i], b = tr[i + 1];
    var k = (t - a[0]) / Math.max(b[0] - a[0], 1e-5);
    return {
      x: a[1] + (b[1] - a[1]) * k,
      y: a[2] + (b[2] - a[2]) * k,
      th: a[3] + (b[3] - a[3]) * k
    };
  }

  function updateFlight(dt) {
    var r = flight.r;
    var total = r.track[r.track.length - 1][0];

    // 出手瞬间给一点慢镜头，让"用力"这个动作有重量
    var scale = flight.t < 0.45 ? 0.55 : 1.0;
    flight.t += dt * scale;

    if (flight.t >= total) {
      flight.t = total;
      if (!flight.landed) onLand();
    }

    var p = trackAt(flight.t);
    flight.prev.x = flight.pos.x;
    flight.prev.y = flight.pos.y;
    flight.pos.x = p.x;
    flight.pos.y = Math.max(0, p.y);

    if (planeField) {
      planeField.position.set(flight.pos.x, flight.pos.y, 0);
      planeField.rotation.set(0, 0, p.th);
    }

    // 轨迹
    flight.trailT += dt;
    if (flight.trailT > 0.022) {
      flight.trailT = 0;
      PW.View.pushTrail(flight.pos.x, flight.pos.y);
    }

    // HUD
    var vx = (flight.pos.x - flight.prev.x) / Math.max(dt * scale, 1e-4);
    var vy = (flight.pos.y - flight.prev.y) / Math.max(dt * scale, 1e-4);
    var spd = Math.sqrt(vx * vx + vy * vy);
    PW.UI.setHud(flight.pos.x, flight.pos.y, flight.t, spd);

    PW.View.flightCamera(flight.pos.x, flight.pos.y, vx, vy, dt, flight.landed);

    if (flight.landed) {
      settle += dt;
      // 落地后机头顺势压下去，而不是僵在半空
      var target = -0.55;
      if (planeField) {
        planeField.rotation.z = PW.damp(planeField.rotation.z, target, 6, dt);
        planeField.position.x += dt * 0.35 * Math.max(0, 1 - settle * 2);
      }
      if (settle > 1.15 && !pendingResult) {
        pendingResult = true;
        finishFlight();
      }
    }
  }

  function onLand() {
    flight.landed = true;
    settle = 0;
    PW.sfx.thud();
    PW.View.placeLanding(flight.r.dist, flight.r.dist.toFixed(1) + ' m');
    PW.UI.setHint('');
  }

  function finishFlight() {
    var r = flight.r;
    state = 'result';
    PW.UI.hudOff();

    var store = PW.store;
    var flights = store.get('flights', []);
    flights.push({ d: +r.dist.toFixed(1), t: Date.now(), n: designName() });
    store.data.flights = flights.slice(-150);

    var prevBest = store.get('best', 0);
    if (r.dist > prevBest) {
      store.data.best = +r.dist.toFixed(1);
      PW.UI.setBest(r.dist);
    }
    store.save();

    PW.UI.showResult(r);
    state = 'result';

    // 成就
    var got = store.get('achievements', []);
    PW.ACHIEVEMENTS.forEach(function (a) {
      if (got.indexOf(a.id) >= 0) return;
      var ok = false;
      try { ok = a.test(r); } catch (e) { ok = false; }
      if (ok) {
        got.push(a.id);
        setTimeout(function () { PW.UI.toast('解锁 · ' + a.name); PW.sfx.snap(); }, 700);
      }
    });
    store.data.achievements = got;
    store.save();

    resultTimer = 0;
  }

  /* ---------------- 相机：结果画面 ---------------- */
  function updateResultCamera(dt) {
    if (!flight) return;
    PW.View.landingCamera(flight.r.dist, dt);
  }

  /* ---------------- 输入 ---------------- */
  function bindInput() {
    var canvas = document.getElementById('gl');
    var drag = { on: false, x: 0, y: 0, moved: 0 };

    canvas.addEventListener('pointerdown', function (e) {
      if (state !== 'bench') return;
      drag.on = true; drag.x = e.clientX; drag.y = e.clientY; drag.moved = 0;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!drag.on || state !== 'bench') return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      PW.View.orbitBench(dx, dy);
    });
    function endDrag() { drag.on = false; }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    canvas.addEventListener('wheel', function (e) {
      if (state !== 'bench') return;
      e.preventDefault();
      PW.View.zoomBench(e.deltaY);
    }, { passive: false });

    var btn = document.getElementById('btnThrow');
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      beginCharge();
    });
    window.addEventListener('pointerup', function () {
      if (charge.active) releaseCharge();
    });
    btn.addEventListener('pointercancel', function () {
      if (charge.active) releaseCharge();
    });
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    window.addEventListener('keydown', function (e) {
      if (e.code === 'Space') {
        if (state === 'aim') { e.preventDefault(); beginCharge(); }
        else if (state === 'title') { e.preventDefault(); PW.app.start(); }
        else if (state === 'bench') { e.preventDefault(); PW.app.toAim(); }
      }
      if (e.code === 'Escape') PW.UI.closeRecords();
      if (e.code === 'KeyR' && (state === 'result')) { PW.app.toAim(); }
      if (e.code === 'KeyB' && (state === 'result')) { PW.app.toBench(); }
    });
    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space' && charge.active) {
        e.preventDefault();
        releaseCharge();
      }
    });

    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) lastT = performance.now();
    });
  }

  function onResize() {
    PW.View.resize();
    var narrow = window.innerWidth <= 860;
    PW.View.setViewShift(narrow ? 0.09 : 0);
  }

  /* ---------------- 主循环 ---------------- */
  function loop(now) {
    requestAnimationFrame(loop);
    if (!lastT) lastT = now;
    var dt = Math.min((now - lastT) / 1000, 0.05);
    lastT = now;
    if (document.hidden) return;
    elapsed += dt;

    if (state === 'aim') {
      updateCharge(dt);
      if (planeField) {
        planeField.position.y = 1.45 + Math.sin(elapsed * 2.2) * 0.012;
        planeField.rotation.z = PW.rad(PW.aimElevation) + Math.sin(elapsed * 1.7) * 0.01;
      }
    } else if (state === 'fly') {
      updateFlight(dt);
    } else if (state === 'result') {
      updateResultCamera(dt);
    }

    PW.View.update(dt, elapsed);

    // 自适应画质：连续 2 秒低于 45fps 就降一档
    if (!qualityChecked) {
      fpsAcc += dt; fpsN++;
      if (fpsAcc > 2.2) {
        var fps = fpsN / fpsAcc;
        if (fps < 44 && PW.View.quality > 0.55) {
          PW.View.quality = 0.6;
          PW.View.resize();
          PW.View.renderer.shadowMap.enabled = false;
          document.getElementById('grain').style.display = 'none';
        }
        qualityChecked = true;
      }
    }
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    PW.store.load();
    DESIGN = cloneDesign(PW.store.get('design') || DEFAULT_DESIGN);
    PW.design = DESIGN;
    PW.aimElevation = 6;

    var canvas = document.getElementById('gl');
    if (!window.THREE) {
      document.body.innerHTML = '<div style="padding:40px;font:14px/1.8 sans-serif">' +
        '这个页面需要 WebGL。请换用较新的 Chrome / Edge / Safari 打开。</div>';
      return;
    }
    try {
      PW.View.init(canvas);
    } catch (err) {
      document.body.innerHTML = '<div style="padding:40px;font:14px/1.8 sans-serif">' +
        '无法初始化 3D 渲染（' + (err && err.message) + '）。<br>请检查浏览器是否开启了硬件加速。</div>';
      return;
    }

    PW.app.rebuild();
    PW.View.titleMode = true;
    PW.View.setOrbit(-0.30, 0.52, 0.78);
    PW.UI.init();
    PW.ui = PW.UI;
    PW.UI.refreshAll();
    PW.UI.setBest(PW.store.get('best', 0));
    PW.UI.show('screen-title');
    PW.UI.setAngle(PW.aimElevation);
    PW.UI.setHint('按住「蓄力」，力量条到<b>红线</b>时松手');
    onResize();
    bindInput();

    // WebGL 上下文丢失时别让页面变成一张死图
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      PW.UI.toast('显卡上下文丢失，正在恢复…');
    });

    requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
