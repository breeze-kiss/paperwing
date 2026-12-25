/* =========================================================================
   PAPERWING · 50-ui.js
   所有 DOM 都在这里。UI 只做三件事：读设计、改设计、把结果显示清楚。
   ========================================================================= */
(function () {
  'use strict';

  var U = PW.UI = {};
  var E = {};
  var tab = 'bodies';

  var TABS = [
    { k: 'bodies', label: '机身' },
    { k: 'wings', label: '机翼' },
    { k: 'tails', label: '尾翼' },
    { k: 'noses', label: '配重' },
    { k: 'extras', label: '附件' }
  ];

  var SLIDERS = [
    {
      key: 'wingPos', label: '机翼位置', min: -6, max: 6, step: 1,
      fmt: function (v) { return v > 0 ? '前移 ' + v + ' cm' : (v < 0 ? '后移 ' + (-v) + ' cm' : '原位'); }
    },
    {
      key: 'dihedral', label: '上反角', min: 0, max: 24, step: 1,
      fmt: function (v) { return v + '°'; }
    },
    {
      key: 'trim', label: '升降舵', min: -4, max: 10, step: 1,
      fmt: function (v) { return (v > 0 ? '+' : '') + v + '°'; }
    }
  ];

  var SWEET = 0.82;
  PW.SWEET = SWEET;

  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function $(id) { return document.getElementById(id); }

  U.init = function () {
    E.best = $('bestVal');
    E.sound = $('btnSound');
    E.tabs = $('partTabs');
    E.list = $('partList');
    E.blurb = $('partBlurb');
    E.specs = $('specGrid');
    E.sliders = $('sliderBox');
    E.bars = $('barBox');
    E.tunePanel = $('tunePanel');
    E.tuneOpen = $('btnTuneOpen');
    E.tuneClose = $('btnTuneClose');
    E.gaugeFill = $('gaugeFill');
    E.gaugeMark = $('gaugeMark');
    if (E.gaugeMark) E.gaugeMark.style.left = (SWEET * 100) + '%';
    E.angle = $('angleRange');
    E.angleVal = $('angleVal');
    E.hud = $('flightHud');
    E.hudDist = $('hudDist');
    E.hudAlt = $('hudAlt');
    E.hudTime = $('hudTime');
    E.hudSpd = $('hudSpd');
    E.resultCard = $('resultCard');
    E.aimHint = $('aimHint');

    buildTabs();
    buildSliders();
    buildBars();

    E.sound.addEventListener('click', function () {
      var on = !PW.sfx.on;
      PW.sfx.setOn(on);
      E.sound.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) PW.sfx.click();
    });
    E.sound.setAttribute('aria-pressed', PW.sfx.on ? 'true' : 'false');

    $('btnStart').addEventListener('click', function () { PW.sfx.click(); PW.app.start(); });
    $('btnRecords').addEventListener('click', function () { PW.sfx.click(); U.openRecords(); });
    $('btnRecordsClose').addEventListener('click', function () { PW.sfx.click(); U.closeRecords(); });

    $('btnFly').addEventListener('click', function () { PW.sfx.click(); PW.app.toAim(); });
    $('btnBackBench').addEventListener('click', function () { PW.sfx.click(); PW.app.toBench(); });

    E.tuneOpen.addEventListener('click', function () {
      PW.sfx.click();
      E.tunePanel.classList.add('open');
    });
    E.tuneClose.addEventListener('click', function () {
      PW.sfx.click();
      E.tunePanel.classList.remove('open');
    });

    E.angle.addEventListener('input', function () {
      var v = +E.angle.value;
      E.angleVal.textContent = v + '°';
      PW.aimElevation = v;
      PW.View.setAim(v);
    });
  };

  /* ---------------- 零件面板 ---------------- */
  function buildTabs() {
    TABS.forEach(function (t) {
      var b = el('button', '', t.label);
      b.dataset.k = t.k;
      b.addEventListener('click', function () {
        if (tab === t.k) return;
        tab = t.k;
        PW.sfx.click();
        refreshTabState();
        renderParts();
      });
      E.tabs.appendChild(b);
    });
    refreshTabState();
  }

  function refreshTabState() {
    Array.prototype.forEach.call(E.tabs.children, function (b) {
      b.classList.toggle('on', b.dataset.k === tab);
    });
  }

  var EXTRA_ICONS = {
    winglet: '<svg viewBox="0 0 64 40" aria-hidden="true"><path d="M8 30 Q30 26 56 12"/><path d="M56 12 L54 2"/><path d="M8 30 L6 37"/></svg>',
    crease: '<svg viewBox="0 0 64 40" aria-hidden="true"><path d="M10 20 L54 20"/><path d="M14 13 L50 13"/><path d="M14 27 L50 27"/><path d="M10 20 L22 14 L54 14"/></svg>'
  };

  function renderParts() {
    E.list.innerHTML = '';
    var d = PW.design;

    if (tab === 'extras') {
      EXTRAS.forEach(function (p) {
        var on = !!d[p.id];
        var card = el('button', 'pcard' + (on ? ' on' : ''));
        card.innerHTML = EXTRA_ICONS[p.id] +
          '<div><div class="nm">' + p.name + '</div><div class="tg">' + (on ? '已装上' : '未装') + '</div></div>';
        card.addEventListener('click', function () {
          d[p.id] = !d[p.id];
          PW.sfx.snap();
          PW.app.rebuild();
          renderParts();
          U.refreshTune();
        });
        E.list.appendChild(card);
      });
      E.blurb.textContent = '小配件不算大改动，但加起来常常就是两三米。';
      return;
    }

    var arr = PARTS[tab];
    var key = tab === 'bodies' ? 'body' : (tab === 'wings' ? 'wing' : (tab === 'tails' ? 'tail' : 'nose'));
    arr.forEach(function (p) {
      var on = d[key] === p.id;
      var card = el('button', 'pcard' + (on ? ' on' : ''));
      card.innerHTML = PW.partIcon(tab, p, d) +
        '<div><div class="nm">' + p.name + '</div><div class="tg">' + p.tag + '</div></div>';
      card.addEventListener('click', function () {
        if (d[key] === p.id) return;
        d[key] = p.id;
        PW.sfx.snap();
        PW.app.rebuild();
        renderParts();
        U.refreshTune();
      });
      card.addEventListener('mouseenter', function () { E.blurb.textContent = p.blurb; });
      E.list.appendChild(card);
    });

    var cur = PART_INDEX[tab + ':' + d[key]];
    E.blurb.textContent = cur ? cur.blurb : '';
  }

  /* ---------------- 调校 ---------------- */
  function buildSliders() {
    SLIDERS.forEach(function (s) {
      var wrap = el('div', 'slider');
      var row = el('div', 'row');
      row.appendChild(el('label', '', s.label));
      var val = el('span', 'val', '');
      row.appendChild(val);
      var input = document.createElement('input');
      input.type = 'range';
      input.min = s.min; input.max = s.max; input.step = s.step;
      input.setAttribute('aria-label', s.label);
      input.addEventListener('input', function () {
        PW.design[s.key] = +input.value;
        val.textContent = s.fmt(+input.value);
        PW.app.rebuild();
        U.refreshTune();
      });
      input.addEventListener('change', function () { PW.sfx.click(); });
      wrap.appendChild(row);
      wrap.appendChild(input);
      s._input = input; s._val = val;
      E.sliders.appendChild(wrap);
    });
  }

  function buildBars() {
    ['lift', 'speed', 'stab'].forEach(function (k) {
      var b = el('div', 'bar');
      var label = { lift: '升力', speed: '速度', stab: '稳定' }[k];
      b.innerHTML = '<span class="k">' + label + '</span><span class="track"><span class="fill"></span></span><span class="w"></span>';
      b.dataset.k = k;
      E.bars.appendChild(b);
    });
  }

  function word(v) {
    return v >= 0.68 ? '高' : (v >= 0.36 ? '中' : '低');
  }

  U.refreshTune = function () {
    var d = PW.design;
    var a = aeroOf(d);
    var sc = designScores(d);

    E.specs.innerHTML = [
      ['质量', PW.m(a.mass * 1000) + '<i>g</i>'],
      ['翼展', PW.m(a.wing.halfSpan * 200) + '<i>cm</i>'],
      ['翼面积', Math.round(a.area * 10000) + '<i>cm²</i>'],
      ['展弦比', PW.m(a.AR * 10) / 10],
      ['重心裕度', (a.margin * 100).toFixed(1) + '<i>cm</i>'],
      ['翼载', (a.mass * 1000 / (a.area * 100)).toFixed(1) + '<i>g/dm²</i>']
    ].map(function (r) {
      return '<div><span class="k">' + r[0] + '</span><span class="v">' + r[1] + '</span></div>';
    }).join('');

    SLIDERS.forEach(function (s) {
      s._input.value = d[s.key];
      s._val.textContent = s.fmt(d[s.key]);
      var pct = (d[s.key] - s.min) / (s.max - s.min);
      s._input.style.setProperty('--p', pct);
    });

    Array.prototype.forEach.call(E.bars.children, function (b) {
      var v = sc[b.dataset.k];
      b.querySelector('.fill').style.width = Math.round(PW.clamp(v, 0.03, 1) * 100) + '%';
      b.querySelector('.w').textContent = word(v);
    });
  };

  U.refreshAll = function () {
    renderParts();
    U.refreshTune();
  };

  /* ---------------- 屏幕切换 ---------------- */
  var SCREENS = ['screen-title', 'screen-bench', 'screen-aim', 'screen-result'];
  U.show = function (id) {
    SCREENS.forEach(function (s) {
      var n = $(s);
      if (n) n.classList.toggle('on', s === id);
    });
    if (id !== 'screen-bench') E.tunePanel.classList.remove('open');
  };

  U.hideAll = function () {
    SCREENS.forEach(function (s) { $(s).classList.remove('on'); });
  };

  U.setBest = function (v) {
    E.best.textContent = v > 0 ? PW.m(v) + ' m' : '—';
  };

  /* ---------------- 蓄力 ---------------- */
  U.setGauge = function (v) {
    var pct = PW.clamp(v, 0, 1) * 100;
    E.gaugeFill.style.width = pct + '%';
    // 超过甜点区，力量条转红：告诉玩家"松手的时机过了"
    E.gaugeFill.style.background = v > SWEET
      ? 'linear-gradient(90deg,#8d3a2a,#cf3f2b)'
      : (v > 0.62 ? 'linear-gradient(90deg,#7a8b7d,#3d4f57)' : 'linear-gradient(90deg,#8d9a90,#5d6e6a)');
  };

  U.setAngle = function (v) {
    E.angle.value = v;
    E.angleVal.textContent = v + '°';
  };

  U.setCharging = function (on) {
    var b = $('btnThrow');
    b.classList.toggle('charging', on);
    b.textContent = on ? '松手！' : '按住蓄力';
    E.gaugeFill.style.width = on ? E.gaugeFill.style.width : '0%';
    if (!on) U.setGauge(0);
  };

  U.setHint = function (html) {
    E.aimHint.innerHTML = html;
  };

  /* ---------------- 飞行 HUD ---------------- */
  U.hudOn = function () { E.hud.classList.add('on'); };
  U.hudOff = function () { E.hud.classList.remove('on'); };
  U.setHud = function (dist, alt, time, spd) {
    E.hudDist.textContent = PW.m(dist);
    E.hudAlt.textContent = alt.toFixed(1);
    E.hudTime.textContent = time.toFixed(1);
    E.hudSpd.textContent = Math.round(spd * 3.6);
  };

  /* ---------------- 结果 ---------------- */
  function stars(k) {
    var s = '';
    for (var i = 1; i <= 5; i++) {
      s += '<svg viewBox="0 0 24 24" class="' + (i <= k - 1 ? 'on' : '') + '"><path d="M12 3.6l2.6 5.6 6 .7-4.5 4.1 1.3 6-5.4-3-5.4 3 1.3-6L3.4 9.9l6-.7z"/></svg>';
    }
    return s;
  }

  U.showResult = function (r) {
    var g = PW.gradeOf(r.dist);
    var dg = PW.diagnose(r);
    var best = PW.store.get('best', 0);
    var isRecord = r.dist > best + 0.05;

    E.resultCard.innerHTML =
      (isRecord ? '<div class="record">新纪录</div>' : '') +
      '<div class="eyebrow">试飞结果 · NO.' + String(PW.store.get('flights', []).length).padStart(3, '0') + '</div>' +
      '<div class="big"><span class="num">' + PW.m(r.dist) + '</span><span class="unit">m</span></div>' +
      '<div class="grade"><span class="stars">' + stars(g.k) + '</span>' +
      '<span class="txt">' + g.name + ' · ' + g.note + '</span></div>' +
      '<div class="statrow">' +
      '<div><span class="k">滞空</span><span class="v">' + PW.m(r.airTime) + ' s</span></div>' +
      '<div><span class="k">最高</span><span class="v">' + PW.m(r.maxY) + ' m</span></div>' +
      '<div><span class="k">落地角</span><span class="v">' + Math.round(r.impact) + '°</span></div>' +
      '</div>' +
      '<div class="diag ' + (dg.tone === 'good' ? 'good' : 'warn') + '">' +
      '<span class="ico">' + (dg.tone === 'good' ? '✓' : '!') + '</span><span>' + dg.text + '</span></div>' +
      '<div class="cardacts">' +
      '<button id="btnAgain" class="primary accent">再扔一次</button>' +
      '<button id="btnToBench" class="ghost">回工坊改设计</button>' +
      '</div>';

    $('btnAgain').addEventListener('click', function () { PW.sfx.click(); PW.app.toAim(); });
    $('btnToBench').addEventListener('click', function () { PW.sfx.click(); PW.app.toBench(); });
    U.show('screen-result');
  };

  /* ---------------- 记录 ---------------- */
  U._prevScreen = null;
  U.openRecords = function () {
    U._prevScreen = SCREENS.filter(function (s) { return $(s).classList.contains('on'); })[0] || 'screen-title';
    var body = $('recordsBody');
    var flights = PW.store.get('flights', []).slice();
    if (!flights.length) {
      body.innerHTML = '<p class="empty">还没有一次正式试飞。<br>去工坊装一架，扔出去。</p>';
    } else {
      var best = PW.store.get('best', 0);
      var rows = flights.slice(-40).reverse().map(function (f) {
        var d = new Date(f.t);
        var g = PW.gradeOf(f.d);
        var isBest = Math.abs(f.d - best) < 0.05;
        return '<div class="frow' + (isBest ? ' best' : '') + '">' +
          '<span class="d">' + (f.n || '一架纸飞机') + '</span>' +
          '<span class="t">' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' +
          String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + '</span>' +
          '<span class="m">' + PW.m(f.d) + ' m</span>' +
          '</div>';
      }).join('');
      body.innerHTML = rows;
    }
    SCREENS.forEach(function (s) { $(s).classList.remove('on'); });
    $('screen-records').classList.add('on');
  };

  U.closeRecords = function () {
    $('screen-records').classList.remove('on');
    var back = U._prevScreen || 'screen-title';
    var n = $(back);
    if (n) n.classList.add('on');
  };

  /* ---------------- 提示 ---------------- */
  U.toast = function (msg) {
    var box = $('toasts');
    var t = el('div', 'toast', msg);
    box.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('on'); });
    setTimeout(function () {
      t.classList.remove('on');
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 320);
    }, 2600);
  };

  U.flash = function (ms) {
    var f = $('fade');
    f.classList.add('on');
    setTimeout(function () { f.classList.remove('on'); }, ms || 240);
  };

  U.partsPanelCollapse = function (collapse) {
    var p = $('partsPanel');
    p.style.transition = 'opacity .2s, transform .2s';
    p.style.opacity = collapse ? '0' : '1';
    p.style.transform = collapse ? 'translateY(12px)' : 'none';
    p.style.pointerEvents = collapse ? 'none' : 'auto';
  };
})();
