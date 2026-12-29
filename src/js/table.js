/* 책상 위의 굴리는 상자와 카메라. 메뉴를 열면 카메라가 물러나 비스듬히 보고, 상자의 벽과 보관함이 나타남 */
import {clothMapOf, fitClothMap, tintOf} from './cloth.js';
import {vec} from './geometry.js';
import {deskShadow} from './shadow.js';
import {sunlight, sway} from './tilt.js';
import {$, clamp, easeInOut, lerp} from './util.js';

const PIXELS_PER_MM = 6.02; // 아이폰의 460ppi, 3배 화면
const PIXELS_PER_UNIT = 8 * PIXELS_PER_MM; // 길이 1(실물 25 mm)을 화면에서 8 mm로 보임
const FIELD_OF_VIEW = 30, HALF_VIEW = Math.tan(FIELD_OF_VIEW / 2 * Math.PI / 180);
const TILT = 17 * Math.PI / 180, TURN = 11 * Math.PI / 180; // 물러났을 때 기울고 도는 각도
const RACK_DISTANCE = 14, RACK_WIDTH = 4.02;
const MENU_HEIGHT = 91; // 보관함 가운데에서 화면 아래까지(px)
export const BOX = {rim: 0.95, corner: 0.55, bottom: -0.35, top: 1.7};

export const canvas = $('tray');
export const renderer = new THREE.WebGLRenderer({canvas, antialias: true});
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // 주사위가 움직일 때만 다시 계산

export const scene = new THREE.Scene();
scene.background = new THREE.Color('#77553d');
export const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 300);
export const rack = new THREE.Group(); // 보관함들. 카메라 앞에 떠 있음
rack.visible = false;
export const desk = new THREE.Group(); // 탁자와 바닥. desk.js가 채움
desk.visible = false;
camera.add(rack);

export const matte = (color, roughness) => new THREE.MeshStandardMaterial({color, roughness});
const plane = () => new THREE.PlaneGeometry(1, 1);
const sun = new THREE.DirectionalLight('#fff', 0.75);
const felt = new THREE.Mesh(plane(), new THREE.MeshBasicMaterial());
const shadows = new THREE.Mesh(plane(), new THREE.ShadowMaterial({opacity: 0.38}));
const walls = new THREE.Mesh(undefined, [matte('#fff', 0.75), matte('#fff', 0.95)]);
const boxShadow = new THREE.Mesh(undefined, deskShadow);
sun.position.copy(sunlight);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -0.001;
shadows.receiveShadow = true;
shadows.position.z = 0.004;
boxShadow.position.set(0.28, -0.34, -0.36);
scene.add(camera, desk, new THREE.AmbientLight('#fff', 0.55), sun, sun.target, felt, shadows, walls, boxShadow);

/* 햇빛이 기울기를 따라 움직였을 때 */
export const followSunlight = () => {
  sun.position.copy(sunlight);
  renderer.shadowMap.needsUpdate = true;
};

export const setCloth = cloth => {
  const {side, rim} = cloth, isFirst = !felt.material.map;
  felt.material.map = clothMapOf(cloth);
  felt.material.color.copy(tintOf(cloth));
  if (isFirst) felt.material.needsUpdate = true;
  fitClothMap(felt.material.map, felt.scale.x, felt.scale.y);
  walls.material[0].color.set(side);
  walls.material[1].color.set(rim);
};

/* ---------- 모서리를 둥글린 판 ---------- */
export const traceRoundRect = (path, width, height, radius) => {
  const x = width / 2, y = height / 2;
  path.moveTo(-x + radius, -y);
  path.lineTo(x - radius, -y);
  path.quadraticCurveTo(x, -y, x, -y + radius);
  path.lineTo(x, y - radius);
  path.quadraticCurveTo(x, y, x - radius, y);
  path.lineTo(-x + radius, y);
  path.quadraticCurveTo(-x, y, -x, y - radius);
  path.lineTo(-x, -y + radius);
  path.quadraticCurveTo(-x, -y, -x + radius, -y);
  return path;
};
/* hole이 있으면 가운데가 뚫린 테두리 */
export const createSlab = ({width, height, corner, depth, bevel, hole}) => {
  const outline = traceRoundRect(new THREE.Shape(), width - 2 * bevel, height - 2 * bevel, corner);
  if (hole) outline.holes.push(traceRoundRect(new THREE.Path(), hole.width + 2 * bevel, hole.height + 2 * bevel, hole.corner));
  return new THREE.ExtrudeGeometry(outline, {
    depth: depth - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 7,
  }).translate(0, 0, bevel);
};
const replaceGeometry = (mesh, geometry) => {
  mesh.geometry.dispose();
  mesh.geometry = geometry;
};

/* ---------- 카메라 ---------- */
/* progress: 물러난 정도(0..1). open을 향해 움직임. pan: 화면을 왼쪽으로 옮긴 거리 */
export const view = {open: false, progress: 0, pan: 0};
export const turnOf = () => TURN * easeInOut(view.progress);
const tableSize = {width: 1, height: 1};
let closeDistance = 1, rackY = 0, shownProgress = -1, shownPan = 0, shownSway = {x: 0, y: 0};
const pulledBack = {distance: 1, x: 0, y: 0};

/* {x, y}는 상자의 가운데를 축으로 시야가 더 도는 각도 */
const placeCamera = (t, {x: swayX, y: swayY} = {x: 0, y: 0}) => {
  const tilt = TILT * t, turn = TURN * t, distance = lerp(closeDistance, pulledBack.distance, t);
  const x = pulledBack.x * t, y = pulledBack.y * t, aside = Math.sin(tilt) * distance;
  camera.position.set(x + Math.sin(turn) * aside, y - Math.cos(turn) * aside, Math.cos(tilt) * distance);
  camera.up.set(-Math.sin(turn), Math.cos(turn), 0);
  camera.lookAt(x, y, 0);
  if (swayX || swayY) {
    camera.translateX(Math.tan(swayX) * distance);
    camera.translateY(Math.tan(swayY) * distance);
    camera.lookAt(x, y, 0);
  }
  camera.translateX(-view.pan);
  camera.updateWorldMatrix(false, false);
};
export const updateView = () => {
  if (view.progress === shownProgress && view.pan === shownPan && sway.x === shownSway.x && sway.y === shownSway.y) return;
  shownProgress = view.progress;
  shownPan = view.pan;
  shownSway = {...sway};
  const t = easeInOut(view.progress), {width, height} = tableSize;
  const pulled = view.progress > 0, spread = pulled ? 1 : 2; // 가까이에서는 상자가 화면을 가득 채움
  placeCamera(t, {x: sway.x * t, y: sway.y * t});
  walls.visible = boxShadow.visible = desk.visible = rack.visible = pulled;
  walls.scale.z = clamp(t / 0.35, 0.01, 1);
  felt.scale.set((width + 0.4) * spread, (height + 0.4) * spread, 1);
  if (felt.material.map) fitClothMap(felt.material.map, felt.scale.x, felt.scale.y);
  shadows.scale.set(width * spread, height * spread, 1);
  rack.position.y = rackY;
  camera.updateMatrixWorld(true);
};

export const drawScene = () => {
  renderer.state.buffers.stencil.setMask(255); // 그림자가 좁혀 둔 채로는 스텐실이 다 지워지지 않음
  renderer.render(scene, camera);
};
/* 메뉴를 열어야 보이는 것까지 한 번 그려, 그림과 셰이더를 미리 그래픽 장치에 올려 둠.
   바로 뒤에 원래 화면을 다시 그리므로 보이지 않음 */
export const warmUp = () => {
  const {progress} = view, changed = [];
  view.progress = 1;
  updateView();
  scene.traverse(object => {
    changed.push([object, object.visible, object.frustumCulled]);
    Object.assign(object, {visible: true, frustumCulled: false});
  });
  drawScene();
  for (const [object, visible, frustumCulled] of changed) Object.assign(object, {visible, frustumCulled});
  view.progress = progress;
  updateView();
  drawScene();
};

/* ---------- 화면 크기에 맞추기 ---------- */
export const pixelsToUnits = distance => 2 * distance * HALF_VIEW / canvas.clientHeight; // 카메라에서 distance만큼 떨어진 곳에서 1px의 길이
export const measureTable = () => {
  tableSize.width = canvas.clientWidth / PIXELS_PER_UNIT;
  tableSize.height = canvas.clientHeight / PIXELS_PER_UNIT;
  return tableSize;
};
export const fitTable = () => {
  const width = canvas.clientWidth, height = canvas.clientHeight, table = measureTable();
  renderer.setPixelRatio(Math.min(2.5, devicePixelRatio || 1));
  renderer.setSize(width, height, false);
  closeDistance = table.height / 2 / HALF_VIEW + 1.5;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  const reach = Math.max(table.width, table.height) / 2 + 3;
  Object.assign(sun.shadow.camera, {left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 60});
  sun.shadow.camera.updateProjectionMatrix();

  const outer = {width: table.width + BOX.rim, height: table.height + BOX.rim};
  replaceGeometry(walls, createSlab({
    ...outer, corner: BOX.corner, depth: BOX.top - BOX.bottom, bevel: 0.1, hole: {...table, corner: 0.12},
  }).translate(0, 0, BOX.bottom));
  replaceGeometry(boxShadow, new THREE.ShapeGeometry(traceRoundRect(new THREE.Shape(), outer.width, outer.height, 0.6)));

  const pixelsPerUnit = height / (2 * RACK_DISTANCE * HALF_VIEW), rackPixels = Math.min(width, 430) - 16;
  rack.scale.setScalar(rackPixels / pixelsPerUnit / RACK_WIDTH);
  rack.position.z = -RACK_DISTANCE;
  rackY = -(height / 2 - MENU_HEIGHT) / pixelsPerUnit;
  rack.userData.drop = (MENU_HEIGHT + 0.3 * rackPixels) / pixelsPerUnit / rack.scale.y; // 화면 아래로 완전히 나가는 거리
  fitPulledBack(width, height, {left: 5, right: width - 5, top: 12, bottom: height - MENU_HEIGHT - 0.2 * rackPixels - 5});
  shownProgress = -1;
};
/* 다 물러나고 옆으로는 옮기지 않은 카메라로 볼 때의 값을 잼 */
export const measurePulledBack = measure => {
  const {pan} = view;
  view.pan = 0;
  placeCamera(1);
  const measured = measure();
  view.pan = pan;
  shownProgress = -1;
  return measured;
};
/* 화면이 넓은 정도(0..1). 넓으면 물건을 더 떼어 놓음 */
export const roominess = () => clamp((tableSize.width / tableSize.height - 0.6) / 1.2, 0, 1);
/* 물러났을 때 상자의 바닥과 벽의 안쪽이 보관함 위의 자리(area, px)에 꼭 맞게 보이는 거리와 중심을 찾음.
   벽의 바깥쪽은 화면 밖으로 나가거나 보관함에 가려도 됨. 왼쪽 위 모서리의 왼쪽과 오른쪽 아래 모서리의 오른쪽에는 같은 폭이 남음 */
const fitPulledBack = (width, height, area) => {
  const x = tableSize.width / 2, y = tableSize.height / 2, rim = BOX.rim / 2;
  const corners = [-x, x].flatMap(x => [-y, y].flatMap(y => [0, BOX.top].map(z => vec(x, y, z))));
  Object.assign(pulledBack, {distance: closeDistance * 1.5, x: 0, y: 0});
  for (let i = 0; i < 24; i++) {
    placeCamera(1);
    const seen = corners.map(corner => toScreen(corner, width, height)), xs = seen.map(p => p.x), ys = seen.map(p => p.y);
    const top = Math.min(...ys), bottom = Math.max(...ys), middle = (area.left + area.right) / 2;
    const unitsPerPixel = 2 * pulledBack.distance * HALF_VIEW / height;
    const upperLeft = toScreen(vec(-x - rim, y + rim, BOX.top), width, height).x, lowerRight = toScreen(vec(x + rim, -y - rim, BOX.top), width, height).x;
    const aside = (upperLeft + lowerRight - width) / 2, dx = aside * unitsPerPixel, dy = (bottom - area.bottom) * unitsPerPixel;
    pulledBack.x += Math.cos(TURN) * dx + Math.sin(TURN) * dy;
    pulledBack.y += Math.sin(TURN) * dx - Math.cos(TURN) * dy;
    const reach = Math.max(middle - Math.min(...xs) + aside, Math.max(...xs) - aside - middle);
    pulledBack.distance *= Math.max(2 * reach / (area.right - area.left), (bottom - top) / Math.max(60, area.bottom - area.top));
  }
};
export const toScreen = (position, width, height) => {
  const {x, y} = position.clone().project(camera);
  return {x: (x + 1) / 2 * width, y: (1 - y) / 2 * height};
};
export const screenSpeed = pixelsPerMs => pixelsPerMs / PIXELS_PER_MM; // m/s
