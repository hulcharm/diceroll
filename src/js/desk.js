/* 탁자와 그 아래의 바닥, 떠 있는 보관함의 그림자. 탁자는 보는 사람 앞에서 끊김 */
import {random} from './geometry.js';
import {BOX, camera, canvas, desk, measurePulledBack, measureTable, toScreen, traceRoundRect, turnOf} from './table.js';
import {clamp, createCanvas} from './util.js';

const TOP = BOX.bottom - 0.014, FLOOR = TOP - 29; // 바닥은 탁자보다 72 cm 아래
const EDGE_HEIGHT = 70; // 휴대폰에서 화면 가운데를 지나는 탁자 끝의 높이. 화면 아래에서 잰 px로, 보관함과 버튼 사이
const NEAREST = 1.4, FARTHEST = 4.6; // 굴리는 상자에서 탁자 끝까지
const GRAIN = {width: 44, height: 21}, CARPET = 16; // 무늬 한 장이 덮는 크기
/* 다른 것보다 먼저, 이 차례대로 그림 */
const ORDER = {floor: -20, floorShadow: -19, front: -18, bevel: -17, top: -15, topShadow: -14};

/* 물건이 책상에 드리운 그림자 */
export const deskShadow = new THREE.MeshBasicMaterial({color: '#180b04', transparent: true, opacity: 0.5, depthWrite: false});

const repeated = (image, width, height) => {
  const map = new THREE.CanvasTexture(image);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return {map, width, height};
};
/* 가로로 흐르는 옅은 나뭇결. 양쪽 끝이 이어짐 */
const paintGrain = () => {
  const size = 1024, planks = 5, plank = size / planks, [image, c] = createCanvas(size, size, 1);
  c.fillStyle = '#7a573e';
  c.fillRect(0, 0, size, size);
  for (let p = 0; p < planks; p++) {
    c.fillStyle = ['rgba(255,220,180,.022)', 'rgba(0,0,0,.022)', 'rgba(255,210,170,.01)', 'rgba(0,0,0,.012)', 'rgba(255,220,180,.012)'][p];
    c.fillRect(0, p * plank, size, plank);
    for (let i = 0; i < 20; i++) {
      const y = (p + random()) * plank, sway = 2 + random() * 5, waves = 1 + Math.floor(random() * 2), phase = random() * 6;
      c.strokeStyle = random() < 0.6 ? `rgba(45,24,10,${0.025 + random() * 0.04})` : `rgba(255,214,170,${0.015 + random() * 0.025})`;
      c.lineWidth = 0.8 + random() * 2;
      c.beginPath();
      for (let x = 0; x <= size; x += 32) {
        c.lineTo(x, clamp(y + Math.sin(x / size * 2 * Math.PI * waves + phase) * sway, p * plank + 1, (p + 1) * plank - 1));
      }
      c.stroke();
    }
    c.fillStyle = 'rgba(30,14,5,.14)';
    c.fillRect(0, p * plank, size, 1.6);
  }
  return repeated(image, GRAIN.width, GRAIN.height);
};
const paintCarpet = () => {
  const size = 512, [image, c] = createCanvas(size, size, 1);
  c.fillStyle = '#56666a';
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = random() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.045)';
    c.fillRect(random() * size, random() * size, 2 + random() * 4, 2);
  }
  return repeated(image, CARPET, CARPET);
};
/* 가장자리가 흐린 네모. 길이 1의 네모 둘레에 margin만큼 번짐 */
const paintBlur = margin => {
  const size = 128, inner = size / (1 + 2 * margin), start = (size - inner) / 2, away = 1000, [image, c] = createCanvas(size, size, 1);
  Object.assign(c, {shadowColor: '#0c0603', shadowBlur: start * 1.15, shadowOffsetX: away});
  c.translate(size / 2 - away, size / 2);
  c.beginPath();
  traceRoundRect(c, inner, inner, inner * 0.2);
  c.fill();
  return new THREE.CanvasTexture(image);
};

const surface = (material, order) => {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  Object.assign(material, {depthWrite: false, side: THREE.DoubleSide});
  mesh.renderOrder = order;
  desk.add(mesh);
  return mesh;
};
/* x가 -half부터 half까지인 띠를 이어 붙임. rows는 [y, z, 색, 무늬의 세로 자리] */
const layStrips = (mesh, half, rows, pattern) => {
  const positions = [], colors = [], uvs = [], index = [];
  rows.forEach(([y, z, color], i) => {
    for (const x of [-half, half]) {
      positions.push(x, y, z);
      colors.push(...new THREE.Color(color).toArray());
      if (pattern) uvs.push(x / pattern.width, y / pattern.height);
    }
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  });
  mesh.geometry.dispose();
  mesh.geometry = new THREE.BufferGeometry();
  mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (pattern) mesh.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  mesh.geometry.setIndex(index);
};

/* 보관함의 그림자. 탁자에 지는 것은 탁자 끝에서 잘리고, 나머지는 바닥에 더 멀리 흐리게 짐 */
const ON_DESK = {offset: [10, 24], margin: 0.3, opacity: 0.52}, ON_FLOOR = {offset: [20, 40], margin: 0.55, opacity: 0.4}; // offset: 보관함에서 떨어진 거리(px)
const edgePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const createShadows = ({margin}, order, clippingPlanes) => {
  /* 비치는 재질로 하면 탁자보다 나중에 그려지므로, 섞는 방법만 직접 정함 */
  const material = new THREE.MeshBasicMaterial({map: paintBlur(margin), blending: THREE.CustomBlending, depthWrite: false, clippingPlanes});
  const geometry = new THREE.PlaneGeometry(1 + 2 * margin, 1 + 2 * margin);
  return Array.from({length: 6}, () => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = order;
    desk.add(mesh);
    return mesh;
  });
};

let parts = null;
const createParts = () => {
  const grain = paintGrain(), carpet = paintCarpet(), colored = map => new THREE.MeshBasicMaterial({map, vertexColors: true});
  return {
    grain, carpet,
    floor: surface(colored(carpet.map), ORDER.floor), front: surface(colored(null), ORDER.front),
    bevel: surface(colored(null), ORDER.bevel), top: surface(colored(grain.map), ORDER.top),
    onFloor: createShadows(ON_FLOOR, ORDER.floorShadow, null), onDesk: createShadows(ON_DESK, ORDER.topShadow, [edgePlane]),
  };
};
/* 화면의 (x, y)를 지나는 눈길이 높이 z에 닿는 자리 */
const lookedAt = (x, y, z) => {
  const ray = new THREE.Vector3(x / canvas.clientWidth * 2 - 1, 1 - y / canvas.clientHeight * 2, 0.5).unproject(camera).sub(camera.position);
  return ray.multiplyScalar((z - camera.position.z) / ray.z).add(camera.position);
};
export const fitDesk = () => {
  parts ||= createParts();
  const {width, height} = measureTable(), front = -(height + BOX.rim) / 2;
  const wanted = measurePulledBack(() => lookedAt(canvas.clientWidth / 2, canvas.clientHeight - EDGE_HEIGHT, TOP).y);
  const edge = front - clamp(front - wanted, NEAREST, FARTHEST), half = (width + height) * 1.4 + 20, far = half * 1.4;
  layStrips(parts.top, half, [[far, TOP, '#fff'], [edge, TOP, '#fff']], parts.grain);
  layStrips(parts.bevel, half, [[edge + 0.1, TOP, '#7d5a41'], [edge - 0.16, TOP - 0.06, '#b08a68'], [edge - 0.3, TOP - 0.24, '#6a4832']]);
  layStrips(parts.front, half, [[edge - 0.3, TOP - 0.24, '#5f402c'], [edge - 0.32, TOP - 1.7, '#432b1c']]);
  /* 탁자의 그늘 때문에 탁자 쪽이 어두움 */
  layStrips(parts.floor, half * 1.8, [[edge + 30, FLOOR, '#767371'], [edge + 6.5, FLOOR, '#767371'], [edge + 1.2, FLOOR, '#afadac'], [edge - 8.5, FLOOR, '#fff'], [edge - far, FLOOR, '#fff']], parts.carpet);
  edgePlane.constant = -edge + 0.1;
};
/* boxes는 보관함의 {center, width, depth}. strength는 그림자의 짙기(0..1) */
export const placeShadows = (boxes, strength) => {
  if (!parts || !desk.visible) return;
  const {clientWidth, clientHeight} = canvas;
  for (const [meshes, {offset, opacity}, z] of [[parts.onDesk, ON_DESK, TOP], [parts.onFloor, ON_FLOOR, FLOOR]]) {
    meshes[0].material.opacity = opacity * strength;
    boxes.forEach(({center, width, depth}, i) => {
      const at = toScreen(center, clientWidth, clientHeight), spot = lookedAt(at.x + offset[0], at.y + offset[1], z);
      const scale = camera.position.distanceTo(spot) / camera.position.distanceTo(center);
      meshes[i].position.copy(spot);
      meshes[i].rotation.z = turnOf();
      meshes[i].scale.set(width * scale, depth * scale, 1);
    });
  }
};
