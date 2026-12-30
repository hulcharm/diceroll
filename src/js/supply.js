/* 보관함에서 주사위를 꺼내고 넣음 */
import {BIN_TOP, binOf, pointInBin} from './bins.js';
import {KINDS} from './dice-kinds.js';
import {createRollingDie} from './dice-mesh.js';
import {random, vec} from './geometry.js';
import {dropHeld, gatherHeld, restartHold} from './hold.js';
import {cancelRoll, settle, showIdleText} from './roll.js';
import {countsFor} from './rule-settings.js';
import {sounds} from './sound.js';
import {sim, wake} from './stage.js';
import {MAX_DICE, save, state} from './state.js';
import {flashAlert, hideResult} from './status.js';
import {rack, scene} from './table.js';
import {easeInOut, lerp} from './util.js';

/* ---------- 상자와 보관함 사이를 날아가기 ---------- */
const FLIGHT_TIME = 640;
const flights = [];

export const addMesh = die => {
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
export const moveFlights = elapsed => {
  for (let i = flights.length; i--;) if (moveFlight(flights[i], elapsed)) flights.splice(i, 1);
};
export const hasFlights = () => flights.length > 0;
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

/* ---------- 꺼내고 넣기 ---------- */
const diceChanged = () => {
  restartHold();
  cancelRoll();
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

/* ---------- 규칙에 맞추기 ---------- */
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
