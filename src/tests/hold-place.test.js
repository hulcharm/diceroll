import './outside-browser.js';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {placeHeld} from '../js/hold-place.js';

const PHONE = {height: 714, top: 75, bottom: 632, spots: []};
const xsOf = ({dice}) => new Set(dice.map(({x}) => x));

test('자리가 있으면 원래 크기로 왼쪽 가운데에 한 줄로 둠', () => {
  const {dice, scale, button} = placeHeld({...PHONE, count: 3});
  assert.equal(scale, 1);
  assert.deepEqual(dice.map(({x}) => x), [49, 49, 49]);
  assert.ok(dice[0].y < dice[1].y && dice[1].y < dice[2].y && dice[2].y < button.y);
  assert.ok(Math.abs((dice[0].y - 37 + button.y + 52) / 2 - PHONE.height / 2) < 5);
});
test('바닥의 주사위를 피해 위아래로 옮김', () => {
  const spot = {x: 40, y: 357, reach: 24}, {dice, scale, button} = placeHeld({...PHONE, count: 2, spots: [spot]});
  assert.equal(scale, 1);
  for (const {y} of dice) assert.ok(Math.abs(y - spot.y) >= 37 + spot.reach);
  assert.ok(button.y > spot.y + spot.reach || button.y + 52 < spot.y - spot.reach);
});
test('피할 수 없거나 많으면 줄이고, 그래도 많으면 두 줄로 둠', () => {
  const wall = Array.from({length: 12}, (_, i) => ({x: 90, y: 60 + i * 55, reach: 24}));
  assert.ok(placeHeld({...PHONE, count: 2, spots: wall}).scale < 1);
  const nine = placeHeld({...PHONE, count: 9});
  assert.ok(nine.scale < 1 && xsOf(nine).size === 1);
  assert.equal(xsOf(placeHeld({...PHONE, count: 20})).size, 2);
});
test('놓을 자리가 아예 없으면 null', () => assert.equal(placeHeld({...PHONE, bottom: 80, count: 1}), null));
