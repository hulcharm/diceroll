/* 책상 위의 색 견본. 왼쪽 위의 주사위 상자에서 주사위 색을, 오른쪽 아래의 천 묶음에서 굴리는 상자의 색을 고름 */
import {createSampleDie} from './dice-mesh.js';
import {chooseDiceColor, chooseFeltColor} from './look.js';
import {DICE_COLORS, FELT_COLORS} from './palette.js';
import {sounds} from './sound.js';
import {state} from './state.js';
import {BOX, camera, canvas, matte, measurePulledBack, measureTable, pixelsToUnits, scene, toScreen, traceRoundRect, view} from './table.js';
import {clamp, createCanvas, easeInOut, gradient, lerp} from './util.js';

const DESK = BOX.bottom;
const PICK_TIME = 260, PICK_RADIUS = 34;
const shadowColor = new THREE.MeshBasicMaterial({color: '#3d2a1c'});
const degrees = value => value * Math.PI / 180;

const parts = {ready: false};
let opened = null; // 'case'(주사위 상자), 'cloths'(천 묶음), null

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
  put(group, new THREE.ShapeGeometry(roundRect(width, height, 0.25)), shadowColor, [0.28, -0.34, 0.004]);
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
  group.rotation.z = 0.035;
  return {group, lid, dice, progress: 0};
};

/* ---------- 천 묶음: 가장자리를 톱니로 자른 천을 고리에 꿴 것. 누르면 들어 올려 펼침 ---------- */
const CLOTH = {width: 2.6, height: 4.5, padding: 0.24, hole: 0.46}; // hole: 아래 가장자리에서 구멍까지
const SPREAD_TIME = 620;
const HELD = {distance: 13, pixels: 35, right: 90, bottom: 216}; // 들었을 때: 길이 1이 35px. 고리는 화면 가장자리에서 이만큼 안쪽
const FAN = [79, 58, 39, 18, -1, -20], STACK = [5, -4, 3, -2, 3.5, 0]; // 맨 아래 장부터의 각도
const SWING = 100; // 접을 때 고른 천 위의 장들이 돌아 나가는 각도

const paintCloth = color => {
  const scale = 100, pad = CLOTH.padding * scale, width = CLOTH.width * scale, height = CLOTH.height * scale, tooth = 9;
  const [image, c] = createCanvas(width + 2 * pad, height + 2 * pad, 1);
  const corners = [[0, 0], [width, 0], [width, height], [0, height]];
  c.translate(pad, pad);
  c.beginPath();
  corners.forEach(([x, y], i) => {
    const [nextX, nextY] = corners[(i + 1) % 4], length = Math.hypot(nextX - x, nextY - y), dx = (nextX - x) / length, dy = (nextY - y) / length;
    const count = Math.round(length / (2 * tooth)), step = length / count;
    for (let k = 0; k < count; k++) {
      c.lineTo(x + dx * k * step, y + dy * k * step);
      c.lineTo(x + dx * (k + 0.5) * step - dy * tooth, y + dy * (k + 0.5) * step + dx * tooth);
    }
  });
  c.closePath();
  c.save();
  Object.assign(c, {shadowColor: 'rgba(20,8,3,.8)', shadowBlur: 16, shadowOffsetX: 4, shadowOffsetY: 7, fillStyle: color});
  c.fill();
  c.restore();
  c.save();
  c.clip();
  c.fillStyle = 'rgba(0,0,0,.035)';
  for (let y = 0; y < height; y += 5) c.fillRect(0, y, width, 2);
  c.fillStyle = 'rgba(255,255,255,.03)';
  for (let x = 0; x < width; x += 5) c.fillRect(x, 0, 2, height);
  c.fillStyle = gradient(c, [0, height, width, 0], [[0, 'rgba(0,0,0,.05)'], [1, 'rgba(255,255,255,.05)']]);
  c.fillRect(0, 0, width, height);
  c.restore();
  const disc = (radius, fill) => {
    c.beginPath();
    c.arc(width / 2, height - CLOTH.hole * scale, radius, 0, 2 * Math.PI);
    c.fillStyle = fill;
    c.fill();
  };
  disc(26, '#7d8286');
  disc(24, '#b9bdc1');
  disc(14, '#2b1c14');
  const map = new THREE.CanvasTexture(image);
  map.anisotropy = 8;
  return map;
};
/* 원점이 구멍. 반듯하지 않게 살짝 물결침 */
const createClothShape = i => {
  const {width, height, padding, hole} = CLOTH;
  const geometry = new THREE.PlaneGeometry(width + 2 * padding, height + 2 * padding, 16, 24).translate(0, height / 2 - hole, 0);
  const {position} = geometry.attributes;
  for (let k = 0; k < position.count; k++) {
    const x = position.getX(k), y = position.getY(k), far = Math.max(0, y) / height;
    position.setXY(k, x + Math.sin(far * 4 + i * 1.7) * 0.1 * far, y + Math.sin(x * 1.6 + i * 2.1) * 0.09 * far);
  }
  return geometry;
};
const createCloths = () => {
  const group = new THREE.Group();
  const cloths = FELT_COLORS.map(({id, floor}, i) => {
    const material = new THREE.MeshBasicMaterial({map: paintCloth(floor), transparent: true, depthWrite: false});
    return {id, mesh: put(group, createClothShape(i), material, [0, 0, 0]), picked: 1};
  });
  const metal = new THREE.MeshStandardMaterial({color: '#cfd3d6', roughness: 0.25, metalness: 0.3, transparent: true});
  put(group, new THREE.TorusGeometry(0.62, 0.07, 10, 48), metal, [0, -0.62, 0.1], 40);
  return {group, cloths, progress: 0, order: orderFrom(state.feltColor), nextOrder: null,
    rest: new THREE.Vector3(), restTurn: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.06)),
    held: new THREE.Vector3(), heldTurn: new THREE.Quaternion(), heldScale: 1};
};
/* 맨 아래부터 쌓인 차례. 고리에 꿴 것이라 순서는 돌기만 하고, id가 맨 위에 옴 */
const orderFrom = id => {
  const count = FELT_COLORS.length, top = FELT_COLORS.findIndex(color => color.id === id);
  return FELT_COLORS.map((_, i) => (top + 1 + i) % count);
};
const angleAt = (angles, i) => angles[Math.round(i * (angles.length - 1) / Math.max(1, FELT_COLORS.length - 1))];

const placeCloths = () => {
  const {group, cloths, progress, order, nextOrder, rest, restTurn, held, heldTurn, heldScale} = parts.cloths;
  const t = easeInOut(progress), isTurned = nextOrder && progress < 0.5, stack = isTurned ? nextOrder : order;
  group.position.copy(rest).lerp(held, t);
  group.quaternion.copy(restTurn).slerp(heldTurn, t);
  group.scale.setScalar(lerp(1, heldScale, t));
  const top = nextOrder ? order.indexOf(nextOrder[nextOrder.length - 1]) : cloths.length; // 고른 천이 있던 자리
  cloths.forEach((cloth, i) => {
    const from = order.indexOf(i), to = (nextOrder || order).indexOf(i), {mesh, picked} = cloth;
    const swing = from > top ? SWING * Math.sin(Math.PI * progress) : 0;
    const angle = degrees(lerp(angleAt(STACK, to), angleAt(FAN, from), t) - swing), push = 0.16 * Math.sin(Math.PI * picked);
    mesh.rotation.z = angle;
    mesh.position.set(-Math.sin(angle) * push, Math.cos(angle) * push, 0.02 + stack.indexOf(i) * 0.012);
    mesh.renderOrder = 20 + stack.indexOf(i);
  });
};

/* ---------- 자리 ---------- */
export const fitSamples = () => {
  if (!parts.ready) return;
  const {width, height} = measureTable(), x = width / 2 + BOX.rim / 2, y = height / 2;
  const room = clamp((width / height - 0.6) / 1.2, 0, 1); // 넓은 화면에서는 더 떼어 놓음
  parts.case.group.position.set(-x - lerp(1.6, 3, room) - CASE.width / 2, y - lerp(2.5, 3.7, room), DESK);
  parts.case.group.updateMatrixWorld(true);
  const {rest, held, heldTurn} = parts.cloths;
  rest.set(x + lerp(0.75, 2.2, room) + CLOTH.width / 2, -y + 1.97, DESK);
  measurePulledBack(() => {
    const {clientWidth, clientHeight} = canvas, unit = pixelsToUnits(HELD.distance);
    /* 주사위가 모두 화면에 들어올 만큼만 옮김 */
    const far = parts.case.dice.map(({mesh}) => mesh.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(-CASE.die * 0.62, 0, 0)));
    const left = Math.min(...far.map(point => toScreen(point, clientWidth, clientHeight).x));
    parts.pan = Math.max(0, 8 - left) * pixelsToUnits(camera.position.distanceTo(parts.case.group.position));
    const ring = toScreen(rest, clientWidth, clientHeight);
    const right = Math.min(clientWidth - HELD.right, ring.x) - clientWidth / 2, down = Math.min(clientHeight - HELD.bottom, ring.y) - clientHeight / 2;
    held.set(right * unit, -down * unit, -HELD.distance).applyMatrix4(camera.matrixWorld);
    heldTurn.copy(camera.quaternion);
    parts.cloths.heldScale = HELD.pixels * unit;
  });
  placeCloths();
};
export const buildSamples = () => {
  if (parts.ready) return;
  Object.assign(parts, {ready: true, group: new THREE.Group(), case: createCase(), cloths: createCloths(), pan: 0});
  parts.group.add(parts.case.group, parts.cloths.group);
  parts.group.visible = false;
  scene.add(parts.group);
  fitSamples();
};

/* ---------- 열고 닫고 고르기 ---------- */
export const openedSample = () => opened;
export const openSample = name => {
  if (name === opened) return;
  if (opened) closeSample();
  opened = name;
  if (name === 'cloths') {
    const {cloths} = parts;
    if (cloths.nextOrder && cloths.progress < 0.5) cloths.order = cloths.nextOrder;
    cloths.nextOrder = null;
    sounds.clothSpread();
  } else sounds.caseOpened();
};
export const closeSample = () => {
  if (opened === 'cloths') {
    const {cloths} = parts, next = orderFrom(state.feltColor);
    if (next.some((index, i) => index !== cloths.order[i])) cloths.nextOrder = next;
    sounds.clothSpread();
  }
  opened = null;
};
/* 화면의 (x, y)에 있는 것. {name: 'case' | 'cloths', id: 열려 있을 때 그 자리의 색} */
export const sampleAt = (x, y, raycaster) => {
  if (!parts.ready || !parts.group.visible) return null;
  const {clientWidth, clientHeight} = canvas;
  const hits = raycaster.intersectObjects(parts.cloths.cloths.map(({mesh}) => mesh));
  if (hits.length) {
    const top = hits.reduce((a, b) => b.object.renderOrder > a.object.renderOrder ? b : a).object;
    return {name: 'cloths', id: opened === 'cloths' ? parts.cloths.cloths.find(({mesh}) => mesh === top).id : null};
  }
  if (!raycaster.intersectObject(parts.case.group, true).length) return null;
  if (opened !== 'case') return {name: 'case', id: null};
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
  } else {
    chooseFeltColor(id);
    sounds.clothPicked();
  }
  parts[name][name === 'case' ? 'dice' : 'cloths'].find(sample => sample.id === id).picked = 0;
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
  approach(box, opened === 'case' ? 1 : 0, LID_TIME);
  if (wasOpen && !box.progress) sounds.lidClosed();
  approach(cloths, opened === 'cloths' ? 1 : 0, SPREAD_TIME);
  if (!cloths.progress && cloths.nextOrder) {
    cloths.order = cloths.nextOrder;
    cloths.nextOrder = null;
  }
  for (const sample of [...box.dice, ...cloths.cloths]) {
    if (sample.picked === 1) continue;
    sample.picked = Math.min(1, sample.picked + elapsed / PICK_TIME);
    moving = true;
  }
  const t = easeInOut(box.progress);
  box.lid.rotation.y = -LID_ANGLE * t;
  view.pan = pan * t;
  for (const {mesh, z, picked} of box.dice) mesh.position.z = z + 0.55 * Math.sin(Math.PI * picked);
  placeCloths();
  return moving;
};
