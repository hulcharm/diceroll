/* 주사위의 물리. 길이 1은 실물 25 mm이고 가속도는 m/s² 그대로이므로, 시간은 실제의 √(1/0.025) ≈ 6.3배로 흐름 */
import {clamp} from './util.js';
import {FILLET, random, randomRotation, readingDirection, rotationShowing, shapeOf, solidOf, symmetriesOf, vec} from './geometry.js';

const RAPIER_URL = 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/rapier.es.js';
export const TIME_SCALE = Math.sqrt(1 / 0.025);
export const STEP = 1 / 60;

const CEILING = 5; // D6 한 변의 다섯 배(125 mm)
const BOUNCE = 0.5, GRIP = 0.6;
const KICK = {speed: 1.5, speedRange: 25, lift: 0.8, liftRange: 8.2};
/* 화면에서 초당 약 8바퀴 또는 3000px. 이보다 빠르면 숫자를 읽을 수 없음 */
const BLUR = {spin: 51.39 / TIME_SCALE, speed: 63.25 / TIME_SCALE, after: 0.0316 * TIME_SCALE};
/* 굴림으로 인정하는 최소 회전(바퀴). 직전과 같은 값이 나올 확률이 우연의 1.05배를 넘지 않는 가장 낮은 값 */
const MIN_TURNS = {D4: 2, D6: 1.75, D8: 1.5, D10: 1.25, D12: 1.5, D20: 1.75};
const REAL_SPEED = 0.025 * TIME_SCALE; // 계산 속의 속도를 실물의 m/s로
const QUIETEST_HIT = 0.55; // 이보다 약하게 부딪히면 소리를 내지 않음
const FLAT = 0.9995;
const MAX_SLIDES = 2;

let RAPIER = null;
export const loadPhysics = async (load = () => import(RAPIER_URL)) => {
  RAPIER = (await load()).default;
  await RAPIER.init();
};

const length = ({x, y, z}) => Math.hypot(x, y, z);
const ZERO = {x: 0, y: 0, z: 0};

export class DiceSim {
  constructor() {
    this.dice = [];
    this.walls = [];
    this.moving = false;
    this.impacts = []; // 새로 부딪힌 일들. 효과음에 씀
    this.touching = new Map(); // 맞닿은 쌍마다 누르는 힘
    this.touchedBefore = new Map();
    this.world = new RAPIER.World({x: 0, y: 0, z: -9.81});
    this.world.timestep = STEP;
  }

  /* ---------- 상자 ---------- */
  setBox(width, height) {
    this.width = width;
    this.height = height;
    this.walls.forEach(wall => this.world.removeCollider(wall, false));
    const thick = 5, wide = 60;
    this.walls = [
      this.wall([0, 0, -thick], [wide, wide, thick], true),
      this.wall([0, 0, CEILING + thick], [wide, wide, thick]),
      this.wall([-width / 2 - thick, 0, 0], [thick, wide, wide]),
      this.wall([width / 2 + thick, 0, 0], [thick, wide, wide]),
      this.wall([0, -height / 2 - thick, 0], [wide, thick, wide]),
      this.wall([0, height / 2 + thick, 0], [wide, thick, wide]),
    ];
    for (const die of this.dice) { // 상자가 작아졌으면 안으로 들임
      const {x, y, z} = die.body.translation();
      const {maxX, maxY} = this.room(die.radius);
      die.body.setTranslation({x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY), z}, false);
    }
  }
  wall(center, halfSize, isFloor = false) {
    const wall = this.world.createCollider(RAPIER.ColliderDesc.cuboid(...halfSize).setTranslation(...center));
    const {Average, Min} = RAPIER.CoefficientCombineRule;
    wall.setRestitution(BOUNCE);
    wall.setFriction(isFloor ? GRIP * 1.55 : GRIP * 0.35); // 바닥과 주사위 사이는 평균해서 GRIP
    wall.setFrictionCombineRule(isFloor ? Average : Min);
    return wall;
  }
  /* 상자 안에서 반지름 radius인 주사위의 중심이 갈 수 있는 범위 */
  room(radius, margin = 0) {
    return {maxX: Math.max(0, this.width / 2 - radius - margin), maxY: Math.max(0, this.height / 2 - radius - margin)};
  }

  /* ---------- 주사위 넣고 빼기 ---------- */
  createDie(kind, x, y, z, rotation) {
    const {radius, core} = shapeOf(kind), {mass, inertia} = solidOf(kind);
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z).setRotation({x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w})
      .setLinearDamping(0.06).setAngularDamping(0.25).setCcdEnabled(true).setCanSleep(false));
    const hull = new Float32Array(core.flatMap(({x, y, z}) => [x, y, z]));
    const collider = this.world.createCollider(RAPIER.ColliderDesc.roundConvexHull(hull, FILLET)
      .setMassProperties(mass, ZERO, inertia, {...ZERO, w: 1}), body);
    collider.setRestitution(BOUNCE);
    const die = {
      kind, radius, body, collider, value: 0,
      stillFor: 0, turns: 0, previousVelocity: null,
      relabel: new THREE.Quaternion(), relabeled: false, // 숫자의 자리를 바꾼 회전
    };
    this.setSlippery(die, false);
    return die;
  }
  /* 기대어 멈춘 주사위는 마찰만 없애 제 무게로 미끄러져 눕게 함. 힘은 주지 않음 */
  setSlippery(die, on) {
    const {Average, Min} = RAPIER.CoefficientCombineRule;
    die.slippery = on;
    die.collider.setFriction(on ? 0 : GRIP * 0.45);
    die.collider.setFrictionCombineRule(on ? Min : Average);
  }

  /* 고른 주사위를 가운데에 모아 띄워 둠 */
  reset(kinds) {
    this.dice.forEach(die => this.world.removeRigidBody(die.body));
    this.moving = false;
    const spots = kinds.map(kind => ({kind, radius: shapeOf(kind).radius, x: (random() - 0.5) * 4, y: (random() - 0.5) * 4}));
    for (let round = 0; round < 400; round++) { // 가운데로 당기면서 겹친 것끼리 밀어냄
      for (const spot of spots) { spot.x *= 0.97; spot.y *= 0.97; }
      spots.forEach((a, i) => spots.slice(i + 1).forEach(b => {
        const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy) || 0.01;
        const overlap = a.radius + b.radius + 0.04 - distance;
        if (overlap <= 0) return;
        const pushX = dx * (overlap / distance / 2), pushY = dy * (overlap / distance / 2);
        a.x -= pushX; a.y -= pushY;
        b.x += pushX; b.y += pushY;
      }));
      for (const spot of spots) {
        const {maxX, maxY} = this.room(spot.radius, 0.05);
        spot.x = clamp(spot.x, -maxX, maxX);
        spot.y = clamp(spot.y, -maxY, maxY);
      }
    }
    this.dice = spots.map(({kind, x, y, radius}) => this.createDie(kind, x, y, radius + 0.4, randomRotation()));
  }
  /* 빈 자리에 아무 면이나 위로 눕혀 놓음. 자리가 없으면 위에서 떨어뜨림 */
  add(kind) {
    const {faces, radius, height} = shapeOf(kind), {maxX, maxY} = this.room(radius, 0.15);
    const rotation = rotationShowing(kind, faces[Math.floor(random() * faces.length)], random() * 2 * Math.PI);
    let best = null;
    for (let i = 0; i < 160; i++) {
      const spread = 0.35 + 0.65 * i / 160; // 가운데부터 넓혀 가며 찾음
      const x = (random() * 2 - 1) * maxX * spread, y = (random() * 2 - 1) * maxY * spread;
      const gap = Math.min(9, ...this.dice.map(die => {
        const other = die.body.translation();
        return Math.hypot(other.x - x, other.y - y) - die.radius - radius;
      }));
      if (!best || gap > best.gap) best = {x, y, gap};
      if (gap > 0.25) break;
    }
    const die = this.createDie(kind, best.x, best.y, best.gap > 0 ? height + 0.005 : 3, rotation);
    die.hasRoom = best.gap > 0;
    this.dice.push(die);
    return die;
  }
  remove(die) {
    this.world.removeRigidBody(die.body);
    this.dice.splice(this.dice.indexOf(die), 1);
    if (!this.dice.length) this.moving = false;
  }

  /* ---------- 굴리기 ---------- */
  startMoving() {
    this.moving = this.dice.length > 0;
    this.elapsed = this.slideStart = this.slides = 0;
    for (const die of this.dice) { die.stillFor = 0; die.previousVelocity = null; }
  }
  /* 굴림이 아니라 제자리에 가라앉히기만 함 */
  settle() {
    this.sinceRoll = 0;
    this.startMoving();
  }
  /* 손이 준 힘 한 번. 모든 주사위에 같은 순간, 같은 방향, 같은 크기로 주고, 이후에는 충돌과 마찰로만 움직임.
     direction은 화면에서 쏠리는 방향(z는 화면 밖), strength는 0(가장 약함)에서 1(가장 강함) */
  kick(direction, strength) {
    const size = Math.hypot(direction.x, direction.y, direction.z || 0) || 1;
    const speed = KICK.speed + KICK.speedRange * strength, lift = KICK.lift + KICK.liftRange * strength;
    if (!this.moving) {
      this.sinceRoll = 0;
      for (const die of this.dice) { die.turns = 0; die.relabeled = false; }
    }
    for (const die of this.dice) {
      const {body, radius} = die, velocity = body.linvel();
      const x = velocity.x * 0.3 + direction.x / size * speed, y = velocity.y * 0.3 + direction.y / size * speed;
      body.setLinvel({x, y, z: Math.max(velocity.z * 0.3, 0) + lift}, true);
      const onFloor = body.translation().z < radius * 1.5 + 0.1;
      if (onFloor) body.setAngvel({x: -y / radius, y: x / radius, z: body.angvel().z * 0.3}, true); // 나아가는 만큼 구름
      if (die.slippery) this.setSlippery(die, false);
    }
    this.startMoving();
  }

  rotationOf(die) {
    const {x, y, z, w} = die.body.rotation();
    return new THREE.Quaternion(x, y, z, w).multiply(die.relabel);
  }
  /* 윗면의 값과, 그 면이 얼마나 똑바로 위를 보는지(1이면 똑바름) */
  readFace(die) {
    const up = vec(0, 0, readingDirection(die.kind)).applyQuaternion(this.rotationOf(die).invert());
    let value = 0, flatness = -2;
    for (const face of shapeOf(die.kind).faces) {
      const facing = face.normal.dot(up);
      if (facing > flatness) { flatness = facing; value = face.value; }
    }
    return {value, flatness};
  }

  /* 한 걸음 나아감. 모두 멈추면 true이고, result는 'ok', 'weak'(덜 구름), 'stuck'(기댄 채 멈춤) 가운데 하나 */
  step() {
    if (!this.moving) return false;
    this.world.step();
    [this.touchedBefore, this.touching] = [this.touching, new Map()];
    this.elapsed += STEP;
    this.sinceRoll += STEP;
    let resting = 0, leaning = false;
    for (const die of this.dice) {
      this.track(die);
      if ((die.stillFor > 0.5 || this.slideStart) && this.readFace(die).flatness < FLAT) leaning = true;
      if (die.stillFor > 1) resting++;
    }
    const allResting = resting === this.dice.length;
    if (this.slideStart) {
      if (!leaning || this.elapsed - this.slideStart > 16) this.endSlide();
      return false;
    }
    // 기댄 것이 있으면 잠시 모두 미끄럽게 해, 받치던 주사위가 밀려나며 제 무게로 눕게 함
    if (leaning && allResting && this.slides < MAX_SLIDES && this.elapsed < 50) {
      this.slideStart = this.elapsed;
      this.dice.forEach(die => this.setSlippery(die, true));
      return false;
    }
    if (!allResting && this.elapsed < 60) return false;
    this.finish();
    return true;
  }
  track(die) {
    const velocity = die.body.linvel(), spin = die.body.angvel(), {previousVelocity: previous} = die;
    if (previous) {
      const impact = Math.hypot(velocity.x - previous.x, velocity.y - previous.y, velocity.z - previous.z);
      if (impact > 0.25) this.listen(die); // 가만히 놓여 있으면 중력만큼(0.16)만 변함
    }
    die.previousVelocity = {x: velocity.x, y: velocity.y, z: velocity.z};
    die.turns += Math.hypot(spin.x, spin.y) * STEP / (2 * Math.PI); // 윗면이 바뀌는 회전만 셈
    die.stillFor = length(velocity) < 0.12 && length(spin) < 0.25 ? die.stillFor + STEP : 0;
    const blurred = length(spin) > BLUR.spin || Math.hypot(velocity.x, velocity.y) > BLUR.speed;
    if (!die.relabeled && this.sinceRoll > BLUR.after && blurred) { // 눈에 안 보일 만큼 빠를 때 숫자의 자리를 한 번 섞음
      const symmetries = symmetriesOf(die.kind);
      die.relabel.multiply(symmetries[Math.floor(random() * symmetries.length)]).normalize();
      die.relabeled = true;
    }
  }
  /* 무엇과 어떻게 부딪혔는지 알아내 impacts에 넣음. 계산 결과를 읽기만 하므로 굴림에는 영향이 없음 */
  listen(die) {
    const {mass} = solidOf(die.kind);
    this.world.contactPairsWith(die.collider, collider => {
      const pair = [die.collider.handle, collider.handle].sort().join();
      if (this.touching.has(pair)) return;
      let force = 0;
      const normal = vec();
      this.world.contactPair(die.collider, collider, manifold => {
        const {x, y, z} = manifold.normal();
        for (let i = 0; i < manifold.numContacts(); i++) {
          const push = manifold.contactImpulse(i);
          force += push;
          normal.add(vec(x * push, y * push, z * push));
        }
      });
      if (force <= 0) return;
      this.touching.set(pair, force);
      const other = this.dice.find(another => another.collider.handle === collider.handle);
      const otherMass = other ? solidOf(other.kind).mass : Infinity;
      const change = force / mass * (1 + mass / otherMass), wasPressed = (this.touchedBefore.get(pair) || 0) > force * 0.45;
      if (change < QUIETEST_HIT || wasPressed) return;

      const {x, y, z} = die.previousVelocity, {x: ox, y: oy, z: oz} = other?.previousVelocity || ZERO, position = die.body.translation();
      const velocity = vec(x - ox, y - oy, z - oz);
      normal.normalize();
      const isFloor = Math.abs(normal.z) > 0.7 && position.z < CEILING / 2;
      this.impacts.push({
        surface: other ? 'dice' : isFloor ? 'floor' : 'wall', kind: die.kind, other: other?.kind,
        speed: change / (1 + BOUNCE) * REAL_SPEED,
        slide: velocity.addScaledVector(normal, -velocity.dot(normal)).length() * REAL_SPEED,
        side: clamp(position.x / (this.width / 2), -1, 1), // 왼쪽 -1, 오른쪽 1
        time: this.elapsed / TIME_SCALE,
      });
    });
  }
  endSlide() {
    for (const die of this.dice) { this.setSlippery(die, false); die.stillFor = 0; }
    this.slideStart = 0;
    this.slides++;
  }
  finish() {
    this.moving = false;
    let stuck = false, weak = false;
    for (const die of this.dice) {
      const {value, flatness} = this.readFace(die);
      die.value = value;
      stuck ||= flatness < shapeOf(die.kind).leanLimit;
      weak ||= !die.relabeled && die.turns < MIN_TURNS[die.kind]; // 하나라도 덜 구르면 인정하지 않음
      if (die.slippery) this.setSlippery(die, false);
      die.body.setLinvel(ZERO, false);
      die.body.setAngvel(ZERO, false);
    }
    this.result = stuck ? 'stuck' : weak ? 'weak' : 'ok';
  }
}
