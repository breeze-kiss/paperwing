/* =========================================================================
   PAPERWING · 30-mesh.js
   用参数把一张纸"折"成飞机。没有模型文件，全部是程序化几何：
   - 机身：沿轴线放样出的多边截面
   - 机翼：展向 × 弦向的网格，后掠、上反、翼梢小翼、升降舵折角都在顶点里算
   - 尾翼：立尾 + 水平安定面
   - 配重：回形针 / 橡皮泥
   改设计 = 重建几何，所以滑块一动，飞机形状真的会变。
   ========================================================================= */
(function () {
  'use strict';

  var TEX = null;

  /* ---- 纸的纹理：纤维 + 极淡的机印横线，让白纸在光下有东西可看 ---- */
  function paperTexture() {
    if (TEX) return TEX;
    var s = 512;
    var c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    g.fillStyle = '#f6f1e3';
    g.fillRect(0, 0, s, s);

    // 大块的明暗起伏（纸张不是纯色，有云状的厚薄不均）
    for (var i = 0; i < 58; i++) {
      var x = Math.random() * s, y = Math.random() * s, r = 40 + Math.random() * 120;
      var grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(198,186,158,' + (0.20 + Math.random() * 0.22) + ')');
      grd.addColorStop(1, 'rgba(226,220,203,0)');
      g.fillStyle = grd;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // 纤维
    g.lineWidth = 1;
    for (var j = 0; j < 5200; j++) {
      var fx = Math.random() * s, fy = Math.random() * s;
      var len = 2 + Math.random() * 12;
      var ang = Math.random() * Math.PI;
      g.strokeStyle = Math.random() < 0.5
        ? 'rgba(178,168,146,' + (0.08 + Math.random() * 0.18) + ')'
        : 'rgba(255,255,252,' + (0.16 + Math.random() * 0.34) + ')';
      g.beginPath();
      g.moveTo(fx, fy);
      g.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
      g.stroke();
    }
    // 纸机压出的极淡横线
    g.strokeStyle = 'rgba(120,140,150,0.07)';
    for (var k = 0; k < s; k += 32) {
      g.beginPath(); g.moveTo(0, k + 0.5); g.lineTo(s, k + 0.5); g.stroke();
    }

    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.encoding = THREE.sRGBEncoding;
    TEX = tex;
    return tex;
  }

  var MATS = null;
  function mats() {
    if (MATS) return MATS;
    MATS = {
      paper: new THREE.MeshStandardMaterial({
        color: 0xeae3d0, map: paperTexture(),
        roughness: 0.98, metalness: 0.0,
        side: THREE.DoubleSide,
        // 平面着色：折痕处的每个小面都有独立法线，看起来像一张真的被折过的纸
        flatShading: true,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
      }),
      crease: new THREE.LineBasicMaterial({ color: 0x6d6657, transparent: true, opacity: 0.34 }),
      clip: new THREE.MeshStandardMaterial({ color: 0xc2c8cc, roughness: 0.34, metalness: 0.92 }),
      clay: new THREE.MeshStandardMaterial({ color: 0x8e9a93, roughness: 1.0, metalness: 0.0 }),
      tape: new THREE.MeshStandardMaterial({ color: 0xdcd6c6, roughness: 0.8, metalness: 0.0, transparent: true, opacity: 0.85 })
    };
    return MATS;
  }

  /* ---- 通用放样：一组等点数的截面环 → 三角网格 ---- */
  function loft(rings, capStart, capEnd) {
    var pos = [], idx = [], uv = [];
    var n = rings[0].length;
    var rows = rings.length;
    for (var r = 0; r < rows; r++) {
      for (var p = 0; p < n; p++) {
        var v = rings[r][p];
        pos.push(v[0], v[1], v[2]);
        // 纸纹按 ~12cm 一个循环铺，别让纤维被拉成布条
        uv.push(p / n * 0.9, r / (rows - 1) * 2.6);
      }
    }
    for (var r2 = 0; r2 < rows - 1; r2++) {
      for (var p2 = 0; p2 < n; p2++) {
        var a = r2 * n + p2;
        var b = r2 * n + (p2 + 1) % n;
        var c = (r2 + 1) * n + p2;
        var d = (r2 + 1) * n + (p2 + 1) % n;
        idx.push(a, c, b, b, c, d);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /* ---- 机身 ---- */
  function bodyGeometry(b, len) {
    var stations = 16;
    var rings = [];
    var mid = len / 2;
    for (var i = 0; i <= stations; i++) {
      var t = i / stations;
      var wNorm = Math.pow(Math.min(t * 3.4, 1), 0.62) * (1 - 0.20 * t * t);
      var hNorm = Math.pow(Math.min(t * 2.3, 1), 0.72) * (1 - 0.34 * t * t);
      var kNorm = Math.pow(Math.min(t * 2.1, 1), 0.85) * (1 - 0.20 * t * t);
      // 机头最前端收成一个点
      if (t < 0.02) { wNorm *= 0.25; hNorm *= 0.25; kNorm *= 0.25; }
      var w = b.halfW * wNorm, h = b.topH * hNorm, d = b.keel * kNorm;
      var x = mid - t * len;
      rings.push([
        [x, h, 0],
        [x, h * 0.30, w * 0.80],
        [x, 0, w],
        [x, -d * 0.55, w * 0.55],
        [x, -d, 0],
        [x, -d * 0.55, -w * 0.55],
        [x, 0, -w],
        [x, h * 0.30, -w * 0.80]
      ]);
    }
    return loft(rings);
  }

  /* ---- 机翼（单侧）---- */
  function wingGeometry(w, aero, design, side, zRoot, xLE) {
    var ns = 14, nc = 6;
    var halfSpan = w.halfSpan;
    var dih = PW.rad(design.dihedral);
    var sweep = PW.rad(w.sweep);
    var trim = PW.rad(design.trim);
    var winglet = !!design.winglet;

    var pos = [], idx = [], uv = [];
    for (var i = 0; i <= ns; i++) {
      var s = i / ns;
      var z = zRoot + s * (halfSpan - zRoot);
      var sweepBack = s * halfSpan * Math.tan(sweep);
      var chord = PW.lerp(w.root, w.tip, Math.pow(s, 0.9));
      var xle = xLE - sweepBack;

      // 上反角：从翼根折起，翼尖小翼再额外折一段
      var y = Math.tan(dih) * (z - zRoot);
      if (winglet) {
        var wt = PW.smooth(PW.clamp((s - 0.86) / 0.14, 0, 1));
        y += wt * wt * halfSpan * 0.30;
      }

      for (var j = 0; j <= nc; j++) {
        var c = j / nc;
        var x = xle - c * chord;
        var yy = y;
        // 升降舵：后缘 28% 沿折线上翘 / 下压
        if (c > 0.72) {
          var k = Math.pow((c - 0.72) / 0.28, 1.5);
          yy += k * chord * Math.sin(trim) * 1.15;
        }
        // 一点点翼型弯度，避免看起来像一张硬纸板
        yy += Math.sin(Math.PI * c) * chord * 0.012 * (1 - 0.5 * s);
        pos.push(x, yy, side * z);
        uv.push(c * chord * 8.6, s * (halfSpan / 0.12));
      }
    }
    for (var i2 = 0; i2 < ns; i2++) {
      for (var j2 = 0; j2 < nc; j2++) {
        var a = i2 * (nc + 1) + j2;
        var b2 = a + (nc + 1);
        if (side > 0) idx.push(a, a + 1, b2, a + 1, b2 + 1, b2);
        else idx.push(a, b2, a + 1, a + 1, b2, b2 + 1);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /* ---- 尾翼 ---- */
  function finGeometry(t, len, x0) {
    var h = t.finH;
    var chord = Math.min(0.055, t.finH * 1.25);
    var pos = [
      x0, 0, 0,
      x0 - chord, 0, 0,
      x0 - chord * 1.35, h, 0,
      x0 - chord * 0.28, h, 0
    ];
    var idx = [0, 3, 1, 1, 3, 2];
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0.6, 0, 0.8, 0.6, 0.2, 0.6], 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  function stabGeometry(t, x0) {
    var half = t.stab * 0.5;
    var chord = Math.min(0.048, half * 1.6);
    var geo = new THREE.BufferGeometry();
    var pos = [], idx = [], uv = [];
    for (var s = -1; s <= 1; s += 2) {
      var base = pos.length / 3;
      pos.push(
        x0, 0.002, 0,
        x0 - chord, 0.002, 0,
        x0 - chord * 0.86, 0.002 + 0.006, s * half,
        x0 + 0.002, 0.002 + 0.004, s * half
      );
      uv.push(0, 0, 0.5, 0, 0.44, 0.5, 0.02, 0.5);
      if (s > 0) idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  function clipGeometry() {
    var g = new THREE.TorusGeometry(0.0058, 0.00095, 5, 14);
    g.rotateY(Math.PI / 2);
    return g;
  }

  function clayGeometry() {
    var g = new THREE.IcosahedronGeometry(0.0082, 1);
    var p = g.attributes.position;
    for (var i = 0; i < p.count; i++) {
      var k = 0.78 + Math.random() * 0.44;
      p.setXYZ(i, p.getX(i) * k * 1.25, p.getY(i) * k * 0.9, p.getZ(i) * k * 1.1);
    }
    g.computeVertexNormals();
    return g;
  }

  /* ---- 主构建 ---- */
  PW.buildPlane = function (design, aero) {
    var M = mats();
    var b = aero.body, w = aero.wing, t = aero.tail;
    var len = b.len;
    var mid = len / 2;
    var g = new THREE.Group();
    var parts = {};

    // 机身
    var bodyGeo = bodyGeometry(b, len);
    var body = new THREE.Mesh(bodyGeo, M.paper);
    body.castShadow = true; body.receiveShadow = true;
    g.add(body); parts.body = body;
    var bodyEdge = new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo, 24), M.crease);
    g.add(bodyEdge);

    // 机翼
    var wingZ = b.halfW * 0.55;
    var xLE = mid - (aero.wingX - 0.25 * w.root);
    var wl = new THREE.Mesh(wingGeometry(w, aero, design, 1, wingZ, xLE), M.paper);
    var wr = new THREE.Mesh(wingGeometry(w, aero, design, -1, wingZ, xLE), M.paper);
    [wl, wr].forEach(function (m) { m.castShadow = true; m.receiveShadow = true; g.add(m); });
    var wlE = new THREE.LineSegments(new THREE.EdgesGeometry(wl.geometry, 30), M.crease);
    var wrE = new THREE.LineSegments(new THREE.EdgesGeometry(wr.geometry, 30), M.crease);
    g.add(wlE); g.add(wrE);
    parts.wing = new THREE.Group();
    parts.wing.add(wl, wr, wlE, wrE);
    g.add(parts.wing);

    // 尾翼
    var tailGroup = new THREE.Group();
    if (t.finH > 0) {
      var fin = new THREE.Mesh(finGeometry(t, len, -mid + 0.012), M.paper);
      fin.castShadow = true; fin.receiveShadow = true;
      tailGroup.add(fin);
      tailGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(fin.geometry, 30), M.crease));
    }
    if (t.stab > 0) {
      var stab = new THREE.Mesh(stabGeometry(t, -mid + 0.014), M.paper);
      stab.position.y = (t.id === 'ttail') ? t.finH * 0.92 : 0;
      stab.castShadow = true; stab.receiveShadow = true;
      tailGroup.add(stab);
      tailGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(stab.geometry, 30), M.crease));
    }
    g.add(tailGroup); parts.tail = tailGroup;

    // 配重
    var noseGroup = new THREE.Group();
    var nid = design.nose;
    if (nid === 'clip1' || nid === 'clip2') {
      var count = nid === 'clip1' ? 1 : 2;
      for (var i = 0; i < count; i++) {
        var c = new THREE.Mesh(clipGeometry(), M.clip);
        c.position.set(mid - 0.010 - i * 0.010, -0.001, 0);
        c.castShadow = true;
        noseGroup.add(c);
      }
    } else if (nid === 'clay') {
      var clay = new THREE.Mesh(clayGeometry(), M.clay);
      clay.position.set(mid - 0.012, -0.002, 0);
      clay.castShadow = true;
      noseGroup.add(clay);
    }
    g.add(noseGroup); parts.nose = noseGroup;

    // 配件：折痕加固 = 机身上一道明显的压痕
    if (design.crease) {
      var lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(mid - 0.02, b.topH * 0.9, 0),
        new THREE.Vector3(-mid + 0.02, b.topH * 0.55, 0)
      ]);
      var line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x8d8471, transparent: true, opacity: 0.5 }));
      g.add(line);
    }

    g.userData.parts = parts;
    g.userData.len = len;
    return g;
  };

  /* ---- 把一整架飞机缩放到某个大小（给预览小图用） ---- */
  PW.disposeTree = function (root) {
    root.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material !== mats().paper && o.material !== mats().crease
        && o.material !== mats().clip && o.material !== mats().clay) {
        o.material.dispose();
      }
    });
  };

  /* ---- 2D 轮廓：给零件卡片画小图标，和 3D 用的是同一套参数 ---- */
  PW.partIcon = function (kind, part, design) {
    var W = 64, H = 40, cx = W / 2, cy = H / 2;
    var d = '';
    if (kind === 'bodies') {
      var L = 46, hw = 4 + part.halfW * 190;
      d = 'M' + (cx - L / 2) + ' ' + cy + ' L' + (cx + L / 2) + ' ' + cy
        + ' M' + (cx - L / 2 + 6) + ' ' + (cy - hw * 0.55) + ' L' + (cx + L / 2) + ' ' + cy
        + ' L' + (cx - L / 2 + 6) + ' ' + (cy + hw)
        + ' Z';
    } else if (kind === 'wings') {
      var span = 24 + part.halfSpan * 130;
      var sw = part.sweep * 0.42;
      var tipX = cx + span * 0.5;
      var midX = cx + 2;
      var y0 = cy - 5;
      d = 'M' + (midX - 8) + ' ' + y0 + ' L' + tipX + ' ' + (y0 - sw * 0.35)
        + ' L' + (tipX - 2) + ' ' + (y0 + 9 - sw * 0.1)
        + ' L' + (midX - 8) + ' ' + (y0 + 15) + ' Z'
        + ' M' + (midX - 8) + ' ' + (y0 + 30) + ' L' + tipX + ' ' + (y0 + 30 + sw * 0.35)
        + ' L' + (tipX - 2) + ' ' + (y0 + 21 - sw * 0.1)
        + ' L' + (midX - 8) + ' ' + (y0 + 15) + ' Z';
    } else if (kind === 'tails') {
      if (part.finH > 0) d += 'M' + (cx + 10) + ' ' + cy + ' L' + (cx - 12) + ' ' + cy
        + ' L' + (cx - 16) + ' ' + (cy - part.finH * 260) + ' L' + (cx + 4) + ' ' + (cy - part.finH * 240) + ' Z';
      if (part.stab > 0) d += ' M' + (cx - 18) + ' ' + cy + ' L' + (cx + 10) + ' ' + cy
        + ' L' + (cx + 4) + ' ' + (cy + 5) + ' L' + (cx - 14) + ' ' + (cy + 5) + ' Z';
      if (!part.finH && !part.stab) d += 'M' + (cx - 10) + ' ' + cy + ' L' + (cx + 10) + ' ' + cy;
    } else if (kind === 'noses') {
      if (part.id === 'none') d = 'M' + (cx - 8) + ' ' + cy + ' L' + (cx + 8) + ' ' + cy;
      else if (part.id === 'clay') d = '<circle cx="' + cx + '" cy="' + cy + '" r="6.5"/>';
      else {
        d = '<ellipse cx="' + cx + '" cy="' + cy + '" rx="7" ry="4.6"/>';
        if (part.id === 'clip2') d += '<ellipse cx="' + (cx + 11) + '" cy="' + cy + '" rx="5" ry="3.4"/>';
      }
    }
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' + (
      d.indexOf('<') === 0 ? d : '<path d="' + d + '" />'
    ) + '</svg>';
  };
})();
