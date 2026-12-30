/* 기록 노트: 굴린 결과를 앞 장부터 차례로 적음. 최신 기록은 마지막 장의 맨 아래 */
import {Flipbook} from './flipbook.js';
import {
  BOARDS, clipToPaper, drawFlyingSheets, drawRings, drawStack, FlyingSheet, freeScratch, makeSheet, makeTearingSheet, paperSize, writePageNumber,
} from './paper.js';
import {boxPath, describeDie, diceInOrder, drawBadge, outputsOf, sketchDice} from './score.js';
import {sounds} from './sound.js';
import {save, state} from './state.js';
import {$, clamp, createCanvas, gradient, isUp, pixelRatio, prefersReducedMotion, setPressed, sizeCanvas} from './util.js';

const MAX_RECORDS = 200;
const ROW = 44, FIRST_ROW = 23; // 줄 높이, 첫 줄의 위쪽
const DICE_LEFT = 42, SUM_SPACE = 96; // 주사위가 시작하는 곳, 줄 끝에 합을 적을 자리
const MIN_DIE_STEP = 27, MAX_DIE_STEP = 31;
const INK = '#2c3c70';
const NAME_FONT = '600 11.5px -apple-system,"Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR",sans-serif';
const VALUE_FONT = '900 15px Nunito,Arial';
const MAX_TORN = 3, TEAR_GAP = 45;

const book = $('log-book');
const ruler = document.createElement('canvas').getContext('2d');
let pages = []; // 장마다 {first: 첫 기록의 번호(log 안에서), records}
let drawnKey = '';

/* ---------- 자리 정하기 ---------- */
const measure = (font, text) => {
  ruler.font = font;
  return ruler.measureText(text).width;
};
const shorten = name => {
  if (measure(NAME_FONT, name) <= 110) return name;
  while (measure(NAME_FONT, `${name}…`) > 110) name = name.slice(0, -1);
  return `${name}…`;
};
const pageLayout = () => {
  const space = book.offsetWidth - SUM_SPACE, dicePerRow = clamp(Math.floor(space / MIN_DIE_STEP), 4, 10);
  return {
    dicePerRow,
    dieStep: Math.min(MAX_DIE_STEP, space / dicePerRow),
    rowsPerPage: Math.max(3, Math.floor((book.offsetHeight - 40) / ROW)),
  };
};
/* 기록 하나의 출력을 적을 자리. 주사위 뒤에 이어 적고, 넘치면 다음 줄로 내림 */
const placeOutputs = (record, {dicePerRow, dieStep}) => {
  const right = book.offsetWidth - 3, count = record.dice.length, texts = [];
  let row = Math.ceil(count / dicePerRow) - 1;
  let x = DICE_LEFT + ((count - 1) % dicePerRow + 1) * dieStep + 5;
  for (const [fullName, value] of outputsOf(record)) {
    const name = shorten(fullName);
    value.split(/(?<=,) /).forEach((part, i) => {
      const nameWidth = i || !name ? 0 : measure(NAME_FONT, name) + 3, partWidth = measure(VALUE_FONT, part);
      if (x + nameWidth + partWidth > right && x > 44) { row++; x = 44; }
      if (nameWidth) texts.push({text: name, x, row, font: NAME_FONT});
      texts.push({text: part, x: x + nameWidth, row, font: VALUE_FONT});
      x += nameWidth + partWidth + 4;
    });
    x += 7;
  }
  return {texts, rows: row + 1};
};
const splitIntoPages = () => { // 여러 줄인 기록은 장 사이에서 나누지 않음
  const layout = pageLayout(), result = [{first: 0, records: []}];
  let filled = 0;
  state.log.forEach((record, i) => {
    const {rows} = placeOutputs(record, layout);
    if (filled && filled + rows > layout.rowsPerPage) {
      result.push({first: i, records: []});
      filled = 0;
    }
    result[result.length - 1].records.push(record);
    filled += rows;
  });
  return result;
};

/* ---------- 그리기 ---------- */
/* 기록 하나를 적고, 쓴 줄 수를 돌려줌 */
const drawRecord = (c, record, number, firstRow, layout) => {
  const {texts, rows} = placeOutputs(record, layout), rowTop = row => FIRST_ROW + (firstRow + row) * ROW;
  c.fillStyle = c.strokeStyle = INK;
  c.textAlign = 'right';
  c.font = `900 ${number > 999 ? 11 : 14}px Nunito,Arial`;
  c.fillText(`${number}.`, 33, rowTop(0) + 32.4);
  c.textAlign = 'center';
  const held = record.dice.filter(die => die.held).length, size = layout.dieStep - 1.8;
  for (let first = 0, row = 0; first < held; first += layout.dicePerRow, row++) {
    const count = Math.min(held - first, layout.dicePerRow);
    c.save();
    c.translate(DICE_LEFT + 0.5, rowTop(row) + 39 - size - 1.5);
    c.lineWidth = 1.5;
    c.stroke(new Path2D(boxPath(count * layout.dieStep + 2.4, size + 4.5, number * 3 + row)));
    c.restore();
  }
  /* 감싼 사각형이 왼쪽의 빨간 줄과 옆의 주사위에 닿지 않게 조금씩 띄움 */
  const shift = i => !held ? 0 : i < held ? 3 : 7;
  sketchDice(record, number).forEach((die, i) => {
    const x = DICE_LEFT + i % layout.dicePerRow * layout.dieStep + shift(i);
    drawBadge(c, die, x, rowTop(Math.floor(i / layout.dicePerRow)), layout.dieStep - 1.8);
  });
  c.textAlign = 'left';
  for (const {text, x, row, font} of texts) {
    c.font = font;
    c.fillText(text, x + shift(Infinity), rowTop(row + 1) - (font === VALUE_FONT ? 13 : 13.5));
  }
  return rows;
};
const paintPage = (c, index) => {
  const size = paperSize(book), {width, height} = size, page = pages[index];
  clipToPaper(c, size);
  c.fillStyle = gradient(c, [0, 0, 0, height], [[0, '#fdfbf3'], [1, '#f9f5e9']]);
  c.fillRect(0, 0, width, height);
  c.fillStyle = '#b9c6d6';
  for (let y = 22.8; y < height; y += ROW) c.fillRect(0, y, width, 1.2);
  c.fillStyle = 'rgba(205,80,80,.55)';
  c.fillRect(36, 0, 1.2, height);
  if (!page) return;
  const layout = pageLayout();
  let row = 0;
  c.lineJoin = 'round';
  page.records.forEach((record, i) => {
    row += drawRecord(c, record, state.firstNumber + page.first + i, row, layout);
  });
  writePageNumber(c, index, pages.length, width - 12, height - 7.9);
};
const paintedPage = (index, maxScale = 3) => {
  const {width, height} = paperSize(book), [canvas, c] = createCanvas(width, height, Math.min(maxScale, pixelRatio()));
  paintPage(c, index);
  return canvas;
};
const showPage = index => {
  const {width, height} = paperSize(book);
  const key = [index, state.firstNumber, state.log.length, pages.length, width, height, pixelRatio()].join();
  if (key === drawnKey) return;
  drawnKey = key;
  paintPage(sizeCanvas($('log-ink'), width, height), index);
};
const describePage = index => {
  const {first, records} = pages[index];
  const sentences = records.map((record, i) => {
    const words = [...diceInOrder(record).map(describeDie), ...outputsOf(record).map(output => output.join(' ').trim())];
    return `${state.firstNumber + first + i}번 ${words.join(', ')}`;
  });
  return `${sentences.join('. ')}. ${index + 1} / ${pages.length}장`;
};

const flipbook = new Flipbook({
  book, canvas: $('log-flying'),
  countPages: () => pages.length,
  makeSheet: index => makeSheet(paintedPage(index), book.offsetWidth),
  showPage,
  onShade: shade => $('log-page').style.setProperty('--shade', shade),
  isLocked: () => !!tearing,
  onTurn: () => askToWipe(false),
  onRest: () => draw(),
});
const draw = () => {
  const visible = isUp('log-book'), empty = !state.log.length;
  $('wipe-badge').classList.toggle('off', !visible || empty);
  if (!visible) return;
  pages = splitIntoPages();
  flipbook.jumpTo(flipbook.page);
  showPage(flipbook.page);
  drawStack($('log-stack'), paperSize(book), BOARDS.log);
  drawRings($('log-rings'), book.offsetWidth);
  $('log-text').textContent = describePage(flipbook.page);
  book.setAttribute('aria-label', empty ? '기록 노트. 아직 기록이 없습니다' : '기록 노트. 위아래 화살표로 넘김');
};

/* ---------- 밖에서 쓰는 것 ---------- */
export const nextNumber = () => state.firstNumber + state.log.length;
export const addRecord = record => {
  state.log.push(record);
  while (state.log.length > MAX_RECORDS) { // 넘치면 가장 오래된 장을 통째로 뺌
    const dropped = splitIntoPages()[1].first;
    state.log.splice(0, dropped);
    state.firstNumber += dropped;
  }
  save();
  draw();
};
export const showLogBook = shown => {
  askToWipe(false);
  book.classList.toggle('up', shown);
  setPressed('log-button', shown);
  flipbook.finish();
  stopTearing();
  if (shown) {
    pages = splitIntoPages();
    flipbook.jumpTo(flipbook.lastPage);
  }
  draw();
};
export const resizeLogBook = () => {
  askToWipe(false);
  flipbook.finish();
  stopTearing();
  draw();
};

/* ---------- 지우기 ---------- */
let tearing = 0;
/* 한 번 물어봄. 묻는 동안에는 찢으려는 듯 종이의 꼭짓점을 들고 있음 */
const askToWipe = asking => {
  if (asking && !isUp('wipe-confirm')) {
    flipbook.finish();
    flipbook.liftCorner(makeTearingSheet(paintedPage(flipbook.page), paperSize(book)), paintedPage(flipbook.page + 1));
  } else if (!asking) flipbook.dropCorner();
  $('wipe-confirm').classList.toggle('up', asking);
  $('wipe-badge').setAttribute('aria-expanded', asking);
};
const stopTearing = () => {
  if (!tearing) return;
  cancelAnimationFrame(tearing);
  tearing = 0;
  flipbook.overlay.hide();
  freeScratch();
};
/* 찢을 장의 번호들. 보던 장이 맨 앞이고, 다음은 그 뒤와 앞의 가까운 장 */
const pagesToTear = current => pages.map((_, i) => i)
  .sort((a, b) => (a < current) - (b < current) || Math.abs(a - current) - Math.abs(b - current))
  .slice(0, MAX_TORN);

const wipe = () => {
  const lift = flipbook.corner?.turned || 0, size = paperSize(book);
  flipbook.finish();
  const sheets = prefersReducedMotion() ? [] : pagesToTear(flipbook.page).map((page, i) => new FlyingSheet(
    makeTearingSheet(paintedPage(page, i ? 1.5 : 2), size),
    {lift: i ? 0 : lift, room: book.offsetLeft, delay: i * TEAR_GAP},
  ));
  state.log = [];
  state.firstNumber = 1;
  flipbook.jumpTo(0);
  save();
  draw();
  sounds.pagesTorn(Math.max(1, sheets.length));
  askToWipe(false);
  const step = () => {
    const flying = sheets.filter(sheet => !sheet.gone).reverse(); // 밑에 깔린 장부터 그림
    if (!flying.length) return stopTearing();
    drawFlyingSheets(flipbook.overlay.begin(2), flying, size.width);
    tearing = requestAnimationFrame(step);
  };
  if (sheets.length) tearing = requestAnimationFrame(step);
};
$('wipe-badge').onclick = () => askToWipe(!isUp('wipe-confirm'));
$('wipe-confirm').onclick = wipe;
addEventListener('pointerdown', event => {
  if (!isUp('wipe-confirm') || event.target.closest('#wipe-confirm,#wipe-badge')) return;
  askToWipe(false);
  event.hasDismissed = true; // 묻는 것만 닫고 노트는 그대로 둠
}, true);

/* 탁자 위의 노트에 보일 마지막 장 */
export const paintLogNote = () => {
  pages = splitIntoPages();
  return paintedPage(pages.length - 1);
};
export const notePageWidth = () => book.offsetWidth;
