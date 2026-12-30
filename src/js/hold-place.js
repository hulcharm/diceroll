/* 고정한 주사위와 버튼을 화면 왼쪽의 어디에, 얼마나 크게 둘지 정함. 단위는 px */
import {clamp} from './util.js';

const LEFT = 12, LARGEST = 74, SMALLEST = 38, SHRINK_STEP = 6, GAP = 4;
const BUTTON = 52, BUTTON_GAP = 16;

/* 왼쪽 가장자리에 붙인 채, 바닥의 주사위를 가리지 않는 높이를 찾음. 순서는 지키고, 가운데에서 가장 덜 벗어나게 함 */
const COVERED = 1e5; // 바닥의 주사위 하나를 가리는 값. 옮기는 거리(px)보다 늘 큼
const placeColumns = ({count, size, columns, height, top, bottom, spots}) => {
  const step = 4, covers = (wide, y, high) => spots.reduce((sum, spot) =>
    sum + (spot.x - spot.reach < LEFT + wide && spot.x + spot.reach > LEFT && spot.y - spot.reach < y + high && spot.y + spot.reach > y ? 1 : 0), 0);
  const rows = Math.ceil(count / columns), items = [...Array(rows).fill(size), BUTTON];
  const gapBefore = k => k === rows && rows ? BUTTON_GAP : GAP;
  const total = items.reduce((sum, high, k) => sum + high + gapBefore(k), 0), middle = clamp((height - total) / 2, top, Math.max(top, bottom - total));
  const places = Math.max(1, Math.floor((bottom - top) / step));
  /* 앞의 것들을 놓은 가장 싼 방법에 하나씩 더함 */
  let best = Array(places + 1).fill(0), from = [], ideal = middle, previousHigh = 0;
  for (const [k, high] of items.entries()) {
    const wide = k === rows ? Math.max(size, BUTTON) : size * columns, gap = gapBefore(k), next = Array(places + 1).fill(Infinity), came = Array(places + 1).fill(-1);
    if (k) ideal += previousHigh + gap;
    let cheapest = Infinity, cheapestAt = -1, scanned = 0;
    for (let i = 0; i <= places; i++) {
      const y = top + i * step;
      for (; scanned <= places && (from.length ? top + scanned * step + previousHigh + gap <= y : scanned <= i); scanned++) {
        if (best[scanned] < cheapest) [cheapest, cheapestAt] = [best[scanned], scanned];
      }
      if (y + high > bottom || cheapest === Infinity) continue;
      next[i] = cheapest + Math.abs(y - ideal) + COVERED * covers(wide, y, high);
      came[i] = cheapestAt;
    }
    from.push(came);
    best = next;
    previousHigh = high;
  }
  const cost = Math.min(...best);
  if (cost === Infinity) return null;
  const ys = [];
  for (let k = items.length, at = best.indexOf(cost); k--;) { ys[k] = top + at * step; at = from[k][at]; }
  return {size, rows, columns, ys, covered: Math.floor(cost / COVERED)};
};
/* 옮겨도 가리거나 한 줄에 들어가지 않으면 크기를 줄임. 가리는 것이 가장 적은 것 가운데 줄이 적은 것, 그중 큰 것을 고름 */
const choosePlan = area => {
  let best = null;
  for (let size = LARGEST; size >= SMALLEST && !(best?.covered === 0 && best.columns === 1); size -= SHRINK_STEP) {
    let plan = null;
    for (let columns = 1; !plan && columns <= Math.max(1, area.count); columns++) plan = placeColumns({...area, size, columns});
    if (plan && (!best || (plan.covered - best.covered || plan.columns - best.columns) < 0)) best = plan;
  }
  return best;
};
/* count개를 화면의 top과 bottom 사이에 둠. spots는 가리지 말아야 할 것들 {x, y, reach}. 놓을 수 없으면 null */
export const placeHeld = area => {
  const plan = choosePlan(area);
  if (!plan) return null;
  const {size, rows, ys} = plan;
  return {
    dice: Array.from({length: area.count}, (_, i) => ({x: LEFT + (Math.floor(i / rows) + 0.5) * size, y: ys[i % rows] + size / 2})),
    scale: size / LARGEST,
    button: {x: LEFT + Math.max(0, (size - BUTTON) / 2), y: ys[rows]},
  };
};
