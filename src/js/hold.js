/* 주사위 고정 모드. '다시 굴리기'가 적힌 규칙을 고르면 켜짐. 굴릴 때마다 남길 주사위를 골라 띄워 두고, 나머지만 다시 굴림 */
import {readingDirection, shapeOf, vec} from './geometry.js';
import {followDie, lightUp, putOut} from './hold-light.js';
import {button, showHold, topOfPanel} from './hold-panel.js';
import {placeHeld} from './hold-place.js';
import {parseRules} from './rules.js';
import {refreshDice, sim, wake} from './stage.js';
import {state} from './state.js';
import {hideResult} from './status.js';
import {camera, canvas, pixelsToUnits, toScreen} from './table.js';
import {$, clamp} from './util.js';

const CEILING = 5, EDGE = 10; // 굴리는 공간의 높이, 결과 종이나 창과 띄울 거리(px)
const MOVE = 105, FADE = 130; // 띄운 주사위가 자리로 가는 시간, 빛이 켜지고 꺼지는 시간(ms)

/* total은 굴릴 수 있는 횟수. 0이면 이 모드가 꺼져 있고, Infinity면 세지 않음
   phase는 'ready'(굴릴 수 있음), 'rolling', 'choose'(고정할 것을 고름), 'over' */
const hold = {total: 0, used: 0, phase: 'ready', held: []};
const returning = []; // 제자리로 내려가는 주사위

export const canRoll = () => hold.phase === 'ready' || hold.phase === 'rolling';
export const isChoosing = () => hold.phase === 'choose';
const looseDice = () => sim.dice.filter(die => !die.hold);
const diceOnFloor = () => sim.dice.filter(die => !die.hold || die.hold.isLeaving);

/* ---------- 자리 정하기 ---------- */
/* 숫자가 똑바로 서게 돌린 자세 */
const uprightOf = (die, rotation) => {
  const {faces} = shapeOf(die.kind), isPointed = readingDirection(die.kind) < 0;
  const face = faces.find(({value}) => value === die.value), other = faces.find(one => one !== face);
  const mark = (isPointed ? other.normal.clone().negate() : face.up.clone()).applyQuaternion(rotation);
  return new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), Math.PI / 2 - Math.atan2(mark.y, mark.x)).multiply(rotation);
};
const arrange = () => {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const spots = diceOnFloor().map(die => {
    const {x, y, z} = die.hold?.position || die.body.translation();
    return {...toScreen(vec(x, y, z), width, height), reach: die.radius / pixelsToUnits(camera.position.z) * 0.82};
  });
  const places = placeHeld({count: hold.held.length, height, top: $('result').offsetHeight + EDGE, bottom: topOfPanel() - EDGE, spots});
  if (!places) return;
  button.style.left = `${places.button.x}px`;
  button.style.top = `${places.button.y}px`;
  hold.held.forEach((die, i) => {
    const {x, y} = places.dice[i], z = CEILING + die.radius + 0.15, unit = pixelsToUnits(camera.position.z - z);
    die.hold.position = vec((x - width / 2) * unit, (height / 2 - y) * unit, z);
    die.hold.scale = places.scale;
  });
};

/* ---------- 고르기 ---------- */
/* 돌아갈 자리에 다른 주사위가 와 있으면 가장 가까운 빈자리로 감 */
const homeFor = die => {
  const {home} = die.hold, {maxX, maxY} = sim.room(die.radius, 0.05);
  const others = diceOnFloor().filter(other => other !== die).map(other => ({...(other.hold?.position || other.body.translation()), radius: other.radius}));
  home.x = clamp(home.x, -maxX, maxX);
  home.y = clamp(home.y, -maxY, maxY);
  const fits = (x, y) => others.every(other => Math.hypot(other.x - x, other.y - y) > other.radius + die.radius);
  if (fits(home.x, home.y)) return home.clone();
  for (let far = 0.2; far < 20; far += 0.2) for (let i = 0; i < 24; i++) {
    const x = home.x + Math.cos(i * Math.PI / 12) * far, y = home.y + Math.sin(i * Math.PI / 12) * far;
    if (Math.abs(x) <= maxX && Math.abs(y) <= maxY && fits(x, y)) return vec(x, y, home.z);
  }
  return home.clone();
};
const pick = die => {
  const {x, y, z} = die.body.translation(), rotation = sim.rotationOf(die);
  die.hold = {home: vec(x, y, z), homeTurn: rotation, turn: uprightOf(die, rotation), position: null, scale: 1, light: lightUp(die), isLeaving: false, fade: 0};
  die.body.setEnabled(false);
  die.mesh.castShadow = false;
  hold.held.push(die);
};
const letGo = die => {
  hold.held.splice(hold.held.indexOf(die), 1);
  die.hold.isLeaving = true;
  die.hold.position = homeFor(die);
  die.hold.turn = die.hold.homeTurn;
  die.hold.scale = 1;
  returning.push(die);
};
export const toggleHold = die => {
  if (!isChoosing() || die.hold?.isLeaving) return;
  if (die.hold) letGo(die); else pick(die);
  arrange();
  showHold(hold);
  refreshDice();
};
/* 굴리는 동안 빼 둔 것을 되돌림 */
export const gatherHeld = () => {
  for (const die of hold.held) if (!sim.dice.includes(die)) sim.dice.push(die);
};
/* 처음부터. 고정한 것도 모두 풂 */
export const restartHold = () => {
  gatherHeld();
  [...hold.held].forEach(letGo);
  Object.assign(hold, {used: 0, phase: 'ready'});
  showHold(hold);
  if (returning.length) refreshDice();
};
/* 보관함에 넣기 전에, 띄워 둔 주사위를 그 자리에서 놓음 */
export const dropHeld = die => {
  if (!die.hold) return;
  if (die.hold.isLeaving) returning.splice(returning.indexOf(die), 1); else hold.held.splice(hold.held.indexOf(die), 1);
  die.hold.position = die.mesh.position.clone();
  land(die);
};
/* 고른 규칙에 맞춰 모드를 켜거나 끔. 규칙이 그대로면 하던 것을 이어 감 */
let ruleText = null;
export const followRule = () => {
  const text = state.rules[state.selectedRule]?.text || '';
  if (text === ruleText) return;
  ruleText = text;
  const rerolls = parseRules(text).find(rule => rule.rerolls)?.rerolls || 0;
  hold.total = rerolls && rerolls + 1;
  if (sim) restartHold(); else showHold(hold);
};
button.onclick = () => {
  if (hold.phase === 'over') {
    hideResult();
    return restartHold();
  }
  if (looseDice().length) hold.phase = 'ready'; else Object.assign(hold, {phase: 'over', used: hold.total}); // 굴릴 것이 없으면 남은 기회를 버림
  showHold(hold);
};

/* ---------- 굴리기의 앞뒤 ---------- */
/* 띄운 주사위는 물리 계산에서 뺌 */
export const beforeRoll = () => {
  returning.splice(0).forEach(land);
  if (!hold.total) return;
  hold.phase = 'rolling';
  sim.dice = looseDice();
  showHold(hold);
};
/* isCounted가 아니면 인정되지 않은 굴림이므로 기회가 줄지 않음 */
export const afterRoll = isCounted => {
  gatherHeld();
  if (!hold.total) return;
  if (isCounted) hold.used++;
  hold.phase = !isCounted ? 'ready' : hold.used >= hold.total ? 'over' : 'choose';
  arrange();
  button.getBoundingClientRect(); // 화면 밖에서 먼저 높이를 맞추고 들어오게 함
  showHold(hold);
  wake();
};

const land = die => {
  const {position, light} = die.hold;
  die.body.setTranslation({x: position.x, y: position.y, z: position.z}, false);
  die.body.setEnabled(true);
  die.mesh.castShadow = true;
  die.mesh.scale.setScalar(1);
  putOut(die, light);
  die.hold = null;
};
/* 자리로 조금씩 다가감. 도착했으면 true */
const approach = ({mesh, hold: {position, turn, scale}}, elapsed) => {
  const hasArrived = mesh.position.distanceTo(position) < 0.012 && mesh.quaternion.angleTo(turn) < 0.01 && Math.abs(mesh.scale.x - scale) < 0.004;
  const share = hasArrived ? 1 : 1 - Math.exp(-elapsed / MOVE);
  mesh.position.lerp(position, share);
  mesh.quaternion.slerp(turn, share);
  mesh.scale.setScalar(mesh.scale.x + (scale - mesh.scale.x) * share);
  return hasArrived;
};
/* 아직 움직이면 true. 풀린 주사위는 빛과 윤곽선이 다 꺼진 다음에 내려감 */
export const moveHeld = elapsed => {
  let isMoving = false, isLanding = false;
  for (const die of [...hold.held, ...returning]) {
    const {light, isLeaving} = die.hold;
    const fade = die.hold.fade = clamp(die.hold.fade + (isLeaving ? -elapsed : elapsed) / FADE, 0, 1), isWaiting = isLeaving && fade > 0;
    const hasArrived = !isWaiting && approach(die, elapsed);
    followDie(die, light, fade);
    if (!hasArrived || !isLeaving && fade < 1) isMoving = true;
    if (!isLeaving || isWaiting) continue;
    die.mesh.castShadow = isLanding = true;
    if (!hasArrived) continue;
    returning.splice(returning.indexOf(die), 1);
    land(die);
  }
  if (isLanding) refreshDice();
  return isMoving;
};
addEventListener('resize', () => setTimeout(() => {
  showHold(hold);
  if (sim && hold.held.length) { arrange(); wake(); }
}, 60));
