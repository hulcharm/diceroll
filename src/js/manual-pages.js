/* 규칙 설명서의 내용과, 한 장을 그리는 법. 맨 앞은 차례가 있는 표지, 맨 뒤는 보증서 */
import {clamp} from './util.js';

export const WIDTH = 239, HEIGHT = 274; // 그리는 단위. 화면에서는 자리에 맞춰 키우거나 줄임
const TITLE = '규칙 설명서';
const TOPICS = [
  ['출력하기', [
    ['출력 = 높은 2개', '= 왼쪽은 화면에 나올 이름입니다.'],
    ['높은 2개', '이름 없이 값만 출력합니다.'],
    ['명중 = D20 중 높은 1개\n피해 = 나머지 합', '줄을 바꿔 적으면 줄마다 따로 출력합니다.'],
  ]],
  ['종류로 고르기', [
    ['모두 합', '모든 주사위의 결과를 더합니다.'],
    ['D6 합', 'D6의 결과를 더합니다.'],
    ['D6, D8 합', 'D6와 D8의 결과를 더합니다.'],
    ['D4 아닌 것 합', 'D4를 뺀 나머지를 더합니다.'],
    ['나머지 합', '앞에서 쓰고 남은 주사위를 더합니다.'],
  ]],
  ['결과로 고르기', [
    ['6 이상 개수', '결과가 6 이상인 주사위를 셉니다.'],
    ['3 이하 개수', '결과가 3 이하인 주사위를 셉니다.'],
    ['6 초과 개수, 3 미만 개수', '6과 3은 세지 않습니다.'],
    ['3~5 개수', '결과가 3 이상 5 이하면 셉니다.'],
    ['6인 것 개수', '결과가 딱 6인 주사위를 셉니다.'],
  ]],
  ['순위로 고르기', [
    ['높은 2개', '가장 높은 결과 두 개를 더합니다.'],
    ['낮은 1개', '가장 낮은 결과 하나를 출력합니다.'],
  ]],
  ['이어서 고르기', [
    ['D6 중 높은 2개', 'D6의 결과 중 높은 두 개를 더합니다.'],
    ['D6 중 3 이상 중 높은 2개', 'D6의 결과 중 3 이상만 남기고, 그중 높은 두 개를 더합니다.'],
  ]],
  ['괄호로 묶기', [
    ['(D4와 D6) 아닌 것', 'D4도 D6도 아닌 주사위를 고릅니다.'],
    ['D4와 (6 이상)', 'D4에, 결과가 6 이상인 주사위를 보탭니다.'],
    ['10 - (D4 합 + 2)', '괄호 안을 먼저 계산합니다.'],
  ]],
  ['계산하기', [
    ['D6 합', 'D6의 결과를 모두 더합니다.'],
    ['D6', '계산을 적지 않으면 합입니다.'],
    ['D6 개수', 'D6가 몇 개인지 셉니다.'],
    ['D20 각각', '더하지 않고 하나씩 출력합니다.'],
  ]],
  ['더하고 빼기', [
    ['높은 1개 + 5', '가장 높은 결과에 5를 더합니다.'],
    ['D8 합 - D4 합', 'D8의 합에서 D4의 합을 뺍니다.'],
    ['D20 각각 + 4', 'D20의 결과마다 4를 더합니다.'],
  ]],
  ['쓸 주사위 정하기', [
    ['D20, D6 사용', '다른 것이 섞이거나 빠진 것이 있으면 출력 뒤에 ?가 붙습니다.'],
    ['D6 4개 사용', 'D6를 딱 네 개 씁니다.'],
    ['D6 4개 이하 사용', 'D6를 한 개부터 네 개까지 씁니다.'],
    ['D6, D8 4개 사용', 'D6와 D8을 합쳐서 네 개 씁니다.'],
    ['D6 4개, D8 4개 사용', 'D6와 D8을 네 개씩 씁니다.'],
  ]],
  ['다시 굴리기', [
    ['2번 다시 굴리기', '굴린 다음 남길 주사위를 고정하고, 나머지만 두 번까지 다시 굴립니다.'],
    ['다시 굴리기', '횟수를 정하지 않고 계속 다시 굴립니다.'],
    ['D6 5개 사용\n2번 다시 굴리기', '쓸 주사위와 함께 적어도 됩니다.'],
  ]],
  ['말하듯이 적기', [
    ['D8과 D6 중에서 높은 것 2개', '조사를 붙여도 됩니다.'],
    ['6 이상인 D6의 개수', '꾸미는 말을 앞에 두어도 됩니다.'],
    ['D20 중 가장 높은 것', '가장을 쓰면 한 개라는 뜻입니다.'],
  ]],
];
const WARRANTY = ['모든 면이 나올 확률은 같습니다.', '좋은 결과는 보증하지 않습니다.'];
const ADDRESS = 'github.com/hulcharm/diceroll';

export const PAGE_COUNT = TOPICS.length + 2, LAST_PAGE = PAGE_COUNT - 1;
const MIDDLE = Math.round(PAGE_COUNT / 2);

/* 화면을 읽어 주는 프로그램에 줄 글 */
export const textOfPage = page => {
  if (!page) return `${TITLE}. ${TOPICS.map(([title], i) => `${i + 1} ${title}`).join(', ')}`;
  if (page === LAST_PAGE) return `품질 보증서. ${WARRANTY.join(' ')} 자세한 설명 ${ADDRESS}`;
  const [title, examples] = TOPICS[page - 1];
  return `${title}. ${examples.map(example => example.join(': ')).join(' ')}`;
};

/* ---------- 누를 수 있는 자리 ---------- */
const INDEX_TOP = 70, INDEX_LINE = 18.6;
/* 차례에서 y에 있는 주제가 적힌 장. 없으면 0 */
export const topicAt = y => {
  const line = Math.floor((y - INDEX_TOP + 13) / INDEX_LINE);
  return line >= 0 && line < TOPICS.length ? line + 1 : 0;
};
export const isOnMagnifier = (x, y) => x > WIDTH - 42 && y < 40;
export const ADDRESS_BOX = {left: 14, top: 216, width: 205, height: 32};

/* ---------- 그리기 ---------- */
const FONT = '"Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif';
const INK = '#24252a', GRAY = '#55575e';
const LEFT = 20, RIGHT = WIDTH - 13, LINE = 17, FIRST_LINE = 41;

const setFont = (c, weight, size, color, align = 'left') => {
  Object.assign(c, {font: `${weight} ${size}px ${FONT}`, fillStyle: color, textAlign: align});
};
const outline = c => { // 왼쪽이 제본된 쪽이라 오른쪽만 둥긂
  c.beginPath();
  c.moveTo(0, 0);
  c.arcTo(WIDTH, 0, WIDTH, HEIGHT, 2);
  c.arcTo(WIDTH, HEIGHT, 0, HEIGHT, 2);
  c.lineTo(0, HEIGHT);
  c.closePath();
};
const shadeAcross = (c, stops) => {
  const shade = c.createLinearGradient(0, 0, WIDTH, 0);
  for (const [x, alpha] of stops) shade.addColorStop(x / WIDTH, `rgba(40,42,55,${alpha})`);
  c.fillStyle = shade;
  c.fill();
};
const wrap = (c, text, width) => text.split('\n').flatMap(part => {
  const lines = [''];
  for (const word of part.split(' ')) {
    const last = lines.length - 1, joined = lines[last] ? `${lines[last]} ${word}` : word;
    if (lines[last] && c.measureText(joined).width > width) lines.push(word);
    else lines[last] = joined;
  }
  return lines;
});
const drawRule = (c, y, thickness) => { c.fillStyle = INK; c.fillRect(LEFT, y, RIGHT - LEFT, thickness); };

const drawCover = c => {
  setFont(c, 800, 19, INK);
  c.fillText(TITLE, LEFT, 35);
  drawRule(c, 49, 1.6);
  TOPICS.forEach(([title], i) => {
    const y = INDEX_TOP + i * INDEX_LINE;
    setFont(c, 400, 12.5, INK);
    c.fillText(title, LEFT + 1, y);
    const end = LEFT + 8 + c.measureText(title).width;
    setFont(c, 600, 12, GRAY, 'right');
    c.fillText(i + 1, WIDTH - 14, y);
    Object.assign(c, {strokeStyle: 'rgba(40,42,50,.45)', lineWidth: 1});
    c.setLineDash([1, 3]);
    c.beginPath();
    c.moveTo(end, y - 3.5);
    c.lineTo(WIDTH - 33, y - 3.5);
    c.stroke();
    c.setLineDash([]);
  });
};
const drawTopic = (c, page) => {
  const [title, examples] = TOPICS[page - 1];
  setFont(c, 800, 14.5, INK);
  c.fillText(title, LEFT, 26);
  drawRule(c, 34, 1.4);
  const styles = [[700, 12.5, INK], [400, 12.5, GRAY]];
  const items = examples.map(example => example.map((text, i) => {
    setFont(c, ...styles[i]);
    return wrap(c, text, RIGHT - LEFT + 2 * i);
  }));
  const lineCount = items.flat(2).length, room = HEIGHT - FIRST_LINE - 19;
  const gap = clamp((room - lineCount * LINE) / items.length, 2.5, 9);
  let y = FIRST_LINE;
  for (const item of items) {
    item.forEach((lines, i) => {
      setFont(c, ...styles[i]);
      for (const line of lines) c.fillText(line, LEFT, (y += LINE) - 4);
    });
    y += gap;
  }
  setFont(c, 600, 11.5, GRAY, 'right');
  c.fillText(page, RIGHT, HEIGHT - 9);
};
const drawWarranty = c => {
  const left = LEFT + 9, right = RIGHT - 9, top = 50, height = 106, center = (LEFT + RIGHT) / 2;
  c.strokeStyle = INK;
  for (const [inset, thickness] of [[0, 1.5], [3.5, 0.6]]) { // 증서처럼 두 겹으로 두른 테두리
    c.lineWidth = thickness;
    c.strokeRect(left + inset, top + inset, right - left - 2 * inset, height - 2 * inset);
  }
  setFont(c, 800, 14.5, INK, 'center');
  c.fillText('품질 보증서', center, top + 34);
  setFont(c, 400, 11.5, INK, 'center');
  WARRANTY.forEach((line, i) => c.fillText(line, center, top + 63 + i * 18));
  setFont(c, 700, 12.5, INK);
  c.fillText('자세한 설명', LEFT, 212);
  setFont(c, 400, 12.5, '#2c3c70');
  c.fillText(ADDRESS, LEFT, 232);
  c.fillRect(LEFT, 235, c.measureText(ADDRESS).width, 0.8);
};
const drawMagnifier = (c, isLarge) => {
  c.save();
  c.translate(WIDTH - 31, 9.5);
  c.scale(0.875, 0.875);
  Object.assign(c, {strokeStyle: INK, lineWidth: 2.1, lineCap: 'round'});
  c.stroke(new Path2D(`M17 10.5a6.5 6.5 0 1 1-13 0a6.5 6.5 0 1 1 13 0M15.5 15.5L20.5 20.5M7.5 10.5h6${isLarge ? '' : 'M10.5 7.5v6'}`));
  c.restore();
};
const drawStaples = (c, x) => {
  for (const y of [HEIGHT * 0.2, HEIGHT * 0.8 - 20]) {
    c.fillStyle = 'rgba(30,30,40,.35)';
    c.fillRect(x - 0.2, y + 0.8, 1.8, 20);
    const metal = c.createLinearGradient(x - 0.9, 0, x + 0.9, 0);
    for (const [at, color] of [[0, '#9b9ea6'], [0.45, '#f1f2f5'], [1, '#7c7f87']]) metal.addColorStop(at, color);
    c.fillStyle = metal;
    c.fillRect(x - 0.9, y, 1.8, 20);
  }
};

export const drawFront = (c, page, isLarge) => {
  outline(c);
  c.fillStyle = '#fdfdfb';
  c.fill();
  shadeAcross(c, [[0, 0.26], [3, 0.13], [10, 0.05], [26, 0], [WIDTH - 14, 0], [WIDTH, 0.05]]);
  c.textBaseline = 'alphabetic';
  if (!page) drawCover(c);
  else if (page === LAST_PAGE) drawWarranty(c);
  else drawTopic(c, page);
  drawMagnifier(c, isLarge);
  if (!page) drawStaples(c, 1.4);
};
/* 뒷면은 비어 있고, 얇은 종이라 앞면이 희미하게 비침. 휴대폰에서는 화면 밖으로 넘어가므로 아무것도 적지 않음 */
export const drawBack = (c, front) => {
  outline(c);
  c.fillStyle = '#fbfbf8';
  c.fill();
  c.globalAlpha = 0.045;
  c.drawImage(front, 0, 0, WIDTH, HEIGHT);
  c.globalAlpha = 1;
  outline(c);
  shadeAcross(c, [[0, 0.22], [4, 0.1], [14, 0.03], [34, 0], [WIDTH - 14, 0], [WIDTH, 0.05]]);
};

/* 펼쳐 둔 책. landed는 왼쪽에 넘어가 있는 장 수, page는 오른쪽에 보이는 장. 쌓인 장은 가장자리로 두께가 보임 */
export const drawOpenBook = (c, {landed, page, sheetOf, pixel}) => {
  const drawStack = (side, count, image) => { // side 1은 오른쪽, -1은 왼쪽
    c.save();
    c.scale(side, 1);
    c.save();
    Object.assign(c, {shadowColor: 'rgba(20,15,10,.45)', shadowBlur: 7 * pixel, shadowOffsetY: 3 * pixel, fillStyle: '#eee'});
    outline(c);
    c.fill();
    c.restore();
    for (let i = Math.min(4, Math.ceil(count / 3)); i > 0; i--) {
      c.save();
      c.translate(i * 0.9, i * 0.55);
      outline(c);
      Object.assign(c, {fillStyle: i % 2 ? '#e9e9e5' : '#f6f6f3', strokeStyle: 'rgba(60,62,75,.32)', lineWidth: 0.4});
      c.fill();
      c.stroke();
      c.restore();
    }
    c.scale(side, 1);
    c.drawImage(image, side > 0 ? 0 : -WIDTH, 0, WIDTH, HEIGHT);
    c.restore();
  };
  if (landed) drawStack(-1, landed - 1, sheetOf(landed - 1).back);
  drawStack(1, LAST_PAGE - page, sheetOf(page).front);
  if (landed === MIDDLE && page === MIDDLE) drawStaples(c, 0); // 한가운데를 펴면 안쪽 철심이 보임
};
