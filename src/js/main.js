/* 시작 */
import './input.js';
import './menu.js';
import {prepareBins} from './bins.js';
import {resizeTable, startGame} from './game.js';
import {applyLook} from './look.js';
import {startMotion} from './motion.js';
import {loadPhysics} from './physics.js';
import {buildSamples} from './samples.js';
import {showAlert} from './status.js';
import {canvas} from './table.js';

const FONT_WAIT = 4000, SAMPLES_DELAY = 1100; // 보관함을 다 만든 다음
const loadNumberFont = () => Promise.race([
  document.fonts.load('900 40px Nunito', '0123456789').catch(() => {}),
  new Promise(resolve => setTimeout(resolve, FONT_WAIT)),
]);

addEventListener('focusout', () => scrollTo(0, 0)); // 자판이 밀어 올린 화면을 되돌림
startMotion();
try {
  await loadPhysics();
  await loadNumberFont();
  applyLook();
  startGame();
  prepareBins();
  setTimeout(buildSamples, SAMPLES_DELAY);
  new ResizeObserver(resizeTable).observe(canvas);
} catch (error) {
  showAlert(`물리 엔진을 불러오지 못했습니다. 페이지를 새로 고쳐 주십시오. (${error?.message || error})`);
}
