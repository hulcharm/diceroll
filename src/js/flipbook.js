/* 위로 넘기는 노트. 손가락, 휠, 화살표로 넘기고, 빠르게 넘기면 여러 장이 겹쳐 넘어감 */
import {sounds} from './sound.js';
import {drawLiftedCorner, drawTurningSheet, Overlay, paperSize} from './paper.js';
import {clamp, gradient, prefersReducedMotion, smoothstep} from './util.js';

export const LAG = 0.5; // 종이 끝이 먼저 말려 올라가고, 스프링 쪽이 뒤따르는 정도
const TURN_TIME = 460, NUDGE_TIME = 700, CORNER_DROP_TIME = 200, NEXT_PAGE_DELAY = 75;
const ARROWS = {ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1};

/* 0도(덮임)에서 270도(뒤로 넘어감)까지 돎 */
const angleOf = turned => at => 1.5 * Math.PI * smoothstep(turned * (1 + LAG) - LAG * (1 - at));

/* 휠 신호를 넘길 장 수로 바꿈. 마우스는 한 칸에 한 장, 트랙패드는 모아서 한 장 */
const createWheelCounter = () => {
  let sum = 0, last = 0;
  return event => {
    const unit = [1, 33, 100][event.deltaMode];
    const delta = event.deltaY * unit * (event.webkitDirectionInvertedFromDevice ? 1 : -1); // 위로 굴리면 뒷장
    if (!delta) return 0;
    if (event.timeStamp - last > 220 || delta * sum < 0) sum = 0;
    last = event.timeStamp;
    sum += delta;
    // 마우스 한 칸의 deltaY는 화면 배율에 따라 다르므로 wheelDelta로 셈. 트랙패드는 wheelDelta가 deltaY의 3배
    const wheel = Math.abs(event.wheelDeltaY || 0);
    const isMouse = wheel && wheel % 120 === 0 && Math.abs(wheel - 3 * Math.abs(event.deltaY)) > 1;
    const notches = isMouse ? wheel / 120 : !wheel && Math.abs(delta) >= 80 || Math.abs(sum) >= 90 ? 1 : 0;
    if (notches) sum = 0;
    return Math.sign(delta) * notches;
  };
};

export class Flipbook {
  /* book: 노트, canvas: 움직이는 종이를 그릴 곳, countPages(), makeSheet(장): 넘길 종이, showPage(장): 밑에 깔 장 보이기,
     onShade(0..1): 밑의 장을 어둡게, isLocked(): 넘기지 못하게, onStart(), onRest(), onTurn(): 넘기라고 했을 때 */
  constructor(options) {
    Object.assign(this, {isLocked: () => false, onStart() {}, onRest() {}, onTurn() {}}, options);
    this.overlay = new Overlay(this.canvas, this.book);
    this.page = this.target = 0; // 지금 장, 넘겨서 갈 장
    this.leaves = []; // 움직이는 종이 {page, sheet, turned: 0(덮임)..1(넘어감)}. page보다 앞의 종이는 넘어가고 뒤의 종이는 덮임
    this.sheets = new Map();
    this.shownPage = -1;
    this.request = 0;
    this.drag = null;
    this.draggedAt = -Infinity;
    this.listen();
  }

  get lastPage() { return this.countPages() - 1; }
  get corner() { return this.leaves.find(leaf => leaf.under); }

  jumpTo(page) { this.page = this.target = clamp(page, 0, this.lastPage); }
  turn(pages) {
    if (this.isLocked() || this.drag?.leaf) return;
    this.onTurn();
    this.leaves = this.leaves.filter(leaf => !leaf.under);
    const target = clamp(this.target + pages, 0, this.lastPage);
    if (target !== this.target) {
      this.target = target;
      this.run();
    } else if (pages > 0 && !this.leaves.length && !prefersReducedMotion()) { // 마지막 장은 살짝 들렸다 내려옴
      this.leaves.push({...this.leaf(this.page, 0), isLast: true, nudge: true});
      this.run();
    }
  }
  /* 움직이던 종이를 바로 제자리에 둠 */
  finish() {
    this.drag = null;
    if (!this.leaves.length && this.page === this.target) return;
    this.page = this.target;
    this.rest();
  }

  /* 찢을 준비: 보던 장의 꼭짓점을 들고 있음. under는 밑에 깔린 장 */
  liftCorner(sheet, under) {
    if (prefersReducedMotion()) return;
    this.finish();
    this.leaves.push({page: this.page, sheet, under, turned: 0, held: true});
    sounds.pageTurned();
    this.run();
  }
  dropCorner() {
    if (!this.corner) return;
    this.corner.held = false;
    this.run();
  }

  /* ---------- 움직임 ---------- */
  leaf(page, turned) {
    if (!this.sheets.has(page)) this.sheets.set(page, this.makeSheet(page));
    return {page, sheet: this.sheets.get(page), turned};
  }
  run() {
    if (prefersReducedMotion()) {
      this.page = this.target;
      return this.rest();
    }
    if (this.request) return;
    this.last = performance.now();
    this.launchedAt = -Infinity;
    this.request = requestAnimationFrame(now => this.step(now));
  }
  step(now) {
    const elapsed = clamp(now - this.last, 0, 50);
    this.last = now;
    if (this.page !== this.target && now - this.launchedAt >= NEXT_PAGE_DELAY) this.launch(now);
    this.leaves = this.leaves.filter(leaf => this.move(leaf, elapsed));
    const arrived = this.page === this.target;
    if (!this.leaves.length && arrived) return this.rest();
    if (this.leaves.length) this.draw();
    const waiting = arrived && this.leaves.every(leaf => leaf.under && leaf.held && leaf.turned === 1);
    this.request = waiting ? 0 : requestAnimationFrame(now => this.step(now));
  }
  launch(now) {
    const direction = Math.sign(this.target - this.page), page = direction > 0 ? this.page : this.page - 1;
    if (!this.leaves.some(leaf => leaf.page === page)) this.leaves.push(this.leaf(page, direction > 0 ? 0 : 1));
    this.page += direction;
    this.launchedAt = now;
    sounds.pageTurned();
  }
  /* 아직 움직이면 true */
  move(leaf, elapsed) {
    if (leaf.under && leaf.held) {
      leaf.turned += (1 - leaf.turned) * (1 - Math.exp(-elapsed / 80));
      if (leaf.turned > 0.996) leaf.turned = 1;
      return true;
    }
    if (leaf.held) return true;
    const goal = leaf.nudge ? 0.13 : !leaf.under && leaf.page < this.page ? 1 : 0;
    const time = leaf.under ? CORNER_DROP_TIME : leaf.isLast ? NUDGE_TIME : TURN_TIME;
    const direction = Math.sign(goal - leaf.turned);
    leaf.turned += direction * elapsed / time;
    if (direction * (goal - leaf.turned) > 0) return true;
    leaf.turned = goal;
    const wasNudged = leaf.nudge;
    leaf.nudge = false;
    return wasNudged;
  }
  rest() {
    cancelAnimationFrame(this.request);
    this.request = 0;
    this.leaves = [];
    this.sheets.clear();
    this.shownPage = -1;
    this.overlay.hide();
    this.onShade(0);
    this.showPage(this.page);
    this.onRest();
  }

  /* ---------- 그리기 ---------- */
  show(page) {
    if (this.shownPage !== page) this.showPage(this.shownPage = page);
  }
  draw() {
    this.onStart();
    const c = this.overlay.begin(), size = paperSize(this.book);
    if (this.corner) {
      this.show(this.page);
      return drawLiftedCorner(c, this.corner.sheet, this.corner.under, this.corner.turned);
    }
    this.leaves.sort((a, b) => a.page - b.page);
    const bottom = this.leaves[this.leaves.length - 1];
    this.show(bottom.page + 1);
    this.drawShadow(c, size, angleOf(bottom.turned));
    const drawLeaf = leaf => drawTurningSheet(c, leaf.sheet, size, angleOf(leaf.turned));
    if (this.leaves.length === 1) return drawLeaf(bottom);
    const drawWithin = (top, leaves) => {
      c.save();
      c.beginPath();
      c.rect(-innerWidth, top, 3 * innerWidth, innerHeight);
      c.clip();
      leaves.forEach(drawLeaf);
      c.restore();
    };
    drawWithin(-innerHeight, this.leaves); // 스프링 위쪽은 나중에 넘어간 종이가 앞
    drawWithin(0, [...this.leaves].reverse()); // 아래쪽은 먼저 들린 종이가 앞
  }
  /* 들린 종이가 아래 장에 드리우는 그림자 */
  drawShadow(c, {width, height}, angleAt) {
    let edge = 0, lift = 0;
    for (let i = 0; i < 30; i++) {
      const angle = angleAt((i + 0.5) / 30);
      edge += Math.cos(angle) * height / 30;
      lift += Math.sin(angle) * height / 30;
    }
    this.onShade(lift > 0 && edge > 0 ? 0.08 * edge / height : 0);
    if (lift <= 0 || edge >= height) return;
    const top = Math.max(0, edge), reach = 14 + lift * 0.22, darkness = 0.34 * Math.min(1, lift / 60);
    c.fillStyle = gradient(c, [0, top, 0, top + reach], [[0, `rgba(26,18,8,${darkness})`], [1, 'rgba(26,18,8,0)']]);
    c.fillRect(0, top, width, Math.min(reach, height - top));
  }

  /* ---------- 손가락, 휠, 자판 ---------- */
  listen() {
    const {book} = this, countWheel = createWheelCounter();
    book.addEventListener('pointerdown', event => this.startDrag(event));
    book.addEventListener('pointermove', event => this.moveDrag(event));
    for (const type of ['pointerup', 'pointercancel']) book.addEventListener(type, event => this.endDrag(event));
    book.addEventListener('keydown', event => {
      const direction = ARROWS[event.key];
      if (!direction || this.isLocked()) return;
      event.preventDefault();
      this.turn(direction);
    });
    book.addEventListener('wheel', event => {
      if (this.isLocked() || event.ctrlKey) return;
      event.preventDefault();
      const pages = countWheel(event);
      if (pages) this.turn(pages);
    }, {passive: false});
  }
  startDrag(event) {
    if (!event.isPrimary || event.button || this.isLocked()) return;
    if (!this.corner) this.finish();
    this.drag = {id: event.pointerId, startY: event.clientY, y: event.clientY, time: event.timeStamp, speed: 0};
  }
  moveDrag(event) {
    const {drag} = this;
    if (drag?.id !== event.pointerId) return;
    const moved = event.clientY - drag.startY, elapsed = event.timeStamp - drag.time;
    if (elapsed > 0) {
      drag.speed = 0.6 * (event.clientY - drag.y) / elapsed + 0.4 * drag.speed;
      drag.y = event.clientY;
      drag.time = event.timeStamp;
    }
    if (!drag.leaf) {
      if (Math.abs(moved) < 7) return;
      drag.direction = moved < 0 ? 1 : -1;
      const forward = drag.direction > 0;
      if (!forward && !this.page) return;
      drag.leaf = {
        ...this.leaf(forward ? this.page : this.page - 1, forward ? 0 : 1),
        held: true, isLast: forward && this.page === this.lastPage,
      };
      this.leaves = [drag.leaf];
      try { this.book.setPointerCapture(event.pointerId); } catch { /* 이미 뗀 손가락 */ }
    }
    const distance = Math.max(0, -moved * drag.direction), turned = Math.min(1, distance / (this.book.offsetHeight * 0.9));
    if (drag.leaf.isLast) drag.leaf.turned = 0.2 * (1 - Math.exp(-distance / 140));
    else drag.leaf.turned = drag.direction > 0 ? turned : 1 - turned;
    this.draw();
  }
  endDrag(event) {
    const {drag} = this;
    if (drag?.id !== event.pointerId) return;
    this.drag = null;
    const {leaf, direction} = drag;
    if (!leaf) return;
    leaf.held = false;
    this.draggedAt = performance.now();
    const speed = event.timeStamp - drag.time > 90 ? 0 : -drag.speed * direction;
    const turned = direction > 0 ? leaf.turned : 1 - leaf.turned;
    const farEnough = Math.abs(event.clientY - drag.startY) > 24 && (speed > 0.35 || turned > 0.33 && speed > -0.2);
    if (event.type === 'pointerup' && !leaf.isLast && farEnough) {
      this.page = this.target = this.page + direction;
      sounds.pageTurned();
    }
    this.ignoreNextClick();
    this.run();
  }
  /* 넘기려고 민 것이 글자를 누른 것이 되지 않게 함 */
  ignoreNextClick() {
    const ignore = event => { event.stopPropagation(); event.preventDefault(); };
    this.book.addEventListener('click', ignore, {capture: true, once: true});
    setTimeout(() => this.book.removeEventListener('click', ignore, true), 60);
  }
}
