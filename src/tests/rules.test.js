import './outside-browser.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {countsFor} from '../js/rule-settings.js';
import {parseRules} from '../js/rules.js';
import {scoreDice} from '../js/score.js';

/* 'D20 17, D6 6'을 주사위로 */
const diceOf = text => text.split(', ').map(die => { const [kind, value] = die.split(' '); return {kind, value: +value}; });
const DICE = diceOf('D20 17, D12 9, D8 7, D6 6, D6 5, D6 2, D4 3, D4 1'); // README.md의 예와 같은 주사위
const outputs = (text, dice = DICE) => scoreDice(dice, parseRules(text)).outputs.map(([name, value]) => name ? `${name} ${value}` : value).join(' / ');
const errorOf = text => parseRules(text).find(rule => rule.error)?.error;

/* README.md의 표는 | 적은 것 | 앱이 읽은 뜻 | ... | 이거나 | 규칙 | ... | **출력** | */
const README = readFileSync(new URL('../../README.md', import.meta.url), 'utf8').split('\n## 코드\n')[0].split('\n').filter(line => line.startsWith('|'))
  .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));
const inCode = cell => /^`([^`]+)`$/.exec(cell)?.[1];

test('README의 표에 적힌 출력이 그대로 나옴', () => {
  let count = 0;
  for (const cells of README) {
    const rule = inCode(cells[0]), output = /^\*\*(.+)\*\*$/.exec(cells.at(-1))?.[1];
    if (!rule || !output) continue;
    assert.equal(outputs(rule), output.replaceAll('-', '−'), rule);
    count++;
  }
  assert.ok(count > 40, `표에서 찾은 규칙이 ${count}개뿐입니다`);
});
test('README의 표에 적힌 뜻으로 읽음', () => {
  let count = 0;
  for (const cells of README) {
    const meaning = inCode(cells[1] || '');
    if (!meaning?.startsWith('→ ')) continue;
    for (const [, rule] of cells[0].matchAll(/`([^`]+)`/g)) {
      assert.equal(parseRules(rule)[0].text, meaning.slice(2), rule);
      count++;
    }
  }
  assert.ok(count > 20, `표에서 찾은 뜻이 ${count}개뿐입니다`);
});
test('README의 표에 적힌 까닭으로 틀림', () => {
  let count = 0;
  for (const [wrong, reason, right] of README) {
    if (!inCode(wrong) || !right || !inCode(right) || inCode(reason) || reason.startsWith('**')) continue;
    assert.equal(errorOf(inCode(wrong)), reason, wrong);
    assert.equal(errorOf(inCode(right)), undefined, right);
    count++;
  }
  assert.ok(count > 15, `표에서 찾은 틀린 규칙이 ${count}개뿐입니다`);
});

test('여러 줄이면 줄마다 출력하고, 나머지는 윗줄에서 쓰지 않은 것', () => {
  assert.equal(outputs('명중 = D20 합\n피해 = 나머지 합'), '명중 17 / 피해 33');
});
test('쓸 주사위가 다르면 마지막 출력에 ?를 붙임', () => {
  assert.equal(outputs('명중 = D20 합\n피해 = D6 합\nD20, D6 사용'), '명중 17 / 피해 13 ?');
  assert.equal(outputs('D20, D12, D8 각각 1개, D6 3개, D4 2개 사용'), '합 50');
});
test('다시 굴리기의 횟수', () => {
  const rerolls = text => parseRules(text)[0].rerolls;
  for (const text of ['2번 다시 굴리기', '두 번 다시 굴리기', '2회 다시 굴리기', '두 회 다시 굴리기']) assert.equal(rerolls(text), 2, text);
  for (const text of ['다시 굴리기', '무한히 다시 굴리기', '계속 다시 굴리기', '여러 번 다시 굴리기']) assert.equal(rerolls(text), Infinity, text);
  assert.equal(rerolls('1000000번 다시 굴리기'), 1000000);
  assert.match(errorOf('0번 다시 굴리기'), /1번부터/);
  assert.match(errorOf('2번 다시 굴리기\n다시 굴리기'), /한 줄만/);
  assert.match(errorOf('합 = 다시 굴리기'), /= 없이/);
});

test('밑줄은 적힌 계산에 쓰인 주사위에만 그음', () => {
  const underlined = (text, dice) => scoreDice(diceOf(dice), text && parseRules(text)).dice.filter(die => die.used).map(die => die.value);
  assert.deepEqual(underlined('유리 = 높은 1개\n불리 = 낮은 1개\nD20 2개 사용', 'D20 18, D20 9'), [18, 9]);
  assert.deepEqual(underlined('유리 = 높은 1개\n불리 = 낮은 1개', 'D20 4, D20 17, D20 6, D20 9'), [17, 4]);
  assert.deepEqual(underlined('D6 5개 사용\n2번 다시 굴리기', 'D6 4, D6 4, D6 3, D6 2, D6 1'), []);
  assert.deepEqual(underlined(null, 'D6 4, D6 4'), []);
});
test('고정한 주사위를 앞에 둠', () => {
  const dice = diceOf('D6 6, D6 5, D6 2, D6 1');
  dice[2].held = true;
  assert.deepEqual(scoreDice(dice, null).dice.map(die => die.value), [2, 6, 5, 1]);
  assert.deepEqual(scoreDice(dice, parseRules('높은 1개')).dice.map(die => die.value), [2, 6, 5, 1]);
});

test('규칙에 맞게 주사위를 되도록 조금만 바꿈', () => {
  const change = (text, counts) => countsFor(parseRules(text)[0].usage, {D4: 0, D6: 0, D8: 0, D20: 0, ...counts}, 20);
  assert.deepEqual(change('D20 2개 사용', {D6: 2}), {D4: 0, D6: 0, D8: 0, D20: 2});
  assert.deepEqual(change('D6 4개 이하 사용', {D6: 6}), {D4: 0, D6: 4, D8: 0, D20: 0});
  assert.deepEqual(change('D6, D8 2개 이상 사용', {D8: 1}), {D4: 0, D6: 1, D8: 1, D20: 0});
  assert.equal(change('D6 25개 사용', {}), null);
});
