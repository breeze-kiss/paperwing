/* =========================================================================
   PAPERWING · 40-scene.js
   两个场景：工坊（工作台、摄影棚光）与试飞场（草地、标尺、天空）。
   共用一个 renderer。
   ========================================================================= */
(function () {
  'use strict';

  var V = PW.View = {
    renderer: null, camera: null, scene: null,
    bench: null, field: null,
    mode: 'bench',
    quality: 1,
    shift: 0,          // 窄屏时把主体往上抬（避免被底部面板压住）
    titleMode: false,
    needsRender: true
  };

  V.setViewShift = function (v) { this.shift = v; };

  /* ================= 通用素材 ================= */
  function skyMaterial(top, bottom, power) {
    return new THREE.ShaderMaterial({
      uniforms: {
        top: { value: new THREE.Color(top) },
        bottom: { value: new THREE.Color(bottom) },
        pw: { value: power || 0.85 }
      },
      vertexShader: [
        'varying vec3 vP;',
        'void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 top; uniform vec3 bottom; uniform float pw;',
        'varying vec3 vP;',
        'void main(){',
        '  float h = normalize(vP).y * 0.5 + 0.5;',
        '  gl_FragColor = vec4(mix(bottom, top, pow(clamp(h,0.0,1.0), pw)), 1.0);',
        '}'
      ].join('\n'),
      side: THREE.BackSide, depthWrite: false, fog: false
    });
  }

  function grassTexture() {
    var s = 512, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    g.fillStyle = '#5e7c43';
    g.fillRect(0, 0, s, s);
    // 割草机压出的两色条带，横向铺：给场地一个方向感和尺度
    for (var b = 0; b < 4; b++) {
      g.fillStyle = b % 2 ? 'rgba(126,152,88,0.12)' : 'rgba(58,80,44,0.09)';
      g.fillRect(0, b * s / 4, s, s / 4);
    }
    for (var i = 0; i < 9000; i++) {
      var x = Math.random() * s, y = Math.random() * s, r = 1 + Math.random() * 3.4;
      var l = Math.random();
      g.fillStyle = 'rgba(' + Math.floor(74 + 54 * l) + ',' + Math.floor(104 + 52 * l) + ',' + Math.floor(52 + 34 * l) + ',0.42)';
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    for (var j = 0; j < 9000; j++) {
      var gx = Math.random() * s, gy = Math.random() * s;
      g.strokeStyle = 'rgba(' + Math.floor(112 + Math.random() * 62) + ',' + Math.floor(144 + Math.random() * 50) + ',78,0.22)';
      g.lineWidth = Math.random() < 0.15 ? 1.4 : 1;
      g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + Math.random() * 4 - 2, gy - 2.5 - Math.random() * 4); g.stroke();
    }
    // 几撮干草
    for (var k = 0; k < 90; k++) {
      var dx = Math.random() * s, dy = Math.random() * s;
      g.fillStyle = 'rgba(158,160,96,0.30)';
      g.beginPath(); g.ellipse(dx, dy, 2 + Math.random() * 5, 1 + Math.random() * 2, Math.random() * 3, 0, Math.PI * 2); g.fill();
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(68, 68);
    t.anisotropy = 8;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function labelTexture(text, opts) {
    opts = opts || {};
    var pad = 16, fs = 64;
    var c = document.createElement('canvas');
    var g = c.getContext('2d');
    var font = '600 ' + fs + 'px ui-monospace, "SF Mono", Consolas, monospace';
    g.font = font;
    var w = Math.ceil(g.measureText(text).width) + pad * 2;
    c.width = w; c.height = fs + pad * 2;
    g = c.getContext('2d');
    g.font = font;
    g.fillStyle = opts.bg || 'rgba(0,0,0,0)';
    if (opts.bg) g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = opts.color || '#ffffff';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, c.width / 2, c.height / 2 + 2);
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function shadowBlobTexture() {
    var s = 128, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(24,28,24,0.55)');
    grd.addColorStop(0.55, 'rgba(24,28,24,0.22)');
    grd.addColorStop(1, 'rgba(24,28,24,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
    return new THREE.CanvasTexture(c);
  }

  /* ================= 初始化 ================= */
  V.init = function (canvas) {
    var r = new THREE.WebGLRenderer({
      canvas: canvas, antialias: true, alpha: false,
      powerPreference: 'high-performance'
    });
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.60;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.setClearColor(0xdfe6e8, 1);
    this.renderer = r;

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.01, 600);

    this.bench = buildBench();
    this.field = buildField();
    this.scene = this.bench.scene;
    this.camera = this.bench.camera;
    this.resize();
  };

  V.resize = function () {
    var r = this.renderer;
    if (!r) return;
    var w = window.innerWidth, h = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (PW.View.quality < 1) dpr = Math.min(dpr, 1.35);
    r.setPixelRatio(dpr);
    r.setSize(w, h, false);
    // 两个相机都同步，省得切换场景时漏掉某一个（曾因此把场地相机锁在 aspect=1）
    var ar = w / h;
    this.portrait = w <= 860;
    this.bench.camera.aspect = ar;
    this.bench.camera.updateProjectionMatrix();
    this.field.camera.aspect = ar;
    this.field.camera.updateProjectionMatrix();
  };

  /* 切割垫：深绿底 + 细网格，白纸飞机压在上面才有对比 */
  function matTexture() {
    var s = 1024, c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    g.fillStyle = '#46564a';
    g.fillRect(0, 0, s, s);
    for (var i = 0; i < 5200; i++) {
      var x = Math.random() * s, y = Math.random() * s;
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
      g.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    // 细网格（1 cm）
    g.strokeStyle = 'rgba(226,236,222,0.075)';
    g.lineWidth = 1;
    for (var k = 0; k <= s; k += 32) {
      g.beginPath(); g.moveTo(k + 0.5, 0); g.lineTo(k + 0.5, s); g.stroke();
      g.beginPath(); g.moveTo(0, k + 0.5); g.lineTo(s, k + 0.5); g.stroke();
    }
    // 主网格（5 cm）
    g.strokeStyle = 'rgba(226,236,222,0.17)';
    g.lineWidth = 2;
    for (var j = 0; j <= s; j += 160) {
      g.beginPath(); g.moveTo(j + 0.5, 0); g.lineTo(j + 0.5, s); g.stroke();
      g.beginPath(); g.moveTo(0, j + 0.5); g.lineTo(s, j + 0.5); g.stroke();
    }
    // 中心十字
    g.strokeStyle = 'rgba(226,236,222,0.26)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(s / 2, s / 2 - 26); g.lineTo(s / 2, s / 2 + 26); g.stroke();
    g.beginPath(); g.moveTo(s / 2 - 26, s / 2); g.lineTo(s / 2 + 26, s / 2); g.stroke();
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(11, 11);
    t.anisotropy = 8;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  /* ================= 工坊 ================= */
  function buildBench() {
    var scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(24, 24, 16), skyMaterial('#efece3', '#c6c2b5', 1.7)));

    var cam = new THREE.PerspectiveCamera(30, 1, 0.02, 60);
    cam.position.set(0.5, 0.9, 0.6);

    // 光：主光（形体） + 补光（暗部） + 轮廓光（把白纸从背景里剥出来）
    var hemi = new THREE.HemisphereLight(0xdfeaf2, 0x2f3a33, 0.26);
    scene.add(hemi);

    var key = new THREE.DirectionalLight(0xfff0d8, 1.15);
    key.position.set(0.85, 1.55, 0.95);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    var sc = key.shadow.camera;
    sc.left = -0.7; sc.right = 0.7; sc.top = 0.7; sc.bottom = -0.7; sc.near = 0.2; sc.far = 4.5;
    key.shadow.bias = -0.0009;
    key.shadow.radius = 4;
    scene.add(key);

    var fill = new THREE.DirectionalLight(0xcfe0ff, 0.20);
    fill.position.set(-1.4, 0.5, -0.7);
    scene.add(fill);

    var rim = new THREE.DirectionalLight(0xffffff, 0.42);
    rim.position.set(-0.45, 0.9, -1.5);
    scene.add(rim);

    // 台面：深绿切割垫 + 深色台体
    var mat = new THREE.Mesh(
      new THREE.CircleGeometry(3.5, 72),
      new THREE.MeshStandardMaterial({ map: matTexture(), roughness: 0.92, metalness: 0 })
    );
    mat.rotation.x = -Math.PI / 2;
    mat.position.y = 0.001;
    mat.receiveShadow = true;
    scene.add(mat);

    var table = new THREE.Mesh(
      new THREE.CylinderGeometry(3.52, 3.5, 0.08, 72),
      new THREE.MeshStandardMaterial({ color: 0x28322c, roughness: 0.85, metalness: 0.05 })
    );
    table.position.y = -0.04;
    table.receiveShadow = true;
    scene.add(table);

    var ring = new THREE.Mesh(
      new THREE.RingGeometry(1.2, 1.235, 96),
      new THREE.MeshBasicMaterial({ color: 0xcfd8c8, transparent: true, opacity: 0.10, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.003;
    scene.add(ring);

    // 展示支架：一根细杆
    var stand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0018, 0.0024, 0.155, 10),
      new THREE.MeshStandardMaterial({ color: 0x6d7d72, roughness: 0.42, metalness: 0.45 })
    );
    stand.position.set(0, 0.0775, 0);
    stand.castShadow = true;
    scene.add(stand);

    var standTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.0042, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0x6d7d72, roughness: 0.4, metalness: 0.45 })
    );
    standTop.position.set(0, 0.155, 0);
    scene.add(standTop);

    // 台面上不摆道具：画面里只留这一架纸飞机和它的影子

    var holder = new THREE.Group();
    scene.add(holder);

    var orbit = { yaw: 0.62, pitch: 0.30, dist: 0.98, dirty: true };
    var state = {
      scene: scene, camera: cam, orbit: orbit,
      holder: holder, plane: null,
      key: key, ring: ring,
      // 相机入场：从远处推近
      intro: 0, introDur: 1.1
    };
    return state;
  }

  V.mountPlane = function (plane, which) {
    var target = which === 'field' ? this.field : this.bench;
    if (target.plane) {
      target.holder.remove(target.plane);
      PW.disposeTree(target.plane);
    }
    target.plane = plane;
    target.holder.add(plane);
    this.needsRender = true;
  };

  V.setBenchPlaneVisible = function (vis) {
    if (this.bench.holder) this.bench.holder.visible = vis;
  };

  /* ================= 试飞场 ================= */
  function buildField() {
    var scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xe2ebe6, 62, 240);

    var sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), skyMaterial('#7fa8c8', '#e6eee9', 0.72));
    scene.add(sky);

    var cam = new THREE.PerspectiveCamera(45, 1, 0.05, 600);

    var hemi = new THREE.HemisphereLight(0xdcecf7, 0x6f7a55, 0.50);
    scene.add(hemi);

    var sun = new THREE.DirectionalLight(0xfff2da, 1.15);
    sun.position.set(-6, 12, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    var sc = sun.shadow.camera;
    sc.left = -5; sc.right = 5; sc.top = 5; sc.bottom = -5; sc.near = 0.5; sc.far = 40;
    sun.shadow.bias = -0.0012;
    sun.shadow.radius = 2.5;
    scene.add(sun);
    scene.add(sun.target);

    // 地面
    var ground = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 320),
      new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1.0, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // 标尺线 + 距离牌
    var chalk = new THREE.MeshBasicMaterial({ color: 0xf2f4ec, transparent: true, opacity: 0.42 });
    var lines = new THREE.Group();
    for (var d = 0; d <= 50; d += 5) {
      var isMajor = d % 10 === 0;
      var line = new THREE.Mesh(new THREE.PlaneGeometry(isMajor ? 0.09 : 0.05, 7 + (isMajor ? 1 : 0)), chalk);
      line.rotation.x = -Math.PI / 2;
      line.position.set(d, 0.006, 0);
      lines.add(line);
    }
    // 起掷线
    var start = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 12), new THREE.MeshBasicMaterial({ color: 0xf7f3e6, transparent: true, opacity: 0.8 }));
    start.rotation.x = -Math.PI / 2;
    start.position.set(0, 0.008, 0);
    lines.add(start);
    scene.add(lines);

    var labels = new THREE.Group();
    for (var dd = 5; dd <= 50; dd += 5) {
      var tex = labelTexture(dd + ' m', { color: dd % 10 === 0 ? '#ffffff' : 'rgba(255,255,255,0.82)' });
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true }));
      var scale = dd % 10 === 0 ? 0.40 : 0.30;
      sp.scale.set(scale * tex.image.width / tex.image.height, scale, 1);
      sp.position.set(dd, 0.68, -3.6);
      labels.add(sp);

      var post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.014, 0.014, 0.56, 6),
        new THREE.MeshStandardMaterial({ color: 0xf0ece0, roughness: 0.9 })
      );
      post.position.set(dd, 0.28, -3.6);
      post.castShadow = true;
      labels.add(post);
    }
    scene.add(labels);

    // 远处的树带：只做尺度参考，不抢主体
    var trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4636, roughness: 1 });
    var leafMats = [
      new THREE.MeshStandardMaterial({ color: 0x46603a, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x54714a, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x3b5330, roughness: 1 })
    ];
    var treeGroup = new THREE.Group();
    var rnd = (function (seed) {
      return function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    })(20261225);
    for (var i = 0; i < 26; i++) {
      var side = i % 2 === 0 ? 1 : -1;
      var tx = -12 + rnd() * 96;
      var tz = side * (17 + rnd() * 16);
      var hgt = 3.4 + rnd() * 3.2;
      var leaf = leafMats[i % 3];
      var tr = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, hgt * 0.5, 5), trunkMat);
      tr.position.set(tx, hgt * 0.24, tz);
      // 两段锥体错开叠起来，比单个圆锥更像一棵树
      var lf1 = new THREE.Mesh(new THREE.ConeGeometry(hgt * 0.33, hgt * 0.62, 6), leaf);
      lf1.position.set(tx, hgt * 0.60, tz);
      lf1.rotation.y = rnd() * 1.2;
      var lf2 = new THREE.Mesh(new THREE.ConeGeometry(hgt * 0.24, hgt * 0.52, 6), leaf);
      lf2.position.set(tx, hgt * 0.90, tz);
      lf2.rotation.y = rnd() * 1.2;
      tr.castShadow = false; lf1.castShadow = false; lf2.castShadow = false;
      treeGroup.add(tr); treeGroup.add(lf1); treeGroup.add(lf2);
    }
    scene.add(treeGroup);

    // 云
    var cloudTex = (function () {
      var s = 128, c = document.createElement('canvas');
      c.width = c.height = s;
      var g = c.getContext('2d');
      for (var i = 0; i < 9; i++) {
        var x = s * (0.25 + Math.random() * 0.5), y = s * (0.3 + Math.random() * 0.4), r = s * (0.16 + Math.random() * 0.2);
        var grd = g.createRadialGradient(x, y, 0, x, y, r);
        grd.addColorStop(0, 'rgba(255,255,255,0.55)');
        grd.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grd; g.fillRect(0, 0, s, s);
      }
      return new THREE.CanvasTexture(c);
    })();
    for (var ci = 0; ci < 7; ci++) {
      var cloud = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.65, depthWrite: false, fog: false }));
      var cw = 40 + Math.random() * 50;
      cloud.scale.set(cw, cw * 0.34, 1);
      cloud.position.set(-40 + Math.random() * 200, 24 + Math.random() * 22, -60 - Math.random() * 60);
      scene.add(cloud);
    }

    // 落地标记
    var landing = new THREE.Group();
    var ringM = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.42, 40),
      new THREE.MeshBasicMaterial({ color: 0xd0402c, transparent: true, opacity: 0.95, side: THREE.DoubleSide })
    );
    ringM.rotation.x = -Math.PI / 2;
    ringM.position.y = 0.01;
    landing.add(ringM);
    var pinGeo = new THREE.CylinderGeometry(0.006, 0.006, 1.0, 6);
    var pin = new THREE.Mesh(pinGeo, new THREE.MeshBasicMaterial({ color: 0xd0402c }));
    pin.position.y = 0.5;
    landing.add(pin);
    var flag = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.2), new THREE.MeshBasicMaterial({ color: 0xd0402c, side: THREE.DoubleSide }));
    flag.position.set(0.17, 0.9, 0);
    landing.add(flag);
    landing.visible = false;
    scene.add(landing);

    // 轨迹线
    var trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * 900), 3));
    trailGeo.setDrawRange(0, 0);
    var trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false
    }));
    trail.frustumCulled = false;
    scene.add(trail);

    // 投掷点：脚下的一个小圆盘
    var pad = new THREE.Mesh(
      new THREE.CircleGeometry(0.22, 24),
      new THREE.MeshBasicMaterial({ color: 0xf7f3e6, transparent: true, opacity: 0.55 })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, 0.009, 0);
    scene.add(pad);

    var aimLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0)]),
      new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.85 })
    );
    aimLine.frustumCulled = false;
    scene.add(aimLine);

    var fHolder = new THREE.Group();
    scene.add(fHolder);

    return {
      scene: scene, camera: cam, ground: ground,
      sun: sun, labels: labels, lines: lines, trees: treeGroup,
      landing: landing, landingRing: ringM, landingFlag: flag,
      trail: trail, trailCount: 0,
      aimLine: aimLine, pad: pad,
      holder: fHolder, plane: null, shadowBlob: null
    };
  }

  V.showBench = function () {
    this.scene = this.bench.scene;
    this.camera = this.bench.camera;
    this.mode = 'bench';
    this.bench.intro = 0;
    this.resize();
    this.needsRender = true;
  };

  V.showField = function () {
    this.scene = this.field.scene;
    this.camera = this.field.camera;
    this.mode = 'field';
    this.resize();
    this.needsRender = true;
  };

  /* ---- 工坊轨道相机 ---- */
  V.orbitBench = function (dx, dy) {
    var o = this.bench.orbit;
    o.yaw -= dx * 0.006;
    o.pitch = PW.clamp(o.pitch + dy * 0.005, 0.02, 1.15);
    this.needsRender = true;
  };

  V.zoomBench = function (dz) {
    var o = this.bench.orbit;
    o.dist = PW.clamp(o.dist + dz * 0.0012, 0.62, 1.7);
    this.needsRender = true;
  };

  V.setOrbit = function (yaw, pitch, dist) {
    var o = this.bench.orbit;
    o.yaw = yaw; o.pitch = pitch; o.dist = dist;
  };

  function updateBenchCamera(dt, t) {
    var b = V.bench, o = b.orbit;
    b.intro = Math.min(1, b.intro + dt / b.introDur);
    var e = PW.easeOut(b.intro);
    var extra = (1 - e) * 0.55;      // 开场从更远处推近
    // 标题页：飞机偏到画面右侧，给左下角的标题让位
    var tx = V.titleMode ? (V.portrait ? 0 : -0.13) : 0;
    var ty = 0.175 - V.shift;
    var yaw = o.yaw + (V.titleMode ? Math.sin(t * 0.28) * 0.07 : 0);
    // 竖屏时画面窄、面板压在下半屏：把相机退远一点，飞机才不会被裁掉
    var d = (o.dist + extra) * (V.portrait ? 3.0 : 1);
    var target = new THREE.Vector3(tx, ty, 0);
    var cp = new THREE.Vector3(
      target.x + Math.sin(yaw) * Math.cos(o.pitch) * d,
      target.y + Math.sin(o.pitch) * d + 0.03,
      target.z + Math.cos(yaw) * Math.cos(o.pitch) * d
    );
    b.camera.position.lerp(cp, 1 - Math.exp(-8 * dt));
    b.camera.lookAt(target);
  }

  /* ---- 场地相机 ---- */
  V.aimCamera = function () {
    var f = this.field;
    if (this.portrait) {
      // 竖屏画幅很窄（hFOV 只有 21°）：侧机位会把飞机挤出画面。
      // 改成"举过肩、俯看"的视角——飞机在三等分左下，标尺向消失点收束
      f.camera.position.set(-1.75, 2.02, 0.30);
      f.camera.lookAt(10.2, -1.13 - this.shift * 0.8, -0.66);
      f.camera.fov = 50;
    } else {
      f.camera.position.set(-1.9, 1.68, 0.66);
      f.camera.lookAt(8.0, 1.20 - this.shift * 0.8, -0.18);
      f.camera.fov = 46;
    }
    f.camera.updateProjectionMatrix();
  };

  V.resetField = function () {
    var f = this.field;
    f.trailCount = 0;
    f.trail.geometry.setDrawRange(0, 0);
    f.landing.visible = false;
    f.aimLine.visible = true;
    this.aimCamera();
    this.needsRender = true;
  };

  V.setAim = function (elevationDeg) {
    var f = this.field;
    var a = PW.rad(elevationDeg);
    var L = 2.8;
    var pts = [new THREE.Vector3(0.12, 1.45, 0), new THREE.Vector3(0.12 + Math.cos(a) * L, 1.45 + Math.sin(a) * L, 0)];
    f.aimLine.geometry.dispose();
    f.aimLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    f.aimLine.computeLineDistances();
    this.needsRender = true;
  };

  V.clearTrail = function () {
    var f = this.field;
    f.trailCount = 0;
    f.trail.geometry.setDrawRange(0, 0);
  };

  V.pushTrail = function (x, y) {
    var f = this.field;
    if (f.trailCount >= 900) return;
    var arr = f.trail.geometry.attributes.position.array;
    var i = f.trailCount * 3;
    arr[i] = x; arr[i + 1] = y; arr[i + 2] = 0;
    f.trailCount++;
    f.trail.geometry.attributes.position.needsUpdate = true;
    f.trail.geometry.setDrawRange(0, f.trailCount);
    f.trail.geometry.computeBoundingSphere();
  };

  V.placeLanding = function (dist, label) {
    var f = this.field;
    f.landing.visible = true;
    f.landing.position.set(dist, 0, 0);
    if (f.landingLabel) {
      f.landing.remove(f.landingLabel);
      if (f.landingLabel.material.map) f.landingLabel.material.map.dispose();
      f.landingLabel.material.dispose();
    }
    var tex = labelTexture(label, { color: '#ffffff', bg: 'rgba(208,64,44,0.95)' });
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.scale.set(0.30 * tex.image.width / tex.image.height, 0.30, 1);
    sp.position.set(0, 1.12, 0);
    f.landing.add(sp);
    f.landingLabel = sp;
    f.aimLine.visible = false;
  };

  /* ---- 飞行相机：跟随 + 侧后方 ---- */
  var camPos = new THREE.Vector3(-2.35, 1.62, 1.62);
  var camLook = new THREE.Vector3(9, 1.05, -0.4);

  V.flightCamera = function (px, py, vx, vy, dt, landed) {
    var f = this.field;
    var speed = Math.sqrt(vx * vx + vy * vy);
    // 纸飞机只有 24 cm，追尾机位必须贴得很近才有"在飞"的体感
    var back = 0.92 + Math.min(speed * 0.05, 0.55);
    var side = 0.95;
    var height = 0.30 + Math.min(py * 0.10, 1.0);
    var tx = px - back, ty = py + height, tz = side;
    // 纸飞机 10 m/s 掠过，一阶跟随会落后 v/k 米（≈3 m），飞机就成小点了；
    // 所以 x 轴跟得很紧，只有高度和侧偏做阻尼
    camPos.x = PW.damp(camPos.x, tx, 14.0, dt);
    camPos.y = PW.damp(camPos.y, ty, 4.0, dt);
    camPos.z = PW.damp(camPos.z, tz, 4.0, dt);
    camLook.x = PW.damp(camLook.x, px + 1.15, 18.0, dt);
    camLook.y = PW.damp(camLook.y, py + 0.02, 5.0, dt);
    camLook.z = PW.damp(camLook.z, 0, 5.0, dt);
    f.camera.position.copy(camPos);
    f.camera.lookAt(camLook);
    var wantFov = 44 + Math.min(speed * 0.55, 8);
    f.camera.fov = PW.damp(f.camera.fov, wantFov, 2.5, dt);
    f.camera.updateProjectionMatrix();

    // 阳光跟着飞机，阴影才会始终清晰
    f.sun.position.set(px - 6, py + 12, 5);
    f.sun.target.position.set(px, 0, 0);
    f.sun.target.updateMatrixWorld();
  };

  V.resetFlightCam = function () {
    var f = this.field;
    camPos.set(f.camera.position.x, f.camera.position.y, f.camera.position.z);
    camLook.set(9, 1.05, -0.4);
  };

  /* ---- 结果镜头：落在标尺边上，平视 ---- */
  // 把世界点 wpos 钉在画面的 NDC (wx, wy) 上：只算方向，距离无关
  function anchorLook(cam, wx, wy, wpos) {
    var v = wpos.clone().sub(cam.position);
    var flat = Math.sqrt(v.x * v.x + v.z * v.z);
    if (flat < 0.02) return null;
    var halfV = Math.tan(PW.rad(cam.fov / 2));
    var halfH = halfV * cam.aspect;
    var yaw = Math.atan2(v.x, v.z) - Math.atan(wx * halfH);
    var pitch = Math.atan2(v.y, flat) - Math.atan(wy * halfV);
    var cp = Math.cos(pitch);
    return new THREE.Vector3(
      cam.position.x + Math.sin(yaw) * cp,
      cam.position.y + Math.sin(pitch),
      cam.position.z + Math.cos(yaw) * cp
    );
  }

  V.landingCamera = function (dist, dt) {
    var f = this.field;
    var portrait = this.portrait;
    var p = portrait
      ? new THREE.Vector3(dist - 3.95, 1.86, 3.55)
      : new THREE.Vector3(dist - 3.6, 1.62, 3.4);
    f.camera.position.lerp(p, 1 - Math.exp(-2.2 * dt));
    f.camera.fov = PW.damp(f.camera.fov, portrait ? 46 : 42, 2.0, dt);
    f.camera.updateProjectionMatrix();
    if (portrait) {
      // 竖屏卡片是底部抽屉，把落点旗钉在上半屏中间
      var t = anchorLook(f.camera, 0.02, 0.34, new THREE.Vector3(dist, 1.12, 0));
      if (t) f.camera.lookAt(t);
    } else {
      // 目标点往右让 1.15 m：落地旗落在结果卡左边，而不是被卡片压住
      f.camera.lookAt(dist + 1.15, 0.66, 0.12);
    }
    this.needsRender = true;
  };

  /* ---- 每帧 ---- */
  V.update = function (dt, t) {
    var cam;
    if (this.mode === 'bench') {
      updateBenchCamera(dt, t);
      cam = this.bench.camera;
      this.bench.ring.material.opacity = 0.12 + 0.05 * Math.sin(t * 0.8);
    } else {
      cam = this.field.camera;
    }
    this.renderer.render(this.scene, cam);
  };
})();
