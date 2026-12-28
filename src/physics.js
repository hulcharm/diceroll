/* ==== 물리 (공정성 시험과 앱이 같은 코드를 사용) ==== */
/* 단위: 길이 1 = D6 한 변(실물 25 mm), 가속도는 m/s² 그대로. 이때 시간은 실제의 √(1/0.025) ≈ 6.325배로 흐름. 주사위를 키우면 느긋해짐 */
const UNIT = 0.025, TIME = Math.sqrt(1 / UNIT), DT = 1 / 60, CEIL = 5; // 천장은 D6 한 변의 5배(125 mm)
const KINDS = ['D4', 'D6', 'D8', 'D10', 'D12', 'D20'];
const FILLET = 1.8 / 16; // 모서리 둥글기: 16 mm 주사위의 1.8 mm와 같은 비율
// 필렛을 넣기 전의 꼭짓점까지 거리. D4는 깎인 뒤의 높이가 18.3 mm가 되도록 20% 키움
const RADIUS = {D4: 1.0287, D6: Math.sqrt(3) / 2, D8: 0.866, D10: 0.8, D12: 0.747, D20: 0.86};
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const rnd = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const randomQ = () => { const q = new THREE.Quaternion(gauss(), gauss(), gauss(), gauss()); return q.normalize(); }; // 회전 전체에서 균등
const verts = kind => {
  const g = (1 + Math.sqrt(5)) / 2, i = 1 / g, o = [], pm = [1, -1];
  if (kind === 'D4') o.push(V(1, 1, 1), V(1, -1, -1), V(-1, 1, -1), V(-1, -1, 1));
  if (kind === 'D6' || kind === 'D12') for (const a of pm) for (const b of pm) for (const c of pm) o.push(V(a, b, c));
  if (kind === 'D8') for (const a of pm) o.push(V(a, 0, 0), V(0, a, 0), V(0, 0, a));
  if (kind === 'D10') { o.push(V(0, 0, 1), V(0, 0, -1)); for (let k = 0; k < 10; k++) o.push(V(Math.cos(k * Math.PI / 5), Math.sin(k * Math.PI / 5), k % 2 ? -0.10557281 : 0.10557281)); }
  if (kind === 'D12') for (const a of pm) for (const b of pm) o.push(V(0, a * i, b * g), V(a * i, b * g, 0), V(b * g, 0, a * i));
  if (kind === 'D20') for (const a of pm) for (const b of pm) o.push(V(0, a, b * g), V(a, b * g, 0), V(b * g, 0, a));
  return o;
};
const shapes = {};
const shape = kind => {
  if (shapes[kind]) return shapes[kind];
  const v = verts(kind), m = Math.max(...v.map(p => p.length()));
  v.forEach(p => p.multiplyScalar(RADIUS[kind] / m));
  const faces = [], seen = new Set();
  for (let a = 0; a < v.length; a++) for (let b = a + 1; b < v.length; b++) for (let c = b + 1; c < v.length; c++) {
    const n = v[b].clone().sub(v[a]).cross(v[c].clone().sub(v[a]));
    if (n.length() < 1e-6) continue;
    n.normalize(); let d = n.dot(v[a]); if (d < 0) { n.negate(); d = -d; }
    if (v.some(p => n.dot(p) > d + 1e-3)) continue;
    const ids = v.map((p, i) => i).filter(i => Math.abs(n.dot(v[i]) - d) < 1e-3), key = ids.join();
    if (seen.has(key)) continue; seen.add(key);
    const cen = ids.reduce((s, i) => s.add(v[i]), V(0, 0, 0)).multiplyScalar(1 / ids.length);
    let up = v[ids[0]].clone().sub(cen);
    if (kind === 'D6') { const q = ids.slice(1).sort((p, r) => v[p].distanceTo(v[ids[0]]) - v[r].distanceTo(v[ids[0]]))[0]; up = v[ids[0]].clone().add(v[q]).multiplyScalar(0.5).sub(cen); }
    if (kind === 'D10') up = v[ids.find(i => i < 2)].clone().sub(cen);
    up.normalize();
    const right = up.clone().cross(n);
    const at = i => { const p = v[i].clone().sub(cen); return [p.dot(right), p.dot(up)]; };
    ids.sort((p, r) => Math.atan2(at(p)[1], at(p)[0]) - Math.atan2(at(r)[1], at(r)[0]));
    const poly = ids.map(at);
    const rad = Math.max(...poly.map(p => Math.hypot(p[0], p[1])));
    const inr = Math.min(...poly.map((p, i) => { const q = poly[(i + 1) % poly.length]; return Math.abs(p[0] * q[1] - p[1] * q[0]) / Math.hypot(q[0] - p[0], q[1] - p[1]); }));
    faces.push({n, d, up, ids, poly, rad, inr, val: 0});
  }
  if (kind === 'D4') faces.forEach(f => { f.val = [1, 2, 3, 4].find(k => !f.ids.includes(k - 1)); }); // 바닥에 닿은 면의 맞은편 꼭짓점
  else { let k = 0; const N = faces.length; for (const f of faces) if (!f.val) { const g = faces.find(q => q.n.dot(f.n) < -0.999); k++; f.val = k % 2 ? k : N + 1 - k; g.val = N + 1 - f.val; } }
  const near = Math.max(...faces.slice(1).map(f => f.n.dot(faces[0].n))); // 이웃 면과의 각도의 절반이 눈이 바뀌는 경계
  const inr = faces[0].d, k = (inr - FILLET) / inr; // k: 필렛 반지름만큼 안으로 줄인 다면체의 배율
  return shapes[kind] = {v, faces, k, core: v.map(p => p.clone().multiplyScalar(k)), R: RADIUS[kind] * k + FILLET, inr, lean: Math.cos(Math.acos(near) / 2 * 0.45)};
};

/* 필렛 다면체: 안쪽으로 r만큼 줄인 다면체에 반지름 r의 공을 굴린 모양. 면 사이 거리는 그대로 */
const solids = {};
const rounded = kind => {
  if (solids[kind]) return solids[kind];
  const r = FILLET, sh = shape(kind), k = sh.k, v = sh.core, wrap = kind === 'D4', pos = [], nor = [], uv = [], geo = new THREE.BufferGeometry();
  const put = (p, n, u) => { pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r); nor.push(n.x, n.y, n.z); uv.push(...(u || [0, 0])); };
  const bins = sh.faces.map(() => []), tri = (a, b, c, p, q, s) => { // 바깥을 향하게
    const A = p.clone().addScaledVector(a, r), B = q.clone().addScaledVector(b, r), C = s.clone().addScaledVector(c, r), out = B.clone().sub(A).cross(C.clone().sub(A)).dot(a.clone().add(b).add(c)) > 0;
    const T = out ? [[p, a], [q, b], [s, c]] : [[p, a], [s, c], [q, b]]; if (!wrap) return T.forEach(t => put(...t));
    const m = a.clone().add(b).add(c); let best = 0; sh.faces.forEach((f, i) => { if (f.n.dot(m) > sh.faces[best].n.dot(m) + 1e-6) best = i; }); bins[best].push(...T);
  };
  sh.faces.forEach((f, fi) => { const st = pos.length / 3; for (let i = 1; i < f.ids.length - 1; i++) for (const j of [0, i, i + 1]) put(v[f.ids[j]], f.n, [0.5 + f.poly[j][0] / (2 * f.rad), 0.5 + f.poly[j][1] / (2 * f.rad)]); geo.addGroup(st, pos.length / 3 - st, fi); });
  const st = pos.length / 3, N = 6, F = sh.faces;
  for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) { const e = F[i].ids.filter(x => F[j].ids.includes(x)); if (e.length !== 2) continue; const [a, b] = e.map(x => v[x]), at = t => F[i].n.clone().lerp(F[j].n, t).normalize(); for (let s = 0; s < N; s++) { const m = at(s / N), n = at((s + 1) / N); tri(m, m, n, a, b, a); tri(m, n, n, b, b, a); } }
  v.forEach((p, id) => { const ns = F.filter(f => f.ids.includes(id)).map(f => f.n), c = ns.reduce((s, n) => s.add(n), V(0, 0, 0)).normalize(), x = ns[0].clone().sub(c.clone().multiplyScalar(ns[0].dot(c))).normalize(), y = c.clone().cross(x); ns.sort((a, b) => Math.atan2(a.dot(y), a.dot(x)) - Math.atan2(b.dot(y), b.dot(x)));
    ns.forEach((a, i) => { const b = ns[(i + 1) % ns.length], g = (s, t) => c.clone().multiplyScalar(1 - (s + t) / N).addScaledVector(a, s / N).addScaledVector(b, t / N).normalize(); for (let s = 0; s < N; s++) for (let t = 0; s + t < N; t++) { tri(g(s, t), g(s + 1, t), g(s, t + 1), p, p, p); if (s + t < N - 1) tri(g(s + 1, t), g(s + 1, t + 1), g(s, t + 1), p, p, p); } }); });
  if (wrap) bins.forEach((T, i) => { const f = F[i], right = f.up.clone().cross(f.n), b0 = pos.length / 3; T.forEach(([p, n]) => { const w = p.clone().addScaledVector(n, r); put(p, n, [0.5 + w.dot(right) / k / (2 * f.rad), 0.5 + w.dot(f.up) / k / (2 * f.rad)]); }); geo.addGroup(b0, T.length, i); });
  else geo.addGroup(st, pos.length / 3 - st, F.length);
  let vol = 0; const sq = [0, 0, 0]; // 둥글린 모양 그대로의 부피와 관성
  for (let i = 0; i < pos.length; i += 9) { const a = pos.slice(i, i + 3), b = pos.slice(i + 3, i + 6), c = pos.slice(i + 6, i + 9), d = (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; vol += d; for (let q = 0; q < 3; q++) sq[q] += d / 10 * (a[q] * a[q] + b[q] * b[q] + c[q] * c[q] + a[q] * b[q] + b[q] * c[q] + c[q] * a[q]); }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return solids[kind] = {geo, mass: vol, inertia: {x: sq[1] + sq[2], y: sq[0] + sq[2], z: sq[0] + sq[1]}};
};

/* 겉모양이 원래와 똑같이 겹치는 회전들(D6는 24가지). 이 회전을 더하면 자세와 움직임은 그대로이고 눈의 자리만 바뀜 */
const syms = {};
const symmetries = kind => {
  if (syms[kind]) return syms[kind];
  const v = shape(kind).v, basis = (a, b) => { const x = a.clone().normalize(), z = a.clone().cross(b).normalize(); return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z); };
  const a = v[0], b = v.find(p => p.clone().cross(a).length() > 0.1), A = basis(a, b).transpose(), out = [];
  for (const c of v) for (const d of v) {
    if (Math.abs(c.length() - a.length()) > 1e-4 || Math.abs(d.length() - b.length()) > 1e-4 || Math.abs(c.dot(d) - a.dot(b)) > 1e-4) continue;
    const m = basis(c, d).multiply(A);
    if (v.every(p => { const q = p.clone().applyMatrix4(m); return v.some(w => w.distanceTo(q) < 1e-3); })) out.push(new THREE.Quaternion().setFromRotationMatrix(m));
  }
  return syms[kind] = out;
};
const FAST = {spin: 51.39 / TIME, move: 63.25 / TIME, wait: 0.0316 * TIME}; // 화면에서 초당 약 8바퀴 또는 3000px. 이보다 빠르면 눈을 읽을 수 없음

class DiceSim {
  constructor(tune) { // tune: bounce 튕김, grip 마찰, power 세기
    this.tune = tune; this.dice = []; this.moving = false; this.impacts = []; this.now = 0;
    this.world = new RAPIER.World({x: 0, y: 0, z: -9.81}); this.world.timestep = DT;
    this.walls = [];
  }
  setBox(w, h) {
    this.w = w; this.h = h; this.walls.forEach(c => this.world.removeCollider(c, false)); this.walls = [];
    const T = 5, B = 60, add = (x, y, z, a, b, c, floor) => { const d = RAPIER.ColliderDesc.cuboid(a, b, c).setTranslation(x, y, z); d.isFloor = floor; const col = this.world.createCollider(d); col.isFloor = floor; this.walls.push(col); };
    add(0, 0, -T, B, B, T, true); add(0, 0, CEIL + T, B, B, T, false);
    add(-w / 2 - T, 0, 0, T, B, B, false); add(w / 2 + T, 0, 0, T, B, B, false);
    add(0, -h / 2 - T, 0, B, T, B, false); add(0, h / 2 + T, 0, B, T, B, false);
    this.applyTune();
    for (const d of this.dice) { const p = d.body.translation(), mx = Math.max(0, w / 2 - d.r), my = Math.max(0, h / 2 - d.r); d.body.setTranslation({x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)), z: p.z}, false); }
  }
  applyTune() {
    const {bounce: e, grip: g} = this.tune, R = RAPIER.CoefficientCombineRule;
    for (const c of this.walls) { c.setRestitution(e); c.setFriction(c.isFloor ? g * 1.55 : g * 0.35); c.setFrictionCombineRule(c.isFloor ? R.Average : R.Min); } // 바닥과 주사위 사이는 평균해서 g
    for (const d of this.dice) { d.col.setRestitution(e); this.slip(d, false); }
  }
  slip(d, on) { // 기대어 멈춘 주사위는 마찰만 없애 제 무게로 미끄러져 눕게 함. 힘은 주지 않음
    d.slip = on; d.col.setFriction(on ? 0 : this.tune.grip * 0.45); d.col.setFrictionCombineRule(on ? RAPIER.CoefficientCombineRule.Min : RAPIER.CoefficientCombineRule.Average);
  }
  reset(kinds) { // 가운데에 모아 띄워 둔 초기 자세
    this.dice.forEach(d => this.world.removeRigidBody(d.body)); this.moving = false;
    const list = kinds.map(kind => ({kind, r: shape(kind).R, x: (rnd() - 0.5) * 4, y: (rnd() - 0.5) * 4}));
    for (let it = 0; it < 400; it++) {
      for (const d of list) { d.x *= 0.97; d.y *= 0.97; }
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j]; let dx = b.x - a.x, dy = b.y - a.y; const L = Math.hypot(dx, dy) || 0.01, o = a.r + b.r + 0.04 - L;
        if (o > 0) { dx *= o / L / 2; dy *= o / L / 2; a.x -= dx; a.y -= dy; b.x += dx; b.y += dy; }
      }
      for (const d of list) { const mx = Math.max(0, this.w / 2 - d.r - 0.05), my = Math.max(0, this.h / 2 - d.r - 0.05); d.x = Math.min(mx, Math.max(-mx, d.x)); d.y = Math.min(my, Math.max(-my, d.y)); }
    }
    this.dice = list.map(d => this.make(d.kind, d.x, d.y, d.r + 0.4, randomQ()));
    this.applyTune();
  }
  make(kind, x, y, z, q) {
    const sh = shape(kind), so = rounded(kind);
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation({x: q.x, y: q.y, z: q.z, w: q.w}).setLinearDamping(0.06).setAngularDamping(0.25).setCcdEnabled(true).setCanSleep(false));
    const col = this.world.createCollider(RAPIER.ColliderDesc.roundConvexHull(new Float32Array(sh.core.flatMap(p => [p.x, p.y, p.z])), FILLET).setMassProperties(so.mass, {x: 0, y: 0, z: 0}, so.inertia, {x: 0, y: 0, z: 0, w: 1}), body);
    return {kind, r: sh.R, body, col, still: 0, turn: 0, mixed: false, face: new THREE.Quaternion(), slip: false, val: 0, pv: null};
  }
  add(kind) { // 빈 자리에 아무 면이나 위로 눕혀 놓음. 자리가 없으면 위에서 떨어뜨림
    const sh = shape(kind), f = sh.faces[Math.floor(rnd() * sh.faces.length)], a = rnd() * 2 * Math.PI, n = V(0, 0, kind === 'D4' ? -1 : 1), u = V(Math.sin(a), Math.cos(a), 0);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(u.clone().cross(n), u, n).multiply(new THREE.Matrix4().makeBasis(f.up.clone().cross(f.n), f.up, f.n).transpose()));
    let best = null; const mx = Math.max(0, this.w / 2 - sh.R - 0.15), my = Math.max(0, this.h / 2 - sh.R - 0.15);
    for (let i = 0; i < 160; i++) {
      const k = 0.35 + 0.65 * i / 160, x = (rnd() * 2 - 1) * mx * k, y = (rnd() * 2 - 1) * my * k; // 가운데부터 넓혀 가며 찾음
      const gap = Math.min(9, ...this.dice.map(d => { const p = d.body.translation(); return Math.hypot(p.x - x, p.y - y) - d.r - sh.R; }));
      if (!best || gap > best.gap) best = {x, y, gap}; if (gap > 0.25) break;
    }
    const d = this.make(kind, best.x, best.y, best.gap > 0 ? sh.inr + 0.005 : 3, q); this.dice.push(d); this.applyTune(); d.free = best.gap > 0; return d;
  }
  remove(d) { this.world.removeRigidBody(d.body); this.dice.splice(this.dice.indexOf(d), 1); }
  rest() { this.moving = this.dice.length > 0; this.run = this.t = this.wet = this.tries = 0; this.dice.forEach(d => { d.still = 0; d.pv = null; }); } // 굴림이 아니라 제자리에 가라앉히기만 함
  /* 손이 준 힘 한 번. 모든 주사위에 같은 순간, 같은 방향, 같은 크기로 줌. 이후에는 충돌과 마찰로만 움직임
     dir: 화면에서 쏠리는 방향(z는 화면 밖으로), s: 0(가장 약함)~1(가장 강함) */
  kick(dir, s) {
    const P = this.tune.power, L = Math.hypot(dir.x, dir.y, dir.z || 0) || 1, vel = (KICK.v0 + KICK.v1 * s) * P;
    const vx = dir.x / L * vel, vy = dir.y / L * vel, up = (KICK.u0 + KICK.u1 * s) * P;
    if (!this.moving) { this.run = 0; for (const d of this.dice) { d.turn = 0; d.mixed = false; } }
    for (const d of this.dice) {
      const o = d.body.linvel(), r = d.body.angvel(), x = o.x * 0.3 + vx, y = o.y * 0.3 + vy;
      d.body.setLinvel({x, y, z: Math.max(o.z * 0.3, 0) + up}, true);
      if (d.body.translation().z < d.r * 1.5 + 0.1) d.body.setAngvel({x: -y / d.r, y: x / d.r, z: r.z * 0.3}, true); // 나아가는 만큼 구름
      d.still = 0; d.pv = null; if (d.slip) this.slip(d, false);
    }
    this.moving = this.dice.length > 0; this.t = this.wet = this.tries = 0;
  }
  pose(d) { const q = d.body.rotation(); return new THREE.Quaternion(q.x, q.y, q.z, q.w).multiply(d.face); }
  read(d) { // 윗면과 기울어짐
    const Q = this.pose(d).invert(), up = V(0, 0, d.kind === 'D4' ? -1 : 1).applyQuaternion(Q);
    let best = null, c = -2; for (const f of shape(d.kind).faces) { const k = f.n.dot(up); if (k > c) { c = k; best = f; } }
    return {val: best.val, flat: c};
  }
  step() { // true: 모두 멈춤. this.result = 'ok' | 'weak'(덜 구름) | 'stuck'(기댄 채 멈춤)
    if (!this.moving) return false;
    this.world.step(); this.t += DT; this.run += DT; let rest = 0, lean = false; const k = this.tune.speed || 1;
    for (const d of this.dice) {
      const v = d.body.linvel(), w = d.body.angvel();
      if (d.pv) { const j = Math.hypot(v.x - d.pv.x, v.y - d.pv.y, v.z - d.pv.z); if (j > 1.6) this.impacts.push(j); }
      d.pv = {x: v.x, y: v.y, z: v.z}; d.turn += Math.hypot(w.x, w.y) * DT / (2 * Math.PI); // 윗면이 바뀌는 회전만 셈(바퀴)
      if (Math.hypot(v.x, v.y, v.z) < 0.12 && Math.hypot(w.x, w.y, w.z) < 0.25) d.still += DT; else d.still = 0;
      if (!d.mixed && this.run > FAST.wait && (Math.hypot(w.x, w.y, w.z) * k > FAST.spin || Math.hypot(v.x, v.y) * k > FAST.move)) { // 눈에 안 보일 만큼 빠를 때 한 번 섞음
        const g = symmetries(d.kind); d.face.multiply(g[Math.floor(rnd() * g.length)]).normalize(); d.mixed = true;
      }
      if (d.still > 0.5) { d.now = this.read(d); if (d.now.flat < 0.9995) lean = true; }
      if (this.wet) { d.now = this.read(d); if (d.now.flat < 0.9995) lean = true; }
      if (d.still > 1) rest++;
    }
    // 기댄 것이 있으면 잠시 모두 미끄럽게 해, 받치던 주사위가 밀려나며 제 무게로 눕게 함
    if (lean && !this.wet && this.tries < 2 && rest === this.dice.length && this.t < 50) { this.wet = this.t; this.dice.forEach(d => this.slip(d, true)); return false; }
    if (this.wet && (!lean || this.t - this.wet > 16)) { this.dice.forEach(d => { this.slip(d, false); d.still = 0; }); this.wet = 0; this.tries++; return false; }
    if (this.wet || (rest < this.dice.length && this.t < 60)) return false;
    this.moving = false;
    this.dice.forEach(d => { d.now = this.read(d); d.val = d.now.val; });
    this.short = this.dice.filter(d => !d.mixed && d.turn < NEED[d.kind]); // 주사위마다 따로 판정. 하나라도 덜 구르면 인정하지 않음
    this.result = this.dice.some(d => d.now.flat < shape(d.kind).lean) ? 'stuck' : this.short.length ? 'weak' : 'ok';
    this.dice.forEach(d => { if (d.slip) this.slip(d, false); d.body.setLinvel({x: 0, y: 0, z: 0}, false); d.body.setAngvel({x: 0, y: 0, z: 0}, false); });
    return true;
  }
}
const KICK = {v0: 1.5, v1: 25, u0: 0.8, u1: 8.2};
/* 눈으로 인정하는 최소 회전(바퀴). 몰래 섞인 것까지 포함해 인정된 굴림 전체에서 직전과 같은 눈이 우연의 1.05배를 넘지 않는 가장 낮은 값 */
const NEED = {D4: 2, D6: 1.75, D8: 1.5, D10: 1.25, D12: 1.5, D20: 1.75};
/* ==== 물리 끝 ==== */
