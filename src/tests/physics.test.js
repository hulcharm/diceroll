import './outside-browser.js';
import assert from 'node:assert/strict';
import {before, test} from 'node:test';
import {KINDS, sidesOf} from '../js/dice-kinds.js';
import {DiceSim, loadPhysics} from '../js/physics.js';

before(() => loadPhysics(() => import('@dimforge/rapier3d-compat')));
const createSim = kinds => {
  const sim = new DiceSim();
  sim.setBox(8, 14.2);
  sim.reset(kinds);
  return sim;
};
const roll = (sim, strength = 1) => {
  const angle = Math.random() * 2 * Math.PI;
  sim.kick({x: Math.cos(angle), y: Math.sin(angle)}, strength);
  for (let i = 0; i < 5000; i++) if (sim.step()) return sim.result;
  return 'endless';
};

test('굴리면 모두 멈추고, 상자 안에서 있는 면의 값이 나옴', () => {
  const sim = createSim(KINDS.flatMap(kind => [kind, kind]));
  for (let i = 0; i < 20; i++) {
    assert.notEqual(roll(sim), 'endless');
    for (const {kind, value, body} of sim.dice) {
      const {x, y} = body.translation();
      assert.ok(value >= 1 && value <= sidesOf(kind), `${kind} ${value}`);
      assert.ok(Math.abs(x) < 4 && Math.abs(y) < 7.1);
    }
  }
});
test('살짝 밀면 굴림으로 인정하지 않음', () => assert.equal(roll(createSim(['D6']), 0), 'weak'));
test('D6의 여섯 눈이 고르게 나옴', () => { // 고른데도 틀렸다고 할 확률은 백만 분의 1
  const sim = createSim(Array(10).fill('D6')), counts = Array(6).fill(0);
  let total = 0;
  while (total < 1500) {
    if (roll(sim) !== 'ok') continue;
    for (const {value} of sim.dice) { counts[value - 1]++; total++; }
  }
  const expected = total / 6, chiSquare = counts.reduce((sum, count) => sum + (count - expected) ** 2 / expected, 0);
  assert.ok(chiSquare < 35.9, `${counts} (카이제곱 ${chiSquare.toFixed(1)})`);
});
