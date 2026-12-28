/* 규칙 설명서: 왼쪽에 놓이는 작은 종이 책자. 옆으로 밀어 넘기고, 돋보기로 키우고, 넣을 때는 덮어서 왼쪽으로 뺌 */
import {ADDRESS_BOX, drawBack, drawFront, drawOpenBook, HEIGHT, isOnMagnifier, LAST_PAGE, textOfPage, topicAt, WIDTH} from './manual-pages.js';
import {drawTurningPage} from './paper.js';
import {sounds} from './sound.js';
import {$, animate, clamp, createCanvas, freeCanvas, gradient, lerp, pixelRatio, prefersReducedMotion, smoothstep} from './util.js';

const TURN_TIME = 520, NUDGE_TIME = 900, PAGE_DELAY = 65;
const CLOSE_TIME = 400, CLOSE_DELAY = 20; // 넣으려고 덮을 때는 우르르 넘어감
const SLIDE_IN_TIME = 340, SLIDE_OUT_TIME = 240, LEAVE_TIME = 300, ENLARGE_TIME = 300, SHRINK_TIME = 220;
const LAST_PAGE_NUDGE = 0.16, LAST_PAGE_LIMIT = 0.2;
/* 끈 거리(px)만큼 넘김. 첫 장은 full만큼 끌면 다 넘어가고, next를 지나면 step마다 한 장씩 더 들림. 뒤따르는 장은 follow만큼 끌면 다 넘어감 */
const DRAG = {full: 230, next: 150, step: 15, follow: 120};
const TILT = -0.9 * Math.PI / 180;
const WIDE_SCREEN = 920;

const root = $('manual'), pad = $('manual-pad'), link = $('manual-link'), book = $('rule-book');
const baseCanvas = $('manual-base'), turningCanvas = $('manual-turning');

let shown = false, large = false;
let page = 0, target = 0; // 보던 장, 넘겨서 갈 장
let leaves = []; // 움직이는 장 {page, turned: 0(오른쪽)..1(왼쪽), held, isLast, nudge}
let closing = null; // 덮는 중이면 {then}: 다 덮은 다음에 할 일
let place = null; // 지금 놓인 자리 {x, y, scale, tilt}
let notesTop = 0; // 규칙 노트의 위쪽에서, 결과 아래의 빈 자리까지
let stopMoving = () => {}; // 꺼내고 넣거나 키우는 움직임을 멈춤

/* ---------- 놓이는 자리 ---------- */
const smallPlace = () => {
  const {offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height} = book;
  if (innerWidth >= WIDE_SCREEN) { // 노트 왼쪽에 살짝 걸침
    const scale = Math.min(292, left - 2) / WIDTH;
    return {x: left + 10 - WIDTH * scale, y: top + 54, scale, tilt: TILT};
  }
  const byWidth = Math.min(1.22, (width + 5 - $('keyword-note').offsetWidth) / WIDTH), bottom = height + 5; // 책은 노트 아래로 조금 나와도 됨
  const scale = Math.min(byWidth, Math.max(0.75, (bottom - notesTop - 6) / HEIGHT)); // 세로 자리가 모자라면 결과를 조금 덮음
  return {x: left, y: top + Math.min(notesTop + 6, bottom - HEIGHT * scale), scale, tilt: TILT};
};
const largePlace = () => {
  const {offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height} = book;
  const scale = Math.min(1.8, (width - 24) / WIDTH, (height - 36) / HEIGHT);
  return {x: left + (width - WIDTH * scale) / 2, y: top + 34, scale, tilt: 0};
};
const restingPlace = () => large ? largePlace() : smallPlace();
const outside = from => ({...from, x: -WIDTH * from.scale - 24, tilt: from.tilt - 0.06}); // 화면 왼쪽 밖
const blend = (from, to, t) => Object.fromEntries(Object.keys(to).map(key => [key, lerp(from[key], to[key], t)]));

const putAt = next => {
  place = next;
  Object.assign(root.style, {left: `${-book.offsetLeft}px`, top: `${-book.offsetTop}px`});
  Object.assign(pad.style, {
    left: `${place.x}px`, top: `${place.y}px`, width: `${WIDTH * place.scale}px`, height: `${HEIGHT * place.scale}px`,
    transform: `rotate(${place.tilt}rad)`,
  });
};
/* 책의 왼쪽 위(제본된 쪽)를 원점으로 하는 context */
const contextOf = canvas => {
  const scale = pixelRatio(), right = Math.min(innerWidth, largePlace().x + WIDTH * 1.8 + 40);
  const width = Math.round(right * scale), height = Math.round(innerHeight * scale), c = canvas.getContext('2d');
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    Object.assign(canvas.style, {width: `${width / scale}px`, height: `${height / scale}px`});
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, width, height);
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.translate(place.x + WIDTH * place.scale / 2, place.y + HEIGHT * place.scale / 2);
  c.rotate(place.tilt);
  c.scale(place.scale, place.scale);
  c.translate(-WIDTH / 2, -HEIGHT / 2);
  return c;
};

/* ---------- 그리기 ---------- */
const sheets = new Map();
let sheetScale = 0, scratch = null;
const freeSheets = (isNeeded = () => false) => {
  for (const [index, {front, back}] of sheets) {
    if (isNeeded(index)) continue;
    freeCanvas(front);
    freeCanvas(back);
    sheets.delete(index);
  }
};
const sheetOf = index => {
  if (sheets.has(index)) return sheets.get(index);
  const [front, c] = createCanvas(WIDTH, HEIGHT, sheetScale);
  drawFront(c, index, large);
  const [back, b] = createCanvas(WIDTH, HEIGHT, sheetScale / 2); // 흐린 그림이라 작아도 됨
  b.transform(-1, 0, 0, 1, WIDTH, 0);
  drawBack(b, front);
  const sheet = {front, back};
  sheets.set(index, sheet);
  return sheet;
};
const setSheetScale = scale => {
  if (sheetScale === scale) return;
  sheetScale = scale;
  freeSheets();
};
/* 바깥쪽이 먼저 들리고 제본된 쪽이 뒤따름. 0은 오른쪽, 180도는 왼쪽에 누움 */
const angleOf = turned => at => Math.PI * smoothstep(turned * 1.45 - 0.45 * (1 - at));

const drawBook = () => {
  leaves.sort((a, b) => a.page - b.page);
  const landed = leaves.length ? Math.min(leaves[0].page, page) : page;
  const under = leaves.length ? Math.min(LAST_PAGE, Math.max(leaves[leaves.length - 1].page + 1, page)) : page;
  drawOpenBook(contextOf(baseCanvas), {landed, page: under, sheetOf, pixel: pixelRatio()});
  turningCanvas.hidden = !leaves.length;
  if (!leaves.length) return;
  const c = contextOf(turningCanvas), onRight = leaves.filter(leaf => leaf.turned < 0.5).reverse(), onLeft = leaves.filter(leaf => leaf.turned >= 0.5);
  for (const leaf of [...onRight, ...onLeft]) drawLeaf(c, leaf, landed);
};
const drawLeaf = (c, {page: index, turned}, landed) => {
  // 기운 채로 그리면 띠 사이에 줄이 생기므로, 똑바로 그린 다음 옮김
  const marginX = 30, marginY = 40, k = sheetScale, width = Math.ceil(2 * (WIDTH + marginX) * k), height = Math.ceil((HEIGHT + 2 * marginY) * k);
  if (!scratch) [scratch] = createCanvas(1, 1, 1);
  if (scratch.width !== width || scratch.height !== height) Object.assign(scratch, {width, height});
  const s = scratch.getContext('2d'), originX = Math.round((WIDTH + marginX) * k), originY = marginY * k;
  s.setTransform(1, 0, 0, 1, 0, 0);
  s.clearRect(0, 0, width, height);
  s.setTransform(k, 0, 0, k, originX, originY);
  const {edge, lift} = drawTurningPage(s, sheetOf(index), {width: WIDTH, height: HEIGHT}, angleOf(turned));

  if (lift > 1 && (edge > 0 || landed)) { // 밑에 깔린 장에 드리우는 그림자
    const side = edge > 0 ? 1 : -1, reach = side * (10 + lift * 0.35);
    c.save();
    c.beginPath();
    c.rect(side > 0 ? 0 : -WIDTH, 0, WIDTH, HEIGHT);
    c.clip();
    c.fillStyle = gradient(c, [edge, 0, edge + reach, 0], [[0, `rgba(30,30,42,${0.26 * Math.min(1, lift / 50)})`], [1, 'rgba(30,30,42,0)']]);
    c.fillRect(Math.min(edge, edge + reach), 0, Math.abs(reach), HEIGHT);
    c.restore();
  }
  c.save();
  if (leaves.length < 3 && turned > 0.001 && turned < 0.999) {
    Object.assign(c, {shadowColor: 'rgba(25,22,20,.3)', shadowBlur: (2 + lift * 0.05) * k, shadowOffsetY: (1 + lift * 0.02) * k});
  }
  c.drawImage(scratch, -originX / k, -originY / k, width / k, height / k);
  c.restore();
};
/* 다 움직인 다음: 앞뒤 장의 그림만 남기고, 누를 자리를 맞춤 */
const rest = () => {
  drawBook();
  freeSheets(index => Math.abs(index - page) <= 1);
  $('manual-turned').hidden = !page;
  link.hidden = page !== LAST_PAGE;
  $('manual-text').textContent = textOfPage(page);
};

/* ---------- 넘기기 ---------- */
let request = 0, lastFrame = 0, launchedAt = 0, soundedAt = -Infinity;
const soundTurn = () => {
  const now = performance.now();
  if (now - soundedAt < 45) return;
  soundedAt = now;
  sounds.manualTurned();
};
const run = () => {
  if (prefersReducedMotion()) {
    leaves = [];
    page = target;
    return arrive();
  }
  if (request) return;
  lastFrame = performance.now();
  launchedAt = -Infinity;
  link.hidden = true;
  request = requestAnimationFrame(step);
};
const step = now => {
  const elapsed = clamp(now - lastFrame, 0, 40), delay = closing ? CLOSE_DELAY : Math.abs(target - page) > 1 ? PAGE_DELAY : 0;
  lastFrame = now;
  if (page !== target && now - launchedAt >= delay) {
    const direction = Math.sign(target - page), index = direction > 0 ? page : page - 1;
    if (!leaves.some(leaf => leaf.page === index)) leaves.push({page: index, turned: direction > 0 ? 0 : 1});
    page += direction;
    launchedAt = now;
    soundTurn();
  }
  leaves = leaves.filter(leaf => leaf.held || moveLeaf(leaf, elapsed));
  request = page !== target || leaves.some(leaf => !leaf.held) ? requestAnimationFrame(step) : 0;
  if (request) drawBook();
  else arrive();
};
/* 아직 움직이면 true */
const moveLeaf = (leaf, elapsed) => {
  const goal = leaf.nudge ? LAST_PAGE_NUDGE : leaf.page < page ? 1 : 0, direction = Math.sign(goal - leaf.turned);
  leaf.turned += direction * elapsed / (leaf.isLast ? NUDGE_TIME : closing ? CLOSE_TIME : TURN_TIME);
  if (direction * (goal - leaf.turned) > 0) return true;
  leaf.turned = goal;
  const wasNudged = leaf.nudge;
  leaf.nudge = false;
  return wasNudged;
};
const arrive = () => {
  rest();
  const then = closing?.then;
  closing = null;
  then?.();
};
/* 움직이던 장을 바로 제자리에 둠 */
const finishTurning = () => {
  cancelAnimationFrame(request);
  request = 0;
  leaves = [];
  page = target;
  closing = null;
};
const turnTo = index => {
  if (!shown || drag?.pulled) return;
  const next = clamp(index, 0, LAST_PAGE);
  if (next === target && index > LAST_PAGE && !leaves.length && !prefersReducedMotion()) { // 마지막 장은 살짝 들렸다 내려옴
    leaves.push({page: LAST_PAGE, turned: 0, isLast: true, nudge: true});
  }
  target = next;
  run();
};

/* ---------- 꺼내고 넣기, 키우기 ---------- */
const moveTo = (goal, time, ease, onEnd) => {
  stopMoving();
  const from = place;
  stopMoving = animate(prefersReducedMotion() ? 0 : time, t => {
    putAt(blend(from, goal(), ease(t)));
    if (!request) drawBook();
  }, () => {
    stopMoving = () => {};
    onEnd();
  });
};
const easeOut = t => 1 - (1 - t) ** 3;
const easeIn = t => t * t * (1.6 - 0.6 * t);
const setLarge = isLarge => {
  large = isLarge;
  book.classList.toggle('manual-large', large);
};
export const isManualLarge = () => shown && large;

/* isHurried는 적는 화면이 닫힐 때. 덮으면서 바로 나감 */
export const showManual = (isShown, {isHurried = false} = {}) => {
  if (shown === isShown) return;
  shown = isShown;
  drag = null;
  leaves.forEach(leaf => { leaf.held = false; });
  pad.style.pointerEvents = shown ? '' : 'none';
  if (shown) {
    if (root.hidden) { // 덮인 채로 들어와 표지부터 봄
      finishTurning();
      page = target = 0;
      setLarge(false);
      root.hidden = false;
      setSheetScale(restingPlace().scale * pixelRatio());
      putAt(outside(restingPlace()));
    } else if (closing) closing.then = null;
    soundTurn();
    return moveTo(restingPlace, SLIDE_IN_TIME, easeOut, () => { if (!request) rest(); });
  }
  const leave = () => moveTo(() => outside(restingPlace()), isHurried ? LEAVE_TIME : SLIDE_OUT_TIME, easeIn, () => {
    finishTurning();
    setLarge(false);
    root.hidden = true;
    freeSheets();
    for (const canvas of [baseCanvas, turningCanvas, scratch]) if (canvas) freeCanvas(canvas);
  });
  stopMoving();
  target = 0;
  closing = {then: isHurried ? null : leave};
  run();
  if (isHurried) leave();
};
export const enlargeManual = isLarge => {
  if (!shown || large === isLarge) return;
  finishTurning();
  if (isLarge) document.activeElement?.blur(); // 자판을 닫아 자리를 냄
  setLarge(isLarge);
  const sharpest = Math.max(largePlace().scale, smallPlace().scale) * pixelRatio();
  sheetScale = 0; // 돋보기의 모양이 바뀌므로 새로 그림
  setSheetScale(sharpest);
  moveTo(restingPlace, isLarge ? ENLARGE_TIME : SHRINK_TIME, easeOut, () => {
    setSheetScale(restingPlace().scale * pixelRatio());
    rest();
  });
};
/* 화면 크기나 빈 자리가 바뀌었을 때 다시 놓음 */
export const placeManual = top => {
  notesTop = top;
  if (root.hidden || !shown || drag?.pulled) return;
  stopMoving();
  stopMoving = () => {};
  putAt(restingPlace());
  setSheetScale(place.scale * pixelRatio());
  if (!request) rest();
};

/* ---------- 손짓 ---------- */
let drag = null, draggedAt = -Infinity;
/* 앞뒤로 끈 거리만큼 여러 장을 들어 올림 */
const pull = distance => {
  const {direction, pulled} = drag, isForward = direction > 0;
  if (isForward && page === LAST_PAGE) {
    pulled[0] ||= {page, held: true, isLast: true};
    pulled[0].turned = LAST_PAGE_LIMIT * (1 - Math.exp(-distance / 120));
  } else {
    const available = isForward ? LAST_PAGE - page : page, beyond = distance - DRAG.next;
    const count = Math.min(available, beyond > 0 ? 2 + Math.floor(beyond / DRAG.step) : 1);
    while (pulled.length < count) {
      if (pulled.length) soundTurn();
      pulled.push({page: isForward ? page + pulled.length : page - 1 - pulled.length, held: true});
    }
    pulled.length = count;
    pulled.forEach((leaf, i) => {
      leaf.done = clamp(i ? (beyond - (i - 1) * DRAG.step) / DRAG.follow : distance / DRAG.full, 0, 1);
      leaf.turned = isForward ? leaf.done : 1 - leaf.done;
    });
  }
  leaves = [...pulled];
  drawBook();
};
/* 누르면 할 일이 있는 자리: 'zoom', 'previous', 'next', 장 번호 */
const spotAt = ({clientX, clientY, pointerType}) => {
  const {left, top, width, height} = pad.getBoundingClientRect();
  const x = (clientX - left) / width * WIDTH, y = (clientY - top) / height * HEIGHT;
  if (isOnMagnifier(x, y)) return 'zoom';
  const topic = !page && x > 0 && topicAt(y);
  if (topic) return topic;
  if (pointerType !== 'mouse') return null; // 손가락으로는 책을 짚다가 넘어가지 않게 함
  return x < 0 ? 'previous' : x > WIDTH * 0.7 ? 'next' : null;
};
const press = spot => {
  if (spot === 'zoom') enlargeManual(!large);
  else if (spot === 'previous') turnTo(target - 1);
  else if (spot === 'next') turnTo(target + 1);
  else if (spot) turnTo(spot);
};
pad.addEventListener('mousedown', event => event.preventDefault()); // 적던 자리의 커서와 자판을 그대로 둠
pad.addEventListener('pointerdown', event => {
  if (event.button || !event.isPrimary) return;
  drag = {id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, time: event.timeStamp, speed: 0};
});
pad.addEventListener('pointermove', event => {
  if (!drag) {
    pad.style.cursor = spotAt(event) ? 'pointer' : 'grab';
    return;
  }
  if (drag.id !== event.pointerId) return;
  const moved = event.clientX - drag.startX;
  if (!drag.direction) {
    if (Math.hypot(moved, event.clientY - drag.startY) < 7) return;
    try { pad.setPointerCapture(event.pointerId); } catch { /* 이미 뗀 손가락 */ }
    finishTurning();
    link.hidden = true;
    drag.direction = moved < 0 ? 1 : -1;
    if (drag.direction > 0 || page) drag.pulled = [];
  }
  if (!drag.pulled) return;
  const elapsed = event.timeStamp - drag.time;
  if (elapsed > 0) {
    drag.speed = 0.6 * (event.clientX - drag.x) / elapsed + 0.4 * drag.speed;
    drag.x = event.clientX;
    drag.time = event.timeStamp;
  }
  pull(Math.max(0, -moved * drag.direction));
});
const endDrag = event => {
  if (drag?.id !== event.pointerId) return;
  const {direction, pulled, speed: lastSpeed, time} = drag, isReleased = event.type === 'pointerup';
  drag = null;
  if (direction) draggedAt = event.timeStamp;
  else if (isReleased && event.target !== link) press(spotAt(event));
  if (!pulled) {
    if (direction) rest();
    return;
  }
  const speed = event.timeStamp - time > 90 ? 0 : -lastSpeed * direction; // 넘기던 쪽으로 움직이던 속도(px/ms)
  leaves.forEach(leaf => { leaf.held = false; });
  if (isReleased && !leaves[0]?.isLast) { // 들어 올린 장은 모두 넘김. 첫 장은 덜 들렸거나 되돌리던 중이면 도로 덮음
    const count = pulled.filter((leaf, i) => i ? leaf.done > 0.03 : speed > 0.35 || leaf.done > 0.3 && speed > -0.2).length;
    page = target = page + direction * count;
    if (count) soundTurn();
  }
  run();
};
pad.addEventListener('pointerup', endDrag);
pad.addEventListener('pointercancel', endDrag);
link.addEventListener('click', event => { if (event.timeStamp - draggedAt < 80) event.preventDefault(); });

let wheelSum = 0, wheelAt = 0;
pad.addEventListener('wheel', event => { // 아래나 오른쪽으로 굴리면 뒷장
  if (event.ctrlKey) return;
  event.preventDefault();
  const delta = (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * [1, 33, 100][event.deltaMode];
  if (event.timeStamp - wheelAt > 220 || delta * wheelSum < 0) wheelSum = 0;
  wheelAt = event.timeStamp;
  wheelSum += delta;
  if (Math.abs(wheelSum) < 60) return;
  turnTo(target + Math.sign(wheelSum));
  wheelSum = 0;
}, {passive: false});
const ARROWS = {ArrowRight: 1, ArrowDown: 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1};
pad.addEventListener('keydown', event => {
  if (event.target !== pad) return;
  if (ARROWS[event.key]) turnTo(target + ARROWS[event.key]);
  else if (event.key === 'Enter') enlargeManual(!large);
  else return;
  event.preventDefault();
});
const {left, top, width, height} = ADDRESS_BOX; // 주소를 적은 자리에 진짜 링크를 겹쳐 둠
Object.assign(link.style, {
  left: `${left / WIDTH * 100}%`, top: `${top / HEIGHT * 100}%`, width: `${width / WIDTH * 100}%`, height: `${height / HEIGHT * 100}%`,
});
