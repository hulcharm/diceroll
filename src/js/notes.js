/* 탁자 위의 기록 노트와 규칙 노트. 낱장과 뒤판, 구멍을 지나는 철사를 따로 만들어 쌓음.
   좌표의 원점은 맨 위 장의 왼쪽 위. 종이의 1px은 화면에 펼쳤을 때의 1px */
import {random} from './geometry.js';
import {notePageWidth, paintLogNote} from './log-book.js';
import {BOARDS, HOLE_Y, prepareCoil, punch, ringXs, rimHoles} from './paper.js';
import {paintRuleNote} from './rule-book.js';
import {DESK_SURFACE, LOG_SURFACE, RULES_SURFACE, SUN, Shadow, receiveOn} from './shadow.js';
import {BOX, camera, canvas, measurePulledBack, measureTable, pixelsToUnits, roominess, scene, view} from './table.js';
import {createWire} from './wire.js';
import {clamp, createCanvas, gradient, lerp, prefersReducedMotion, smoothstep} from './util.js';

const WIDTH = 6.2, DESK = BOX.bottom;
const SHEET = 0.021, SHEETS = 15, TURNED = 4; // 종이 한 장의 두께, 남은 장과 뒤로 넘긴 장의 수
const BOARD = {thickness: 0.1, overhang: 0.07};
const BOARD_COLORS = {[LOG_SURFACE]: BOARDS.log, [RULES_SURFACE]: BOARDS.rules};
const WIRE = {radius: 0.36, thickness: 0.027, apart: 0.052}; // 구멍마다 철사 두 가닥이 나란히 지나감
const LIGHT = SUN.clone().normalize();

const STACK = TURNED * SHEET + BOARD.thickness + SHEETS * SHEET;
const BELOW = WIRE.radius + WIRE.thickness - STACK / 2; // 철사가 노트보다 아래로 나온 길이. 이만큼 위쪽이 들림

/* 면이 빛을 향한 정도에 따라 색을 칠해 둠 */
const shaded = (geometry, topColor, sideColor) => {
  const {position, normal} = geometry.attributes, top = new THREE.Color(topColor), side = new THREE.Color(sideColor);
  const colors = [], facing = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    facing.fromBufferAttribute(normal, i);
    const light = 0.6 + 0.4 * Math.max(0, facing.dot(LIGHT)) / LIGHT.z, color = Math.abs(facing.z) > 0.7 ? top : side;
    colors.push(color.r * light, color.g * light, color.b * light);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
};
const painted = new THREE.MeshBasicMaterial({vertexColors: true});
/* 왼쪽 위가 원점인, 모서리가 둥근 얇은 판. 위쪽 모서리는 덜 둥긂 */
const leaf = (width, height, thickness, corner = 0.11, topCorner = 0.06) => {
  const shape = new THREE.Shape();
  shape.moveTo(topCorner, 0);
  shape.lineTo(width - topCorner, 0);
  shape.quadraticCurveTo(width, 0, width, -topCorner);
  shape.lineTo(width, -height + corner);
  shape.quadraticCurveTo(width, -height, width - corner, -height);
  shape.lineTo(corner, -height);
  shape.quadraticCurveTo(0, -height, 0, -height + corner);
  shape.lineTo(0, -topCorner);
  shape.quadraticCurveTo(0, 0, topCorner, 0);
  return new THREE.ExtrudeGeometry(shape, {depth: thickness, bevelEnabled: false, curveSegments: 4});
};

/* ---------- 맨 위 장 ---------- */
/* 그려 둔 장에 구멍의 테두리를 더하고, 구멍을 뚫음. */
const preparePage = (page, width) => {
  const scale = page.width / width, height = page.height / scale, xs = ringXs(width), [image, c] = createCanvas(width, height, scale);
  c.drawImage(page, 0, 0, width, height);
  c.globalCompositeOperation = 'source-atop';
  rimHoles(c, xs);
  c.globalCompositeOperation = 'destination-out';
  punch(c, xs);
  c.fill();
  return image;
};
/* 바로 밑의 장. 구멍 속은 어둡고, 들린 장의 그늘이 짐 */
const paintSecond = (width, height, xs) => {
  const [image, c] = createCanvas(width, height, 2);
  c.fillStyle = '#f4efe1';
  c.fillRect(0, 0, width, height);
  c.fillStyle = gradient(c, [0, height, 0, height * 0.8], [[0, 'rgba(50,34,14,.42)'], [0.25, 'rgba(50,34,14,.2)'], [1, 'rgba(50,34,14,0)']]);
  c.fillRect(0, 0, width, height);
  c.fillStyle = '#cfc6b1';
  punch(c, xs);
  c.fill();
  c.fillStyle = '#2b2219';
  punch(c, xs, 1.1, 0.9);
  c.fill();
  return image;
};
const flat = (width, height, columns, rows) => new THREE.PlaneGeometry(width, height, columns, rows).translate(width / 2, -height / 2, 0);
/* 맨 위 장은 아래쪽이 살짝 들려 있음 */
const curlPage = geometry => {
  const {position} = geometry.attributes, {width, height} = geometry.parameters, colors = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) / width, down = -position.getY(i) / height, lift = clamp((down - 0.62) / 0.38, 0, 1);
    const height3 = 0.2 * lift ** 2.4 * (0.3 + 0.7 * (1 - x) ** 1.5) + 0.012 * Math.sin(down * 7 + x * 2) * down;
    position.setZ(i, height3);
    const light = 0.965 + 0.035 * lift + 0.012 * Math.sin(down * 7 + x * 2 + 1.2);
    colors.push(light, light, light);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
};

/* 색을 칠한 판들을 놓인 자리 그대로 합침 */
const merged = meshes => {
  const geometry = new THREE.BufferGeometry();
  const placed = meshes.map(mesh => {
    mesh.updateMatrix();
    const flat = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    return flat.applyMatrix4(mesh.matrix);
  });
  for (const name of ['position', 'color']) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(placed.flatMap(({attributes}) => Array.from(attributes[name].array)), 3));
  }
  return geometry;
};

/* ---------- 노트 한 권 ---------- */
const map = image => {
  const made = new THREE.CanvasTexture(image);
  made.anisotropy = 8;
  return made;
};
const createNote = (page, pageWidth, surface) => {
  const group = new THREE.Group(), unit = WIDTH / pageWidth, pageHeight = pageWidth * page.height / page.width, height = pageHeight * unit;
  const xs = ringXs(pageWidth), add = (geometry, material, x, y, z, turn = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.z = turn;
    group.add(mesh);
    return mesh;
  };
  const jitter = amount => (random() - 0.5) * amount;
  const slabs = []; // 그림자를 드리우는 판
  let z = 0;
  for (let i = 0; i < TURNED; i++, z += SHEET) { // 뒤로 넘긴 장
    slabs[0] = add(shaded(leaf(WIDTH, height, SHEET * 0.86), '#efe8d8', i % 2 ? '#e9e1cd' : '#c3b99f'), painted, jitter(0.05), jitter(0.05) - 0.03, z, jitter(0.012));
  }
  const {thickness, overhang} = BOARD;
  slabs[1] = add(shaded(leaf(WIDTH + 2 * overhang, height + overhang, thickness, 0.17, 0.08), ...BOARD_COLORS[surface]), painted, -overhang, 0, z);
  z += thickness;
  for (let i = 0; i < SHEETS; i++, z += SHEET) {
    slabs[2] = add(shaded(leaf(WIDTH, height, SHEET * 0.86), '#f4efe1', i % 2 ? '#f0e9d8' : '#c9bfa6'), painted, jitter(0.028), jitter(0.022), z, jitter(0.0035));
  }
  /* 판을 한 덩어리로 합쳐 그림. 따로 있는 판은 그림자를 드리우고 눌리는 데만 씀 */
  const parts = group.children.slice();
  group.add(new THREE.Mesh(merged(parts), painted));
  for (const part of parts) {
    if (slabs.includes(part)) part.visible = false;
    else group.remove(part);
  }
  add(flat(WIDTH, height, 1, 1), new THREE.MeshBasicMaterial({map: map(paintSecond(pageWidth, pageHeight, xs))}), 0.012, -0.012, z + 0.002);
  const top = add(curlPage(flat(WIDTH, height, 16, 30)), receiveOn(new THREE.MeshBasicMaterial({
    map: map(preparePage(page, pageWidth)), vertexColors: true, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide,
  }), surface), 0, 0, z + 0.012);
  top.renderOrder = 30;
  const wire = createWire({...WIRE, xs: xs.map(x => x * unit), holeY: -HOLE_Y * unit, pageZ: STACK, depth: STACK / 2});
  group.add(wire.group);
  return {group, wire, top, height, casters: [...slabs, wire.loops, wire.spine], targets: [top, slabs[1]]};
};

/* ---------- 자리 ----------
   폭이 좁으면 기록 노트의 위쪽이 규칙 노트에 얹혀 기울어지고, 넓으면 위아래로 따로 놓임 */
const YAW = 1.5 * Math.PI / 180; // 위쪽이 굴리는 상자에 가까워지게 기울여, 좁은 화면에서 더 많이 보이게 함
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const holder = new THREE.Group();
holder.visible = false;
scene.add(holder);
/* away: 탁자를 떠난 정도(0..1). target을 향해 움직임. delay: 움직이기 전에 기다리는 시간(ms) */
const createState = paint => ({paint, away: 0, target: 0, delay: 0, onAway: null, isStale: false, note: null});
const states = {log: createState(paintLogNote), rules: createState(paintRuleNote)};
const layout = {size: '', isWide: false, eye: null, tilt: 0, flat: 0, onRules: null};

const buildNote = (state, surface) => {
  const note = createNote(state.paint(), notePageWidth(), surface);
  note.onDesk = new Shadow(DESK_SURFACE, note.casters);
  note.onPage = new Shadow(surface, [note.wire.over], {}, 32);
  state.note = note;
  state.isStale = false;
  holder.add(note.group, note.onDesk, note.onPage);
};
const measureNote = () => [notePageWidth(), paintLogNote().height].join();
export const fitNotes = () => {
  if (!layout.size) return;
  const {log, rules} = states, size = measureNote();
  if (size !== layout.size || !log.note) {
    layout.size = size;
    holder.clear();
    buildNote(log, LOG_SURFACE);
    buildNote(rules, RULES_SURFACE);
    layout.onRules = new Shadow(RULES_SURFACE, log.note.casters, {}, 31);
    holder.add(layout.onRules);
  }
  const {width, height} = measureTable(), x = width / 2 + BOX.rim / 2, half = height / 2, room = roominess(), pageHeight = log.note.height;
  const isWide = room > 0.35, left = x + lerp(0.3, 3, room);
  log.at = isWide ? {x: left, y: half - 0.9} : {x: left, y: -half + 5.6};
  /* 좁은 화면에서는 규칙 노트의 기본 규칙과 그다음 규칙까지만 보임 */
  rules.at = isWide ? {x: left, y: half - 2.1 - pageHeight} : {x: left + 0.2, y: -half + 9.5};
  /* 노트의 위쪽 끝은 철사에 받쳐 들리고 아래쪽 끝은 바닥에 닿음. 얹힌 노트는 밑의 노트만큼 더 들림 */
  const flat = Math.asin(BELOW / pageHeight);
  Object.assign(layout, {isWide, flat, tilt: isWide ? flat : Math.asin((STACK + 2 * BELOW + 0.02) / (rules.at.y - log.at.y))});
  measurePulledBack(() => {
    layout.eye = new THREE.PerspectiveCamera().copy(camera, false);
    layout.eye.matrixWorld.copy(camera.matrixWorld);
  });
  for (const state of [log, rules]) {
    rest(state, state === log ? layout.tilt : flat);
    if (isWide) planLift(state);
    else planSlide(state);
  }
  placeNotes();
};
export const buildNotes = () => {
  prepareCoil(notePageWidth());
  layout.size = 'new';
  fitNotes();
};
const rest = ({note: {group, height}, at}, angle) => {
  group.position.set(at.x, at.y, DESK + height * Math.sin(angle));
  group.rotation.set(angle, 0, YAW, 'ZXY');
};

/* ---------- 가져오고 돌려놓기 ----------
   넓은 화면에서는 탁자에서 들려 보는 사람 쪽으로 다가오며 오른쪽으로 나감. 좁은 화면에서는 탁자 면을 따라 미끄러져 나감 */
const AWAY_TIME = 210, BACK_TIME = 260, BACK_DELAY = 190; // 펼친 노트가 오르내리는 속도와 비슷하게 맞춤. BACK_DELAY: 펼친 노트가 거의 내려가는 시간
const RISE_AT = 0.8; // 이만큼 떠나면 펼친 노트가 올라옴
const SLIDE = new THREE.Vector3(1, -0.24, 0).normalize();
const LARGEST = 0.9; // 다가왔을 때의 크기. 펼친 노트의 크기가 1

const measureScreen = position => {
  const {clientWidth, clientHeight} = canvas, {x, y} = position.clone().project(layout.eye);
  return {x: (x + 1) / 2 * clientWidth, y: (1 - y) / 2 * clientHeight};
};
/* 왼쪽 끝과 철사까지 모두 화면 밖으로 나가는 거리 */
const planSlide = state => {
  const {group, height} = state.note, edge = canvas.clientWidth + 12;
  group.updateMatrixWorld(true);
  const corners = [0.6, -height - 0.1].map(y => group.localToWorld(new THREE.Vector3(-BOARD.overhang, y, 0)));
  state.slide = 0;
  while (state.slide < 40 && corners.some(corner => measureScreen(corner.clone().addScaledVector(SLIDE, state.slide)).x < edge)) state.slide += 0.2;
};
/* 가운데가 지나는 화면의 자리와, 눈에서 떨어진 거리 */
const planLift = state => {
  const {eye} = layout, {group, height} = state.note, size = LARGEST * notePageWidth();
  group.updateMatrixWorld(true);
  const center = new THREE.Vector3(WIDTH / 2, -height / 2, STACK / 2), from = group.localToWorld(center.clone());
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(eye.quaternion), start = measureScreen(from);
  state.lift = {
    center, forward, turn: group.quaternion.clone(), start, end: {x: canvas.clientWidth + size * 0.62, y: lerp(start.y, canvas.clientHeight, 0.45)},
    far: from.sub(eye.position).dot(forward), near: WIDTH / size / pixelsToUnits(1),
  };
};
const liftNote = ({note: {group}, lift: {center, forward, turn, start, end, far, near}}, t) => {
  const {eye} = layout, x = lerp(start.x, end.x, t), y = lerp(start.y, end.y, t);
  const ray = new THREE.Vector3(x / canvas.clientWidth * 2 - 1, 1 - y / canvas.clientHeight * 2, 0.5).unproject(eye).sub(eye.position);
  const depth = 1 / lerp(1 / far, 1 / near, t); // 보이는 크기가 고르게 커짐
  group.quaternion.copy(turn).slerp(eye.quaternion, smoothstep(t));
  group.position.copy(eye.position).addScaledVector(ray, depth / ray.dot(forward)).sub(center.clone().applyQuaternion(group.quaternion));
};
const placeNotes = () => {
  const {log, rules} = states, {isWide, tilt, flat, onRules} = layout, desk = new THREE.Vector3(0, 0, DESK + 0.006);
  const planes = {};
  for (const [name, state] of Object.entries(states)) {
    const {note, away} = state, t = away ** 1.35;
    note.group.visible = note.onPage.visible = away < 1;
    rest(state, state === log ? tilt : flat); // 밑의 규칙 노트가 빠져도 기록 노트의 높이는 그대로 둠
    if (away && isWide) liftNote(state, t);
    else if (away) note.group.position.addScaledVector(SLIDE, state.slide * t);
    note.group.updateMatrixWorld(true);
    const normal = Z_AXIS.clone().applyQuaternion(note.group.quaternion), point = note.top.localToWorld(new THREE.Vector3(0, 0, 0.012));
    planes[name] = {point, normal};
    const strength = isWide ? 1 - smoothstep(t * 8) : 1;
    note.onDesk.visible = away < 1 && strength > 0;
    note.onDesk.material.opacity = 0.5 * strength;
    note.onDesk.lay(desk, Z_AXIS);
    note.onPage.lay(point, normal);
  }
  onRules.visible = !isWide && log.away < 1 && rules.away < 1;
  onRules.lay(planes.rules.point, planes.rules.normal);
};
const repaint = state => {
  state.isStale = false;
  const {top} = state.note, old = top.material.map;
  top.material.map = map(preparePage(state.paint(), notePageWidth()));
  old.dispose();
};
/* 적힌 것이 바뀜. 굴림이 끝난 순간을 피해 조금 뒤에 다시 그림 */
export const noteChanged = name => {
  const state = states[name];
  state.isStale = true;
  setTimeout(() => {
    if (state.isStale && state.note) repaint(state);
  }, 700);
};
/* name의 노트를 가져오고 나머지는 돌려놓음. 화면 밖으로 거의 나가면 onAway를 부름 */
export const takeNote = (name, onAway) => {
  const isInstant = view.progress < 0.3 || prefersReducedMotion();
  for (const [key, state] of Object.entries(states)) {
    const target = key === name ? 1 : 0;
    state.onAway = target ? onAway : null;
    if (state.target !== target) Object.assign(state, {target, delay: target || !state.away ? 0 : BACK_DELAY, isStale: state.isStale || !target});
    if (isInstant) Object.assign(state, {away: target, delay: 0});
  }
  if (states.log.note) placeNotes();
  reportAway();
};
const reportAway = () => {
  for (const state of Object.values(states)) {
    if (!state.onAway || state.away < RISE_AT) continue;
    const {onAway} = state;
    state.onAway = null;
    onAway();
  }
};
/* 아직 움직이는 것이 있으면 true */
export const moveNotes = elapsed => {
  holder.visible = view.progress > 0;
  if (!states.log.note) return false;
  let isMoving = false;
  for (const state of Object.values(states)) {
    if (state.isStale && !state.target && state.delay <= elapsed && holder.visible) repaint(state);
    if (state.away === state.target) continue;
    isMoving = true;
    if (state.delay > 0) state.delay -= elapsed;
    else state.away = clamp(state.away + (state.target ? elapsed / AWAY_TIME : -elapsed / BACK_TIME), 0, 1);
    if (!view.progress) state.away = state.target;
  }
  if (isMoving) placeNotes();
  reportAway();
  return isMoving;
};
/* 눈길이 닿는 노트의 이름 */
export const noteAt = raycaster => {
  if (!holder.visible || !states.log.note) return null;
  const named = Object.entries(states).filter(([, {away}]) => !away).flatMap(([name, {note}]) => note.targets.map(mesh => [mesh, name]));
  const hit = raycaster.intersectObjects(named.map(([mesh]) => mesh))[0]?.object;
  return named.find(([mesh]) => mesh === hit)?.[1] || null;
};
