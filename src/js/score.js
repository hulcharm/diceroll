/* 굴린 결과를 계산하고, 손으로 그린 듯한 주사위로 나타냄 */
import {sidesOf} from './dice-kinds.js';
import {isSetting} from './rule-settings.js';
import {applyRules, parseRules} from './rules.js';
import {DEFAULT_RULE} from './state.js';
import {element} from './util.js';

/* 40×40 칸 안의 윤곽. textY는 글자 중심의 높이, twoDigit은 두 자리일 때 글자를 줄이는 비율 */
const BADGES = {
  D4: {outline: '20,1.5 38,35 2,35', textY: 23.5, fontSize: 21},
  D6: {outline: '5,5 35,5 35,35 5,35', textY: 20.5, fontSize: 23},
  D8: {outline: '20,2.5 37.5,20 20,37.5 2.5,20', textY: 20.5, fontSize: 20},
  D10: {outline: '20,1 37.5,27 20,39 2.5,27', textY: 25, fontSize: 19.5, twoDigit: 0.94},
  D12: {outline: '20,3 37.5,16 31,36.5 9,36.5 2.5,16', textY: 21.5, fontSize: 21},
  D20: {outline: '20,2 36,11 36,29 20,38 4,29 4,11', textY: 20.5, fontSize: 20},
};
const badgeFontSize = (kind, value) => {
  const {fontSize, twoDigit = 0.88} = BADGES[kind];
  return value > 9 ? fontSize * twoDigit : fontSize;
};

/* 높은 결과부터. 같으면 면이 많은 주사위부터 */
const highestFirst = dice => [...dice].sort((a, b) => b.value - a.value || sidesOf(b.kind) - sidesOf(a.kind));

/* 고정했던 주사위를 앞으로 */
const heldFirst = dice => [...dice].sort((a, b) => !!b.held - !!a.held);

/* 규칙이 있으면 계산에 쓰인 주사위를 앞에 두고 밑줄을 그음. 모두 쓰였어도 그어, 규칙으로 계산했음을 보임. 굴리는 법만 정한 규칙은 기본 규칙으로 계산하고 밑줄을 긋지 않음 */
export const scoreDice = (dice, rules) => {
  const sorted = highestFirst(dice);
  if (!rules) return {dice: heldFirst(sorted)};
  if (rules.every(isSetting)) return {dice: heldFirst(sorted), outputs: applyRules([...rules, ...parseRules(DEFAULT_RULE.text)], sorted).outputs};
  const {outputs, used} = applyRules(rules, sorted);
  const marked = sorted.map((die, i) => ({...die, used: used.has(i)}));
  return {dice: heldFirst(marked.sort((a, b) => b.used - a.used)), outputs};
};

export const diceInOrder = record => record.outputs ? record.dice : heldFirst(highestFirst(record.dice));
export const outputsOf = ({dice, outputs}) => {
  if (outputs) return outputs;
  return dice.length > 1 ? [['합', String(dice.reduce((sum, die) => sum + die.value, 0))]] : [];
};
export const describeDie = ({kind, value, used, held}) => `${held ? '고정한 ' : ''}${kind} ${value}${used === false ? ' 쓰지 않음' : ''}`;

/* 모양을 기록 번호로 정해, 결과 종이와 기록 노트의 그림이 같음 */
export const sketchDice = (record, number) => {
  let seed = (number * 7919 + 11) % 2147483647;
  const wobble = size => {
    seed = seed * 16807 % 2147483647;
    return (seed / 2147483647 - 0.5) * size;
  };
  wobble(1); wobble(1);
  return diceInOrder(record).map(die => ({
    ...die,
    points: BADGES[die.kind].outline.split(' ').map(point => point.split(',').map(x => +x + wobble(1.6))),
    turn: wobble(7),
    underline: die.used ? [wobble(1.4), wobble(1.6), wobble(1.4)] : null,
  }));
};

/* 고정한 주사위를 한꺼번에 감싸는, 손으로 그린 사각형 */
export const boxPath = (width, height, seed) => {
  const wobble = i => (((seed * 31 + i * 17) * 7919 % 100) / 100 - 0.5) * 2.2, at = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const [a, b, d, e] = [[wobble(1), wobble(2)], [width + wobble(3), wobble(4)], [width + wobble(5), height + wobble(6)], [wobble(7), height + wobble(8)]];
  const middle = ([x0, y0], [x1, y1], i) => at((x0 + x1) / 2 + wobble(i) * 0.5, (y0 + y1) / 2 + wobble(i + 1) * 0.5);
  return `M${at(...a)}Q${middle(a, b, 9)} ${at(...b)}Q${middle(b, d, 11)} ${at(...d)}Q${middle(d, e, 13)} ${at(...e)}Q${middle(e, a, 15)} ${at(...a)}Z`;
};
/* 캔버스에 그리는 주사위. y는 주사위가 놓인 줄의 위쪽 */
export const drawBadge = (c, {kind, value, points, turn, underline}, x, y, size) => {
  c.save();
  c.translate(x + size / 2, y + 39 - size / 2);
  c.rotate(turn * Math.PI / 180);
  c.scale(size / 40, size / 40);
  c.translate(-20, -20);
  c.beginPath();
  points.forEach(point => c.lineTo(...point));
  c.closePath();
  c.lineWidth = 2.3;
  c.stroke();
  const fontSize = badgeFontSize(kind, value) * 0.96;
  c.font = `900 ${fontSize}px Nunito,Arial`;
  c.fillText(value, 20, BADGES[kind].textY + 0.329 * fontSize);
  c.restore();
  if (!underline) return;
  const lineY = y + 40.6, [left, middle, right] = underline;
  c.lineWidth = 2;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x + 2, lineY + left);
  c.quadraticCurveTo(x + size / 2, lineY + middle, x + size - 2, lineY + right);
  c.stroke();
};
const badgeSvg = (die, size, rowHeight, top) => {
  const {kind, value, points, turn, underline} = die, round = x => x.toFixed(1);
  const [left, middle, right] = (underline || []).map(y => round(top + 43 + y));
  return `<svg ${die.held ? 'class="held"' : ''} width="${size}" style="${die.isFirstHeld ? 'margin-left:5px;' : ''}${die.isLastHeld ? 'margin-right:12px' : ''}" viewBox="0 0 40 ${round(40 * rowHeight / size)}" role="img" aria-label="${describeDie(die)}">
    <g transform="translate(0 ${top}) rotate(${round(turn)} 20 20)">
      <polygon points="${points.map(point => point.map(round).join()).join(' ')}" fill="none" stroke-width="2.3"/>
      <text x="20" y="${BADGES[kind].textY}" font-size="${badgeFontSize(kind, value)}" text-anchor="middle" dominant-baseline="central"
        stroke="none" font-family="Nunito,Arial" font-weight="900" letter-spacing="-.5">${value}</text>
    </g>
    ${underline ? `<path d="M2.5 ${left}Q20 ${middle} 37.5 ${right}" fill="none" stroke-width="2.4"/>` : ''}
  </svg>`;
};
/* number가 없으면 번호 없이 보임 */
export const showScore = (container, record, {number, size}) => {
  const rowHeight = size + 10;
  container.style.setProperty('--row', `${rowHeight}px`);
  container.innerHTML = (number ? `<span class="number">${number}.</span>` : '')
    + sketchDice(record, number || 1).map((die, i, all) => ({...die, isFirstHeld: die.held && !i, isLastHeld: die.held && all[i + 1] && !all[i + 1].held})).map(die => badgeSvg(die, size, rowHeight, number ? 2 : 1.5)).join('');
  for (const [name, value] of outputsOf(record)) {
    const output = element('span', 'output');
    output.append(name ? `${name} ` : '', element('b', '', value));
    container.append(output);
  }
  boxHeld(container, rowHeight, number || 1);
};
/* 줄이 바뀌면 줄마다 따로 감쌈 */
const boxHeld = (container, rowHeight, number) => {
  const outer = container.getBoundingClientRect(), rows = new Map();
  for (const svg of container.querySelectorAll('.held')) {
    const {left, right, top} = svg.getBoundingClientRect(), key = Math.round(top), row = rows.get(key) || {left, right, top};
    rows.set(key, {top, left: Math.min(left, row.left), right: Math.max(right, row.right)});
  }
  let count = 0;
  for (const {left, right, top} of rows.values()) {
    const width = right - left + 7, height = rowHeight - 6;
    container.insertAdjacentHTML('beforeend', `<svg class="held-box" aria-hidden="true" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="left:${left - outer.left - 3.5}px;top:${top - outer.top + 0.5}px;height:${height}px">
      <path d="${boxPath(width, height, number * 3 + count++)}" fill="none" stroke-width="2"/></svg>`);
  }
};
