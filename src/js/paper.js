/* 노트의 종이: 스프링, 휘는 종이, 찢기는 종이를 캔버스에 그림 */
import {COIL_REACH, paintCoil} from './wire.js';
import {clamp, createCanvas, freeCanvas, gradient, pixelRatio, sizeCanvas} from './util.js';

export const PAPER_TOP = 8; // 노트 상자의 위쪽에서 종이가 시작하는 곳까지
const PAPER_BACK = '#f6f0e1', SHADE = '#33270f', SHADOW = '26,18,8';
const EYE = 1500; // 원근을 정하는, 눈에서 종이까지의 거리

export const paperSize = book => ({width: book.offsetWidth, height: book.offsetHeight - PAPER_TOP});

export const clipToPaper = (c, {width, height}) => {
  c.beginPath();
  c.moveTo(4, 0);
  c.arcTo(width, 0, width, height, 4);
  c.arcTo(width, height, 0, height, 7);
  c.arcTo(0, height, 0, 0, 7);
  c.arcTo(0, 0, width, 0, 4);
  c.closePath();
  c.clip();
};
export const writePageNumber = (c, page, count, x, y) => {
  c.fillStyle = '#8b8472';
  c.textAlign = 'right';
  c.font = '900 14px Nunito,Arial';
  c.fillText(`${page + 1} / ${count}`, x, y);
};

/* 노트 위에서 움직이는 종이를 그리는, 화면만 한 캔버스. 쉬는 동안에는 숨기고 비워 둠 */
export class Overlay {
  constructor(canvas, book) {
    this.canvas = canvas;
    this.book = book;
  }
  /* 지우고, 종이의 왼쪽 위를 원점으로 하는 context를 돌려줌 */
  begin(maxScale = 3) {
    const {canvas, book} = this, scale = Math.min(maxScale, pixelRatio());
    const width = Math.round(innerWidth * scale), height = Math.round(innerHeight * scale);
    canvas.hidden = false;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      Object.assign(canvas.style, {
        left: `${-book.offsetLeft}px`, top: `${-book.offsetTop}px`,
        width: `${width / scale}px`, height: `${height / scale}px`,
      });
    }
    const c = canvas.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, width, height);
    // 화소에 맞춰야 쉬고 있던 글자와 움직이는 글자가 똑같이 보임
    c.setTransform(scale, 0, 0, scale, Math.round(book.offsetLeft * scale), Math.round((book.offsetTop + PAPER_TOP) * scale));
    return c;
  }
  hide() {
    this.canvas.hidden = true;
    freeCanvas(this.canvas);
  }
}

/* ---------- 구멍과 철사 ----------
   철사 고리의 가운데는 맨 위 장보다 WIRE.depth만큼 뒤에 있음. 옆에서 보면 구멍에서 앞으로 나와 위로 넘어 뒤로 감 */
export const HOLE_Y = 12.5;
const RING_COUNT = 15, HOLE = {width: 5.6, height: 4.8}, WIRE = {radius: 22.5, thickness: 1.7, apart: 3.25, depth: 16.5};
const REST_ANGLE = Math.asin(WIRE.depth / WIRE.radius), RING_Y = HOLE_Y - WIRE.radius * Math.cos(REST_ANGLE);
export const ringXs = width => Array.from({length: RING_COUNT}, (_, i) => 16 + (width - 32) * i / (RING_COUNT - 1));
/* 그 높이에서 고리의 앞면이 종이보다 튀어나온 정도 */
const ringDepth = y => Math.abs(y - RING_Y) < WIRE.radius ? Math.sqrt(WIRE.radius ** 2 - (y - RING_Y) ** 2) - WIRE.depth : 0;

export const punch = (c, xs, dx = 0, dy = 0) => {
  c.beginPath();
  for (const x of xs) {
    c.moveTo(x + dx + HOLE.width, HOLE_Y + dy);
    c.ellipse(x + dx, HOLE_Y + dy, HOLE.width, HOLE.height, 0, 0, 2 * Math.PI);
  }
};
/* 종이를 뚫은 자리의 눌린 테두리 */
export const rimHoles = (c, xs) => {
  c.lineWidth = 1.6;
  c.strokeStyle = 'rgba(60,45,25,.35)';
  punch(c, xs, -0.5, -0.5);
  c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.9)';
  punch(c, xs, 0.7, 0.8);
  c.stroke();
};
/* 구멍 속에 밑에 쌓인 종이의 단면이 보임 */
const drawHoles = (c, width) => {
  const xs = ringXs(width);
  rimHoles(c, xs);
  c.fillStyle = '#cfc6b1';
  punch(c, xs);
  c.fill();
  c.save();
  punch(c, xs);
  c.clip();
  c.fillStyle = '#2b2219';
  punch(c, xs, 1.1, 0.9);
  c.fill();
  c.restore();
};
const coil = {key: '', back: null, front: null}; // 한 번 그려 두고 옮겨 찍음
export const prepareCoil = width => {
  const key = `${width}/${pixelRatio()}`;
  if (coil.key !== key) Object.assign(coil, {key, ...paintCoil({width, eye: EYE, xs: ringXs(width), holeY: -HOLE_Y, ...WIRE})});
};
const drawCoilPart = (c, width, part) => {
  prepareCoil(width);
  c.drawImage(coil[part], 0, -COIL_REACH, width, 2 * COIL_REACH);
};
const drawCoil = (c, width) => {
  drawCoilPart(c, width, 'back');
  drawCoilPart(c, width, 'front');
};
export const drawRings = (canvas, width) => {
  const key = `${width}/${pixelRatio()}`;
  if (canvas.dataset.key === key) return;
  canvas.dataset.key = key;
  Object.assign(canvas.style, {width: `${width}px`, height: `${2 * COIL_REACH}px`, top: `${PAPER_TOP - COIL_REACH}px`});
  const c = sizeCanvas(canvas, width, 2 * COIL_REACH);
  c.translate(0, COIL_REACH);
  drawHoles(c, width);
  drawCoil(c, width);
};

/* ---------- 밑에 쌓인 종이와 뒤판 ----------
   조금씩 어긋나게 쌓인 낱장의 아래쪽 단면과, 그보다 조금 큰 두꺼운 판 */
export const BOARDS = {log: ['#a58e6d', '#8a7353'], rules: ['#7489a0', '#586d85']}; // 뒤판의 윗면과 옆면
const STACK = {sheets: 8, step: 0.8, side: 3, thickness: 4};
export const drawStack = (canvas, {width, height}, [face, edge]) => {
  const key = `${width}/${height}/${pixelRatio()}`;
  if (canvas.dataset.key === key) return;
  canvas.dataset.key = key;
  const {sheets, step, side, thickness} = STACK, down = sheets * step, fullHeight = Math.round(height + down + thickness + 1.5);
  Object.assign(canvas.style, {left: `${-side}px`, top: `${PAPER_TOP}px`, width: `${width + 2 * side}px`, height: `${fullHeight}px`});
  const c = sizeCanvas(canvas, width + 2 * side, fullHeight), random = seededRandom(7);
  const slab = (x, y, wide, high, corner) => {
    c.beginPath();
    c.moveTo(x + 4, y);
    c.arcTo(x + wide, y, x + wide, y + high, 4);
    c.arcTo(x + wide, y + high, x, y + high, corner);
    c.arcTo(x, y + high, x, y, corner);
    c.arcTo(x, y, x + wide, y, 4);
    c.closePath();
  };
  const bottom = fullHeight - thickness;
  c.fillStyle = edge; // 판의 앞쪽 단면
  slab(0, 0, width + 2 * side, bottom + thickness, 10);
  c.fill();
  c.fillStyle = 'rgba(0,0,0,.22)';
  slab(0, 0, width + 2 * side, bottom + thickness, 10);
  c.fill();
  c.fillStyle = edge;
  slab(0, 0, width + 2 * side, bottom + thickness - 1.2, 10);
  c.fill();
  c.fillStyle = face;
  slab(0, 0, width + 2 * side, bottom, 10);
  c.fill();
  c.fillStyle = gradient(c, [0, bottom - 3, 0, bottom], [[0, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,.22)']]);
  c.fill();
  c.save();
  Object.assign(c, {shadowColor: 'rgba(20,12,2,.55)', shadowBlur: 3 * pixelRatio(), shadowOffsetX: 0.8 * pixelRatio(), shadowOffsetY: pixelRatio()});
  c.fillStyle = '#d8cfb9';
  slab(side, 1, width, height + down - 1.4, 7);
  c.fill();
  c.restore();
  for (let i = sheets; i > 0; i--) { // 장마다 단면은 어둡고 윗면은 밝음
    const x = side + (random() - 0.5) * 1.3, y = i * step + (random() - 0.5) * 0.3;
    c.fillStyle = i % 2 ? '#b9ae94' : '#cfc5ad';
    slab(x, 0, width, height + y, 7);
    c.fill();
    c.fillStyle = '#f6f1e4';
    slab(x + 0.2, 0, width - 0.4, height + y - 0.45, 7);
    c.fill();
  }
};
const seededRandom = seed => () => { // 다시 그려도 같은 모양
  seed = seed * 16807 % 2147483647;
  return seed / 2147483647;
};

/* ---------- 휘는 종이 ----------
   종이를 길이 방향의 가는 띠로 나누고, 띠마다 기울기와 원근에 맞춰 그림.
   sheet는 {front, back}. 뒷면은 휘는 방향으로 뒤집어 둠.
   frontTab, backTab은 종이 왼쪽 밖으로 나온 부분, frontShade, backShade는 구멍 난 종이의 그늘 */
export const TAB_WIDTH = 44;

export const tint = (source, color, flip) => {
  const [canvas, c] = createCanvas(source.width, source.height, 1);
  if (flip === 'x') c.setTransform(-1, 0, 0, 1, canvas.width, 0);
  if (flip === 'y') c.setTransform(1, 0, 0, -1, 0, canvas.height);
  c.drawImage(source, 0, 0);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = color;
  c.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
};
/* 그려 둔 앞면으로 넘길 수 있는 종이를 만듦. printBack은 뒷면에도 인쇄된 것을 그림 */
export const makeSheet = (front, width, printBack) => {
  const scale = front.width / width, back = tint(front, PAPER_BACK, 'y');
  let c = front.getContext('2d');
  c.setTransform(scale, 0, 0, scale, 0, 0);
  drawHoles(c, width);
  c = back.getContext('2d');
  c.setTransform(scale, 0, 0, -scale, 0, back.height);
  c.globalCompositeOperation = 'source-over';
  drawHoles(c, width);
  c.globalCompositeOperation = 'source-atop';
  printBack?.(c);
  return {front, back};
};

const project = (position, depth) => position * EYE / (EYE - depth);
/* 띠를 하나씩 이어 붙임. addStrip(길이, 기울기)를 부를 때마다 앞 띠의 끝에서 이어짐 */
const stripBuilder = (from, position, depth) => {
  const strips = [];
  const addStrip = (length, angle) => {
    const nextPosition = position + Math.cos(angle) * length, nextDepth = depth + Math.sin(angle) * length;
    strips.push({
      from, to: from + length, angle, depth: (depth + nextDepth) / 2,
      start: project(position, depth), end: project(nextPosition, nextDepth),
      scale: (project(1, depth) + project(1, nextDepth)) / 2,
    });
    [from, position, depth] = [from + length, nextPosition, nextDepth];
  };
  return {strips, addStrip, end: () => from};
};

const OVERLAP = 0.4; // 띠 사이가 벌어지지 않게 겹치는 폭
const drawStrip = (c, sheet, strip, {length, breadth, vertical, scale, origin}) => {
  const facing = strip.end >= strip.start, image = facing ? sheet.front : sheet.back;
  const thickness = Math.abs(strip.end - strip.start);
  const perUnit = (vertical ? image.height : image.width) / length, imageLength = length * perUnit;
  const sourceSize = (strip.to - strip.from) * perUnit, source = (facing ? strip.from : length - strip.to) * perUnit;

  // 그림과 자리를 같은 비율로 조금 넓힌 다음, 자리의 경계를 화소에 맞춰 줄무늬가 생기지 않게 함
  const extra = Math.min(sourceSize, OVERLAP * sourceSize / Math.max(0.01, thickness)), sourcePerPixel = extra / OVERLAP;
  let sourceStart = Math.max(0, source - extra), sourceEnd = Math.min(imageLength, source + sourceSize + extra);
  const start = Math.min(strip.start, strip.end) - (source - sourceStart) / sourcePerPixel;
  const end = start + thickness + (sourceEnd - sourceStart - sourceSize) / sourcePerPixel;
  const near = (Math.floor(start * scale + origin) - origin) / scale, far = (Math.ceil(end * scale + origin) - origin) / scale;
  sourceStart = Math.max(0, sourceStart - (start - near) * sourcePerPixel);
  sourceEnd = Math.min(imageLength, sourceEnd + (far - end) * sourcePerPixel);

  const side = breadth / 2 * (1 - strip.scale), wide = breadth * strip.scale, sourceLength = sourceEnd - sourceStart;
  const place = image => vertical
    ? c.drawImage(image, 0, sourceStart, image.width, sourceLength, side, near, wide, far - near)
    : c.drawImage(image, sourceStart, 0, sourceLength, image.height, near, side, far - near, wide);
  place(image);
  const tab = facing ? sheet.frontTab : sheet.backTab;
  if (tab) {
    const tabWidth = TAB_WIDTH * strip.scale;
    c.drawImage(tab, 0, sourceStart, tab.width, sourceLength, side - tabWidth, near, tabWidth, far - near);
  }

  const steepness = Math.abs(Math.sin(strip.angle)), darkness = facing ? 0.17 * steepness : 0.05 + 0.13 * steepness;
  if (darkness < 0.004) return;
  c.globalAlpha = darkness;
  if (sheet.frontShade) place(facing ? sheet.frontShade : sheet.backShade);
  else if (!vertical) {
    c.fillStyle = SHADE;
    c.fillRect(near, side, far - near, wide);
  } else { // 아래쪽 둥근 모서리는 비켜 감
    const intoCorner = Math.max(0, 7 - length + (strip.from + strip.to) / 2);
    const inset = (intoCorner && 7 - Math.sqrt(49 - intoCorner ** 2)) * strip.scale;
    c.fillStyle = SHADE;
    c.fillRect(side + inset, near, wide - 2 * inset, far - near);
  }
  c.globalAlpha = 1;
};
const byDepth = (a, b) => a.depth - b.depth;

/* 스프링에 꿰인 채 위로 넘어가는 종이. angleAt(0..1)은 스프링에서 종이 끝까지, 그 자리의 기울기 */
export const drawTurningSheet = (c, sheet, {width, height}, angleAt) => {
  const holeAngle = angleAt(HOLE_Y / height), cos = Math.cos(holeAngle), sin = Math.sin(holeAngle);
  // 구멍은 종이가 당겨지는 쪽으로 고리를 따라 미끄러짐
  const along = REST_ANGLE + holeAngle * (1 - 2 * REST_ANGLE / Math.PI); // 반대쪽으로 다 넘어가면 고리의 위쪽에 걸림
  const holeY = RING_Y + WIRE.radius * Math.cos(along), holeDepth = WIRE.radius * Math.sin(along) - WIRE.depth;
  const {strips, addStrip, end} = stripBuilder(0, holeY - HOLE_Y * cos, holeDepth - HOLE_Y * sin);
  for (let i = 0; i < 8; i++) addStrip(HOLE_Y / 8, holeAngle);
  while (end() < height - 0.01) {
    const length = Math.min(height - end(), end() < 48 ? 1.5 : 4);
    addStrip(length, angleAt((end() + length / 2) / height));
  }
  // 고리보다 뒤에 있는 부분, 고리의 뒷부분, 고리 사이를 지나는 부분, 고리의 앞부분, 고리보다 앞에 있는 부분 순서로 그림
  const inFront = ({depth, start, end}) => depth > ringDepth((start + end) / 2) + 2.5, isBehind = ({depth}) => depth < -WIRE.depth;
  const {d: scale, f: origin} = c.getTransform(), layout = {length: height, breadth: width, vertical: true, scale, origin};
  const draw = list => list.sort(byDepth).forEach(strip => drawStrip(c, sheet, strip, layout));
  draw(strips.filter(isBehind));
  drawCoilPart(c, width, 'back');
  draw(strips.filter(strip => !isBehind(strip) && !inFront(strip)));
  drawCoilPart(c, width, 'front');
  draw(strips.filter(strip => !isBehind(strip) && inFront(strip)));
};

/* 왼쪽 끝을 축으로 옆으로 넘어가는 책장. angleAt(0..1)은 제본된 쪽에서 바깥쪽까지, 그 자리의 기울기.
   바깥쪽 끝의 가로 자리(edge)와 떠 있는 높이(lift)를 돌려줌 */
export const drawTurningPage = (c, sheet, {width, height}, angleAt) => {
  const {strips, addStrip} = stripBuilder(0, 0, 0), count = 90, length = width / count;
  let edge = 0, lift = 0;
  for (let i = 0; i < count; i++) {
    const angle = angleAt((i + 0.5) / count);
    addStrip(length, angle);
    edge += Math.cos(angle) * length;
    lift += Math.sin(angle) * length;
  }
  const {a: scale, e: origin} = c.getTransform();
  strips.sort(byDepth).forEach(strip => drawStrip(c, sheet, strip, {length: width, breadth: height, vertical: false, scale, origin}));
  return {edge, lift};
};

/* ---------- 찢기는 종이 ----------
   오른쪽 아래 꼭짓점에서 왼쪽 위로, 비스듬한 축을 따라 말려 가며 스프링에서 뜯김.
   front는 왼쪽 위 꼭짓점에서 그 방향으로 잰, 아직 붙어 있는 곳까지의 거리 */
const SLANT = 0.62, COS = Math.cos(SLANT), SIN = Math.sin(SLANT);
const slantLength = ({width, height}) => width * COS + height * SIN;
const slantBreadth = ({width, height}) => width * SIN + height * COS;
const CORNER_CURL = {radius: 36, maxAngle: 2.4};

const jitter = size => (Math.random() - 0.5) * size;
/* 스프링 구멍이 위로 뜯어진 자국을 냄. 구멍마다 모양이 다름 */
const ripHoles = (c, width) => {
  for (const x of ringXs(width)) {
    const side = Math.random() < 0.5 ? -1 : 1, lean = Math.random() * 5 * side;
    const edge = [
      [-6, 13 + jitter(1)], [-4.5 + jitter(1.5), 8.5 + jitter(1.5)], [-6.2 + lean * 0.4 + jitter(2), 5.5 + jitter(1.5)],
      [-4.8 + lean + jitter(2), 2.8 + jitter(1)], [-7 + lean + jitter(3), -1], [7 + lean + jitter(3), -1],
      [5 + lean + jitter(2), 3 + jitter(1)], [6.4 + lean * 0.4 + jitter(2), 5.8 + jitter(1.5)],
      [4.6 + jitter(1.5), 8.7 + jitter(1.5)], [6, 13 + jitter(1)],
    ];
    c.beginPath();
    edge.forEach(([dx, y]) => c.lineTo(x + dx, y));
    c.ellipse(x, 13, 6, 4.6, 0, 0, Math.PI);
    c.closePath();
    for (const [color, thickness] of [['#fffefa', 3], ['rgba(120,105,80,.35)', 1]]) { // 찢긴 섬유의 흰 가장자리
      c.strokeStyle = color;
      c.lineWidth = thickness;
      c.stroke();
    }
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = '#000';
    c.fill();
    c.globalCompositeOperation = 'source-over';
  }
};
/* attached는 아직 붙어 있는 부분, torn은 뜯겨 말린 부분(비스듬히 돌려 둔 그림) */
export const makeTearingSheet = (page, size) => {
  const scale = page.width / size.width;
  const [ripped, r] = createCanvas(size.width, size.height, scale);
  r.drawImage(page, 0, 0, size.width, size.height);
  ripHoles(r, size.width);
  const [front, c] = createCanvas(slantLength(size), slantBreadth(size), scale);
  c.transform(COS, -SIN, SIN, COS, 0, size.width * SIN);
  c.drawImage(ripped, 0, 0, size.width, size.height);
  const own = page.getContext('2d');
  own.setTransform(scale, 0, 0, scale, 0, 0);
  drawHoles(own, size.width);
  return {
    size, attached: page,
    torn: {front, back: tint(front, PAPER_BACK, 'x'), frontShade: tint(front, SHADE), backShade: tint(front, SHADE, 'x')},
  };
};

const drawBeyond = (c, front, image, {width, height}, {inside}) => { // front의 안쪽이나 바깥쪽에만 그림
  const far = 4000;
  c.save();
  c.rotate(SLANT);
  c.beginPath();
  c.rect(inside ? -far : front, -far, inside ? front + far : 2 * far, 2 * far);
  c.rotate(-SLANT);
  c.clip();
  c.drawImage(image, 0, 0, width, height);
  c.restore();
};
const drawShadeUnderCurl = (c, size, front, radius) => {
  const reach = radius + 50, darkness = Math.min(0.34, (slantLength(size) - front) / 260);
  c.save();
  c.beginPath();
  c.rect(0, 0, size.width, size.height);
  c.clip();
  c.rotate(SLANT);
  c.fillStyle = gradient(c, [front, 0, front + reach, 0], [[0, `rgba(${SHADOW},${darkness})`], [1, `rgba(${SHADOW},0)`]]);
  c.fillRect(front, -size.width * SIN, reach, slantBreadth(size));
  c.restore();
};
/* 접혀 넘어온 부분이 아래에 드리우는 부드러운 그림자 */
const drawShadowOfCurl = (c, {width, height}, strips) => {
  const breadth = slantBreadth({width, height}), left = [], right = [];
  for (const {from, angle, end, scale} of strips) {
    if (angle < 1.5) continue;
    const y = x => ((from * COS - x) / SIN + width * SIN - breadth / 2) * scale + breadth / 2;
    left.push([end, y(Math.max(0, (from - height * SIN) / COS))]);
    right.unshift([end, y(Math.min(width, from / COS))]);
  }
  if (left.length < 2) return;
  c.fillStyle = `rgba(${SHADOW},.045)`;
  for (let i = 1; i <= 6; i++) {
    c.beginPath();
    for (const [x, y] of [...left, ...right]) c.lineTo(x - 2 * i, y + 1.6 * i);
    c.fill();
  }
};
const scratch = document.createElement('canvas');
const drawCurl = (c, {torn, size}, {front, radius, maxAngle}) => {
  const length = slantLength(size), breadth = slantBreadth(size);
  if (front > length - 1) return;
  if (front > -radius) drawShadeUnderCurl(c, size, front, radius);

  const {strips, addStrip, end} = stripBuilder(front, front, 0);
  while (end() < length - 0.01) {
    const angle = distance => Math.min(maxAngle, distance / radius), distance = end() - front;
    const step = Math.min(length - end(), angle(distance) < maxAngle ? 1.8 : 12);
    addStrip(step, angle(distance + step / 2));
  }
  const visible = strips.filter(strip => strip.to > 0);
  const edges = visible.flatMap(strip => [strip.start, strip.end]);
  const maxScale = Math.max(...visible.map(strip => strip.scale));

  c.save();
  c.rotate(SLANT);
  c.translate(0, -size.width * SIN);
  drawShadowOfCurl(c, size, visible.filter(strip => strip.from >= 0));
  // 돌리지 않은 채 화소에 맞춰 그린 뒤 한 번에 돌려 옮겨야 띠 사이에 줄무늬가 생기지 않음
  const scale = torn.front.width / length;
  const x = Math.floor((Math.min(...edges) - 12) * scale), y = Math.floor(-breadth * (maxScale - 1) / 2 * scale) - 2;
  const wide = Math.ceil((Math.max(...edges) + 12) * scale) - x, high = Math.ceil(breadth * maxScale * scale) + 6;
  if (scratch.width < wide || scratch.height < high) {
    scratch.width = Math.max(scratch.width, wide);
    scratch.height = Math.max(scratch.height, high);
  }
  const own = scratch.getContext('2d');
  own.setTransform(1, 0, 0, 1, 0, 0);
  own.clearRect(0, 0, scratch.width, scratch.height);
  own.setTransform(scale, 0, 0, scale, -x, -y);
  const layout = {length, breadth, vertical: false, scale, origin: -x};
  visible.sort(byDepth).forEach(strip => drawStrip(own, torn, strip, layout));
  c.drawImage(scratch, 0, 0, wide, high, x / scale, y / scale, wide / scale, high / scale);
  c.restore();
};

/* 찢으려고 꼭짓점만 들고 있는 모습. lift는 0(덮임)에서 1(다 들림), under는 밑에 깔린 장 */
const cornerReach = ({height}) => Math.min(135, height * SIN * 0.5);
export const drawLiftedCorner = (c, sheet, under, lift) => {
  const front = slantLength(sheet.size) - lift * cornerReach(sheet.size);
  drawBeyond(c, front, under, sheet.size, {inside: false});
  drawCurl(c, sheet, {front, ...CORNER_CURL});
};

/* 뜯겨 날아가는 종이 한 장. lift는 미리 들고 있던 정도, room은 노트 왼쪽에 남은 화면의 폭 */
export class FlyingSheet {
  constructor(sheet, {lift = 0, room, delay = 0}) {
    const {size} = sheet;
    this.sheet = sheet;
    this.start = performance.now() + delay;
    this.from = slantLength(size) - lift * cornerReach(size);
    this.to = -(room + 0.25 * size.width + 150) / COS;
    this.duration = Math.min(640, 330 + 0.13 * (this.from - this.to));
  }
  get progress() { return Math.max(0, performance.now() - this.start) / this.duration; }
  get gone() { return this.progress >= 1; }
  get curl() {
    const t = this.progress, {radius, maxAngle} = CORNER_CURL;
    return {
      front: this.from + (this.to - this.from) * t ** 1.7,
      radius: radius + 40 * t, maxAngle: maxAngle + 0.55 * clamp(1.6 * t, 0, 1),
    };
  }
  /* 아직 붙은 부분은 스프링 뒤, 뜯긴 부분은 앞이므로 나눠 그림 */
  drawAttached(c) {
    const {front} = this.curl;
    if (front > 0) drawBeyond(c, front, this.sheet.attached, this.sheet.size, {inside: true});
  }
  drawTorn(c) { drawCurl(c, this.sheet, this.curl); }
}
export const drawFlyingSheets = (c, sheets, width) => {
  sheets.forEach(sheet => sheet.drawAttached(c));
  drawCoil(c, width);
  sheets.forEach(sheet => sheet.drawTorn(c));
};
export const freeScratch = () => freeCanvas(scratch);
