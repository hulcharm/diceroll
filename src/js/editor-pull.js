/* 규칙 적는 화면을 아래로 밀면 들고 있던 종이가 손가락을 따라 내려옴. 충분히 내리면 저장하고, 덜 내리면 다시 들림 */
import {askToDelete, coverPage, dragSheet, grabSheet, howRaised, springBack} from './rule-editor.js';
import {$, app, clamp} from './util.js';

const book = $('rule-book'), editor = $('editor');
let pull = null;
let leftToBrowser = false; // 이번 손짓은 글자 고르기에 맡김
let touchedBlank = false;

const startPull = (x, y, event) => {
  if (howRaised() !== 1 || !event.target.closest?.('#app') || event.target.closest('.sticky-note,#manual')) return;
  pull = {x, y, lastY: y, time: event.timeStamp, speed: 0, active: false, scrollFrom: null};
};
/* 종이를 내리는 중이면 true */
const movePull = (x, y, event) => {
  if (!pull) return false;
  const dx = x - pull.x, dy = y - pull.y, elapsed = event.timeStamp - pull.time;
  if (!pull.active) {
    if (Math.hypot(dx, dy) < 8) return false;
    if (Math.abs(dx) > Math.abs(dy) || elapsed > 350) { // 옆으로 밀거나, 오래 눌렀다 미는 것은 글자를 고르는 동작
      leftToBrowser = !!event.target.closest?.('input,textarea');
      pull = null;
      return false;
    }
    const overflows = editor.scrollHeight > editor.clientHeight + 1 && (dy < 0 || editor.scrollTop > 0);
    if (event.target.closest?.('#editor') && overflows) pull.scrollFrom = editor.scrollTop;
    pull.active = true;
    askToDelete(false);
    grabSheet();
  }
  if (pull.scrollFrom !== null) {
    editor.scrollTop = pull.scrollFrom - dy;
    return true;
  }
  if (elapsed > 0) {
    pull.speed = 0.6 * (y - pull.lastY) / elapsed + 0.4 * pull.speed;
    pull.lastY = y;
    pull.time = event.timeStamp;
  }
  dragSheet(1 - clamp(dy / (book.offsetHeight * 1.1), 0, 1));
  return true;
};
const endPull = (event, {released = true} = {}) => {
  const ended = pull;
  pull = null;
  if (!ended?.active || howRaised() === null) return false;
  if (ended.scrollFrom !== null) return true;
  const speed = event.timeStamp - ended.time > 90 ? 0 : ended.speed, lowered = 1 - howRaised();
  const farEnough = lowered > 0.04 && (speed > 0.45 || lowered > 0.33 && speed > -0.2);
  if (!(released && farEnough && coverPage())) springBack();
  return true;
};
const isEditing = () => app.classList.contains('editing');
const onlyTouch = event => event.touches.length === 1 ? event.touches[0] : null;
const block = event => { if (event.cancelable) event.preventDefault(); };
addEventListener('touchstart', event => {
  leftToBrowser = touchedBlank = false;
  if (!isEditing()) return;
  const touch = onlyTouch(event);
  if (!touch) {
    endPull(event, {released: false});
    return block(event);
  }
  startPull(touch.clientX, touch.clientY, event);
  if (event.target.closest?.('input,textarea,button,.sticky-note,#manual')) return;
  touchedBlank = true;
  block(event); // 빈 자리에서 시작한 손짓은 처음부터 브라우저에 넘기지 않음
}, {passive: false});
addEventListener('touchmove', event => { // 화면이 통째로 밀리지 않게 함
  if (!isEditing()) return;
  const touch = onlyTouch(event);
  if (touch) movePull(touch.clientX, touch.clientY, event);
  if (!leftToBrowser) block(event);
}, {passive: false});
addEventListener('touchend', event => {
  if (endPull(event)) block(event);
  else if (touchedBlank) document.activeElement?.blur();
  touchedBlank = false;
}, {passive: false});
addEventListener('touchcancel', event => endPull(event, {released: false}));
addEventListener('pointerdown', event => {
  const onField = event.target.closest?.('input,textarea,button');
  if (event.pointerType === 'mouse' && !event.button && isEditing() && !onField) startPull(event.clientX, event.clientY, event);
});
addEventListener('pointermove', event => { if (event.pointerType === 'mouse') movePull(event.clientX, event.clientY, event); });
addEventListener('pointerup', event => { if (event.pointerType === 'mouse') endPull(event); });
