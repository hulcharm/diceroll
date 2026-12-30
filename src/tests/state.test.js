import './outside-browser.js';
import assert from 'node:assert/strict';
import {test} from 'node:test';

let loads = 0;
const openWith = async saved => { // 저장된 것이 있는 브라우저에서 앱을 새로 여는 것과 같음
  localStorage.setItem('dice-app-v1', JSON.stringify(saved));
  return import(`../js/state.js?${++loads}`);
};

test('기록을 저장하고 다시 읽으면 같음', async () => {
  const log = [
    {dice: [{kind: 'D6', value: 3, used: true, held: true}, {kind: 'D6', value: 2, used: false}], outputs: [['합', '5']]},
    {dice: [{kind: 'D6', value: 3, held: true}, {kind: 'D20', value: 12}]},
  ];
  const {state, save} = await openWith({});
  Object.assign(state, {log, firstNumber: 7});
  save();
  const again = await import(`../js/state.js?${++loads}`);
  assert.deepEqual(JSON.parse(JSON.stringify(again.state.log)), log);
  assert.equal(again.state.firstNumber, 7);
});
test('예전에 저장한 것도 읽음', async () => {
  const {state} = await openWith({n: {D6: 3}, log: [[['D6', 4], ['D20', 17]], {d: [['D6', 5, 1]], r: [['합', '5']]}]});
  assert.equal(state.counts.D6, 3);
  assert.deepEqual(state.log.map(({dice, outputs}) => [dice.map(die => die.value), outputs]), [[[4, 17], undefined], [[5], undefined]]);
});
test('망가진 값은 버리고 처음 값을 씀', async () => {
  const {state} = await openWith({n: {D6: 99, D8: 'x'}, log: [null, [['D7', 1]], [['D6', 9]]], dice: '없는 것', rule: 50, rules: [{name: 1}, {name: '하나', text: '합'}]});
  assert.equal(state.counts.D6, 2);
  assert.deepEqual([state.log.length, state.rules.length, state.selectedRule, state.diceStyle], [0, 1, -1, 'ivory']);
});
test('시안은 앱과 다른 곳에 저장함', async () => {
  const app = await openWith({n: {D6: 5}});
  location.pathname = '/diceroll/try/hold-button/';
  const trial = await import(`../js/state.js?${++loads}`);
  assert.equal(trial.state.counts.D6, 2);
  trial.state.counts.D6 = 9;
  trial.save();
  location.pathname = '/diceroll/';
  const again = await import(`../js/state.js?${++loads}`);
  assert.deepEqual([app.state.counts.D6, again.state.counts.D6], [5, 5]);
});
