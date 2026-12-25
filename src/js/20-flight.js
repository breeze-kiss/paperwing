/* =========================================================================
   PAPERWING · 20-flight.js
   纸飞机的纵向（俯仰平面）飞行模型。

   只解三个量：位置 (x, y)、速度 (vx, vy)、俯仰姿态 theta 与角速度 omega。
   力：升力（垂直于速度）、阻力（沿速度反向）、重力。
   力矩：机翼/尾翼产生的气动回复力矩、升降舵配平力矩、重心偏离气动中心的重力力矩、
         俯仰阻尼。失速时升力骤降，机头自然下沉 —— 这是纸飞机最真实的一段。
   同一份代码给浏览器和 node 测试用，所有常数集中在 SIM 里。
   ========================================================================= */
var SIM = {
  g: 9.81,
  rho: 1.225,
  launchH: 1.45,
  v0min: 6.6,
  v0max: 14.0,
  dt: 1 / 240,
  maxT: 26,
  fieldLen: 85,

  baseCG: 0.1575,    // 基准重心位置（距机头，米）——图纸的中立点
  cmAlpha: 0.140,   // 基础俯仰刚度（每弧度）
  cmDe: 0.150,      // 升降舵效率（每弧度）
  cgGain: 1.00,     // 重心力矩系数
  cq: 3.20,         // 俯仰阻尼（基准，尾翼会放大它）
  stallA: 0.255,    // 失速迎角（弧度，约 14.6 度）
  clDrop: 0.42      // 失速后升力残量比例
};

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

/* ---- 把一张设计图纸折算成气动参数 ---- */
function aeroOf(d) {
  var b = getBody(d.body), w = getWing(d.wing), t = getTail(d.tail), n = getNose(d.nose);

  var span = w.halfSpan * 2;
  var S = (w.root + w.tip) * w.halfSpan;          // 平均弦长 × 半展 × 2 = 总面积
  var mac = (w.root + w.tip) * 0.5;
  var AR = span * span / S;

  var mass = b.mass + w.mass + t.mass + n.mass
    + (d.winglet ? 0.0005 : 0) + (d.crease ? 0.0004 : 0);

  // 沿机身的位置，从机头算起（米）
  var wingX = 0.136 - d.wingPos * 0.005;          // 机翼前移 → 气动中心前移
  var acX = wingX + 0.25 * mac + (w.sweep / 90) * 0.008;
  var cgX = SIM.baseCG - n.cg;                     // 机头配重 → 重心前移
  var margin = acX - cgX;                          // 正 = 重心在气动中心之前 = 稳

  var inertia = mass * Math.pow(0.26 * b.len, 2) * b.inertia;

  var dihedral = d.dihedral * Math.PI / 180;
  // 上反角：一点升力损失，换来扰动后的自动回正（折进俯仰阻尼）
  var liftMul = 1 - 0.11 * Math.sin(dihedral) * Math.sin(dihedral);
  var indMul = 1 + 0.22 * Math.sin(dihedral);
  var dampMul = (1 + 0.9 * Math.sin(dihedral)) * (0.45 + 0.55 * t.pitch);

  var cd0 = b.cd0 + w.cd0 + t.cd0 + (d.winglet ? 0.0008 : 0) - (d.crease ? 0.0006 : 0);
  var e = w.eff * (d.winglet ? 1.10 : 1.0);

  var cmAlpha = SIM.cmAlpha * (0.55 + 0.45 * t.pitch) * (1 + 0.18 * (d.crease ? 1 : 0));

  return {
    body: b, wing: w, tail: t, nose: n,
    span: span, area: S, mac: mac, AR: AR, mass: mass, inertia: inertia,
    margin: margin, cgX: cgX, acX: acX, wingX: wingX,
    clMax: w.clMax * liftMul, clA: w.clA, cd0: Math.max(0.011, cd0),
    e: e, indMul: indMul, cmAlpha: cmAlpha, dampMul: dampMul,
    dihedral: d.dihedral,
    vFlutter: 13.5 * b.flex * (d.crease ? 1.55 : 1.0),
    loading: mass / S,           // kg/m²
    wingLoadingG: mass * 1000 / (S * 10000) // g/cm²，给 UI 用
  };
}

/* ---- 升力系数曲线：线性段 → 失速 → 残余 ---- */
function clOf(alpha, aero) {
  var s = SIM.stallA - 0.012 * aero.wing.washout;
  var aa = Math.abs(alpha);
  var sgn = alpha < 0 ? -1 : 1;
  if (aa <= s) return clamp(aero.clA * alpha, -aero.clMax, aero.clMax);
  var over = Math.min(aa - s, 0.72);
  var peak = Math.min(aero.clA * s, aero.clMax);
  var v = peak * (1 - (1 - SIM.clDrop) * (over / 0.72));
  return sgn * Math.max(v, 0.30 * aero.clMax);
}

/* ---- 主循环 ---- */
function simulateFlight(d, opts) {
  opts = opts || {};
  var aero = aeroOf(d);
  var power = clamp(opts.power == null ? 0.8 : opts.power, 0, 1);
  var elev = (opts.elevation == null ? 8 : opts.elevation) * Math.PI / 180;

  var v0 = SIM.v0min + (SIM.v0max - SIM.v0min) * power;
  var st = {
    t: 0, x: 0, y: SIM.launchH,
    vx: v0 * Math.cos(elev), vy: v0 * Math.sin(elev),
    theta: elev, omega: 0,
    alpha: 0, v: v0, cl: 0, stall: 0,
    landed: false, maxY: SIM.launchH, maxV: v0, minV: v0,
    stallTime: 0, stallCount: 0, alphaFlips: 0, prevAlphaSign: 0,
    dip: 0, dist: 0, airTime: 0, impact: 0, flutterTime: 0
  };

  var track = [];
  var dt = SIM.dt;
  var mass = aero.mass, I = aero.inertia;
  var trimRad = (d.trim || 0) * Math.PI / 180;
  var lastSign = 0;
  var stallLatch = false;

  var steps = Math.ceil(SIM.maxT / dt);
  for (var i = 0; i < steps; i++) {
    var v = Math.sqrt(st.vx * st.vx + st.vy * st.vy);
    if (v < 0.15) v = 0.15;
    var gamma = Math.atan2(st.vy, Math.max(st.vx, 0.001));
    var alpha = st.theta - gamma;
    // 限制姿态角，避免数值噪声时反推出不可能的角度
    alpha = clamp(alpha, -1.15, 1.15);

    var q = 0.5 * SIM.rho * v * v;
    var cl = clOf(alpha, aero);
    var stallFactor = Math.abs(alpha) > (SIM.stallA - 0.012 * aero.wing.washout) ? 1 : 0;

    // 地面效应：离地越近，诱导阻力越小（纸飞机贴地飘一段的由来）
    var ge = 1 + 0.35 * Math.exp(-Math.max(st.y, 0) / 0.45);
    var ind = (cl * cl) / (Math.PI * aero.AR * aero.e) * aero.indMul / ge;

    // 失速后的平板阻力：迎角越大，阻力越像一块挡板。没有这一项，
    // 失速的飞机会在天上"悬停"——这是最假的失败状态。
    var stallCd = 0;
    if (stallFactor) {
      var sa = Math.min(Math.abs(alpha), 1.35);
      stallCd = 1.55 * Math.sin(sa) * Math.sin(sa);
    }

    // 高速抖动：没加固的纸面在高速时增阻、掉升力
    var flut = 0;
    if (v > aero.vFlutter) {
      flut = 0.020 + 0.045 * Math.min((v - aero.vFlutter) / 6, 1);
      st.flutterTime += dt;
    }
    var cd = aero.cd0 + ind + flut + stallCd;

    var lift = q * aero.area * cl;
    var drag = q * aero.area * cd;

    var cosg = Math.cos(gamma), sing = Math.sin(gamma);
    var fx = -drag * cosg - lift * sing;
    var fy = -drag * sing + lift * cosg - mass * SIM.g;

    st.vx += (fx / mass) * dt;
    st.vy += (fy / mass) * dt;

    // 俯仰力矩
    var qSc = q * aero.area * aero.mac;
    var m = qSc * (-aero.cmAlpha * alpha + SIM.cmDe * trimRad);
    m -= mass * SIM.g * aero.margin * SIM.cgGain * Math.cos(st.theta);
    var damp = SIM.cq * aero.dampMul * q * aero.area * aero.mac * aero.mac / (2 * Math.max(v, 1.5));
    m -= damp * st.omega;
    st.omega += (m / I) * dt;
    st.omega = clamp(st.omega, -38, 38);
    st.theta += st.omega * dt;
    st.theta = clamp(st.theta, -1.45, 1.45);

    st.x += st.vx * dt;
    st.y += st.vy * dt;
    st.t += dt;

    st.v = v; st.cl = cl; st.alpha = alpha;
    if (st.y > st.maxY) st.maxY = st.y;
    if (v > st.maxV) st.maxV = v;
    if (v < st.minV) st.minV = v;

    if (stallFactor) {
      st.stallTime += dt;
      if (!stallLatch) { st.stallCount++; stallLatch = true; }
    } else stallLatch = false;

    var sgn = alpha > 0 ? 1 : -1;
    if (sgn !== lastSign && Math.abs(alpha) > 0.04) {
      if (lastSign !== 0) st.alphaFlips++;
      lastSign = sgn;
    }
    st.prevAlphaSign = lastSign;

    if (i % 4 === 0) {
      track.push([+st.t.toFixed(3), +st.x.toFixed(3), +st.y.toFixed(3), +st.theta.toFixed(3)]);
    }

    if (st.y <= 0) {
      st.y = 0;
      st.landed = true;
      st.dist = Math.max(0, st.x);
      st.airTime = st.t;
      st.impact = Math.atan2(st.vy, Math.max(st.vx, 0.01)) * 180 / Math.PI;
      break;
    }
    if (st.x > SIM.fieldLen) {
      st.dist = SIM.fieldLen;
      st.landed = true;
      st.airTime = st.t;
      st.outOfField = true;
      break;
    }
    if (st.x < -6) { st.dist = 0; st.landed = true; st.airTime = st.t; break; }
  }

  if (!st.landed) {
    st.dist = Math.max(0, st.x);
    st.airTime = st.t;
  }
  track.push([+st.t.toFixed(3), +Math.max(0, st.x).toFixed(3), +Math.max(0, st.y).toFixed(3), +st.theta.toFixed(3)]);
  st.track = track;
  st.aero = aero;
  st.power = power;
  st.elevation = opts.elevation == null ? 8 : opts.elevation;
  return st;
}

/* ---- 给 UI 的三条指标条（0..1） ---- */
function designScores(d) {
  var a = aeroOf(d);
  var liftRaw = a.clMax * a.area * 40;                      // 面积 × 最大升力系数
  var lift = clamp((liftRaw - 0.035) / 0.045, 0, 1);
  var speed = clamp(1 - (a.cd0 - 0.020) / 0.020, 0, 1) * 0.6
    + clamp((a.mass - 0.006) / 0.008, 0, 1) * -1 * 0 + 0.4 * clamp(1 - (a.mass - 0.006) / 0.007, 0, 1);
  var stab = clamp((a.margin + 0.01) / 0.075, 0, 1) * 0.75
    + clamp(a.tail.pitch / 1.3, 0, 1) * 0.25;
  return {
    lift: clamp(lift, 0, 1),
    speed: clamp(speed, 0, 1),
    stab: clamp(stab, 0, 1),
    aero: a
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { simulateFlight: simulateFlight, aeroOf: aeroOf, designScores: designScores };
}
