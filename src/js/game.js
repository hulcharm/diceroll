/* 주사위를 굴리고, 꺼내고, 넣음. 움직이는 것이 있을 때만 화면을 다시 그림 */
import {BIN_TOP, areLidsMoving, binOf, floatBins, moveLids, pointInBin, shadeBins} from './bins.js';
import {fitDesk} from './desk.js';
import {KINDS} from './dice-kinds.js';
import {createRollingDie} from './dice-mesh.js';
import {random, vec} from './geometry.js';
import {afterRoll, beforeRoll, canRoll, dropHeld, gatherHeld, hold, moveHeld, restartHold} from './hold.js';
import {addRecord, nextNumber} from './log-book.js';
import {fitNotes, moveNotes, noteChanged} from './notes.js';
import {DiceSim, STEP, TIME_SCALE} from './physics.js';
import {countsFor, parseRules} from './rules.js';
import {fitSamples, moveSamples, openedSample} from './samples.js';
import {scoreDice} from './score.js';
import {sounds} from './sound.js';
import {MAX_DICE, save, state} from './state.js';
import {flashAlert, hideResult, isResultShown, showAlert, showResult, status} from './status.js';
import {camera, canvas, drawScene, fitTable, followSunlight, measureTable, rack, renderer, scene, updateView, view} from './table.js';
import {moveTilt, onTilt} from './tilt.js';
import {app, clamp, easeInOut, isUp, lerp, prefersReducedMotion} from './util.js';

const FLIGHT_TIME = 640, OPEN_TIME = 520, CLOSE_TIME = 480, HOP_TIME = 260, HOP_HEIGHT = 0.55; // 뜨는 정도는 견본의 주사위와 같음

export let sim = null;
let rolling = false, settling = false; // settling: 굴림이 아니라 바닥에 내려앉는 중
let unspentTime = 0; // 물리 계산으로 아직 쓰지 않은 시간
let diceMoved = true;
let hopped = 1; // 색이 바뀌어 한번 떴다가 내려오는 정도(0..1). 1이면 바닥에 있음
const flights = []; // 상자와 보관함 사이를 날아가는 주사위

export const isRolling = () => rolling;

/* ---------- 알림 ---------- */
status.idleText = () => sim?.dice.length ? '' : '주사위를 선택하십시오';
export const showIdleText = () => {
  if (!rolling && !settling && !isResultShown()) showAlert(status.idleText());
};

/* ---------- 화면 ---------- */
const render = () => {
  updateView();
  if (diceMoved) {
    diceMoved = false;
    renderer.shadowMap.needsUpdate = true;
    const hop = HOP_HEIGHT * Math.sin(Math.PI * hopped);
    for (const die of sim.dice) {
      if (die.flying || die.hold) continue;
      const {x, y, z} = die.body.translation();
      die.mesh.position.set(x, y, z + hop);
      die.mesh.quaternion.copy(sim.rotationOf(die));
    }
  }
  shadeBins();
  drawScene();
};
export const resizeTable = () => {
  const isHidden = !canvas.clientWidth || !canvas.clientHeight;
  if (isHidden || !sim || app.classList.contains('editing')) return; // 자판 때문에 화면이 줄어도 상자는 그대로 둠
  fitTable();
  fitDesk();
  fitSamples();
  fitNotes();
  const {width, height} = measureTable();
  sim.setBox(width, height);
  diceMoved = true;
  render();
};

export const refreshDice = () => {
  diceMoved = true;
  wake();
};
let request = 0, lastFrame = 0;
export const wake = () => {
  if (request) return;
  lastFrame = performance.now();
  request = requestAnimationFrame(drawFrame);
};
const drawFrame = now => {
  const elapsed = clamp(now - lastFrame, 0, 34);
  request = 0;
  lastFrame = now;
  if (rolling || settling || flights.length || hopped < 1) diceMoved = true;
  moveHop(elapsed);
  const heldMoving = moveHeld(elapsed);
  const stopped = (rolling || settling) && stepPhysics(elapsed);
  const viewMoving = moveView(elapsed), lidsMoving = moveLids(elapsed), samplesMoving = moveSamples(elapsed), notesMoving = moveNotes(elapsed);
  const isBusy = isUp('log-book') || isUp('rule-book') || openedSample(); // 읽거나 고르는 동안에는 시야를 가만히 둠
  const {isMoving: tiltMoving, hasLightMoved} = moveTilt(elapsed, easeInOut(view.progress), view.open && !isBusy);
  if (hasLightMoved) followSunlight();
  updateView();
  const binsMoving = floatBins(elapsed);
  moveFlights(elapsed);
  sounds.diceHit(sim.impacts);
  sim.impacts = [];
  render();
  if (stopped) {
    const wasRoll = rolling;
    rolling = settling = false;
    if (wasRoll) finishRoll();
  }
  const busy = heldMoving || hopped < 1 || rolling || settling || viewMoving || tiltMoving || binsMoving || lidsMoving || samplesMoving || notesMoving || flights.length || areLidsMoving();
  if (busy && !request) request = requestAnimationFrame(drawFrame);
};
onTilt(() => { if (sim) wake(); });
/* 모든 주사위가 함께 떴다가 내려옴. 겉보기만 움직이고 결과에는 영향이 없음 */
export const hopDice = () => {
  if (prefersReducedMotion() || rolling) return;
  hopped = 0;
  wake();
};
const moveHop = elapsed => {
  if (hopped === 1) return;
  hopped = Math.min(1, hopped + elapsed / HOP_TIME);
  if (hopped < 1) return;
  sim.dice.filter(die => !die.flying).slice(0, 3)
    .forEach(({kind}, i) => sim.impacts.push({surface: 'floor', kind, speed: 0.25, slide: 0, side: 0, time: i * 0.012}));
};
/* 모두 멈췄으면 true */
const stepPhysics = elapsed => {
  unspentTime += elapsed / 1000 * TIME_SCALE;
  while (unspentTime >= STEP) {
    unspentTime -= STEP;
    if (sim.step()) return true;
  }
  return false;
};
const moveView = elapsed => {
  const target = view.open ? 1 : 0;
  if (view.progress === target) return false;
  view.progress = clamp(view.progress + (view.open ? elapsed / OPEN_TIME : -elapsed / CLOSE_TIME), 0, 1);
  return view.progress !== target;
};

/* ---------- 굴리기 ---------- */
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
const settle = () => {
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
  if (!rolling && !settling && floats) settle();
};

/* ---------- 꺼내고 넣기 ---------- */
const addMesh = die => {
  die.mesh = createRollingDie(die.kind);
  die.mesh.castShadow = die.mesh.receiveShadow = true;
  scene.add(die.mesh);
};
const startFlight = (die, toTable) => {
  const {x, y, z} = die.body.translation();
  flights.push({
    die, toTable, progress: 0, holdsLid: true,
    tablePosition: vec(x, y, z), tableRotation: sim.rotationOf(die),
    axis: vec(random() - 0.5, random() - 0.5, random() - 0.5).normalize(),
  });
  binOf(die.kind).users++;
  die.flying = true;
  if (toTable) die.mesh.scale.setScalar(0.001);
  wake();
};
const moveFlights = elapsed => {
  for (let i = flights.length; i--;) if (moveFlight(flights[i], elapsed)) flights.splice(i, 1);
};
/* 도착했으면 true */
const moveFlight = (flight, elapsed) => {
  const {die, toTable, tablePosition, tableRotation, axis} = flight, {kind, mesh} = die, bin = binOf(kind);
  flight.progress = Math.min(1, flight.progress + elapsed / FLIGHT_TIME);
  const inBin = toTable ? 1 - flight.progress : flight.progress; // 0은 상자, 1은 보관함 속
  const small = 0.1 * rack.scale.x, aboveBin = pointInBin(kind, BIN_TOP + 0.42, -0.2);
  if (inBin < 0.8) {
    const t = easeInOut(inBin / 0.8);
    mesh.position.copy(tablePosition).lerp(aboveBin, t);
    mesh.position.z += Math.sin(Math.PI * t) * 1.6;
    mesh.scale.setScalar(lerp(1, small, t));
    mesh.quaternion.setFromAxisAngle(axis, t * 5).multiply(tableRotation);
  } else {
    mesh.position.copy(aboveBin).lerp(pointInBin(kind, 0.16, -0.04), (inBin - 0.8) / 0.2);
    mesh.scale.setScalar(small);
  }
  if (flight.holdsLid && flight.progress >= (toTable ? 0.4 : 1)) {
    flight.holdsLid = false;
    bin.users--;
  }
  if (flight.progress < 1) return false;
  if (toTable) {
    mesh.scale.setScalar(1);
    die.flying = false;
    sim.impacts.push({surface: 'floor', kind, speed: 0.5, slide: 0, side: 0, time: 0});
    if (!die.hasRoom) settle();
  } else {
    scene.remove(mesh);
    sounds.diceStored();
    bin.clicks = true;
  }
  return true;
};
const diceChanged = () => {
  restartHold();
  if (rolling) { // 굴리는 도중에 넣고 빼면 그 굴림은 무효
    sim.moving = false;
    settle();
  }
  hideResult();
  save();
  showIdleText();
};
export const takeOut = kind => {
  gatherHeld();
  if (sim.dice.length >= MAX_DICE) return flashAlert('주사위가 가득 찼습니다');
  const die = sim.add(kind);
  addMesh(die);
  state.counts[kind]++;
  startFlight(die, true);
  diceChanged();
};
export const putBack = die => {
  gatherHeld();
  if (die.flying || !sim.dice.includes(die)) return;
  dropHeld(die);
  startFlight(die, false);
  sim.remove(die);
  state.counts[die.kind]--;
  diceChanged();
  settle();
};
/* 가장 나중에 꺼낸 것을 넣음. 없으면 그대로 */
export const putBackOne = kind => {
  const die = sim.dice.filter(die => die.kind === kind && !die.flying).pop();
  if (die) putBack(die);
};
export const putBackAll = kind => {
  sim.dice.filter(die => die.kind === kind && !die.flying).forEach((die, i) => setTimeout(putBack, i * 70, die));
};

/* 규칙에 쓸 주사위로 바꿈. 손으로 고를 때처럼 하나씩, 필요 없는 것을 먼저 넣고 모자란 것을 꺼냄 */
let changes = [], changeTimer = 0;
const PUT_DELAY = 110, TAKE_DELAY = 130, TURNOVER_DELAY = 260;
const nextChange = () => {
  const change = changes.shift();
  if (!change) return;
  change.run();
  changeTimer = setTimeout(nextChange, change.delay);
};
export const changeDiceFor = (usage, delay) => {
  finishDiceChange();
  const counts = countsFor(usage, state.counts, MAX_DICE), extraOf = kind => counts[kind] - state.counts[kind];
  const repeat = (kind, count, change) => Array.from({length: Math.max(0, count)}, () => ({run: () => change(kind), delay: change === putBackOne ? PUT_DELAY : TAKE_DELAY}));
  const puts = KINDS.flatMap(kind => repeat(kind, -extraOf(kind), putBackOne)), takes = KINDS.flatMap(kind => repeat(kind, extraOf(kind), takeOut));
  if (puts.length && takes.length) puts[puts.length - 1].delay = TURNOVER_DELAY;
  changes = [...puts, ...takes];
  changeTimer = setTimeout(nextChange, delay);
};
/* 바꾸던 것이 남아 있으면 한꺼번에 마침 */
export const finishDiceChange = () => {
  clearTimeout(changeTimer);
  changes.splice(0).forEach(change => change.run());
};

/* 물리 엔진을 불러온 다음 한 번 부름 */
export const startGame = () => {
  const {width, height} = measureTable();
  sim = new DiceSim();
  sim.setBox(width, height);
  resizeTable();
  sim.reset(KINDS.flatMap(kind => Array(state.counts[kind]).fill(kind)));
  sim.dice.forEach(addMesh);
  showIdleText();
  diceMoved = true;
  render();
};
