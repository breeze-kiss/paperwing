// tools/_tune.js —— 飞行模型数值扫描（node 直跑，不进产物）
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'src', 'js');
const src = ['10-parts.js', '20-flight.js']
  .map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');

const api = new Function(src + '\nreturn {simulateFlight, aeroOf, designScores, PARTS, DEFAULT_DESIGN, cloneDesign};')();
const { simulateFlight, aeroOf, PARTS, DEFAULT_DESIGN, cloneDesign } = api;

function fmt(s) {
  return `${s.dist.toFixed(1).padStart(5)}m  t=${s.airTime.toFixed(2)}s  maxY=${s.maxY.toFixed(2)}  stall=${s.stallTime.toFixed(2)}s  flips=${s.alphaFlips}  imp=${s.impact.toFixed(0)}°  v0=${s.v.toFixed(1)}`;
}

const base = cloneDesign(DEFAULT_DESIGN);
let s = simulateFlight(base, { power: 0.8, elevation: 8 });
console.log('默认设计  ', fmt(s));
console.log('aero:', JSON.stringify({
  mass: +(s.aero.mass * 1000).toFixed(2) + 'g',
  area: +(s.aero.area * 10000).toFixed(0) + 'cm2',
  AR: +s.aero.AR.toFixed(2),
  margin: +(s.aero.margin * 100).toFixed(1) + 'cm',
  cd0: +s.aero.cd0.toFixed(4),
  omega0_check: 0
}));

console.log('\n— 力度扫描（默认设计，仰角 8°）—');
for (let p = 0.3; p <= 1.001; p += 0.1) {
  const r = simulateFlight(base, { power: p, elevation: 8 });
  console.log(`  power ${p.toFixed(2)}  ${fmt(r)}`);
}

console.log('\n— 仰角扫描（power 0.8）—');
for (let e = 0; e <= 26; e += 3) {
  const r = simulateFlight(base, { power: 0.8, elevation: e });
  console.log(`  elev ${String(e).padStart(2)}°  ${fmt(r)}`);
}

console.log('\n— 机身 —');
for (const b of PARTS.bodies) {
  const d = cloneDesign(base); d.body = b.id;
  console.log(`  ${b.name.padEnd(4)}  ${fmt(simulateFlight(d, { power: 0.8, elevation: 8 }))}`);
}

console.log('\n— 机翼 —');
for (const w of PARTS.wings) {
  const d = cloneDesign(base); d.wing = w.id;
  const a = aeroOf(d);
  console.log(`  ${w.name.padEnd(4)}  AR=${a.AR.toFixed(2)}  ${fmt(simulateFlight(d, { power: 0.8, elevation: 8 }))}`);
}

console.log('\n— 尾翼 —');
for (const t of PARTS.tails) {
  const d = cloneDesign(base); d.tail = t.id;
  console.log(`  ${t.name.padEnd(4)}  ${fmt(simulateFlight(d, { power: 0.8, elevation: 8 }))}`);
}

console.log('\n— 配重 —');
for (const n of PARTS.noses) {
  const d = cloneDesign(base); d.nose = n.id;
  const a = aeroOf(d);
  console.log(`  ${n.name.padEnd(6)} margin=${(a.margin * 100).toFixed(1)}cm  ${fmt(simulateFlight(d, { power: 0.8, elevation: 8 }))}`);
}

console.log('\n— 机翼位置 —');
for (let p = -6; p <= 6; p += 2) {
  const d = cloneDesign(base); d.wingPos = p;
  console.log(`  wingPos ${String(p).padStart(2)}  ${fmt(simulateFlight(d, { power: 0.8, elevation: 8 }))}`);
}

console.log('\n— 升降舵 —');
for (let tr = -4; tr <= 10; tr += 2) {
  const d = cloneDesign(base); d.trim = tr;
  console.log(`  trim ${String(tr).padStart(2)}°  ${fmt(simulateFlight(d, { power: 0.8, elevation: 8 }))}`);
}

console.log('\n— 上反角 —');
for (let dh = 0; dh <= 24; dh += 6) {
  const d = cloneDesign(base); d.dihedral = dh;
  console.log(`  dihedral ${String(dh).padStart(2)}°  ${fmt(simulateFlight(d, { power: 0.8, elevation: 8 }))}`);
}

console.log('\n— 抖动/加固 —');
for (const cr of [false, true]) {
  const d = cloneDesign(base); d.crease = cr;
  console.log(`  crease=${cr}  ${fmt(simulateFlight(d, { power: 1.0, elevation: 6 }))}`);
}

console.log('\n— 极值组合（应明显更短）—');
const bad = cloneDesign(base); bad.tail = 'none'; bad.nose = 'none';
console.log('  无尾空头      ', fmt(simulateFlight(bad, { power: 0.8, elevation: 8 })));
const heavy = cloneDesign(base); heavy.nose = 'clay';
console.log('  橡皮泥机头    ', fmt(simulateFlight(heavy, { power: 0.6, elevation: 8 })));

console.log('\n— 随机 40 组，距离分布 —');
let ds = [];
for (let i = 0; i < 40; i++) {
  const d = cloneDesign(base);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  d.body = pick(PARTS.bodies).id; d.wing = pick(PARTS.wings).id;
  d.tail = pick(PARTS.tails).id; d.nose = pick(PARTS.noses).id;
  d.wingPos = Math.round((Math.random() * 12 - 6)); d.trim = Math.round(Math.random() * 14 - 4);
  d.dihedral = Math.round(Math.random() * 24);
  const r = simulateFlight(d, { power: 0.5 + Math.random() * 0.5, elevation: 2 + Math.random() * 16 });
  ds.push(r.dist);
}
ds.sort((a, b) => a - b);
console.log('  min', ds[0].toFixed(1), 'p25', ds[10].toFixed(1), 'median', ds[20].toFixed(1), 'p75', ds[30].toFixed(1), 'max', ds[39].toFixed(1));
