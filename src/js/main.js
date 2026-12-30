/* 시작 */
import './editor-pull.js';
import './input.js';
import './menu.js';
import {buildBins} from './bins.js';
import {resizeTable, startGame} from './game.js';
import {followRule} from './hold.js';
import {applyLook} from './look.js';
import {startMotion} from './motion.js';
import {buildNotes} from './notes.js';
import {DICE_STYLES} from './palette.js';
import {loadPhysics} from './physics.js';
import {buildSamples} from './samples.js';
import {showAlert} from './status.js';
import {canvas, warmUp} from './table.js';
import {$} from './util.js';

const FONT_WAIT = 4000, PAINT_WAIT = 200;
const loadNumberFonts = () => Promise.race([
  Promise.all(['900 40px Nunito', ...DICE_STYLES.flatMap(({font}) => font ? font.replace('$', 40) : [])].map(font => document.fonts.load(font, '0123456789').catch(() => {}))),
  new Promise(resolve => setTimeout(resolve, FONT_WAIT)),
]);

/* 화면이 한 번 그려질 때까지 기다림. 가려진 탭에서는 그려지지 않으므로 오래 기다리지 않음 */
const nextPaint = () => new Promise(resolve => {
  requestAnimationFrame(() => setTimeout(resolve));
  setTimeout(resolve, PAINT_WAIT);
});

addEventListener('focusout', () => scrollTo(0, 0)); // 자판이 밀어 올린 화면을 되돌림
startMotion();
try {
  await loadPhysics();
  await loadNumberFonts();
  await nextPaint(); // 아래는 화면이 멈추는 일이므로, '불러오는 중'이 보인 다음에 시작함
  applyLook();
  startGame();
  /* 메뉴를 처음 열 때 멈칫하지 않도록 미리 다 만들어 둠 */
  buildBins();
  buildSamples();
  buildNotes();
  warmUp();
  followRule();
  new ResizeObserver(resizeTable).observe(canvas);
} catch (error) {
  showAlert(`물리 엔진을 불러오지 못했습니다. 페이지를 새로 고쳐 주십시오. (${error?.message || error})`);
}
$('loading').remove();
