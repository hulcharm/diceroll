/* 주사위 면의 숫자를 그림. 숫자는 그 면에 들어가는 가장 크게 그리고, 화소로 잰 한가운데를 면의 중심선에 맞춤 */
import {FILLET, shapeOf} from './geometry.js';
import {createCanvas} from './util.js';

const SHRINK = 0.985, MAX_TWO_DIGIT_RATIO = 1.3, MAX_HEIGHT = 1.9;
const D4_SHRINK = 0.95, D4_OVERHANG = 0.2; // D4는 숫자가 둥근 모서리로 조금 넘어가도 됨
const INK = '#f00', LINE = '#0f0', BARE = '#000'; // 그림의 빨강은 숫자, 초록은 테두리 선

export const numberFont = size => `900 ${size}px "Nunito","Arial Rounded MT Bold",Arial,sans-serif`;

const readable = (width, height) => {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, {width, height});
  return canvas.getContext('2d', {willReadFrequently: true});
};
const polygon = (c, points) => {
  c.beginPath();
  points.forEach(([x, y]) => c.lineTo(x, y));
  c.closePath();
};

/* ---------- 6과 9의 아래를 알리는 표시 ----------
   글자 크기 1 기준. low는 글자의 가운데에서 아래 끝까지, half는 글자 폭의 절반 */
const underline = (c, low, half, thickness, cap, gap = 0.1) => {
  const end = half - (cap === 'round' ? thickness / 2 : 0), y = low + gap + thickness / 2;
  Object.assign(c, {lineCap: cap, lineWidth: thickness});
  c.beginPath();
  c.moveTo(-end, y);
  c.lineTo(end, y);
  c.stroke();
};
const MARKS = {
  bar: (c, low) => underline(c, low, 0.17, 0.075, 'round'),
  slot: (c, low) => underline(c, low, 0.16, 0.084, 'butt'),
  line: (c, low, half) => underline(c, low, half, 0.075, 'butt'),
  dot: (c, low) => {
    c.beginPath();
    c.arc(0, low + 0.135, 0.062, 0, 7);
    c.fill();
  },
  star: (c, low) => {
    const reach = 0.15, y = low + 0.06 + reach, at = (angle, radius) => [Math.cos(angle) * radius, y + Math.sin(angle) * radius];
    c.beginPath();
    c.moveTo(...at(0, reach));
    for (let i = 0; i < 4; i++) c.quadraticCurveTo(...at((i + 0.5) * Math.PI / 2, 0.035), ...at((i + 1) * Math.PI / 2, reach));
    c.fill();
  },
};
/* 거꾸로 보면 다른 값이 되는 숫자. 로마 숫자는 VI의 V가 위아래를 알려 주므로, 서로 뒤집힌 모양인 IX와 XI에만 표시함 */
const needsMark = (kind, value, {roman}) => kind !== 'D4' && (value === 9 || value === (roman ? 11 : 6));

/* ---------- 로마 숫자 ----------
   옛 시계의 숫자처럼 굵은 획과 가는 획을 번갈아 쓰고, 이웃한 글자의 세리프를 맞붙임. 높이 1 기준이고 한가운데가 원점.
   narrow(0..1)는 폭을 줄인 정도. 폭을 줄여도 굵은 획은 조금만 가늘어짐 */
const ROMAN = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
const THIN = 0.065, SERIF = 0.05, SERIF_CURVE = 0.085, NARROWEST = 0.3, D4_NARROW = 0.8;
const romanOf = value => {
  let text = '';
  for (const [amount, letters] of ROMAN) for (; value >= amount; value -= amount) text += letters;
  return text;
};
const layRoman = (value, narrow) => {
  const thick = 0.19 * (0.45 + 0.55 * narrow), wing = 0.075 * narrow + 0.012, arm = 0.47 * narrow, overlap = 0.004;
  let width = 0;
  const letters = [...romanOf(value)].map(letter => {
    const own = (letter === 'I' ? 0 : arm) + thick + 2 * wing, left = width + wing;
    width += own - overlap;
    return {letter, left, right: left + own - 2 * wing};
  });
  return {letters, thick, wing, width: width + overlap};
};
const drawRoman = (c, value, narrow) => {
  const {letters, thick, wing, width} = layRoman(value, narrow);
  /* 획의 끝(y)에 붙는 세리프. 획과 만나는 곳은 둥글게 휨 */
  const serif = (left, right, y) => {
    const inward = y ? -1 : 1, edge = y + inward * SERIF, neck = edge + inward * SERIF_CURVE;
    c.beginPath();
    c.moveTo(left - wing, y);
    c.lineTo(right + wing, y);
    c.lineTo(right + wing, edge);
    c.quadraticCurveTo(right, edge, right, neck);
    c.lineTo(left, neck);
    c.quadraticCurveTo(left, edge, left - wing, edge);
    c.fill();
  };
  const stroke = (top, bottom, thickness) => {
    polygon(c, [[top, 0.02], [top + thickness, 0.02], [bottom + thickness, 0.98], [bottom, 0.98]]);
    c.fill();
    serif(top, top + thickness, 0);
    serif(bottom, bottom + thickness, 1);
  };
  c.save();
  c.translate(-width / 2, -0.5);
  for (const {letter, left, right} of letters) {
    if (letter === 'I') stroke(left, left, thick);
    else if (letter === 'X') {
      stroke(left, right - thick, thick);
      stroke(right - THIN, left, THIN);
    } else {
      const tip = left + (right - left) * 0.56;
      polygon(c, [[left, 0.02], [left + thick, 0.02], [tip + 0.01, 0.74], [right - THIN, 0.02], [right, 0.02], [tip + THIN * 0.35, 1], [tip - THIN * 0.5, 1]]);
      c.fill();
      serif(left, left + thick, 0);
      serif(right - THIN, right, 0);
    }
  }
  c.restore();
};

/* ---------- 숫자 하나 ---------- */
const setFont = (c, {font, spacing}, size) => Object.assign(c, {
  font: font ? font.replace('$', size) : numberFont(size), textAlign: 'left', textBaseline: 'alphabetic', letterSpacing: `${spacing * size}px`,
});
/* 글꼴이 알려 주는 폭 대신, 그려 보고 화소로 잰 네 끝. 글자를 그리기 시작한 곳이 원점이고 글자 크기 1 기준 */
const boxes = {};
const boxOf = (text, style) => {
  const key = style.font + style.spacing + text, size = 300, startX = 60, startY = 330, width = 620, height = 460;
  if (boxes[key]) return boxes[key];
  const c = readable(width, height);
  setFont(c, style, size);
  c.fillText(text, startX, startY);
  const {data} = c.getImageData(0, 0, width, height);
  let left = width, right = 0, top = height, bottom = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4 + 3] < 128) continue;
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
  }
  return boxes[key] = {left: (left - startX) / size, right: (right - startX) / size, top: (top - startY) / size, bottom: (bottom - startY) / size};
};
/* 글자의 한가운데가 원점에 옴. 표시는 같은 중심선에, 글자의 아래 끝에서 일정하게 떨어뜨려 놓음 */
const drawNumber = (c, value, style, hasMark, size, narrow = D4_NARROW) => {
  c.save();
  c.fillStyle = c.strokeStyle = INK;
  c.globalCompositeOperation = 'lighter';
  let low, half;
  if (style.roman) {
    c.scale(size, size);
    [low, half] = [0.5, layRoman(value, narrow).width / 2];
    drawRoman(c, value, narrow);
  } else {
    const text = String(value), {left, right, top, bottom} = boxOf(text, style), x = -(left + right) / 2 * size, y = -(top + bottom) / 2 * size;
    [low, half] = [(bottom - top) / 2, (right - left) / 2];
    setFont(c, style, size);
    if (style.outline) { // 윤곽만 칠하고, 속은 테두리 선까지 지우고 비움
      Object.assign(c, {lineJoin: 'round', lineWidth: 2 * style.outline * size});
      c.strokeText(text, x, y);
      Object.assign(c, {globalCompositeOperation: 'source-over', fillStyle: BARE});
    }
    c.fillText(text, x, y);
    Object.assign(c, {globalCompositeOperation: 'lighter', fillStyle: INK});
    c.scale(size, size);
  }
  if (hasMark) MARKS[style.mark]?.(c, low, half);
  c.restore();
};

/* 숫자가 칠해지는 곳의 가장자리 점들. 글자 크기 1 기준 */
const outlines = {};
const outlineOf = (value, style, hasMark = false, narrow = D4_NARROW) => {
  if (style.roman) {
    const half = layRoman(value, narrow).width / 2, low = hasMark ? -0.675 : -0.5;
    return [[-half, 0.5], [half, 0.5], [half, low], [-half, low]];
  }
  const key = [style.font, style.spacing, style.outline, style.mark, value, hasMark].join(), width = 560, height = 420, size = 200;
  if (outlines[key]) return outlines[key];
  const c = readable(width, height), points = [];
  c.translate(width / 2, height / 2);
  drawNumber(c, value, style, hasMark, size);
  const {data} = c.getImageData(0, 0, width, height);
  for (let y = 0; y < height; y += 2) {
    let left = -1, right = -1;
    for (let x = 0; x < width; x += 2) {
      if (data[(y * width + x) * 4 + 3] <= 120) continue;
      if (left < 0) left = x;
      right = x;
    }
    if (left < 0) continue;
    for (const x of [left, right]) points.push([(x - width / 2) / size, (height / 2 - y) / size]);
  }
  return outlines[key] = points;
};

/* ---------- 면에 놓기 ----------
   볼록 다각형 안에 points를 놓을 자리를 찾음. size를 주지 않으면 가장 크게 들어가는 자리를,
   주면 그 크기로 들어가는 자리 가운데 다각형의 중심에 가장 가까운 곳을 돌려줌 */
const fitInside = (corners, points, margin, size) => {
  const edges = corners.map(([x, y], i) => {
    const [nextX, nextY] = corners[(i + 1) % corners.length], length = Math.hypot(nextX - x, nextY - y);
    const nx = (nextY - y) / length, ny = -(nextX - x) / length;
    return {nx, ny, distance: nx * x + ny * y - margin, extent: Math.max(...points.map(point => point[0] * nx + point[1] * ny))};
  });
  const range = (list, axis) => {
    const values = list.map(point => point[axis]);
    return [Math.min(...values), Math.max(...values)];
  };
  const [minX, maxX] = range(corners, 0), [minY, maxY] = range(corners, 1), middleY = range(points, 1).reduce((a, b) => a + b) / 2;
  const isEven = Math.abs(minX + maxX) < 1e-3; // 좌우가 대칭인 면에서는 늘 중심선에 놓음
  let best = {size: 0}, nearest = Infinity;
  for (let i = isEven ? 30 : 0; i <= (isEven ? 30 : 60); i++) for (let j = 0; j <= 160; j++) {
    const x = minX + (maxX - minX) * i / 60, y = minY + (maxY - minY) * j / 160;
    let largest = Infinity;
    for (const {nx, ny, distance, extent} of edges) largest = Math.min(largest, (distance - nx * x - ny * y) / extent);
    if (!size) {
      if (largest > best.size) best = {size: largest, x, y};
    } else if (largest >= size) {
      const offset = Math.hypot(x, y + middleY * size);
      if (offset < nearest) { nearest = offset; best = {size, x, y}; }
    }
  }
  return best;
};

/* 한 주사위 안에서는 한 자리끼리, 두 자리끼리 크기가 같음 */
const numberSizes = (kind, style) => {
  const {faces} = shapeOf(kind), {innerRadius} = faces[0], margin = innerRadius * style.margin;
  if (kind === 'D4') {
    const height = innerRadius * 2, halfWidth = height * Math.sqrt(3) / 4;
    const kite = [[0, height], [-halfWidth, height / 4], [0, 0], [halfWidth, height / 4]]; // 숫자 하나가 차지하는 자리
    return {one: Math.min(...[1, 2, 3, 4].map(value => fitInside(kite, outlineOf(value, style), margin).size)) * D4_SHRINK};
  }
  if (style.roman) return {};
  const smallest = list => Math.min(...list.map(({outline, value}) => fitInside(outline, outlineOf(value, style, needsMark(kind, value, style)), margin).size));
  const two = smallest(faces.filter(face => face.value > 9)), one = smallest(faces.filter(face => face.value < 10));
  return {one: Math.min(one, two * MAX_TWO_DIGIT_RATIO, innerRadius * MAX_HEIGHT) * SHRINK, two: two * SHRINK};
};
const placeNumber = (kind, {value, innerRadius, outline}, sizes, style) => {
  const hasMark = needsMark(kind, value, style), margin = innerRadius * style.margin;
  if (style.roman) { // 폭을 줄일수록 키울 수 있음. 지나치게 좁아지지 않는 선에서 가장 커 보이는 폭을 고름
    let best = {score: 0};
    for (let narrow = 1; narrow >= NARROWEST; narrow -= 0.05) {
      const points = outlineOf(value, style, hasMark, narrow), size = Math.min(fitInside(outline, points, margin).size * 0.99, innerRadius * style.roman);
      const score = size * narrow ** 0.24;
      if (score > best.score) best = {score, size, narrow, points};
    }
    return {...fitInside(outline, best.points, margin, best.size), narrow: best.narrow};
  }
  const points = outlineOf(value, style, hasMark);
  /* outline이 있으면 면마다 테두리 선에 닿을 때까지 키우되, 한 자리가 두 자리보다 지나치게 커지지는 않게 함 */
  const size = style.outline ? Math.min(fitInside(outline, points, margin).size * 0.99, value > 9 ? Infinity : sizes.two * 1.75) : value > 9 ? sizes.two : sizes.one;
  return fitInside(outline, points, margin, size);
};

/* 숫자의 아래쪽 양옆에서, 숫자와 테두리 선 사이의 가장 넓은 빈 곳에 마름모를 놓음. 너무 작아지면 선에 겹치더라도 키움 */
const drawLozenges = (c, face, place, scale, style) => {
  const count = 160, unit = 2 * face.outerRadius / count, view = readable(count, count), inner = 1 - style.inset;
  view.fillRect(0, 0, count, count);
  view.translate(count / 2, count / 2);
  view.scale(1 / unit, 1 / unit);
  Object.assign(view, {fillStyle: '#fff', lineWidth: style.lineWidth});
  polygon(view, face.outline.map(([x, y]) => [x * inner, -y * inner]));
  view.fill();
  view.stroke();
  view.translate(place.x, -place.y);
  const text = String(face.value), {left, right, top, bottom} = boxOf(text, style), {size} = place;
  /* 길이 1 기준의 아주 작은 글꼴은 반올림될 수 있으므로 배율로 줄임 */
  view.scale(size / 100, size / 100);
  setFont(view, style, 100);
  Object.assign(view, {fillStyle: '#000', lineJoin: 'round', lineWidth: 200 * style.outline});
  view.strokeText(text, -(left + right) * 50, -(top + bottom) * 50);
  view.fillText(text, -(left + right) * 50, -(top + bottom) * 50);
  const {data} = view.getImageData(0, 0, count, count);
  const isFree = (x, y) => x >= 0 && y >= 0 && x < count - 0.5 && y < count - 0.5 && data[(Math.round(y) * count + Math.round(x)) * 4] > 127;
  const around = Array.from({length: 16}, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]);
  const roomAt = (x, y) => {
    let room = 0;
    while (around.every(([dx, dy]) => isFree(x + dx * room, y + dy * room))) room += 0.5;
    return room;
  };
  const middleX = count / 2 + place.x / unit, middleY = count / 2 - place.y / unit;
  let best = {room: 0};
  for (let aside = size * 0.15 / unit; aside < count / 2; aside++) for (let y = middleY + size * 0.08 / unit; y < count; y++) {
    if (!isFree(middleX - aside, y) || !isFree(middleX + aside, y)) continue;
    const room = Math.min(roomAt(middleX - aside, y), roomAt(middleX + aside, y));
    if (room > best.room) best = {room, aside, y};
  }
  if (!best.room) return;
  const high = Math.max(0.088, size * 0.085, Math.min(best.room * unit * 0.95, size * 0.12)) * scale, wide = high * 0.68, y = (best.y - count / 2) * unit * scale;
  c.save();
  Object.assign(c, {globalCompositeOperation: 'lighter', fillStyle: INK});
  for (const side of [-1, 1]) {
    const x = (place.x + side * best.aside * unit) * scale;
    polygon(c, [[x - wide, y], [x, y - high], [x + wide, y], [x, y + high]]);
    c.fill();
  }
  c.restore();
};

/* ---------- 면 하나와 그림 전체 ---------- */
const drawFace = (c, kind, face, sizes, place, scale, style) => {
  const {coreScale} = shapeOf(kind), {innerRadius, outline, value} = face;
  if (style.lineWidth) {
    Object.assign(c, {strokeStyle: LINE, lineWidth: style.lineWidth * scale});
    polygon(c, outline.map(([x, y]) => [x * (1 - style.inset) * scale, -y * (1 - style.inset) * scale]));
    c.stroke();
  }
  if (kind !== 'D4') {
    const hasMark = needsMark(kind, value, style);
    c.save();
    c.translate(place.x * scale, -place.y * scale);
    drawNumber(c, value, style, hasMark, place.size * scale, place.narrow);
    c.restore();
    if (hasMark && style.mark === 'lozenges') drawLozenges(c, face, place, scale, style);
    return;
  }
  face.ids.forEach((id, i) => { // D4는 꼭짓점마다 그 꼭짓점의 값을 적음
    const [x, y] = outline[i], number = id + 1;
    const reach = Math.max(...outlineOf(number, style).map(point => Math.abs(point[0]) * Math.sqrt(3) / 2 + point[1] / 2));
    const distance = 2 * (innerRadius + D4_OVERHANG * FILLET / coreScale - sizes.one * reach);
    c.save();
    c.rotate(Math.atan2(x, y));
    c.translate(0, -distance * scale);
    drawNumber(c, number, style, false, sizes.one * scale);
    c.restore();
  });
};
/* 숫자와 선을 번지게 한 것을 파랑에 넣음. 도드라지거나 파인 높이로 씀 */
const addRelief = (c, width, height, radius) => {
  const image = c.getImageData(0, 0, width, height), {data} = image, count = width * height;
  let from = new Float32Array(count), to = new Float32Array(count);
  for (let i = 0; i < count; i++) from[i] = Math.min(255, data[i * 4] + data[i * 4 + 1]);
  const blur = (lines, length, line, step) => {
    for (let k = 0; k < lines; k++) {
      const start = k * line, at = i => start + Math.min(length - 1, Math.max(0, i)) * step;
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += from[at(i)];
      for (let i = 0; i < length; i++) {
        to[start + i * step] = sum / (2 * radius + 1);
        sum += from[at(i + radius + 1)] - from[at(i - radius)];
      }
    }
    [from, to] = [to, from];
  };
  for (let pass = 0; pass < 2; pass++) {
    blur(height, width, width, 1);
    blur(width, height, 1, width);
  }
  for (let i = 0; i < count; i++) data[i * 4 + 2] = from[i];
  c.putImageData(image, 0, 0);
};
/* 모든 면을 칸(cell px)에 나눠 그린 그림. fit은 칸 안에서 면을 줄이는 비율 */
export const paintNumbers = (kind, style, {columns, rows, cell, fit}) => {
  const {faces} = shapeOf(kind), sizes = numberSizes(kind, style), [canvas, c] = createCanvas(columns * cell, rows * cell, 1);
  c.fillStyle = BARE;
  c.fillRect(0, 0, canvas.width, canvas.height);
  faces.forEach((face, i) => {
    c.save();
    c.translate((i % columns + 0.5) * cell, (Math.floor(i / columns) + 0.5) * cell);
    drawFace(c, kind, face, sizes, kind === 'D4' ? null : placeNumber(kind, face, sizes, style), cell / 2 / face.outerRadius * fit, style);
    c.restore();
  });
  addRelief(c, canvas.width, canvas.height, Math.round(cell / 160));
  return canvas;
};
