/* 주사위의 겉모습. 면마다 숫자를 그 면에 들어가는 가장 크게 그림 */
import {FILLET, shapeOf, solidOf} from './geometry.js';
import {createCanvas} from './util.js';

const IVORY = '#f4e7d2', BURGUNDY = '#5e1420';
const MARGIN = 0.07; // 숫자와 면 가장자리 사이. 면의 안쪽 반지름에 대한 비율
const SHRINK = 0.985, MAX_TWO_DIGIT_RATIO = 1.3, MAX_HEIGHT = 1.9;
const D4_SHRINK = 0.95, D4_OVERHANG = 0.2; // D4는 숫자가 둥근 모서리로 조금 넘어가도 됨

export const numberFont = size => `900 ${size}px "Nunito","Arial Rounded MT Bold",Arial,sans-serif`;
const needsBar = (kind, value) => kind !== 'D4' && (value === 6 || value === 9);

const drawNumber = (c, text, hasBar, size) => {
  c.font = numberFont(size);
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.letterSpacing = `${-0.045 * size}px`;
  c.fillText(text, text.length > 1 ? -0.022 * size : 0, size * 0.35);
  if (!hasBar) return;
  c.lineCap = 'round';
  c.lineWidth = size * 0.1;
  c.strokeStyle = c.fillStyle;
  c.beginPath();
  c.moveTo(-size * 0.2, size * 0.5);
  c.lineTo(size * 0.2, size * 0.5);
  c.stroke();
};

/* 숫자가 실제로 칠해지는 곳의 가장자리 점들. 글자 크기 1 기준 */
const outlines = {};
const outlineOf = (value, hasBar = false) => {
  const key = `${value}${hasBar}`, canvasSize = 420, fontSize = 200;
  if (outlines[key]) return outlines[key];
  const canvas = document.createElement('canvas'), points = [];
  canvas.width = canvas.height = canvasSize;
  const c = canvas.getContext('2d', {willReadFrequently: true});
  c.translate(canvasSize / 2, canvasSize / 2);
  drawNumber(c, String(value), hasBar, fontSize);
  const {data} = c.getImageData(0, 0, canvasSize, canvasSize);
  for (let y = 0; y < canvasSize; y += 2) {
    let left = -1, right = -1;
    for (let x = 0; x < canvasSize; x += 2) {
      if (data[(y * canvasSize + x) * 4 + 3] <= 120) continue;
      if (left < 0) left = x;
      right = x;
    }
    if (left < 0) continue;
    for (const x of [left, right]) points.push([(x - canvasSize / 2) / fontSize, (canvasSize / 2 - y) / fontSize]);
  }
  return outlines[key] = points;
};

/* 볼록 다각형 안에 points를 놓을 자리를 찾음. size를 주지 않으면 가장 크게 들어가는 자리를,
   주면 그 크기로 들어가는 자리 가운데 다각형의 중심에 가장 가까운 곳을 돌려줌 */
const fitInside = (polygon, points, margin, size) => {
  const edges = polygon.map(([x, y], i) => {
    const [nextX, nextY] = polygon[(i + 1) % polygon.length], length = Math.hypot(nextX - x, nextY - y);
    const nx = (nextY - y) / length, ny = -(nextX - x) / length;
    return {nx, ny, distance: nx * x + ny * y - margin, extent: Math.max(...points.map(point => point[0] * nx + point[1] * ny))};
  });
  const range = (list, axis) => {
    const values = list.map(point => point[axis]);
    return [Math.min(...values), Math.max(...values)];
  };
  const [minX, maxX] = range(polygon, 0), [minY, maxY] = range(polygon, 1);
  const middleX = range(points, 0).reduce((a, b) => a + b) / 2, middleY = range(points, 1).reduce((a, b) => a + b) / 2;
  let best = {size: 0}, nearest = Infinity;
  for (let i = 0; i <= 60; i++) for (let j = 0; j <= 80; j++) {
    const x = minX + (maxX - minX) * i / 60, y = minY + (maxY - minY) * j / 80;
    const largest = Math.min(...edges.map(({nx, ny, distance, extent}) => (distance - nx * x - ny * y) / extent));
    if (!size) {
      if (largest > best.size) best = {size: largest, x, y};
    } else if (largest >= size) {
      const offset = Math.hypot(x + middleX * size, y + middleY * size);
      if (offset < nearest) { nearest = offset; best = {size, x, y}; }
    }
  }
  return best;
};

/* 한 주사위 안에서는 한 자리끼리, 두 자리끼리 크기가 같음 */
const numberSizes = kind => {
  const {faces} = shapeOf(kind), {innerRadius} = faces[0], margin = innerRadius * MARGIN;
  if (kind === 'D4') {
    const height = innerRadius * 2, halfWidth = height * Math.sqrt(3) / 4;
    const kite = [[0, height], [-halfWidth, height / 4], [0, 0], [halfWidth, height / 4]]; // 숫자 하나가 차지하는 자리
    return {one: Math.min(...[1, 2, 3, 4].map(value => fitInside(kite, outlineOf(value), margin).size)) * D4_SHRINK};
  }
  const smallest = list => Math.min(...list.map(({outline, value}) => fitInside(outline, outlineOf(value, needsBar(kind, value)), margin).size));
  const two = smallest(faces.filter(face => face.value > 9)), one = smallest(faces.filter(face => face.value < 10));
  return {one: Math.min(one, two * MAX_TWO_DIGIT_RATIO, innerRadius * MAX_HEIGHT) * SHRINK, two: two * SHRINK};
};

const drawFace = (c, kind, face, sizes, scale) => {
  const {coreScale} = shapeOf(kind), {innerRadius, outline, value} = face;
  if (kind !== 'D4') {
    const hasBar = needsBar(kind, value), size = value > 9 ? sizes.two : sizes.one;
    const {x, y} = fitInside(outline, outlineOf(value, hasBar), innerRadius * MARGIN, size);
    c.translate(x * scale, -y * scale);
    return drawNumber(c, String(value), hasBar, size * scale);
  }
  face.ids.forEach((id, i) => { // D4는 꼭짓점마다 그 꼭짓점의 값을 적음
    const [x, y] = outline[i], text = id + 1;
    const reach = Math.max(...outlineOf(text).map(point => Math.abs(point[0]) * Math.sqrt(3) / 2 + point[1] / 2));
    const distance = 2 * (innerRadius + D4_OVERHANG * FILLET / coreScale - sizes.one * reach);
    c.save();
    c.rotate(Math.atan2(x, y));
    c.translate(0, -distance * scale);
    drawNumber(c, String(text), false, sizes.one * scale);
    c.restore();
  });
};

/* 모든 면의 숫자를 그림 한 장에 모아, 주사위 하나를 한 번에 그리게 함 */
const createSkin = kind => {
  const {faces} = shapeOf(kind), {geometry} = solidOf(kind), {position, normal, uv} = geometry.attributes;
  const groups = geometry.groups.filter(group => group.materialIndex < faces.length);
  let reach = 0.5;
  for (const {start, count} of groups) {
    for (let i = start * 2; i < (start + count) * 2; i++) reach = Math.max(reach, Math.abs(uv.array[i] - 0.5));
  }
  const columns = Math.ceil(Math.sqrt(faces.length)), rows = Math.ceil(faces.length / columns);
  const cell = kind === 'D4' ? 384 : 256, fit = 0.5 / reach, sizes = numberSizes(kind);
  const [canvas, c] = createCanvas(columns * cell, rows * cell, 1);
  const atlasUv = new Float32Array(position.count * 2).fill(0.004); // 숫자가 없는 곳은 바탕색을 가리킴
  c.fillStyle = IVORY;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = BURGUNDY;
  faces.forEach((face, index) => {
    const centerX = index % columns + 0.5, centerY = Math.floor(index / columns) + 0.5;
    c.save();
    c.translate(centerX * cell, centerY * cell);
    drawFace(c, kind, face, sizes, cell / 2 / face.outerRadius * fit);
    c.restore();
    for (const {start, count, materialIndex} of groups) {
      if (materialIndex !== index) continue;
      for (let i = start; i < start + count; i++) {
        atlasUv[i * 2] = (centerX + (uv.array[i * 2] - 0.5) * fit) / columns;
        atlasUv[i * 2 + 1] = 1 - (centerY - (uv.array[i * 2 + 1] - 0.5) * fit) / rows;
      }
    }
  });
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  return {
    geometry: mergeVertices(position.array, normal.array, atlasUv),
    material: new THREE.MeshStandardMaterial({map, roughness: 0.42}),
  };
};
/* 겹치는 꼭짓점을 합쳐 가볍게 함 */
const mergeVertices = (positions, normals, uvs) => {
  const seen = new Map(), index = [], merged = {position: [], normal: [], uv: []};
  for (let i = 0; i < positions.length / 3; i++) {
    const position = positions.slice(i * 3, i * 3 + 3), normal = normals.slice(i * 3, i * 3 + 3), uv = uvs.slice(i * 2, i * 2 + 2);
    const key = [...position, ...normal, ...uv].map(x => Math.round(x * 1e4)).join();
    if (!seen.has(key)) {
      seen.set(key, seen.size);
      merged.position.push(...position);
      merged.normal.push(...normal);
      merged.uv.push(...uv);
    }
    index.push(seen.get(key));
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries(merged)) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, name === 'uv' ? 2 : 3));
  }
  geometry.setIndex(index);
  return geometry;
};

const skins = {};
export const createDieMesh = kind => {
  const {geometry, material} = skins[kind] ||= createSkin(kind);
  return new THREE.Mesh(geometry, material);
};
