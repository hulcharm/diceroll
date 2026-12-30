/* 여러 파일이 함께 쓰는 바탕: 상자 속의 주사위들과, 화면을 다시 그려 달라는 부탁 */
import {clamp} from './util.js';

export let sim = null; // 물리 계산. 불러오기 전에는 null
export const setSim = made => { sim = made; };

/* 움직이는 것이 있을 때만 화면을 다시 그림. drawFrame(지난 시간)은 아직 움직이는 것이 있으면 true */
const LONGEST_FRAME = 34; // ms
let drawFrame = () => false, request = 0, lastFrame = 0;
export const onFrame = draw => { drawFrame = draw; };
const nextFrame = now => {
  const elapsed = clamp(now - lastFrame, 0, LONGEST_FRAME);
  request = 0;
  lastFrame = now;
  if (drawFrame(elapsed) && !request) request = requestAnimationFrame(nextFrame);
};
export const wake = () => {
  if (request) return;
  lastFrame = performance.now();
  request = requestAnimationFrame(nextFrame);
};

/* 그려 둔 주사위가 낡았는지. 낡았을 때만 자리와 그림자를 다시 계산함 */
export const drawn = {isStale: true};
export const refreshDice = () => {
  drawn.isStale = true;
  wake();
};
