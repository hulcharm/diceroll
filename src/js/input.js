/* 상자를 누르고 미는 손짓. 평소에는 굴리고, 메뉴가 열렸을 때는 주사위를 꺼내고 넣음 */
import {hopDice} from './game.js';
import {isChoosing, toggleHold} from './hold.js';
import {menu, openLogBook, toggleBook} from './menu.js';
import {noteAt} from './notes.js';
import {roll} from './roll.js';
import {closeSample, isSampleOpen, openSample, openedSample, pickSample, sampleAt} from './samples.js';
import {unlockSound} from './sound.js';
import {sim, wake} from './stage.js';
import {isResultShown} from './status.js';
import {putBack, putBackAll, putBackOne, takeOut} from './supply.js';
import {camera, canvas, rack, screenSpeed, toScreen, view} from './table.js';
import {$, app, isUp} from './util.js';

const isEditing = () => app.classList.contains('editing');
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pointOf = event => ({x: event.clientX, y: event.clientY, time: event.timeStamp});

/* ---------- 메뉴가 열렸을 때: 보관함은 꺼내기(오른쪽 버튼은 하나 넣기, 길게 누르면 모두 넣기), 주사위는 넣기 ---------- */
const LONG_PRESS = 550, GRAB_RADIUS = 38;
const raycaster = new THREE.Raycaster();
let held = null;

const releaseHeld = () => {
  clearTimeout(held?.timer);
  held = null;
};
menu.onToggle = releaseHeld;
const nearestDie = (x, y, width, height) => {
  let nearest = null, shortest = GRAB_RADIUS;
  const lifted = sim.dice.filter(die => die.hold && !die.hold.isLeaving && distance(toScreen(die.mesh.position, width, height), {x, y}) < GRAB_RADIUS * die.mesh.scale.x);
  for (const die of lifted.length ? lifted : sim.dice) {
    if (die.flying) continue;
    const gap = distance(toScreen(die.mesh.position, width, height), {x, y});
    if (gap < shortest) { shortest = gap; nearest = die; }
  }
  return nearest;
};
const aim = event => {
  const {left, top, width, height} = canvas.getBoundingClientRect(), x = event.clientX - left, y = event.clientY - top;
  raycaster.setFromCamera({x: x / width * 2 - 1, y: 1 - y / height * 2}, camera);
  return {x, y, width, height};
};
const isBookUp = () => isUp('log-book') || isUp('rule-book');
const hold = event => {
  releaseHeld();
  if (view.progress < 0.98 || event.hasDismissed) return;
  const {x, y, width, height} = aim(event);
  if (isBookUp()) { // 펼친 노트의 바깥을 누르면 노트를 돌려놓기만 함. 탁자의 다른 노트를 누르면 그 노트로 바꿈
    held = {start: pointOf(event), note: noteAt(raycaster), isOutside: true};
    return;
  }
  const sample = sampleAt(x, y, raycaster);
  if (sample || openedSample()) { // 견본이 열려 있으면 다른 곳을 눌러 닫기만 함
    held = {start: pointOf(event), sample, isSample: true};
    return;
  }
  const kind = raycaster.intersectObjects(rack.children, true)[0]?.object.userData.kind;
  const note = kind ? null : noteAt(raycaster);
  const isRight = event.button === 2 || event.button === 0 && event.ctrlKey; // 맥에서는 control을 누른 채 눌러도 오른쪽 버튼
  held = {start: pointOf(event), kind, isRight, note, die: kind || note ? null : nearestDie(x, y, width, height)};
  if (kind) held.timer = setTimeout(() => {
    held = null;
    putBackAll(kind);
  }, LONG_PRESS);
};
const tapSample = sample => {
  if (!sample) closeSample();
  else if (isSampleOpen(sample.name)) {
    pickSample(sample);
    if (sample.name === 'case' && sample.id) hopDice();
  }
  else openSample(sample.name);
  wake();
};
const release = event => {
  const released = held;
  releaseHeld();
  if (!released || distance(released.start, pointOf(event)) > 14) return;
  if (released.isOutside && !released.note) app.dispatchEvent(new Event('putaway'));
  else if (released.isSample) tapSample(released.sample);
  else if (released.kind) (released.isRight ? putBackOne : takeOut)(released.kind);
  else if (released.note) toggleBook(released.note);
  else if (released.die) putBack(released.die);
};

/* ---------- 밀어서 굴리기 ----------
   한 방향으로 움직이는 동안을 '한 획'으로 보고, 획마다 가장 빠른 속도로 한 번 밂. 방향이 60° 넘게 꺾이면 새 획.
   그래서 문지르면 흔들 때처럼 방향이 바뀔 때마다 다시 밂 */
const TAP_TIME = 400, TAP_DISTANCE = 10;
const MIN_STROKE = 24, STROKE_GAP = 70; // px, ms
const SLOWEST = 0.08, SPEED_RANGE = 0.55; // 세기가 0이 되는 속도와, 1이 될 때까지의 범위(m/s)
const trail = []; // 최근 45 ms 동안 지나온 점
let pressed = null, stroke = null, lastKick = -Infinity;

const kickOnce = minSpeed => {
  const now = performance.now();
  if (!stroke || stroke.kicked || stroke.length < MIN_STROKE || stroke.speed < minSpeed || now - lastKick < STROKE_GAP) return;
  stroke.kicked = true;
  lastKick = now;
  roll({x: stroke.x, y: -stroke.y}, (stroke.speed - SLOWEST) / SPEED_RANGE);
};
const follow = point => {
  const moved = distance(point, trail[trail.length - 1]);
  trail.push(point);
  while (trail.length > 2 && point.time - trail[1].time > 45) trail.shift();
  const [from] = trail, length = distance(point, from);
  if (length < 3) return;
  const speed = screenSpeed(length / Math.max(12, point.time - from.time));
  const x = (point.x - from.x) / length, y = (point.y - from.y) / length;
  if (!stroke || x * stroke.x + y * stroke.y < 0.5) {
    kickOnce(0.1);
    stroke = {x, y, speed, length: moved, kicked: false};
  } else {
    stroke.length += moved;
    if (speed > stroke.speed && !stroke.kicked) Object.assign(stroke, {x, y, speed});
  }
  if (speed < stroke.speed * 0.75) kickOnce(0.1); // 가장 빠른 순간을 지났으면 밂
};
const endStroke = () => {
  trail.length = 0;
  pressed = stroke = null;
};

/* 결과 종이는 누르기만 받고, 그 위에서 미는 것은 주사위를 굴림 */
const isOnResult = ({x, y}) => {
  if (!isResultShown() || app.matches('.clean,.flashing,.editing')) return false;
  const {left, right, bottom} = $('result').getBoundingClientRect();
  return x >= left && x <= right && y < bottom + 4;
};
const tap = point => {
  const {left, top, width, height} = canvas.getBoundingClientRect(), die = !isOnResult(point) && nearestDie(point.x - left, point.y - top, width, height);
  if (die && isChoosing()) return toggleHold(die);
  if (isOnResult(point)) openLogBook();
  else app.classList.toggle('clean');
};

canvas.addEventListener('pointerdown', event => {
  if (isEditing() || !event.isPrimary) return;
  if (view.open) return hold(event);
  endStroke();
  pressed = pointOf(event);
  pressed.isTap = true;
  trail.push(pressed);
  try { canvas.setPointerCapture(event.pointerId); } catch { /* 이미 뗀 손가락 */ }
});
canvas.addEventListener('pointermove', event => {
  const point = pointOf(event);
  if (!pressed) {
    const isOnThing = view.open && !held && (({x, y}) => !isBookUp() && sampleAt(x, y, raycaster) || noteAt(raycaster))(aim(event));
    canvas.style.cursor = isOnResult(point) || isOnThing ? 'pointer' : '';
    return;
  }
  if (!event.isPrimary) return;
  if (distance(point, pressed) >= TAP_DISTANCE) pressed.isTap = false;
  follow(point);
});
canvas.addEventListener('pointerup', event => {
  unlockSound();
  if (view.open) return release(event);
  if (!pressed || !event.isPrimary) return;
  const start = pressed, isTap = start.isTap && event.timeStamp - start.time < TAP_TIME && distance(start, pointOf(event)) < TAP_DISTANCE;
  if (!isTap && event.timeStamp - trail[trail.length - 1].time < 90) kickOnce(0.04); // 멈췄다 떼면 밀지 않음
  endStroke();
  if (isTap) tap(start);
});
canvas.addEventListener('pointercancel', event => {
  if (!event.isPrimary) return;
  endStroke();
  releaseHeld();
});
canvas.addEventListener('contextmenu', event => event.preventDefault());
