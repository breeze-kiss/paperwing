/* =========================================================================
   PAPERWING · 10-parts.js
   零件表。每个零件的字段同时供给两套系统：
   - 物理：质量、阻力、升力特性、稳定裕度
   - 造型：机身长度 / 宽度 / 龙骨、翼展 / 弦长 / 后掠 / 上反
   ========================================================================= */
var PARTS = {
  bodies: [
    {
      id: 'dart', name: '标枪', tag: '细长 · 破风',
      blurb: '最窄的机身。迎风面积小、出手快，但能兜住的气流也少。',
      mass: 0.0034, len: 0.300, halfW: 0.017, topH: 0.016, keel: 0.034,
      cd0: 0.0055, inertia: 1.00, flex: 0.95, tailX: 0.276, noseX: 0.070
    },
    {
      id: 'glider', name: '滑翔者', tag: '宽体 · 兜风',
      blurb: '肚子厚的宽机身，低速时更稳，代价是阻力。',
      mass: 0.0044, len: 0.268, halfW: 0.026, topH: 0.024, keel: 0.030,
      cd0: 0.0090, inertia: 1.18, flex: 1.15, tailX: 0.246, noseX: 0.066
    },
    {
      id: 'hunter', name: '猎手', tag: '折角 · 兼顾',
      blurb: '折出一道脊线的折角机身，速度与升力之间取中。',
      mass: 0.0039, len: 0.286, halfW: 0.021, topH: 0.021, keel: 0.040,
      cd0: 0.0070, inertia: 1.08, flex: 1.00, tailX: 0.262, noseX: 0.068
    }
  ],

  wings: [
    {
      id: 'straight', name: '平直翼', tag: '慢而稳',
      blurb: '教科书式的平直翼。升力足、失速温和，最容易飞远。',
      halfSpan: 0.112, root: 0.100, tip: 0.072, sweep: 6, mass: 0.0012,
      clMax: 1.12, clA: 5.9, cd0: 0.0050, eff: 0.85, washout: 1.0
    },
    {
      id: 'swept', name: '后掠翼', tag: '快',
      blurb: '后掠角把气流往翼尖推，高速阻力小；低速升力偏软。',
      halfSpan: 0.106, root: 0.104, tip: 0.050, sweep: 30, mass: 0.0013,
      clMax: 1.02, clA: 5.6, cd0: 0.0046, eff: 0.76, washout: 1.4
    },
    {
      id: 'delta', name: '三角翼', tag: '要速度',
      blurb: '大根弦三角翼。出手够快时又稳又远，软弱的一掷会直接栽。',
      halfSpan: 0.098, root: 0.152, tip: 0.014, sweep: 50, mass: 0.0015,
      clMax: 0.95, clA: 5.2, cd0: 0.0056, eff: 0.72, washout: 2.0
    },
    {
      id: 'slender', name: '长翼', tag: '滞空',
      blurb: '又长又窄的滑翔翼。展弦比最高，轻轻一送就能漂很久。',
      halfSpan: 0.142, root: 0.082, tip: 0.062, sweep: 3, mass: 0.0011,
      clMax: 1.20, clA: 6.1, cd0: 0.0046, eff: 0.90, washout: 0.8
    }
  ],

  tails: [
    {
      id: 'none', name: '无尾', tag: '极简',
      blurb: '什么都不装。阻力最小，可一旦抬头就没有东西把它按回来。',
      mass: 0.0000, cd0: 0.0000, pitch: 0.10, yaw: 0.15, finH: 0, stab: 0
    },
    {
      id: 'fin', name: '竖尾', tag: '轻',
      blurb: '一片小立尾，主要管方向，俯仰上只帮一点。',
      mass: 0.0004, cd0: 0.0011, pitch: 0.38, yaw: 1.00, finH: 0.034, stab: 0
    },
    {
      id: 'cross', name: '十字尾', tag: '标准',
      blurb: '立尾加水平安定面。抬头时把机头压回来，最省心。',
      mass: 0.0007, cd0: 0.0020, pitch: 0.92, yaw: 1.00, finH: 0.030, stab: 0.062
    },
    {
      id: 'ttail', name: 'T 尾', tag: '最稳',
      blurb: '水平面架在立尾顶上，力臂最长，稳到有点发木，也最重。',
      mass: 0.0009, cd0: 0.0028, pitch: 1.30, yaw: 1.00, finH: 0.052, stab: 0.050
    }
  ],

  noses: [
    { id: 'none', name: '空头', tag: '0 g', blurb: '机头不加重。轻，但重心靠后，容易抬头失速。', mass: 0, cg: 0 },
    { id: 'clip1', name: '回形针 ×1', tag: '1.0 g', blurb: '一枚回形针夹在机头。最常用的配平手段。', mass: 0.0010, cg: 0.006 },
    { id: 'clip2', name: '回形针 ×2', tag: '2.0 g', blurb: '两枚。重心明显前移，风大或翼大的时候更听话。', mass: 0.0020, cg: 0.012 },
    { id: 'clay', name: '橡皮泥', tag: '4.2 g', blurb: '一小团橡皮泥。重心最靠前，出手必须够狠。', mass: 0.0042, cg: 0.020 }
  ]
};

/* 小配件：可开关 */
var EXTRAS = [
  {
    id: 'winglet', name: '翼梢小翼', blurb: '翼尖折起一道竖片，压住翼尖涡，诱导阻力少一成。',
    mass: 0.0005
  },
  {
    id: 'crease', name: '折痕加固', blurb: '沿机身压一道硬折痕。高速时翼面不再发抖。',
    mass: 0.0004
  }
];

var PART_INDEX = (function () {
  var m = {};
  ['bodies', 'wings', 'tails', 'noses'].forEach(function (k) {
    PARTS[k].forEach(function (p) { m[k + ':' + p.id] = p; });
  });
  return m;
})();

function getBody(id) { return PART_INDEX['bodies:' + id] || PARTS.bodies[0]; }
function getWing(id) { return PART_INDEX['wings:' + id] || PARTS.wings[0]; }
function getTail(id) { return PART_INDEX['tails:' + id] || PARTS.tails[0]; }
function getNose(id) { return PART_INDEX['noses:' + id] || PARTS.noses[0]; }

/* 一套默认设计：能飞，但不是最好——留给玩家改 */
var DEFAULT_DESIGN = {
  body: 'dart',
  wing: 'straight',
  tail: 'cross',
  nose: 'clip1',
  winglet: false,
  crease: false,
  wingPos: 0,     // -6 .. +6 cm，正 = 机翼往前挪
  dihedral: 8,    // 0 .. 24 度
  trim: 3         // -4 .. +10 度，升降舵上翘
};

function cloneDesign(d) {
  return {
    body: d.body, wing: d.wing, tail: d.tail, nose: d.nose,
    winglet: !!d.winglet, crease: !!d.crease,
    wingPos: d.wingPos, dihedral: d.dihedral, trim: d.trim
  };
}
