/* 주사위 고정 모드. '다시 굴리기'가 적힌 규칙을 고르면 켜짐. 굴릴 때마다 남길 주사위를 골라 띄워 두고, 나머지만 다시 굴림 */
import {sim, wake, refreshDice} from './game.js';
import {readingDirection, shapeOf, vec} from './geometry.js';
import {parseRules} from './rules.js';
import {MAX_DICE, state} from './state.js';
import {hideResult} from './status.js';
import {camera, canvas, pixelsToUnits, scene, toScreen} from './table.js';
import {$, app, clamp, element} from './util.js';

const CEILING = 5, MOVE = 105, FADE = 130; // 굴리는 공간의 높이, 띄운 주사위가 자리로 가는 시간과 고정을 풀 때 빛이 꺼지는 시간(ms)
const SLOT = {left: 12, size: 74, smallest: 38, gap: 4}, BUTTON = 52, BUTTON_GAP = 16, EDGE = 10; // px
const ICONS = {
  pin: '<path d="M8 3.5h8M9.5 3.5v6L6.5 14h11l-3-4.5v-6" fill="currentColor"/><path d="M12 14v7"/>',
  noPin: '<path d="M8 3.5h8M9.5 3.5v6L6.5 14h11l-3-4.5v-6M12 14v7" transform="rotate(40 12 12)"/><path d="M4 4.5l16 15.5"/>',
  next: '<path d="M4.5 12h14.5M13 5.5l6.5 6.5-6.5 6.5"/>',
};
/* total은 굴릴 수 있는 횟수. 0이면 이 모드가 꺼져 있고, Infinity면 세지 않음 */
export const hold = {total: 0, used: 0, phase: 'ready', held: []}; // phase: 'ready', 'rolling', 'choose', 'over'
const returning = []; // 제자리로 내려가는 주사위

export const canRoll = () => !hold.total || hold.phase === 'ready' || hold.phase === 'rolling';
const free = () => sim.dice.filter(die => !die.hold);

/* ---------- 왼쪽 아래의 창과, 띄운 주사위 밑의 버튼 ---------- */
const panel = element('div', 'glass'), title = element('div', 'hold-title'), row = element('div', 'hold-row'), lamps = element('span', 'lamps'), button = element('button', 'tool');
panel.id = 'hold-panel';
panel.setAttribute('role', 'status');
button.id = 'hold-button';
row.append('굴리기 기회', lamps);
panel.append(title, row);
app.append(panel, button);
/* 메뉴 버튼 앞까지 한 줄에 들어가는 불의 수. 이보다 많으면 숫자와 불 하나로 나타냄 */
const LAMP_STEP = 17, PANEL_END = 330, PANEL_PADDING = 15; // px
const lampRoom = () => Math.floor((Math.min($('menu-toggle').offsetLeft - EDGE, PANEL_END) - panel.offsetLeft - lamps.offsetLeft - PANEL_PADDING) / LAMP_STEP);
const paint = () => {
  const {phase, total, used, held} = hold, left = total - used;
  panel.classList.toggle('off', !total);
  button.classList.toggle('shown', total > 0 && (phase === 'choose' || phase === 'over'));
  if (!total) return;
  title.textContent = phase === 'choose' ? '고정 후 다시 굴리기' : phase === 'over' ? '게임 끝' : '주사위 고정 모드';
  row.hidden = total === Infinity;
  if (!row.hidden) {
    const lamp = (isLit, isLast) => element('i', `lamp${isLit ? ' lit' : ''}${isLit && isLast && phase === 'ready' ? ' now' : ''}`);
    if (total > lampRoom()) lamps.replaceChildren(element('b', '', String(left)), lamp(left > 0, true));
    else lamps.replaceChildren(...Array.from({length: total}, (_, i) => lamp(i < left, i === left - 1)));
  }
  row.setAttribute('aria-label', `굴리기 기회 ${left}번 남음`);
  const [icon, label] = phase === 'over' ? ['next', '다음 게임'] : held.length ? ['pin', '고정 완료'] : ['noPin', '고정 안 함'];
  if (button.textContent !== label) button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg><span>${label}</span>`;
};

/* ---------- 띄운 주사위의 빛 ---------- */
const haloMap = (() => {
  const size = 128, paper = Object.assign(document.createElement('canvas'), {width: size, height: size}), c = paper.getContext('2d');
  const light = c.createRadialGradient(64, 64, 34, 64, 64, 64);
  for (const [at, alpha] of [[0, 0.6], [0.35, 0.3], [0.7, 0.08], [1, 0]]) light.addColorStop(at, `rgba(255,226,140,${alpha})`);
  c.fillStyle = light;
  c.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(paper);
})();
const light = die => {
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({map: haloMap, transparent: true, depthWrite: false, opacity: 0}));
  halo.renderOrder = 5;
  const rim = new THREE.Mesh(die.mesh.geometry, new THREE.MeshBasicMaterial({color: '#ffe9a6', side: THREE.BackSide, transparent: true}));
  rim.scale.setScalar(1.07);
  rim.renderOrder = 6;
  die.mesh.renderOrder = 7;
  die.mesh.add(rim);
  scene.add(halo);
  return {halo, rim};
};
const unlight = (die, {halo, rim}) => {
  die.mesh.remove(rim);
  die.mesh.renderOrder = 0;
  scene.remove(halo);
  halo.material.dispose();
  rim.material.dispose();
};

/* ---------- 자리 정하기 ---------- */
/* 숫자가 똑바로 서게 돌린 자세 */
const uprightOf = (die, rotation) => {
  const {faces} = shapeOf(die.kind), isPointed = readingDirection(die.kind) < 0;
  const face = faces.find(({value}) => value === die.value), other = faces.find(one => one !== face);
  const mark = (isPointed ? other.normal.clone().negate() : face.up.clone()).applyQuaternion(rotation);
  return new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), Math.PI / 2 - Math.atan2(mark.y, mark.x)).multiply(rotation);
};
/* 왼쪽 가장자리에 붙인 채, 바닥의 주사위를 가리지 않는 높이를 찾음. 순서는 지키고, 가운데에서 가장 덜 벗어나게 함 */
const COVERED = 1e5; // 바닥의 주사위 하나를 가리는 값. 옮기는 거리(px)보다 늘 큼
const placeColumn = ({size, columns, height, top, bottom, spots}) => {
  const step = 4, covers = (wide, y, high) => spots.reduce((sum, spot) =>
    sum + (spot.x - spot.reach < SLOT.left + wide && spot.x + spot.reach > SLOT.left && spot.y - spot.reach < y + high && spot.y + spot.reach > y ? 1 : 0), 0);
  const rows = Math.ceil(hold.held.length / columns), items = [...Array(rows).fill(size), BUTTON];
  const gapBefore = k => k === rows && rows ? BUTTON_GAP : SLOT.gap;
  const total = items.reduce((sum, high, k) => sum + high + gapBefore(k), 0), middle = clamp((height - total) / 2, top, Math.max(top, bottom - total));
  const places = Math.max(1, Math.floor((bottom - top) / step));
  /* 앞의 것들을 놓은 가장 싼 방법에 하나씩 더함 */
  let best = Array(places + 1).fill(0), from = [], ideal = middle, previousHigh = 0;
  for (const [k, high] of items.entries()) {
    const wide = k === rows ? Math.max(size, BUTTON) : size * columns, gap = gapBefore(k), next = Array(places + 1).fill(Infinity), came = Array(places + 1).fill(-1);
    if (k) ideal += previousHigh + gap;
    let cheapest = Infinity, cheapestAt = -1, scanned = 0;
    for (let i = 0; i <= places; i++) {
      const y = top + i * step;
      for (; scanned <= places && (from.length ? top + scanned * step + previousHigh + gap <= y : scanned <= i); scanned++) {
        if (best[scanned] < cheapest) [cheapest, cheapestAt] = [best[scanned], scanned];
      }
      if (y + high > bottom || cheapest === Infinity) continue;
      next[i] = cheapest + Math.abs(y - ideal) + COVERED * covers(wide, y, high);
      came[i] = cheapestAt;
    }
    from.push(came);
    best = next;
    previousHigh = high;
  }
  const cost = Math.min(...best);
  if (cost === Infinity) return null;
  const ys = [];
  for (let k = items.length, at = best.indexOf(cost); k--;) { ys[k] = top + at * step; at = from[k][at]; }
  return {size, rows, columns, ys, covered: Math.floor(cost / COVERED)};
};
/* 옮겨도 가리거나 한 줄에 들어가지 않으면 크기를 줄임. 가리는 것이 가장 적은 것 가운데 줄이 적은 것, 그중 큰 것을 고름 */
const arrange = () => {
  const width = canvas.clientWidth, height = canvas.clientHeight, {held} = hold;
  const top = $('result').offsetHeight + EDGE, bottom = panel.offsetTop - EDGE;
  const spots = sim.dice.filter(die => !die.hold || die.hold.isLeaving).map(die => {
    const spot = die.hold?.position || die.body.translation(), {x, y} = toScreen(vec(spot.x, spot.y, spot.z), width, height);
    return {x, y, reach: die.radius / pixelsToUnits(camera.position.z) * 0.82};
  });
  let plan = null;
  for (let size = SLOT.size; size >= SLOT.smallest && !(plan?.covered === 0 && plan.columns === 1); size -= 6) {
    let next = null;
    for (let columns = 1; !next && columns <= MAX_DICE; columns++) next = placeColumn({size, columns, height, top, bottom, spots});
    if (next && (!plan || (next.covered - plan.covered || next.columns - plan.columns) < 0)) plan = next;
  }
  if (!plan) return;
  const {size, rows, ys} = plan;
  button.style.top = `${ys[rows]}px`;
  button.style.left = `${SLOT.left + Math.max(0, (size - BUTTON) / 2)}px`;
  held.forEach((die, i) => {
    const column = Math.floor(i / rows), scale = size / SLOT.size, z = CEILING + die.radius + 0.15, unit = pixelsToUnits(camera.position.z - z);
    const x = SLOT.left + (column + 0.5) * size, y = ys[i % rows] + size / 2;
    die.hold.position = vec((x - width / 2) * unit, (height / 2 - y) * unit, z);
    die.hold.scale = scale;
  });
};

/* ---------- 고르기 ---------- */
/* 돌아갈 자리에 다른 주사위가 와 있으면 가장 가까운 빈자리로 감 */
const homeFor = die => {
  const {home} = die.hold, {maxX, maxY} = sim.room(die.radius, 0.05);
  const others = sim.dice.filter(other => other !== die && (!other.hold || other.hold.isLeaving)).map(other => ({...(other.hold?.position || other.body.translation()), radius: other.radius}));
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
  die.hold = {home: vec(x, y, z), homeTurn: rotation, turn: uprightOf(die, rotation), position: null, scale: 1, light: light(die), isLeaving: false, fade: 0};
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
  if (hold.phase !== 'choose' || die.hold?.isLeaving) return;
  if (die.hold) letGo(die); else pick(die);
  arrange();
  paint();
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
  paint();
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
  if (sim) restartHold(); else paint();
};
button.onclick = () => {
  if (hold.phase === 'over') {
    hideResult();
    return restartHold();
  }
  if (free().length) hold.phase = 'ready'; else Object.assign(hold, {phase: 'over', used: hold.total}); // 굴릴 것이 없으면 남은 기회를 버림
  paint();
};

/* ---------- 굴리기의 앞뒤 ---------- */
/* 띄운 주사위는 물리 계산에서 뺌 */
export const beforeRoll = () => {
  returning.splice(0).forEach(land);
  if (!hold.total) return;
  hold.phase = 'rolling';
  sim.dice = free();
  paint();
};
/* isCounted가 아니면 인정되지 않은 굴림이므로 기회가 줄지 않음 */
export const afterRoll = isCounted => {
  gatherHeld();
  if (!hold.total) return;
  if (isCounted) hold.used++;
  hold.phase = !isCounted ? 'ready' : hold.used >= hold.total ? 'over' : 'choose';
  arrange();
  button.getBoundingClientRect(); // 화면 밖에서 먼저 높이를 맞추고 들어오게 함
  paint();
  wake();
};

const land = die => {
  const {position, light: lit} = die.hold;
  die.body.setTranslation({x: position.x, y: position.y, z: position.z}, false);
  die.body.setEnabled(true);
  die.mesh.castShadow = true;
  die.mesh.scale.setScalar(1);
  unlight(die, lit);
  die.hold = null;
};
/* 아직 움직이면 true. 풀린 주사위는 빛과 윤곽선이 다 꺼진 다음에 내려감 */
export const moveHeld = elapsed => {
  let isMoving = false, isLanding = false;
  for (const die of [...hold.held, ...returning]) {
    const {position, turn, scale, light: {halo, rim}, isLeaving} = die.hold, {mesh} = die;
    const fade = die.hold.fade = clamp(die.hold.fade + (isLeaving ? -elapsed : elapsed) / FADE, 0, 1);
    halo.material.opacity = rim.material.opacity = fade;
    rim.visible = fade > 0;
    halo.position.copy(mesh.position);
    if (isLeaving && fade) { isMoving = true; continue; }

    const share = 1 - Math.exp(-elapsed / MOVE), arrived = mesh.position.distanceTo(position) < 0.012 && mesh.quaternion.angleTo(turn) < 0.01 && Math.abs(mesh.scale.x - scale) < 0.004;
    if (arrived) {
      mesh.position.copy(position);
      mesh.quaternion.copy(turn);
      mesh.scale.setScalar(scale);
    } else {
      mesh.position.lerp(position, share);
      mesh.quaternion.slerp(turn, share);
      mesh.scale.setScalar(mesh.scale.x + (scale - mesh.scale.x) * share);
    }
    halo.position.copy(mesh.position);
    halo.scale.setScalar(shapeOf(die.kind).radius * 2.75 * mesh.scale.x);
    if (!arrived || fade < 1 && !isLeaving) isMoving = true;
    if (!isLeaving) continue;
    mesh.castShadow = isLanding = true;
    if (!arrived) continue;
    returning.splice(returning.indexOf(die), 1);
    land(die);
  }
  if (isLanding) refreshDice();
  return isMoving;
};
addEventListener('resize', () => setTimeout(() => {
  paint();
  if (sim && hold.held.length) { arrange(); wake(); }
}, 60));
