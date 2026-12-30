/* 앱을 시작하고, 프레임마다 움직이는 것을 모두 움직여 그림 */
import {areLidsMoving, floatBins, moveLids, shadeBins} from './bins.js';
import {fitDesk} from './desk.js';
import {KINDS} from './dice-kinds.js';
import {moveHeld} from './hold.js';
import {fitNotes, moveNotes} from './notes.js';
import {DiceSim} from './physics.js';
import {endMoving, isMoving, isRolling, moveDice, showIdleText} from './roll.js';
import {fitSamples, moveSamples, openedSample} from './samples.js';
import {sounds} from './sound.js';
import {drawn, onFrame, setSim, sim, wake} from './stage.js';
import {state} from './state.js';
import {addMesh, hasFlights, moveFlights} from './supply.js';
import {canvas, drawScene, fitTable, followSunlight, measureTable, renderer, updateView, view} from './table.js';
import {moveTilt, onTilt} from './tilt.js';
import {app, clamp, easeInOut, isUp, prefersReducedMotion} from './util.js';

const OPEN_TIME = 520, CLOSE_TIME = 480;

/* ---------- 그리기 ---------- */
const render = () => {
  updateView();
  if (drawn.isStale) {
    drawn.isStale = false;
    renderer.shadowMap.needsUpdate = true;
    placeDice();
  }
  shadeBins();
  drawScene();
};
const placeDice = () => {
  const hop = HOP_HEIGHT * Math.sin(Math.PI * hopped);
  for (const die of sim.dice) {
    if (die.flying || die.hold) continue;
    const {x, y, z} = die.body.translation();
    die.mesh.position.set(x, y, z + hop);
    die.mesh.quaternion.copy(sim.rotationOf(die));
  }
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
  drawn.isStale = true;
  render();
};

/* ---------- 움직이기 ---------- */
onFrame(elapsed => {
  if (isMoving() || hasFlights() || hopped < 1) drawn.isStale = true;
  moveHop(elapsed);
  const heldMoving = moveHeld(elapsed), stopped = moveDice(elapsed);
  const viewMoving = moveView(elapsed), lidsMoving = moveLids(elapsed), samplesMoving = moveSamples(elapsed), notesMoving = moveNotes(elapsed);
  const {isMoving: tiltMoving, hasLightMoved} = moveTilt(elapsed, easeInOut(view.progress), howFarToLook());
  if (hasLightMoved) followSunlight();
  updateView();
  const binsMoving = floatBins(elapsed);
  moveFlights(elapsed);
  sounds.diceHit(sim.impacts);
  sim.impacts = [];
  render();
  if (stopped) endMoving();
  return heldMoving || hopped < 1 || isMoving() || viewMoving || tiltMoving || binsMoving || lidsMoving || samplesMoving || notesMoving
    || hasFlights() || areLidsMoving();
});
onTilt(() => { if (sim) wake(); });
const moveView = elapsed => {
  const target = view.open ? 1 : 0;
  if (view.progress === target) return false;
  view.progress = clamp(view.progress + (view.open ? elapsed / OPEN_TIME : -elapsed / CLOSE_TIME), 0, 1);
  return view.progress !== target;
};

/* 휴대폰을 기울일 때 시야가 움직이는 정도(0..1). 견본을 고르는 동안에는 조금만 움직이고, 노트를 읽는 동안에는 가만히 둠 */
const LOOK_AT_SAMPLES = 0.15;
const howFarToLook = () => {
  if (!view.open || isUp('log-book') || isUp('rule-book')) return 0;
  return openedSample() ? LOOK_AT_SAMPLES : 1;
};

/* ---------- 색이 바뀔 때의 뜀 ---------- */
const HOP_TIME = 260, HOP_HEIGHT = 0.55; // 뜨는 정도는 견본의 주사위와 같음
let hopped = 1; // 한번 떴다가 내려오는 정도(0..1). 1이면 바닥에 있음
/* 모든 주사위가 함께 떴다가 내려옴. 겉보기만 움직이고 결과에는 영향이 없음 */
export const hopDice = () => {
  if (prefersReducedMotion() || isRolling()) return;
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

/* 물리 엔진을 불러온 다음 한 번 부름 */
export const startGame = () => {
  const {width, height} = measureTable();
  setSim(new DiceSim());
  sim.setBox(width, height);
  resizeTable();
  sim.reset(KINDS.flatMap(kind => Array(state.counts[kind]).fill(kind)));
  sim.dice.forEach(addMesh);
  showIdleText();
  drawn.isStale = true;
  render();
};
