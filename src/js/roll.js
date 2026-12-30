/* 주사위를 굴리고, 멈추면 결과를 냄 */
import {afterRoll, beforeRoll, canRoll, gatherHeld} from './hold.js';
import {addRecord, nextNumber} from './log-book.js';
import {noteChanged} from './notes.js';
import {STEP, TIME_SCALE} from './physics.js';
import {parseRules} from './rules.js';
import {scoreDice} from './score.js';
import {sim, wake} from './stage.js';
import {state} from './state.js';
import {isResultShown, showAlert, showResult, status} from './status.js';
import {view} from './table.js';
import {app, clamp} from './util.js';

let rolling = false, settling = false; // settling: 굴림이 아니라 바닥에 내려앉는 중
let unspentTime = 0; // 물리 계산으로 아직 쓰지 않은 시간

export const isRolling = () => rolling;
export const isMoving = () => rolling || settling;

status.idleText = () => sim?.dice.length ? '' : '주사위를 선택하십시오';
export const showIdleText = () => {
  if (!isMoving() && !isResultShown()) showAlert(status.idleText());
};

/* direction은 화면에서 쏠리는 방향, strength는 0..1 */
export const roll = (direction, strength) => {
  if (!sim?.dice.length || view.open || sim.dice.some(die => die.flying) || !canRoll()) return;
  if (settling) {
    settling = false;
    sim.moving = false;
  }
  if (!rolling) {
    showAlert('');
    beforeRoll();
  }
  sim.kick(direction, clamp(strength, 0, 1));
  if (rolling) return;
  rolling = true;
  unspentTime = 0;
  wake();
};
/* 고른 규칙. 기본 규칙이면 null이고, 합만 보임 */
const activeRules = () => {
  const chosen = state.rules[state.selectedRule], rules = chosen ? parseRules(chosen.text) : [];
  return rules.length ? rules : null;
};
const finishRoll = () => {
  app.classList.remove('clean');
  if (sim.result !== 'ok') afterRoll(false);
  if (sim.result === 'weak') return showAlert('회전수가 부족합니다');
  if (sim.result === 'stuck') return showAlert('기댄 주사위가 있습니다');
  gatherHeld();
  const record = scoreDice(sim.dice.map(die => ({kind: die.kind, value: die.value, ...die.hold && {held: true}})), activeRules());
  showResult(record, nextNumber());
  afterRoll(true);
  addRecord(record);
  noteChanged('log');
};
export const settle = () => {
  rolling = false;
  settling = sim.dice.length > 0;
  if (!settling) return;
  sim.settle();
  unspentTime = 0;
  wake();
};
/* 처음 자세로 떠 있던 주사위를 바닥에 내려놓음 */
export const landFloatingDice = () => {
  const floats = sim.dice.some(die => die.body.translation().z > die.radius + 0.2);
  if (!isMoving() && floats) settle();
};
/* 굴리는 도중에 주사위를 넣고 빼면 그 굴림은 무효 */
export const cancelRoll = () => {
  if (!rolling) return;
  sim.moving = false;
  settle();
};
/* 물리를 지난 시간만큼 계산함. 모두 멈췄으면 true */
export const moveDice = elapsed => {
  if (!isMoving()) return false;
  unspentTime += elapsed / 1000 * TIME_SCALE;
  while (unspentTime >= STEP) {
    unspentTime -= STEP;
    if (sim.step()) return true;
  }
  return false;
};
/* 모두 멈췄을 때 부름 */
export const endMoving = () => {
  const wasRoll = rolling;
  rolling = settling = false;
  if (wasRoll) finishRoll();
};
