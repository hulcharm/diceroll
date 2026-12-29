/* 책상 위의 색 견본. 굴리는 상자 왼쪽의 주사위 상자에서 주사위 색을, 그 아래의 천 묶음에서 굴리는 상자의 색을 고름 */
import {createSampleDie} from './dice-mesh.js';
import {brightened, layFelt} from './felt.js';
import {chooseDiceColor, chooseFeltColor} from './look.js';
import {DICE_COLORS, FELT_COLORS} from './palette.js';
import {CLOTH_SURFACE, DESK_SURFACE, Shadow, deskShadow, receiveOn} from './shadow.js';
import {sounds} from './sound.js';
import {state} from './state.js';
import {BOX, camera, canvas, matte, measurePulledBack, measureTable, pixelsToUnits, roominess, scene, toScreen, traceRoundRect, view} from './table.js';
import {clamp, createCanvas, easeInOut, gradient, lerp, setPressed, smoothstep} from './util.js';

const DESK = BOX.bottom;
const PICK_TIME = 260, PICK_RADIUS = 34;
const degrees = value => value * Math.PI / 180;

const parts = {ready: false};
let opened = null; // 'case'(주사위 상자), 'cloths'(천 묶음), 'both', null
export const isSampleOpen = name => opened === name || opened === 'both';

const roundRect = (width, height, corner) => traceRoundRect(new THREE.Shape(), width, height, corner);
const extrude = (shape, depth) => new THREE.ExtrudeGeometry(shape, {depth, bevelEnabled: false, curveSegments: 8});
const plate = (width, height, corner, depth) => extrude(roundRect(width, height, corner), depth);
const frame = (width, height, corner, thickness, depth) => {
  const shape = roundRect(width, height, corner);
  shape.holes.push(traceRoundRect(new THREE.Path(), width - 2 * thickness, height - 2 * thickness, Math.max(0.02, corner - thickness)));
  return extrude(shape, depth);
};
/* order는 비치는 것들을 그리는 차례 */
const put = (parent, geometry, material, [x, y, z], order = 0) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.renderOrder = order;
  parent.add(mesh);
  return mesh;
};

/* ---------- 주사위 상자: 칸마다 색이 다른 D6. 뚜껑은 왼쪽 긴 변을 축으로 열림 ---------- */
const CASE = {width: 3.02, height: 0, depth: 1.36, columns: 2, cell: 1.4, row: 1.37, floor: 0.12, die: 1.02};
CASE.rows = Math.ceil(DICE_COLORS.length / CASE.columns);
CASE.height = CASE.rows * CASE.row + 0.22;
const LID_TIME = 480, LID_ANGLE = 1.95;
const DIE_TURNS = [0.12, -0.2, 0.07, 0.25, -0.1, 0.16, -0.22, 0.05];

const clear = opacity => new THREE.MeshPhongMaterial({color: '#f1f7f9', transparent: true, opacity, shininess: 80, specular: '#fff', depthWrite: false});
const frosted = opacity => new THREE.MeshStandardMaterial({color: '#bfc6ca', roughness: 0.7, transparent: true, opacity, depthWrite: false});

const createCase = () => {
  const {width, height, depth, columns, cell, row, floor, rows} = CASE, group = new THREE.Group(), lid = new THREE.Group();
  put(group, new THREE.ShapeGeometry(roundRect(width, height, 0.25)), deskShadow, [0.28, -0.34, 0.004]);
  put(group, plate(width, height, 0.22, floor), matte('#bcc3c8', 0.5), [0, 0, 0], 1);
  const dice = DICE_COLORS.map((color, i) => {
    const mesh = createSampleDie('D6', color);
    mesh.geometry.computeBoundingBox();
    mesh.scale.setScalar(CASE.die / (mesh.geometry.boundingBox.max.x - mesh.geometry.boundingBox.min.x));
    mesh.rotation.set([0, 1, 0, -1][i % 4] * Math.PI / 2, [0, 0, 1][i % 3] * Math.PI / 2, DIE_TURNS[i % DIE_TURNS.length]);
    mesh.position.set((i % columns - (columns - 1) / 2) * cell, ((rows - 1) / 2 - Math.floor(i / columns)) * row, floor + CASE.die / 2);
    mesh.renderOrder = 2;
    group.add(mesh);
    return {id: color.id, mesh, z: mesh.position.z, picked: 1};
  });
  for (let i = 1; i < rows; i++) put(group, plate(width - 0.12, 0.05, 0.01, 0.85), clear(0.45), [0, (rows / 2 - i) * row, 0.1], 3);
  for (let i = 1; i < columns; i++) put(group, plate(0.05, height - 0.12, 0.01, 0.85), clear(0.45), [(i - columns / 2) * cell, 0, 0.1], 3);
  put(group, frame(width, height, 0.22, 0.07, depth - 0.24), frosted(0.62), [0, 0, 0.1], 4);
  put(group, frame(width + 0.04, height + 0.04, 0.24, 0.1, 0.06), frosted(0.95), [0, 0, depth - 0.2], 5);
  for (const y of [-0.3, 0.3]) put(group, plate(0.16, 0.7, 0.05, 0.2), matte('#cfd5d9', 0.5), [-width / 2 - 0.06, y * height, depth - 0.2], 6);

  lid.position.set(-width / 2, 0, depth - 0.12);
  put(lid, plate(width + 0.06, height + 0.06, 0.25, 0.07), frosted(0.8), [width / 2, 0, 0.16], 8);
  put(lid, frame(width + 0.08, height + 0.08, 0.26, 0.09, 0.24), frosted(0.8), [width / 2, 0, 0], 9);
  put(lid, plate(0.24, 0.9, 0.1, 0.12), matte('#dbe0e3', 0.5), [width + 0.12, 0, 0.03], 9);
  group.add(lid);
  return {group, lid, dice, progress: 0};
};

/* ---------- 천 묶음: 가장자리를 톱니로 자른 천의 모서리를 고리에 꿴 것. 누르면 들어 올려 펼침 ----------
   원점은 천들이 모여 있는 고리 위의 한 점. 천의 구멍은 고리를 따라서만 움직이고, 앞뒤는 깊이로 가려짐 */
const CLOTH = {width: 2.6, height: 4.5, padding: 0.24, hole: 0.46, holeRadius: 0.17, thickness: 0.026, gap: 0.036, tooth: 0.09}; // hole: 구멍에서 두 가장자리까지
const RING = {radius: 0.64, wire: 0.055}; // 지름이 구멍에서 천의 모서리까지보다 길어야 고리가 천을 뚫지 않음
const LYING = {lean: 24, heading: -38}, HANGING = {lean: 58, heading: 0}; // lean: 고리가 선 각도, heading: 고리가 늘어진 방향
const SPREAD_TIME = 560;
const TURN_TIME = 520, TURN_STAGGER = 95; // 천 한 장이 고리를 한 바퀴 도는 시간과, 다음 장이 따라 도는 간격
const HELD = {distance: 13, pixels: 35, left: 112, bottom: 400}; // 들었을 때: 길이 1이 35px. 구멍은 화면 가장자리에서 이만큼 안쪽
const FAN = [84, 64, 45, 27, 9, -9], STACK = [4, -3, 2.5, -2, 3, 0]; // 맨 아래 장부터의 각도
const PART = {above: -9, below: 3, time: 75}; // 고른 천이 잘 보이도록 그 위와 아래의 천을 벌리는 각도, 벌어지는 빠르기(ms)
const RING_LIFT = RING.radius * Math.sin(LYING.lean * Math.PI / 180) + RING.wire; // 고리의 아랫부분이 천 밑에 깔려, 구멍 쪽이 이만큼 들림
const Z_AXIS = new THREE.Vector3(0, 0, 1);

/* 톱니로 자른 윤곽. 왼쪽 위에서 시작하고 y는 아래로 */
const clothOutline = () => {
  const {width, height, tooth} = CLOTH, corners = [[0, 0], [width, 0], [width, height], [0, height]];
  return corners.flatMap(([x, y], i) => {
    const [nextX, nextY] = corners[(i + 1) % 4], length = Math.hypot(nextX - x, nextY - y), dx = (nextX - x) / length, dy = (nextY - y) / length;
    const count = Math.round(length / (2 * tooth)), step = length / count;
    return Array.from({length: count}, (_, k) => [
      [x + dx * (k ? k * step : tooth) - dy * tooth, y + dy * (k ? k * step : tooth) + dx * tooth], // 모서리에는 뾰족한 톱니가 남지 않게 함
      [x + dx * (k + 0.5) * step, y + dy * (k + 0.5) * step],
    ]).flat();
  });
};
const paintCloth = (color, outline) => {
  const scale = 100, pad = CLOTH.padding * scale, width = CLOTH.width * scale, height = CLOTH.height * scale;
  const [image, c] = createCanvas(width + 2 * pad, height + 2 * pad, 1);
  c.fillStyle = color; // 가장자리를 부드럽게 줄일 때 섞이는 색
  c.globalAlpha = 0.004;
  c.fillRect(0, 0, image.width, image.height);
  c.globalAlpha = 1;
  c.translate(pad, pad);
  c.beginPath();
  for (const [x, y] of outline) c.lineTo(x * scale, y * scale);
  c.closePath();
  c.fill();
  c.save();
  c.clip();
  layFelt(c, width, height, scale);
  c.fillStyle = gradient(c, [0, height, width, 0], [[0, 'rgba(0,0,0,.05)'], [1, 'rgba(255,255,255,.05)']]);
  c.fillRect(0, 0, width, height);
  c.restore();
  /* 쇠 테에 눌려 어두워진 둘레와 구멍 */
  const x = CLOTH.hole * scale, y = height - x, radius = CLOTH.holeRadius * scale;
  const shade = c.createRadialGradient(x, y, radius * 1.6, x, y, radius * 2.15);
  shade.addColorStop(0, 'rgba(0,0,0,.38)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = shade;
  c.beginPath();
  c.arc(x, y, radius * 2.15, 0, 2 * Math.PI);
  c.fill();
  c.globalCompositeOperation = 'destination-out';
  c.beginPath();
  c.arc(x, y, radius * 1.1, 0, 2 * Math.PI);
  c.fill();
  const map = new THREE.CanvasTexture(image);
  map.anisotropy = 8;
  return map;
};
/* 둥근 쇠에 비치는 밝기 */
const paintMetal = () => {
  const [image, c] = createCanvas(128, 128, 1);
  c.fillStyle = gradient(c, [20, 0, 100, 128], [[0, '#fff'], [0.24, '#e9ecee'], [0.42, '#a3a9ae'], [0.58, '#5f666b'], [0.7, '#8d9398'], [0.86, '#cfd4d7'], [1, '#6a7075']]);
  c.fillRect(0, 0, 128, 128);
  return new THREE.MeshMatcapMaterial({matcap: new THREE.CanvasTexture(image)});
};
/* 두께가 있는 천 한 장. 원점은 구멍이고, 반듯하지 않게 살짝 물결침.
   윗면과 아랫면은 무늬의 투명한 부분이 윤곽을 자르고, 옆면은 윤곽을 따라 세움 */
const createClothShape = (outline, i) => {
  const {width, height, padding, hole, thickness} = CLOTH, columns = 8, rows = 16, fullWidth = width + 2 * padding, fullHeight = height + 2 * padding;
  const positions = [], uvs = [], colors = [], index = [];
  const add = (x, y, z, u, v, light) => { // x와 y는 왼쪽 위에서 잰 거리
    const fromX = x - hole, fromY = height - y - hole, far = Math.max(0, fromY) / height;
    positions.push(fromX + Math.sin(far * 4 + i * 1.7) * 0.1 * far, fromY + Math.sin(fromX * 1.6 + i * 2.1) * 0.09 * far, z);
    uvs.push((u + padding) / fullWidth, 1 - (v + padding) / fullHeight);
    colors.push(light, light, light);
  };
  for (const side of [1, -1]) {
    const first = positions.length / 3;
    for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
      const x = column / columns * fullWidth - padding, y = row / rows * fullHeight - padding;
      add(x, y, side * thickness / 2, x, y, 1);
      if (!row || !column) continue;
      const d = first + row * (columns + 1) + column, c = d - 1, b = d - columns - 1, a = b - 1;
      index.push(...side > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c]);
    }
  }
  const first = positions.length / 3, count = outline.length;
  outline.forEach(([x, y], k) => {
    const u = lerp(x, width / 2, 0.035), v = lerp(y, height / 2, 0.02); // 색은 바로 안쪽에서 가져옴
    add(x, y, thickness / 2, u, v, 0.9);
    add(x, y, -thickness / 2, u, v, 0.6);
    const a = first + 2 * k, b = first + 2 * ((k + 1) % count);
    index.push(a, a + 1, b, b, a + 1, b + 1);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.userData.flat = Float32Array.from(positions.filter((_, k) => k % 3 === 2));
  return geometry;
};
/* 구멍에 끼워 앞뒤로 눌러 편 쇠 테 */
const createGrommetShape = () => {
  const inner = CLOTH.holeRadius, half = CLOTH.thickness / 2;
  const front = [[inner * 1.8, half - 0.004], [inner * 1.74, half + 0.008], [inner * 1.5, half + 0.016], [inner * 1.22, half + 0.013], [inner * 1.05, half + 0.002], [inner, half - 0.012]];
  const profile = [...front, ...front.map(([r, z]) => [r, -z]).reverse()];
  return new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), 40).rotateX(Math.PI / 2);
};
const createRing = metal => {
  const ring = new THREE.Group(), {radius, wire} = RING;
  put(ring, new THREE.TorusGeometry(radius, wire, 14, 72), metal, [0, 0, 0]);
  for (const [angle, length] of [[-0.62, 0.17], [2.52, 0.1]]) { // 여닫는 경첩과 이음매
    const joint = put(ring, new THREE.CylinderGeometry(wire * 1.45, wire * 1.45, length, 16), metal, [Math.cos(angle) * radius, Math.sin(angle) * radius, 0]);
    joint.rotation.z = angle;
  }
  return ring;
};
const createCloths = () => {
  const metal = paintMetal(), group = new THREE.Group(), ring = createRing(metal), outline = clothOutline(), grommetShape = createGrommetShape();
  const grommetMetal = metal.clone();
  Object.assign(grommetMetal, {side: THREE.DoubleSide, color: new THREE.Color('#bfc4c8')});
  const cloths = FELT_COLORS.map(({id, floor}, i) => {
    const map = paintCloth(`#${brightened(floor).getHexString()}`, outline);
    const material = receiveOn(new THREE.MeshBasicMaterial({map, vertexColors: true, side: THREE.DoubleSide, transparent: true, alphaTest: 0.25}), CLOTH_SURFACE);
    const mesh = put(group, createClothShape(outline, i), material, [0, 0, 0]);
    put(mesh, grommetShape, grommetMetal, [0, 0, 0]);
    /* 바로 밑의 천에 지는 그림자. 천 밖으로는 나가지 않음 */
    const shade = new THREE.MeshBasicMaterial({map, color: '#000', transparent: true, alphaTest: 0.1, depthWrite: false, side: THREE.DoubleSide,
      stencilWrite: true, stencilRef: CLOTH_SURFACE, stencilFuncMask: CLOTH_SURFACE, stencilFunc: THREE.EqualStencilFunc});
    return {id, mesh, shadow: put(mesh, mesh.geometry, shade, [0, 0, 0]), bent: 0, parted: 0};
  });
  /* 고리에서 천 위로 지나가는 부분 */
  const over = new THREE.Mesh(new THREE.TorusGeometry(RING.radius, RING.wire, 8, 36, 2.65).rotateZ(-1.4));
  over.visible = false;
  ring.add(over);
  const cast = {
    cloths: new Shadow(DESK_SURFACE, cloths.map(({mesh}) => mesh), {map: cloths[0].mesh.material.map, color: '#000'}),
    ring: new Shadow(DESK_SURFACE, ring.children.filter(part => part !== over)),
    onCloth: new Shadow(CLOTH_SURFACE, [over], {}, 75),
  };
  group.add(ring);
  /* order: 맨 아래부터 쌓인 차례. next: 바꾸려는 차례. turned: 바꾸기 시작한 뒤의 시간(ms) */
  return {group, ring, cloths, cast, progress: 0, order: orderFrom(state.feltColor), next: null, turned: 0,
    rest: new THREE.Vector3(), restTurn: lyingTurn(),
    held: new THREE.Vector3(), heldTurn: new THREE.Quaternion(), heldScale: 1};
};
/* 구멍이 오른쪽 위에 오고, 구멍 반대쪽의 끝이 탁자에 닿을 만큼 기욺 */
const lyingTurn = () => {
  const {width, height, hole, gap, thickness} = CLOTH, turn = new THREE.Quaternion().setFromAxisAngle(Z_AXIS, Math.PI + 0.015);
  const far = new THREE.Vector3(width - hole, height - hole, 0), length = far.length(), drop = RING_LIFT - (gap * (FELT_COLORS.length - 1) + thickness) / 2;
  const axis = Z_AXIS.clone().cross(far.applyQuaternion(turn)).normalize();
  return new THREE.Quaternion().setFromAxisAngle(axis, Math.asin(drop / length)).multiply(turn);
};
/* 고리에 꿴 것이라 순서는 돌기만 하고, id가 맨 위에 옴 */
const orderFrom = id => {
  const count = FELT_COLORS.length, top = FELT_COLORS.findIndex(color => color.id === id);
  return FELT_COLORS.map((_, i) => (top + 1 + i) % count);
};
const angleAt = (angles, slot) => {
  const at = slot * (angles.length - 1) / Math.max(1, FELT_COLORS.length - 1), low = Math.min(angles.length - 2, Math.floor(at));
  return lerp(angles[low], angles[low + 1], at - low);
};
/* 고른 천 위에 있어 고리를 돌아 밑으로 가야 하는 장수 */
const turnCount = ({order, next}) => next ? order.length - 1 - order.indexOf(next[next.length - 1]) : 0;
const turnDuration = cloths => TURN_TIME + (turnCount(cloths) - 1) * TURN_STAGGER;

/* 도는 동안 끝자락이 뒤처지게 휨 */
const bend = (cloth, amount) => {
  if (cloth.bent === amount) return;
  cloth.bent = amount;
  const {attributes: {position}, userData: {flat}} = cloth.mesh.geometry;
  for (let k = 0; k < position.count; k++) position.setZ(k, flat[k] - amount * (Math.max(0, position.getY(k)) / CLOTH.height) ** 2);
  position.needsUpdate = true;
};
const placeCloths = () => {
  const {group, ring, cloths, cast, progress, order, next, turned, rest, restTurn, held, heldTurn, heldScale} = parts.cloths;
  const t = easeInOut(progress), count = turnCount(parts.cloths), last = cloths.length - 1;
  /* 주사위 상자를 보려고 화면을 옮겨도 든 천은 화면의 같은 자리에 있음 */
  group.position.copy(rest).lerp(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(-view.pan).add(held), t);
  group.quaternion.copy(restTurn).slerp(heldTurn, t);
  group.scale.setScalar(lerp(1, heldScale, t));

  /* 고리: 원점에서 up의 반대쪽으로 늘어지고, along 쪽 절반은 천 위로, 나머지 절반은 천 밑으로 지나감 */
  const lean = degrees(lerp(LYING.lean, HANGING.lean, t)), heading = degrees(lerp(LYING.heading, HANGING.heading, t));
  const along = new THREE.Vector3(Math.cos(lean), 0, Math.sin(lean)).applyAxisAngle(Z_AXIS, heading);
  const up = new THREE.Vector3(0, 1, 0).applyAxisAngle(Z_AXIS, heading), axis = up.clone().cross(along);
  const middle = CLOTH.gap * last / 2; // 쌓인 천의 가운데 높이
  ring.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, up, along.clone().cross(up)));
  ring.position.copy(up).multiplyScalar(-RING.radius);

  const slide = (1 - t) * 0.5 / Math.tan(lean); // 고리가 비스듬히 지나가므로 쌓인 천도 조금씩 밀림
  const forward = new THREE.Vector3(1, 0, 0).applyAxisAngle(Z_AXIS, heading), fall = new THREE.Vector3(), turnBack = new THREE.Quaternion();
  const spin = new THREE.Quaternion(), settled = next ? easeInOut(turned / turnDuration(parts.cloths)) : 0;
  cloths.forEach((cloth, i) => {
    const {mesh, shadow, parted} = cloth, from = order.indexOf(i), to = (next || order).indexOf(i), isTurning = from > last - count;
    const part = isTurning ? clamp((turned - (last - from) * TURN_STAGGER) / TURN_TIME, 0, 1) : 0;
    const around = 2 * Math.PI * easeInOut(part), slot = lerp(from, to, isTurning ? smoothstep(part) : settled);
    const angle = angleAt(STACK, slot) * (1 - t) + (angleAt(FAN, slot) + parted) * t;
    spin.setFromAxisAngle(axis, around);
    mesh.quaternion.setFromAxisAngle(Z_AXIS, degrees(angle)).premultiply(spin);
    mesh.position.copy(up).multiplyScalar(RING.radius).applyQuaternion(spin).addScaledVector(up, -RING.radius)
      .addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(spin), slot * CLOTH.gap - middle)
      .addScaledVector(forward, (slot * CLOTH.gap - middle) * slide * (1 - Math.sin(Math.PI * part)));
    mesh.renderOrder = !isTurning ? 60 + from * 2 : part < 0.5 ? 80 + from * 2 : 40 + to * 2; // 그리는 차례는 밑에 있는 것부터
    shadow.renderOrder = mesh.renderOrder - 1;
    const facing = Math.abs(Math.cos(around));
    fall.set(0.05, -0.067, 0).applyQuaternion(turnBack.copy(group.quaternion).multiply(mesh.quaternion).invert());
    shadow.position.set(fall.x, fall.y, -CLOTH.gap * 0.55);
    shadow.material.opacity = 0.42 * facing ** 6;
    mesh.material.color.setScalar(0.72 + 0.28 * facing);
    bend(cloth, 1.1 * Math.sin(Math.PI * part) ** 2);
  });
  /* 그림자: 탁자에 지는 것은 들어 올리면 옅어지고, 고리의 것은 맨 위 천에도 짐 */
  group.updateMatrixWorld(true);
  const deskPoint = new THREE.Vector3(0, 0, DESK + 0.006), away = 1 - smoothstep(progress * 5);
  for (const shadow of [cast.cloths, cast.ring]) {
    shadow.visible = away > 0;
    shadow.material.opacity = 0.5 * away;
    shadow.lay(deskPoint, Z_AXIS);
  }
  const normal = Z_AXIS.clone().applyQuaternion(group.quaternion);
  cast.onCloth.lay(group.localToWorld(new THREE.Vector3(0, 0, middle + CLOTH.thickness / 2 + 0.006)), normal);
  cast.onCloth.visible = !next;
};
/* 아직 움직이는 중이면 true */
const moveCloths = elapsed => {
  const {cloths} = parts, isLeaving = !view.open; // 메뉴를 닫는 중에는 돌리지 않고, 보이지 않게 된 다음 순서만 바꿈
  if (!isSampleOpen('cloths') && !cloths.next && cloths.cloths[cloths.order[cloths.order.length - 1]].id !== state.feltColor) {
    cloths.next = orderFrom(state.feltColor);
  }
  const isTurning = cloths.next && (cloths.turned > 0 || !isLeaving);
  const mustWait = isTurning && !isSampleOpen('cloths') && cloths.turned < turnDuration(cloths) * 0.62;
  if (isTurning) cloths.turned += elapsed;
  if (isTurning ? cloths.turned >= turnDuration(cloths) : cloths.next && !view.progress) {
    Object.assign(cloths, {order: cloths.next, next: null, turned: 0});
  }
  if (!mustWait || isLeaving) cloths.progress = clamp(cloths.progress + (isSampleOpen('cloths') ? elapsed : -elapsed) / SPREAD_TIME, 0, 1);
  if (isLeaving) cloths.progress = Math.min(cloths.progress, view.progress);
  const chosen = cloths.order.findIndex(i => cloths.cloths[i].id === state.feltColor);
  let isParting = false;
  cloths.cloths.forEach((cloth, i) => {
    const side = Math.sign(cloths.order.indexOf(i) - chosen);
    const target = !isSampleOpen('cloths') || !side ? 0 : side > 0 ? PART.above : PART.below;
    if (cloth.parted === target) return;
    cloth.parted += (target - cloth.parted) * (1 - Math.exp(-elapsed / PART.time));
    if (Math.abs(target - cloth.parted) < 0.05) cloth.parted = target;
    isParting = true;
  });
  return isParting || !!cloths.next || cloths.progress !== (isSampleOpen('cloths') ? 1 : 0);
};

/* ---------- 자리 ---------- */
export const fitSamples = () => {
  if (!parts.ready) return;
  const {width, height} = measureTable(), x = width / 2 + BOX.rim / 2, y = height / 2;
  const room = roominess();
  const gap = lerp(1.6, 3, room);
  parts.case.group.position.set(-x - gap - CASE.width / 2, y - lerp(2.5, 3.7, room), DESK);
  parts.case.group.updateMatrixWorld(true);
  const {rest, held, heldTurn} = parts.cloths;
  rest.set(-x - lerp(1.1, 3, room) - CLOTH.hole, parts.case.group.position.y - 4.75, DESK + RING_LIFT);
  measurePulledBack(() => {
    const {clientWidth, clientHeight} = canvas, unit = pixelsToUnits(HELD.distance);
    /* 주사위가 모두 화면에 들어올 만큼만 옮김 */
    const far = parts.case.dice.map(({mesh}) => mesh.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(-CASE.die * 0.62, 0, 0)));
    const left = Math.min(...far.map(point => toScreen(point, clientWidth, clientHeight).x));
    parts.pan = Math.max(0, 8 - left) * pixelsToUnits(camera.position.distanceTo(parts.case.group.position));
    const ring = toScreen(rest, clientWidth, clientHeight);
    const right = Math.max(HELD.left, ring.x) - clientWidth / 2, down = Math.min(clientHeight - HELD.bottom, ring.y) - clientHeight / 2;
    held.set(right * unit, -down * unit, -HELD.distance).applyMatrix4(camera.matrixWorld);
    heldTurn.copy(camera.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(Z_AXIS, Math.PI)); // 고리에서 아래로 늘어뜨림
    parts.cloths.heldScale = HELD.pixels * unit;
  });
  placeCloths();
};
export const buildSamples = () => {
  if (parts.ready) return;
  Object.assign(parts, {ready: true, group: new THREE.Group(), case: createCase(), cloths: createCloths(), pan: 0});
  parts.group.add(parts.case.group, parts.cloths.group, ...Object.values(parts.cloths.cast));
  parts.group.visible = false;
  scene.add(parts.group);
  fitSamples();
};

/* ---------- 열고 닫고 고르기 ---------- */
export const openedSample = () => opened;
export const openSample = name => {
  if (name === opened) return;
  if (opened && name !== 'both') closeSample(); // 하나가 열려 있을 때 둘 다 열면 나머지만 마저 엶
  const before = opened;
  opened = name;
  if (isSampleOpen('cloths') && before !== 'cloths') sounds.clothSpread();
  if (isSampleOpen('case') && before !== 'case') sounds.caseOpened();
  setPressed('decorate-button', name === 'both');
};
export const closeSample = () => {
  if (isSampleOpen('cloths')) sounds.clothSpread();
  opened = null;
  setPressed('decorate-button', false);
};
/* 접힌 천 묶음은 휴대폰에서 가장자리만 보이므로, 고리와 둘레까지 누를 수 있게 함 */
const isNearPack = (x, y) => {
  const {hole, width, height} = CLOTH, {group} = parts.cloths, near = 10;
  const corners = [[-2 * RING.radius, -2 * RING.radius], [width - hole, -hole], [-hole, height - hole], [width - hole, height - hole]]
    .map(([cornerX, cornerY]) => toScreen(group.localToWorld(new THREE.Vector3(cornerX, cornerY, 0)), canvas.clientWidth, canvas.clientHeight));
  const xs = corners.map(corner => corner.x), ys = corners.map(corner => corner.y);
  return x > Math.min(...xs) - near && x < Math.max(...xs) + near && y > Math.min(...ys) - near && y < Math.max(...ys) + near;
};
/* 화면의 (x, y)에 있는 것. {name: 'case' | 'cloths', id: 열려 있을 때 그 자리의 색} */
export const sampleAt = (x, y, raycaster) => {
  if (!parts.ready || !parts.group.visible) return null;
  const {clientWidth, clientHeight} = canvas;
  const hits = raycaster.intersectObjects(parts.cloths.cloths.map(({mesh}) => mesh));
  if (hits.length) {
    const top = hits.reduce((a, b) => b.object.renderOrder > a.object.renderOrder ? b : a).object;
    return {name: 'cloths', id: isSampleOpen('cloths') ? parts.cloths.cloths.find(({mesh}) => mesh === top).id : null};
  }
  if (!isSampleOpen('cloths') && isNearPack(x, y)) return {name: 'cloths', id: null};
  if (!raycaster.intersectObject(parts.case.group, true).length) return null;
  if (!isSampleOpen('case')) return {name: 'case', id: null};
  let id = null, nearest = PICK_RADIUS;
  for (const die of parts.case.dice) {
    const at = toScreen(die.mesh.getWorldPosition(new THREE.Vector3()), clientWidth, clientHeight), gap = Math.hypot(at.x - x, at.y - y);
    if (gap < nearest) [nearest, id] = [gap, die.id];
  }
  return {name: 'case', id};
};
export const pickSample = ({name, id}) => {
  if (!id) return;
  if (name === 'case') {
    chooseDiceColor(id);
    sounds.samplePicked();
    parts.case.dice.find(die => die.id === id).picked = 0;
  } else {
    chooseFeltColor(id);
    sounds.clothPicked();
  }
};

/* 아직 움직이는 것이 있으면 true */
export const moveSamples = elapsed => {
  if (!parts.ready) return false;
  const {group, case: box, cloths, pan} = parts;
  let moving = false;
  group.visible = view.progress > 0;
  const approach = (holder, target, time) => {
    if (holder.progress === target) return;
    holder.progress = clamp(holder.progress + (target ? elapsed : -elapsed) / time, 0, 1);
    moving = true;
  };
  const wasOpen = box.progress > 0;
  approach(box, isSampleOpen('case') ? 1 : 0, LID_TIME);
  if (wasOpen && !box.progress) sounds.lidClosed();
  moving = moveCloths(elapsed) || moving;
  for (const sample of box.dice) {
    if (sample.picked === 1) continue;
    sample.picked = Math.min(1, sample.picked + elapsed / PICK_TIME);
    moving = true;
  }
  if (!group.visible) return moving;
  const t = easeInOut(box.progress);
  box.lid.rotation.y = -LID_ANGLE * t;
  view.pan = pan * t;
  for (const {mesh, z, picked} of box.dice) mesh.position.z = z + 0.55 * Math.sin(Math.PI * picked);
  placeCloths();
  return moving;
};
