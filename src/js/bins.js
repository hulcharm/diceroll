/* 주사위 보관함 여섯 개. 뚜껑 위의 주사위가 종류를 알려 줌 */
import {placeShadows} from './desk.js';
import {KINDS, sidesOf} from './dice-kinds.js';
import {createDieMesh, numberFont} from './dice-mesh.js';
import {random, rotationShowing, shapeOf, vec} from './geometry.js';
import {sounds} from './sound.js';
import {camera, createSlab, matte, rack, renderer, scene, view} from './table.js';
import {clamp, createCanvas, easeInOut, freeCanvas, gradient, prefersReducedMotion} from './util.js';

const WIDTH = 0.6, DEPTH = 0.5, HEIGHT = 0.46;
const LID_TIME = 170, LID_ANGLE = 1.05;
const TEXTURE = 360;

const plastic = {side: matte('#d0d4d8', 0.35), inner: matte('#8d9296', 0.6), lid: matte('#dadee1', 0.3)};
const bins = {}; // 종류마다 {group, lid, opened: 0..1, users: 드나드는 주사위 수, clicks: 닫힐 때 소리를 낼지}
let parts = null, diceColor = null;

/* 뿌옇게 비치는 주사위들의 자리 */
const scatterDice = () => Array.from({length: 48}, () => ({x: (random() - 0.5) * 22, y: (random() - 0.5) * 18, hasInk: random() < 0.4}));
const rgbOf = color => new THREE.Color(color).toArray().map(value => Math.round(value * 255)).join();
/* 속이 뿌옇게 비치는 플라스틱. fill은 주사위가 차 있는 높이(0..1) */
const paintHaze = (width, height, fill, spots) => {
  const h = Math.round(TEXTURE * height / width), [canvas, c] = createCanvas(TEXTURE, h, 1);
  const blob = (x, y, radius, color, alpha) => {
    const fade = c.createRadialGradient(x, y, 0, x, y, radius);
    for (const [at, opacity] of [[0, alpha], [0.55, alpha * 0.75], [1, 0]]) fade.addColorStop(at, `rgba(${color},${opacity})`);
    c.fillStyle = fade;
    c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  };
  c.fillStyle = '#d3d7da';
  c.fillRect(0, 0, TEXTURE, h);
  if (fill) {
    c.fillStyle = gradient(c, [0, h * (1 - fill) - 20, 0, h], [[0, 'rgba(150,152,155,0)'], [0.25, 'rgba(150,153,158,.38)'], [1, 'rgba(142,145,150,.46)']]);
    c.fillRect(0, 0, TEXTURE, h);
    for (let row = 0; row * 52 < h * fill + 20; row++) for (let i = -1; i < 7; i++) {
      const spot = spots[(row * 8 + i + 1) % spots.length], x = i * 62 + (row % 2) * 31 + spot.x, y = h - 14 - row * 50 + spot.y;
      blob(x, y, 40, rgbOf(diceColor.body), 0.62);
      if (spot.hasInk) blob(x, y, 22, rgbOf(diceColor.ink), 0.08);
    }
  } else for (let i = 0; i < 16; i++) blob(random() * TEXTURE, random() * h, 48, '248,242,230', 0.2);
  c.fillStyle = gradient(c, [0, 0, 250, h], [[0, 'rgba(255,255,255,.4)'], [0.45, 'rgba(255,255,255,.05)'], [1, 'rgba(255,255,255,0)']]);
  c.fillRect(0, 0, TEXTURE, h);
  return [canvas, c];
};
const paintLabel = (c, text, canvasHeight) => {
  const width = TEXTURE * 0.66, height = canvasHeight * 0.46, left = (TEXTURE - width) / 2, top = canvasHeight * 0.35;
  const right = left + width, bottom = top + height, corner = 14;
  c.save();
  Object.assign(c, {shadowColor: 'rgba(0,0,0,.28)', shadowBlur: 7, shadowOffsetY: 2, fillStyle: '#fdfaf3'});
  c.beginPath();
  c.moveTo(left + corner, top);
  c.arcTo(right, top, right, bottom, corner);
  c.arcTo(right, bottom, left, bottom, corner);
  c.arcTo(left, bottom, left, top, corner);
  c.arcTo(left, top, right, top, corner);
  c.fill();
  c.restore();
  Object.assign(c, {fillStyle: '#5e1420', font: numberFont(108), textAlign: 'center', textBaseline: 'middle'});
  c.fillText(text, TEXTURE / 2, top + height / 2 + 7);
};
const textured = canvas => {
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  return new THREE.MeshBasicMaterial({map});
};
const layFlat = geometry => geometry.rotateX(-Math.PI / 2);
const createParts = () => ({ // 여섯 개가 같은 모양을 나눠 씀
  body: layFlat(createSlab({
    width: WIDTH, height: DEPTH, corner: 0.06, depth: HEIGHT, bevel: 0.012, hole: {width: WIDTH - 0.07, height: DEPTH - 0.07, corner: 0.04},
  })),
  floor: layFlat(createSlab({width: WIDTH - 0.05, height: DEPTH - 0.05, corner: 0.04, depth: 0.04, bevel: 0.008})),
  front: new THREE.PlaneGeometry(WIDTH - 0.05, HEIGHT - 0.05),
  lid: layFlat(createSlab({width: WIDTH + 0.05, height: DEPTH + 0.05, corner: 0.075, depth: 0.085, bevel: 0.02})),
  lidTop: layFlat(new THREE.PlaneGeometry(WIDTH - 0.05, DEPTH - 0.05)),
  lidHaze: textured(paintHaze(WIDTH, DEPTH, 0)[0]),
});

const paintFront = (kind, spots) => {
  const [canvas, c] = paintHaze(WIDTH, HEIGHT, 0.72, spots);
  paintLabel(c, kind, canvas.height);
  return canvas;
};
/* 비치는 주사위의 색을 바꿈 */
export const paintBins = color => {
  diceColor = color;
  for (const [kind, {front, spots}] of Object.entries(bins)) {
    const {map} = front.material;
    freeCanvas(map.image);
    map.image = paintFront(kind, spots);
    map.needsUpdate = true;
  }
};

const createBin = kind => {
  parts ||= createParts();
  const group = new THREE.Group(), lid = new THREE.Group(), offset = KINDS.indexOf(kind) - 2.5;
  const add = (parent, mesh, x, y, z) => {
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  group.position.set(offset * 0.665, 0, -0.085 * offset * offset);
  group.rotation.set(0.62, offset * 0.075, 0, 'YXZ');
  add(group, new THREE.Mesh(parts.body, [plastic.side, plastic.inner]), 0, 0, 0);
  add(group, new THREE.Mesh(parts.floor, plastic.inner), 0, 0.01, 0);
  const spots = scatterDice();
  const front = add(group, new THREE.Mesh(parts.front, textured(paintFront(kind, spots))), 0, HEIGHT / 2, DEPTH / 2 + 0.002);

  add(group, lid, 0, HEIGHT, DEPTH / 2); // 경첩은 앞쪽. 굴리는 상자 쪽이 열려 속이 보이지 않음
  add(lid, new THREE.Mesh(parts.lid, plastic.lid), 0, 0, -DEPTH / 2);
  add(lid, new THREE.Mesh(parts.lidTop, parts.lidHaze), 0, 0.0865, -DEPTH / 2);
  const {faces, height, radius} = shapeOf(kind), scale = 0.198 / radius;
  const ornament = add(lid, createDieMesh(kind), 0, 0.088 + height * scale, -DEPTH / 2);
  ornament.scale.setScalar(scale);
  ornament.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0))
    .multiply(rotationShowing(kind, faces.find(face => face.value === sidesOf(kind))));

  group.traverse(object => { object.userData.kind = kind; });
  rack.add(group);
  return {group, lid, front, spots, opened: 0, users: 0, clicks: false};
};
export const binOf = kind => bins[kind] ||= createBin(kind);
export const buildBins = () => KINDS.forEach(binOf);
/* 메뉴를 처음 열 때 멈칫하지 않도록 틈틈이 미리 만듦 */
export const prepareBins = () => KINDS.forEach((kind, i) => setTimeout(() => {
  binOf(kind);
  if (i < KINDS.length - 1) return;
  const wasVisible = rack.visible;
  rack.visible = true;
  renderer.compile(scene, camera);
  rack.visible = wasVisible;
}, 300 + i * 90));

/* 보관함 입구에서 y만큼 위, z만큼 앞의 자리 */
export const pointInBin = (kind, y, z) => binOf(kind).group.localToWorld(vec(0, y, z));
export const BIN_TOP = HEIGHT;

/* 뚜껑을 움직임. 아직 움직이는 뚜껑이 있으면 true */
export const moveLids = elapsed => {
  let moving = false;
  for (const bin of Object.values(bins)) {
    const target = bin.users ? 1 : 0;
    if (bin.opened === target) continue;
    bin.opened = clamp(bin.opened + (target ? elapsed : -elapsed) / LID_TIME, 0, 1);
    bin.lid.rotation.x = LID_ANGLE * easeInOut(bin.opened);
    if (!bin.opened && bin.clicks) {
      bin.clicks = false;
      sounds.lidClosed();
    }
    moving = true;
  }
  return moving;
};

/* ---------- 떠오르기: 왼쪽부터 차례로 떠올라 살짝 출렁이다 멈추고, 들어갈 때도 왼쪽부터 내려감 ---------- */
const FLOAT_TIME = 2050, STAGGER = 60, LEAVE_STAGGER = 0.15, SWAY = 0.034; // STAGGER는 ms, LEAVE_STAGGER는 메뉴가 닫히는 시간에 대한 비율
let floatTime = 0, closedProgress = 0; // 떠오르기 시작한 뒤의 시간(ms), 메뉴를 닫기 시작했을 때의 view.progress
const heightAt = time => { // 0은 화면 아래, 1은 제자리
  const t = Math.max(0, time) / 1000;
  return 1 - Math.exp(-7.5 * t) * Math.cos(7 * t);
};
const swayAt = time => {
  const t = Math.max(0, time - 260) / 1000, left = clamp((FLOAT_TIME - time) / 500, 0, 1);
  return SWAY * Math.exp(-1.7 * t) * Math.sin(6.2 * t) * left;
};
export const leaveBins = () => { closedProgress = view.progress; };
/* i번째 보관함이 내려간 정도(0..1) */
const leavingAt = i => {
  const closed = closedProgress ? clamp(1 - view.progress / closedProgress, 0, 1) : 0;
  return clamp(closed * (1 + LEAVE_STAGGER * (KINDS.length - 1)) - i * LEAVE_STAGGER, 0, 1) ** 2;
};
/* 아직 움직이고 있으면 true */
export const floatBins = elapsed => {
  if (!view.progress) {
    floatTime = closedProgress = 0;
    return false;
  }
  floatTime = prefersReducedMotion() ? FLOAT_TIME : Math.min(FLOAT_TIME, floatTime + elapsed);
  const isStill = floatTime === FLOAT_TIME;
  KINDS.forEach((kind, i) => {
    const time = floatTime - i * STAGGER, below = (isStill ? 0 : 1 - heightAt(time)) + leavingAt(i);
    if (bins[kind]) bins[kind].group.position.y = (isStill ? 0 : swayAt(time)) - below * rack.userData.drop;
  });
  return !isStill;
};
/* 그림자는 출렁이지 않고 제자리에 짐 */
export const shadeBins = () => {
  if (!view.progress || Object.keys(bins).length < KINDS.length) return;
  const scale = rack.scale.x;
  placeShadows(KINDS.map((kind, i) => {
    const {x, z} = binOf(kind).group.position;
    return {center: rack.localToWorld(vec(x, HEIGHT * 0.4, z)), width: (WIDTH + 0.05) * scale, depth: (DEPTH + HEIGHT * 0.45) * scale,
      strength: clamp(heightAt(floatTime - i * STAGGER), 0, 1) * (1 - leavingAt(i)) ** 4};
  }));
};
export const areLidsMoving = () => Object.values(bins).some(bin => bin.opened !== (bin.users ? 1 : 0));
