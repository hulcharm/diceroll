/* 규칙 노트: 규칙 목록을 모눈종이에 장별로 적음. 연필을 들면 고칠 수 있는 규칙과 새 규칙 자리에 플래그가 붙음.
   보이는 글자는 캔버스에 그린 것이고, 진짜 글자는 자리와 누르기만 맡음. 쉴 때와 넘길 때 같은 그림을 써서 글자가 변하지 않음 */
import {Flipbook} from './flipbook.js';
import {BOARDS, clipToPaper, drawRings, drawStack, makeSheet, paperSize, TAB_WIDTH, tint, writePageNumber} from './paper.js';
import {countsFor} from './rule-settings.js';
import {parseRules} from './rules.js';
import {sounds} from './sound.js';
import {DEFAULT_RULE, MAX_DICE, MAX_RULES, save, state} from './state.js';
import {$, animate, clamp, createCanvas, element, gradient, isUp, pixelRatio, prefersReducedMotion, setPressed, sizeCanvas} from './util.js';

export const GRID = 22; // 모눈 한 칸이자 글 한 줄
export const LIST_TOP = 24; // 종이의 위쪽에서 목록이 시작하는 곳까지
const FIRST_LINE = 30, TEXT_LEFT = 32, GRID_OFFSET = 10;
const INK = '#2c3c70', GREEN = '#2f7d4a';
const CIRCLE_TIME = 380;
const CIRCLE_SVG = `<svg viewBox="0 0 66 36" preserveAspectRatio="none" aria-hidden="true"><path vector-effect="non-scaling-stroke"
  d="M14 6C30-1 58 2 61 15 64 29 38 34 21 32 5 30-1 21 4 13 8 6 22 2 40 3"/></svg>`;

const book = $('rule-book'), list = $('rule-list');
const newRuleSpot = element('button');
newRuleSpot.id = 'new-rule';
newRuleSpot.setAttribute('aria-label', '새 규칙');

let pages = []; // 장마다 규칙을 담은 요소
let inks = []; // 장마다 글자만 그려 둔 캔버스
let shownPage = 0;
let stopCircle = null; // 동그라미를 긋는 중이면 멈추는 함수
/* onEdit(규칙 번호): 고치려고 골랐을 때. -1이면 새 규칙. onUse(usage): '사용' 옆의 보관함 그림을 눌렀을 때 */
export const ruleBook = {onEdit: () => {}, onUse: () => {}};

export const isEditorOpen = () => !$('editor').hidden;
/* 모눈의 세로줄에 맞춘 오른쪽 끝 */
const rightEdge = width => TEXT_LEFT + GRID * Math.floor((width - 46) / GRID);

/* ---------- 목록 만들기 ---------- */
const createRow = index => {
  const rule = state.rules[index] || DEFAULT_RULE, row = element('div', 'rule'), button = element('button', 'rule-button');
  const name = element('strong', '', rule.name);
  name.insertAdjacentHTML('beforeend', CIRCLE_SVG);
  const lines = parseRules(rule.text.trim()), usageLine = lines.find(({usage}) => usage && countsFor(usage, state.counts, MAX_DICE));
  button.append(name, createRuleText(rule.text.trim(), usageLine?.no));
  if (lines.some(line => line.error)) button.append(element('small', 'error', '잘못 적은 줄이 있습니다'));
  button.setAttribute('role', 'radio');
  button.setAttribute('aria-checked', state.selectedRule === index);
  button.onclick = () => selectRule(index);
  row.index = index;
  row.append(button);
  if (usageLine) row.append(createUseButton(index, usageLine.usage));
  return row;
};
/* 쓸 주사위를 정한 줄(usageNo) 끝에는 보관함 그림의 자리를 둠. 그림만 다음 줄로 넘어가지 않게 마지막 낱말과 묶음 */
const createRuleText = (text, usageNo) => {
  const body = element('small');
  text.split('\n').forEach((line, i) => {
    if (i) body.append('\n');
    if (i + 1 !== usageNo) return body.append(line);
    const [, start, lastWord] = line.trimEnd().match(/^(.*?)(\S+)$/), end = element('span', 'usage-end', lastWord);
    end.append(element('i', 'usage-icon'));
    body.append(start, end);
  });
  return body;
};
const createUseButton = (index, usage) => {
  const button = element('button', 'use-button');
  button.setAttribute('aria-label', '이 규칙에 쓸 주사위로 바꾸기');
  button.onclick = () => {
    const isChosen = state.selectedRule === index;
    selectRule(index);
    setTimeout(() => { if (isUp('rule-book')) ruleBook.onUse(usage); }, isChosen ? 0 : CIRCLE_TIME + 60); // 동그라미를 다 그은 다음
  };
  return button;
};
/* 그림이 놓인 자리에 그보다 넓은 버튼을 겹침 */
const placeUseButton = row => {
  const icon = row.querySelector('.usage-icon'), button = row.querySelector('.use-button');
  if (!icon) return;
  const {left, top} = row.getBoundingClientRect(), box = icon.getBoundingClientRect();
  button.style.left = `${box.left - left - 4}px`;
  button.style.top = `${box.top - top + box.height / 2 - 19}px`;
};
const selectRule = index => {
  if (state.selectedRule === index) return;
  state.selectedRule = index;
  save();
  for (const row of $('rule-pages').querySelectorAll('.rule')) {
    row.firstChild.setAttribute('aria-checked', row.index === index);
  }
  sounds.ruleCircled();
  showPage(flipbook.page, {drawCircle: true});
};
/* 규칙을 장에 나눠 담음. ruleToShow가 있으면 그 규칙이 있는 장을, 없으면 보던 장을 펼침 */
export const layOutRules = ruleToShow => {
  const rows = [-1, ...state.rules.keys()].map(createRow), container = $('rule-pages'), measured = element('div', 'rule-page');
  measured.append(...rows);
  container.replaceChildren(measured);
  const room = list.clientHeight - FIRST_LINE - LIST_TOP;
  const spots = rows.map(row => ({top: row.offsetTop - FIRST_LINE, bottom: row.offsetTop - FIRST_LINE + row.offsetHeight}));
  let pageTop = 0;
  pages = [];
  const pageOf = rows.map((row, i) => {
    if (!i || spots[i].bottom - pageTop > room) {
      pageTop = spots[i].top;
      pages.push(element('div', 'rule-page'));
    }
    pages[pages.length - 1].append(row);
    return pages.length - 1;
  });
  container.replaceChildren(...pages);
  rows.forEach(placeUseButton);
  if (state.rules.length < MAX_RULES) placeNewRuleSpot(spots[spots.length - 1].bottom - pageTop);
  inks = [];
  flipbook.jumpTo(ruleToShow === undefined ? flipbook.page : pageOf[ruleToShow + 1]);
  showPage(flipbook.page);
};
/* 마지막 규칙에서 한 칸 아래. 장이 꽉 찼으면 바로 아래 */
const placeNewRuleSpot = lastBottom => {
  const natural = FIRST_LINE + lastBottom + GRID, lowest = list.clientHeight - 34;
  newRuleSpot.style.marginTop = `${Math.min(0, lowest - natural) - GRID / 2}px`;
  pages[pages.length - 1].append(newRuleSpot);
};

/* ---------- 글자 그리기 ---------- */
/* 화면에 놓인 글자를 그 자리 그대로 그림. colorOf(스타일)는 글자색 */
export const drawTextOf = (root, c, origin, colorOf) => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let node; node = walker.nextNode();) {
    if (node.parentElement.offsetParent === null) continue;
    const style = getComputedStyle(node.parentElement), lines = [];
    let offset = 0;
    for (const letter of node.data) { // 줄이 바뀌는 곳을 글자의 자리로 알아냄
      range.setStart(node, offset);
      range.setEnd(node, offset += letter.length);
      const box = range.getClientRects()[0];
      if (!box || letter === '\n') continue;
      let line = lines[lines.length - 1];
      if (!line || Math.abs(box.top - line.top) > 3) lines.push(line = {text: '', left: box.left, top: box.top, height: box.height});
      line.text += letter;
    }
    c.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    c.fillStyle = colorOf(style);
    const {fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent} = c.measureText('가');
    for (const {text, left, top, height} of lines) {
      if (text.trim()) c.fillText(text, left - origin.left, top - origin.top + (height + ascent - descent) / 2);
    }
  }
};
/* 옆에서 본 보관함의 뚜껑이 열리고 화살표가 나오는 그림. 통에 가린 화살표는 그리지 않음 */
const drawOpenBin = (c, x, y) => {
  const draw = (points, isClosed) => {
    c.beginPath();
    points.forEach(point => c.lineTo(...point));
    if (isClosed) c.closePath();
    c.stroke();
  };
  c.save();
  c.translate(x, y);
  c.scale(0.625, 0.625);
  Object.assign(c, {strokeStyle: GREEN, lineWidth: 2.5, lineCap: 'round', lineJoin: 'round'});
  draw([[3.4, 19.6], [26.6, 19.4], [26.1, 38], [3.9, 38]], true);
  c.save();
  c.translate(1.6, 15.8);
  c.rotate(-0.52);
  draw([[0, -6.2], [26.5, -5.9], [26.3, 0], [0.2, 0.2]], true);
  c.restore();
  c.beginPath();
  c.rect(-5, -10, 60, 28.6);
  c.rect(28.4, 18.6, 27, 20);
  c.clip();
  c.beginPath();
  c.moveTo(11.5, 24);
  c.bezierCurveTo(13, 14.5, 22, 10, 39, 10);
  c.stroke();
  draw([[33, 4], [39.6, 10], [33.2, 16.4]]);
  c.restore();
};
const inkOf = index => {
  if (inks[index]) return inks[index];
  const {clientWidth: width, clientHeight: height} = list, [canvas, c] = createCanvas(width, height);
  if (pages[index]) {
    drawTextOf(pages[index], c, list.getBoundingClientRect(), style => style.getPropertyValue('--text'));
    for (const icon of pages[index].querySelectorAll('.usage-icon')) {
      const box = icon.getBoundingClientRect(), origin = list.getBoundingClientRect();
      drawOpenBin(c, box.left - origin.left + 7, box.top - origin.top + box.height / 2 - 12);
    }
    writePageNumber(c, index, pages.length, rightEdge(width), height - 17);
  }
  return inks[index] = canvas;
};
/* 고른 규칙의 동그라미를 progress(0..1)만큼 그음. 그 장에 고른 규칙이 없으면 false */
const drawCircle = (c, index, progress) => {
  const svg = pages[index]?.querySelector('[aria-checked=true] svg'), box = svg?.getBoundingClientRect();
  if (!box?.width) return false;
  const origin = list.getBoundingClientRect(), path = svg.firstElementChild, length = path.getTotalLength(), steps = 72;
  c.strokeStyle = INK;
  c.lineWidth = 2.2;
  c.lineCap = c.lineJoin = 'round';
  c.beginPath();
  for (let i = 0; i < steps * progress + 1; i++) {
    const {x, y} = path.getPointAtLength(length * Math.min(i / steps, progress));
    c.lineTo(box.left - origin.left + x * box.width / 66, box.top - origin.top + y * box.height / 36);
  }
  c.stroke();
  return true;
};

/* ---------- 플래그 ----------
   종이에 그리므로 넘길 때 종이와 함께 휘어 넘어감. 종이 왼쪽으로 나온 부분은 따로 그림.
   손으로 붙인 것처럼 자리와 각도가 조금씩 다르고, 연필을 들 때마다 새로 정함 */
const FLAG = {left: -12, right: 21, top: -10.5, bottom: 10.5}; // 종이의 왼쪽 끝과 줄의 가운데가 원점
const FLAGS = {
  edit: {colors: ['#fbea98', '#f6da5e'], icon: new Path2D('M5 19l1-4.5L16.5 4 20 7.5 9.5 18zM14 6.5l3.5 3.5')},
  add: {colors: ['#c6e8f2', '#9fd3e6'], icon: new Path2D('M12 5v14M5 12h14')},
};
let holdingPencil = false, flagsIn = 0; // flagsIn: 플래그가 들어온 정도(0..1)
let stopFlags = () => {};
let placements = []; // 플래그마다 어긋난 정도. 맨 앞은 새 규칙
const placementOf = row => placements[row === newRuleSpot ? 0 : row.index + 1] ||= {
  x: 5 * Math.random() - 2.5, y: 7 * Math.random() - 3.5, angle: 0.14 * Math.random() - 0.07,
};

const drawFlag = (c, {colors: [light, deep], icon}) => {
  const {left, right, top, bottom} = FLAG;
  c.save();
  Object.assign(c, {shadowColor: 'rgba(40,25,0,.4)', shadowBlur: 2.5 * pixelRatio(), shadowOffsetY: 1.4 * pixelRatio()});
  c.fillStyle = gradient(c, [left, 0, right, 0], [[0, light], [0.3, deep], [0.7, deep], [1, light]]);
  c.fillRect(left, top, right - left, bottom - top);
  c.restore();
  c.translate(2, -8);
  c.scale(0.667, 0.667);
  c.strokeStyle = INK;
  c.lineWidth = 2.5;
  c.lineCap = c.lineJoin = 'round';
  c.stroke(icon);
};
const flaggedRows = index => [...pages[index].children].filter(row => row === newRuleSpot || row.index >= 0);
const middleOf = row => row.getBoundingClientRect().top + (row === newRuleSpot ? GRID : GRID / 2);
/* 화면의 그 자리에 보이는 플래그의 줄 */
const flagAt = ({clientX, clientY}) => {
  if (!holdingPencil || isEditorOpen()) return;
  const {left} = list.getBoundingClientRect();
  return flaggedRows(flipbook.page).find(row => {
    const {x, y, angle} = placementOf(row), dx = clientX - left - x, dy = clientY - middleOf(row) - y;
    const along = dx * Math.cos(angle) + dy * Math.sin(angle), across = dy * Math.cos(angle) - dx * Math.sin(angle);
    return along >= FLAG.left && along <= FLAG.right && across >= FLAG.top && across <= FLAG.bottom;
  });
};
const drawFlags = (c, index) => {
  if (!flagsIn || !pages[index]) return;
  const origin = list.getBoundingClientRect();
  flaggedRows(index).forEach((row, i) => {
    const entered = clamp(flagsIn * 1.5 - 0.1 * Math.min(5, i), 0, 1); // 위에서부터 차례로 들어옴
    const {x, y, angle} = placementOf(row);
    c.save();
    c.globalAlpha = Math.min(1, entered * 2.5);
    c.translate(x - 60 * (1 - entered) ** 3, middleOf(row) - origin.top + y);
    c.rotate(angle);
    drawFlag(c, row === newRuleSpot ? FLAGS.add : FLAGS.edit);
    c.restore();
  });
};
/* 종이 왼쪽으로 나온 부분. last까지 뒤에 깔린 장의 플래그도 아래에 그림 */
const drawTabs = (index, last = index, canvas = document.createElement('canvas')) => {
  const c = sizeCanvas(canvas, TAB_WIDTH, paperSize(book).height), scale = pixelRatio();
  c.setTransform(scale, 0, 0, scale, Math.round(TAB_WIDTH * scale), Math.round(LIST_TOP * scale));
  for (let i = last; i >= index; i--) drawFlags(c, i);
  return canvas;
};

/* ---------- 장 보이기와 넘기기 ---------- */
const showPage = (index, {drawCircle: animated = false} = {}) => {
  stopCircle?.();
  stopCircle = null;
  shownPage = index;
  pages.forEach((page, i) => page.classList.toggle('on', i === index));
  const ink = inkOf(index), canvas = $('rule-ink'), {clientWidth: width, clientHeight: height} = list;
  const draw = progress => {
    const c = sizeCanvas(canvas, width, height);
    c.drawImage(ink, 0, 0, width, height);
    const hasCircle = drawCircle(c, index, progress);
    drawFlags(c, index);
    drawPageTabs(index);
    return hasCircle;
  };
  Object.assign(canvas.style, {width: `${width}px`, height: `${height}px`});
  if (!animated || prefersReducedMotion() || !draw(0.01)) return draw(1);
  stopCircle = animate(CIRCLE_TIME, t => draw(1 - (1 - t) ** 1.7), () => { stopCircle = null; });
};
const drawPageTabs = index => {
  const canvas = $('flag-tabs');
  canvas.hidden = !flagsIn || isEditorOpen();
  if (canvas.hidden) return;
  Object.assign(canvas.style, {width: `${TAB_WIDTH}px`, height: `${paperSize(book).height}px`});
  drawTabs(index, pages.length - 1, canvas); // 뒷장의 플래그가 늘 보여야 넘길 때 갑자기 나타나거나 사라지지 않음
};

export const drawGrid = (c, {width, height}, color, thickness = 1) => {
  c.fillStyle = color;
  for (let y = GRID_OFFSET; y < height; y += GRID) c.fillRect(0, y, width, thickness);
  for (let x = GRID_OFFSET; x < width; x += GRID) c.fillRect(x, 0, thickness, height);
};
/* 넘기거나 들어 올릴 종이. 화면에 보이던 그림을 그대로 옮김 */
export const makeRuleSheet = (index = flipbook.page) => {
  const size = paperSize(book), [front, c] = createCanvas(size.width, size.height), scale = pixelRatio();
  clipToPaper(c, size);
  c.fillStyle = '#fbfaf3';
  c.fillRect(0, 0, size.width, size.height);
  drawGrid(c, size, 'rgba(120,150,190,.24)');
  c.setTransform(scale, 0, 0, scale, 0, Math.round(LIST_TOP * scale));
  c.drawImage(inkOf(index), 0, 0, list.clientWidth, list.clientHeight);
  drawCircle(c, index, 1);
  drawFlags(c, index);
  const sheet = makeSheet(front, size.width, back => drawGrid(back, size, 'rgba(110,135,170,.3)', 1.2));
  if (flagsIn) {
    sheet.frontTab = drawTabs(index);
    sheet.backTab = tint(sheet.frontTab, '#e6d9a4', 'y');
  }
  return sheet;
};

const flipbook = new Flipbook({
  book, canvas: $('rule-flying'),
  countPages: () => pages.length,
  makeSheet: makeRuleSheet,
  showPage: index => showPage(index),
  onShade: shade => book.querySelector('.grid').style.setProperty('--shade', shade),
  isLocked: isEditorOpen,
  onStart: () => $('pencil').classList.add('aside'), // 넘기는 동안 연필이 비킴
  onRest: () => $('pencil').classList.remove('aside'),
});
export const ruleOverlay = flipbook.overlay;
/* 넘기거나 동그라미를 긋던 것을 바로 끝냄 */
export const finishRuleBook = () => {
  flipbook.finish();
  if (stopCircle) showPage(flipbook.page);
};

export const showRuleBook = shown => {
  if (!shown) holdPencil(false);
  else {
    if (!isEditorOpen()) {
      flipbook.finish();
      layOutRules(state.selectedRule);
    }
    drawRings($('rule-rings'), book.offsetWidth);
  drawStack($('rule-stack'), paperSize(book), BOARDS.rules);
    placePencil();
  }
  book.classList.toggle('up', shown);
  setPressed('rules-button', shown);
};
export const resizeRuleBook = () => {
  flipbook.finish();
  drawRings($('rule-rings'), book.offsetWidth);
  drawStack($('rule-stack'), paperSize(book), BOARDS.rules);
  layOutRules();
  placePencil();
};

/* ---------- 연필 ---------- */
export const isHoldingPencil = () => holdingPencil;
export const holdPencil = holding => {
  if (holding === holdingPencil) return;
  holdingPencil = holding;
  if (holding) placements = [];
  book.classList.toggle('flagged', holding);
  setPressed('pencil-badge', holding);
  $('pencil-hint').classList.toggle('up', holding);
  $('pencil').classList.toggle('on', holding);
  if (holding) sounds.pencilArrived();
  stopFlags();
  const from = flagsIn, to = holding ? 1 : 0, time = prefersReducedMotion() ? 0 : holding ? 420 : 170;
  stopFlags = animate(time, t => {
    flagsIn = from + (to - from) * t;
    if (!stopCircle) showPage(shownPage);
  });
};
/* 심 끝을 장 번호의 왼쪽 위, 한 칸 반 떨어진 곳에 둠.
   드나들 때는 노트 아래쪽의 한 점(pivot)을 축으로 돎: 화면 아래에서 누운 채 올라와 왼쪽 아래로 내려앉음 */
const placePencil = () => {
  const x = book.offsetLeft + rightEdge(book.offsetWidth) - 53, y = book.offsetTop + book.offsetHeight - 50;
  const below = Math.max(60, innerHeight - y), radius = 2.5 * below, landing = 25 * Math.PI / 180; // 내려앉는 방향: 수평에서 25° 아래
  const pivotX = radius * Math.sin(landing), pivotY = radius * Math.cos(landing);
  // 심 끝이 화면 아래나 오른쪽으로 사라질 때까지 도는 각도
  const outBelow = Math.asin((pivotY - below - 30) / radius), outRight = Math.acos(clamp((innerWidth + 30 - x - pivotX) / radius, -1, 1));
  const turn = 115 - Math.max(outBelow, outRight) * 180 / Math.PI;
  // 종이를 넘기는 동안에는 노트 바로 옆으로 비킴. 자리가 좁으면 심이 화면 끝에 걸치는 데까지만
  const besideX = Math.min(book.offsetLeft + book.offsetWidth + 6, innerWidth - 26);
  const step = 115 - Math.acos((besideX - x - pivotX) / radius) * 180 / Math.PI;
  const {style} = $('pencil');
  Object.assign(style, {left: `${x}px`, top: `${y}px`});
  style.setProperty('--pivot-x', `${pivotX}px`);
  style.setProperty('--pivot-y', `${pivotY}px`);
  style.setProperty('--turn', `${turn}deg`);
  style.setProperty('--step', `${step}deg`);
};
$('pencil-badge').onclick = () => holdPencil(!holdingPencil);
/* 연필을 들었을 때: 규칙이면 고치고, 빈 자리면 새로 적고, 그 밖은 취소 */
book.addEventListener('click', event => {
  if (!holdingPencil || isEditorOpen() || performance.now() - flipbook.draggedAt < 80) return;
  event.stopPropagation();
  const rows = [...pages[flipbook.page].children];
  const isBeside = row => { // 플래그처럼 그 줄의 옆을 누름. 자판으로 누르면 detail이 0
    const {top, bottom} = row.getBoundingClientRect();
    return event.detail && event.clientY >= top && event.clientY < bottom;
  };
  const chosen = event.detail && flagAt(event) || rows.find(row => row.contains(event.target)) || rows.find(isBeside);
  if (chosen === newRuleSpot) ruleBook.onEdit(-1);
  else if (chosen?.index >= 0) ruleBook.onEdit(chosen.index);
  else holdPencil(false);
}, true);
book.addEventListener('pointermove', event => book.classList.toggle('on-flag', !!flagAt(event)));
addEventListener('pointerdown', event => {
  if (!holdingPencil || event.target.closest('#rule-book,#pencil-badge,#pencil-hint')) return;
  holdPencil(false);
  event.hasDismissed = true; // 연필만 내려놓고 노트는 그대로 둠
}, true);

/* 탁자 위의 노트에 보일 장 */
export const paintRuleNote = () => {
  if (!book.classList.contains('up')) layOutRules(state.selectedRule);
  return makeRuleSheet().front;
};
