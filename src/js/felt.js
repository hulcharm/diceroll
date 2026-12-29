/* 펠트의 옅은 보풀. 굴리는 상자의 바닥과 천 견본이 같은 무늬를 나눠 씀 */
import {random} from './geometry.js';
import {createCanvas} from './util.js';

const SIZE = 1024, FIBERS = 160, GROUPS = 8; // 보풀은 가로세로 FIBERS개씩, 뭉치지 않게 칸마다 하나
const FELT_TILE = 8; // 무늬 한 장이 덮는 길이
const BRIGHTEN = 1.075; // 무늬를 입히면 어두워지는 만큼 천의 색을 밝힘

let image = null;
const paintFibers = () => {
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
const feltImage = () => image ||= paintFibers();

export const brightened = color => new THREE.Color(color).multiplyScalar(BRIGHTEN);
/* scale은 길이 1의 px */
export const layFelt = (c, width, height, scale) => {
  const tile = FELT_TILE * scale;
  c.save();
  c.globalCompositeOperation = 'multiply';
  for (let x = 0; x < width; x += tile) for (let y = 0; y < height; y += tile) c.drawImage(feltImage(), x, y, tile, tile);
  c.restore();
};
export const createFeltMap = () => {
  const map = new THREE.CanvasTexture(feltImage());
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
};
/* 크기가 바뀌어도 무늬는 가운데를 중심으로 그대로 있음 */
export const fitFeltMap = (map, width, height) => {
  map.repeat.set(width / FELT_TILE, height / FELT_TILE);
  map.offset.set(-width / FELT_TILE / 2, -height / FELT_TILE / 2);
};
