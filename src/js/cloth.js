/* 천의 무늬. 굴리는 상자의 바닥과 천 견본이 같은 무늬를 나눠 씀 */
import {clamp, createCanvas} from './util.js';

const SIZE = 1024; // 모든 무늬는 상하좌우의 끝이 이어짐
const FIBERS = 160, GROUPS = 8; // 보풀은 가로세로 FIBERS개씩, 뭉치지 않게 칸마다 하나
const TILE = 8; // 무늬 한 장이 덮는 길이
const {random} = Math; // 무늬에는 굴림에 쓰는 느린 난수가 필요 없음
const BRIGHTEN = 1.075; // 무늬를 입히면 어두워지는 만큼 천의 색을 밝힘

/* 펠트의 옅은 보풀. 색은 없고 밝기만 있어, 천의 색에 곱해 씀 */
const paintFelt = () => {
  const [canvas, c] = createCanvas(SIZE, SIZE, 1), cell = SIZE / FIBERS;
  c.fillStyle = '#ececec';
  c.fillRect(0, 0, SIZE, SIZE);
  c.lineWidth = 1.3;
  /* 같은 색끼리 모아 한 번에 그림 */
  const groups = Array.from({length: GROUPS}, () => []);
  for (let i = 0; i < FIBERS * FIBERS; i++) {
    groups[Math.floor(random() * GROUPS)].push([(i % FIBERS + random()) * cell, (Math.floor(i / FIBERS) + random()) * cell]);
  }
  groups.forEach((fibers, group) => {
    c.strokeStyle = group % 2 ? 'rgba(255,255,255,.33)' : 'rgba(0,0,0,.09)';
    c.beginPath();
    for (const [x, y] of fibers) {
      const angle = random() * 2 * Math.PI, bent = angle + (random() - 0.5) * 1.6, length = 5 + random() * 11;
      for (const left of x > SIZE - 17 ? [x, x - SIZE] : x < 17 ? [x, x + SIZE] : [x]) { // 무늬의 끝이 이어지게 함
        for (const top of y > SIZE - 17 ? [y, y - SIZE] : y < 17 ? [y, y + SIZE] : [y]) {
          const middleX = left + Math.cos(angle) * length / 2, middleY = top + Math.sin(angle) * length / 2;
          c.moveTo(left, top);
          c.quadraticCurveTo(middleX, middleY, middleX + Math.cos(bent) * length / 2, middleY + Math.sin(bent) * length / 2);
        }
      }
    }
    c.stroke();
  });
  return canvas;
};

/* 화소마다 색을 정함. shade(x, y)는 [빨강, 초록, 파랑] */
const paintPixels = shade => {
  const [canvas, c] = createCanvas(SIZE, SIZE, 1), image = c.createImageData(SIZE, SIZE), {data} = image;
  for (let y = 0, i = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, i += 4) {
    [data[i], data[i + 1], data[i + 2]] = shade(x, y);
    data[i + 3] = 255;
  }
  c.putImageData(image, 0, 0);
  return canvas;
};
/* 잔주름이 자잘하게 갈라진 가죽. 칸마다 알갱이가 하나씩 있고, 두 알갱이의 가운데가 골이 됨 */
const paintLeather = () => {
  const count = 116, cell = SIZE / count, wrap = i => (i + count) % count;
  const grains = Array.from({length: count ** 2}, () => [0.2 + 0.6 * random(), 0.2 + 0.6 * random(), random()]);
  return paintPixels((x, y) => {
    const column = Math.floor(x / cell), row = Math.floor(y / cell);
    let nearest = Infinity, next = Infinity, slope = 0, tone = 0;
    for (let i = column - 1; i <= column + 1; i++) for (let j = row - 1; j <= row + 1; j++) {
      const [grainX, grainY, own] = grains[wrap(i) * count + wrap(j)], dx = (i + grainX) * cell - x, dy = (j + grainY) * cell - y, far = Math.hypot(dx, dy);
      if (far < nearest) [next, nearest, slope, tone] = [nearest, far, dx + dy, own];
      else if (far < next) next = far;
    }
    const light = 0.84 + 0.15 * clamp((next - nearest) / 3, 0, 1) + 0.012 * slope + 0.05 * tone;
    return [124 * light, 74 * light, 46 * light];
  });
};
/* 굵기가 고르지 않은 실을 엮은 린넨 */
const paintLinen = () => {
  const thread = 4, yarn = () => {
    const tones = Array.from({length: SIZE / thread}, () => 0.95 + (random() - 0.5) * 0.13 - (random() < 0.05 ? 0.06 : 0));
    return i => tones[Math.floor(i / thread)] * (0.94 + 0.06 * Math.sin((i % thread + 0.5) / thread * Math.PI));
  };
  const warp = yarn(), weft = yarn();
  return paintPixels((x, y) => {
    const isWarpAbove = (Math.floor(x / thread) + Math.floor(y / thread)) % 2;
    const light = (isWarpAbove ? warp(x) * 0.985 : weft(y) * 1.02) + (random() - 0.5) * 0.04;
    return [188 * light, 146 * light, 99 * light];
  });
};
/* TRPG의 전투 지도. 얼룩진 양피지에 한 칸이 길이 1(실물 1인치)인 모눈 */
const paintMap = () => {
  const [canvas, c] = createCanvas(SIZE, SIZE, 1), square = SIZE / TILE;
  c.fillStyle = '#cfbd94';
  c.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < 90; i++) {
    const x = random() * SIZE, y = random() * SIZE, radius = 50 + random() * 150, tone = random() < 0.5 ? '120,85,40' : '255,244,214';
    for (const left of [x - SIZE, x, x + SIZE]) for (const top of [y - SIZE, y, y + SIZE]) {
      if (left < -radius || left > SIZE + radius || top < -radius || top > SIZE + radius) continue;
      const stain = c.createRadialGradient(left, top, 0, left, top, radius);
      stain.addColorStop(0, `rgba(${tone},.1)`);
      stain.addColorStop(1, `rgba(${tone},0)`);
      c.fillStyle = stain;
      c.fillRect(left - radius, top - radius, 2 * radius, 2 * radius);
    }
  }
  for (let i = 0; i < 30000; i++) {
    c.fillStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(60,40,10,.06)';
    c.fillRect(random() * SIZE, random() * SIZE, 2, 2);
  }
  c.fillStyle = 'rgba(84,58,28,.42)';
  for (let i = 0; i < TILE; i++) {
    c.fillRect((i + 0.5) * square - 1, 0, 2.2, SIZE);
    c.fillRect(0, (i + 0.5) * square - 1, SIZE, 2.2);
  }
  return canvas;
};

const PAINTERS = {felt: paintFelt, leather: paintLeather, linen: paintLinen, map: paintMap}, images = {}, maps = {};
const imageOf = ({pattern = 'felt'}) => images[pattern] ||= PAINTERS[pattern]();
/* 무늬에 곱할 색. 펠트가 아니면 무늬에 색이 이미 있음 */
export const tintOf = ({floor, pattern}) => pattern ? new THREE.Color('#fff') : new THREE.Color(floor).multiplyScalar(BRIGHTEN);
/* 천 조각에 무늬를 입힘. scale은 길이 1의 px */
export const layCloth = (c, cloth, width, height, scale) => {
  const tile = TILE * scale;
  c.save();
  if (!cloth.pattern) c.globalCompositeOperation = 'multiply';
  for (let x = 0; x < width; x += tile) for (let y = 0; y < height; y += tile) c.drawImage(imageOf(cloth), x, y, tile, tile);
  c.restore();
};
export const clothMapOf = cloth => {
  const key = cloth.pattern || 'felt';
  if (maps[key]) return maps[key];
  const map = maps[key] = new THREE.CanvasTexture(imageOf(cloth));
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
};
/* 크기가 바뀌어도 무늬는 가운데를 중심으로 그대로 있음 */
export const fitClothMap = (map, width, height) => {
  map.repeat.set(width / TILE, height / TILE);
  map.offset.set(-width / TILE / 2, -height / TILE / 2);
};
