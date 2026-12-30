/* 앱을 실제로 써 봄. 화면은 그리지 않고, 보이는 글과 저장된 값만 살핌 */
import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {startBrowser} from './browser.js';

const NONE = {D4: 0, D6: 0, D8: 0, D10: 0, D12: 0, D20: 0};
const YAHTZEE = {name: '야찌', text: 'D6 5개 사용\n2번 다시 굴리기'};
const heldCount = ({dice}) => dice.filter(die => die.endsWith('*')).length;

let browser;
before(async () => { browser = await startBrowser(); });
after(() => browser.close());
const appTest = (name, options, run) => test(name, async () => {
  const app = await browser.open(options);
  await run(app);
  assert.deepEqual(app.errors, []);
  await app.close();
});
/* 고를 수 있을 때까지 굴림. 회전수가 부족하면 다시 */
const rollUntilCounted = async app => {
  for (let i = 0; i < 5; i++) {
    await app.roll();
    const seen = await app.read();
    if (seen.result) return seen;
  }
  throw new Error('굴림이 인정되지 않습니다');
};
const holdOne = async app => {
  const {dice} = await app.read();
  for (const i of dice.keys()) if (!dice[i].endsWith('*') && await app.canTouch(...await app.spotOf(i))) return app.tapDie(i);
};

appTest('밀어서 굴리면 결과가 나오고 기록됨', {saved: {n: {...NONE, D6: 2}}}, async app => {
  const {mouse} = app.page;
  for (let i = 0; i < 5 && !(await app.read()).result; i++) {
    await app.pass(200);
    await mouse.move(90, 200);
    await mouse.down();
    for (let j = 1; j <= 8; j++) await mouse.move(90 + 30 * j, 200 + 50 * j);
    await mouse.up();
    await app.pass(6000);
  }
  const {result, saved, hold} = await app.read();
  assert.match(result, /^1\. .*합 \d+$/);
  assert.equal(saved.log.length, 1);
  assert.equal(hold, null);
});
appTest('메뉴에서 주사위를 꺼내고 넣음', {saved: {n: {...NONE, D6: 2}}}, async app => {
  await app.tap('#menu-toggle');
  await app.tapAt(167, 615);
  assert.equal((await app.read()).saved.n.D8, 1);
  await app.tapDie(0);
  assert.deepEqual((await app.read()).dice.map(die => die.split(':')[0]), ['D6', 'D8']);
});
appTest('규칙을 고르고 사용을 누르면 주사위가 맞춰짐', {saved: {n: {...NONE, D6: 3}}}, async app => {
  await app.tap('#menu-toggle');
  await app.tap('#rules-button');
  await app.tap('.rule-page.on .rule:nth-child(4) .use-button');
  await app.pass(5000);
  const {saved} = await app.read();
  assert.deepEqual([saved.rule, saved.n.D6], [2, 5]);
  await app.tap('#menu-toggle');
  assert.deepEqual((({hold, chances}) => [hold, chances])(await app.read()), ['주사위 고정 모드', 3]);
});
appTest('규칙을 새로 적고, 고치고, 지움', {}, async app => {
  const type = text => app.page.evaluate(text => {
    const field = document.getElementById('rule-text');
    field.value = text;
    field.dispatchEvent(new Event('input'));
  }, text);
  const noteOf = () => app.page.evaluate(() => document.getElementById('rule-note').textContent);
  await app.tap('#menu-toggle');
  await app.tap('#rules-button');
  await app.tap('#pencil-badge');
  await app.tap('#new-rule');
  await app.pass(1500);
  await type('D7 합');
  assert.match(await noteOf(), /없는 주사위/);
  await type('여러 번 다시 굴리기');
  assert.equal(await noteOf(), '→ 무한히 다시 굴리기');
  await app.tap('#save-button');
  const {rules, rule} = (await app.read()).saved;
  assert.deepEqual([rules.length, rules[3], rule], [4, {name: '규칙 4', text: '여러 번 다시 굴리기'}, 3]);
  await app.tap('#pencil-badge');
  await app.tap('.rule-page.on .rule:nth-child(5) .rule-button');
  await app.pass(1500);
  await app.tap('#delete-button');
  await app.tap('#delete-confirm');
  await app.pass(1500);
  assert.deepEqual((({rules, rule}) => [rules.length, rule])((await app.read()).saved), [3, -1]);
});

appTest('적던 종이를 아래로 밀면 저장됨', {}, async app => {
  const {mouse} = app.page;
  await app.tap('#menu-toggle');
  await app.tap('#rules-button');
  await app.tap('#pencil-badge');
  await app.tap('.rule-page.on .rule:nth-child(2) .rule-button');
  await app.pass(1500);
  await app.page.evaluate(() => { document.getElementById('rule-name').value = '바꾼 이름'; });
  const pullDown = async distance => {
    await mouse.move(200, 420);
    await mouse.down();
    for (let i = 1; i <= 10; i++) await mouse.move(200, 420 + distance * i / 10);
    await app.page.waitForTimeout(120); // 멈췄다 떼어, 내린 거리만으로 정해지게 함
    await mouse.up();
    await app.pass(1500);
  };
  const isEditing = () => app.page.evaluate(() => document.getElementById('app').classList.contains('editing'));
  await pullDown(60);
  assert.equal(await isEditing(), true, '조금 내리면 다시 들려야 함');
  await pullDown(280);
  assert.equal(await isEditing(), false);
  assert.equal((await app.read()).saved.rules[0].name, '바꾼 이름');
});
appTest('흔들어서 굴림', {saved: {n: {...NONE, D6: 2}, shake: true}}, async app => {
  await app.page.evaluate(() => dispatchEvent(new DeviceMotionEvent('devicemotion', {
    acceleration: {x: 11, y: 8, z: 0}, accelerationIncludingGravity: {x: 11, y: 8, z: -9.8},
  })));
  assert.equal(await app.page.evaluate(() => T.sim.moving), true);
});
appTest('휴대폰을 기울이면 메뉴에서는 시야가 움직이고, 꾸미기에서는 조금만, 노트를 읽을 때는 움직이지 않음', {saved: {n: {...NONE, D6: 1}}}, async app => {
  const tilt = async (degrees, time) => {
    for (let passed = 0; passed < time; passed += 16) {
      await app.page.evaluate(angle => dispatchEvent(new DeviceMotionEvent('devicemotion', {
        acceleration: {x: 0, y: 0, z: 0}, accelerationIncludingGravity: {x: 9.8 * Math.sin(angle), y: 0, z: 9.8 * Math.cos(angle)},
      })), degrees * Math.PI / 180);
      await app.pass(16);
    }
  };
  const howFar = async () => { // 30° 기울일 때 주사위가 화면에서 옮겨지는 거리(px)
    await tilt(0, 600);
    const [before] = await app.spotOf(0);
    await tilt(30, 1000);
    const [after] = await app.spotOf(0);
    await tilt(0, 600);
    return Math.abs(after - before);
  };
  await app.tap('#menu-toggle');
  await app.tap('#shake-button');
  const inMenu = await howFar();
  await app.tap('#decorate-button');
  const atSamples = await howFar();
  await app.tap('#log-button');
  assert.ok(inMenu > 60, `메뉴 ${inMenu}`);
  assert.ok(atSamples > 5 && atSamples < inMenu * 0.25, `꾸미기 ${atSamples}`);
  assert.ok(await howFar() < 0.5);
});
test('아이폰이 캔버스를 비운 뒤에 천을 골라도 무늬가 나옴', async () => {
  const pictures = [];
  for (const isLost of [false, true]) {
    const app = await browser.open({saved: {felt: 'burgundy'}});
    if (isLost) await app.loseCanvases();
    await app.tap('#menu-toggle');
    await app.tap('#decorate-button');
    for (const [cloth, x, y] of [['leather', 230, 310], ['linen', 240, 250]]) {
      await app.tapAt(x, y);
      await app.pass(1500);
      assert.equal((await app.read()).saved.felt, cloth);
      pictures.push(await app.shoot());
    }
    await app.close();
  }
  assert.ok(pictures[0].equals(pictures[2]), '가죽');
  assert.ok(pictures[1].equals(pictures[3]), '린넨');
});
appTest('야찌: 고정하고 다시 굴려 기회를 다 씀', {saved: {n: {...NONE, D6: 5}, rules: [YAHTZEE], rule: 0}}, async app => {
  assert.equal((await app.read()).chances, 3);
  let seen = await rollUntilCounted(app);
  assert.deepEqual([seen.hold, seen.button, seen.chances], ['고정 후 다시 굴리기', '고정 안 함', 2]);
  await app.roll();
  assert.equal((await app.read()).saved.log.length, 1, '고정을 마치기 전에는 구르지 않아야 함');
  await holdOne(app);
  seen = await app.read();
  assert.deepEqual([seen.button, heldCount(seen)], ['고정 완료', 1]);
  const kept = seen.dice.find(die => die.endsWith('*'));
  await app.tap('#hold-button');
  seen = await rollUntilCounted(app);
  assert.ok(seen.dice.includes(kept));
  assert.equal(seen.chances, 1);
  await app.tap('#hold-button');
  seen = await rollUntilCounted(app);
  assert.deepEqual([seen.hold, seen.button, seen.chances], ['게임 끝', '다음 게임', 0]);
  await app.tap('#hold-button');
  seen = await app.read();
  assert.deepEqual([seen.hold, seen.button, seen.chances, heldCount(seen)], ['주사위 고정 모드', null, 3, 0]);
});
appTest('모두 고정하고 완료하면 남은 기회를 버림', {saved: {n: {...NONE, D6: 1}, rules: [{name: '많이', text: '40번 다시 굴리기'}], rule: 0}}, async app => {
  assert.equal((await app.read()).chances, '41');
  do await rollUntilCounted(app); while (!await app.canTouch(...await app.spotOf(0)) && !await app.tap('#hold-button'));
  await app.tapDie(0);
  assert.equal((await app.read()).button, '고정 완료');
  await app.tap('#hold-button');
  const {hold, button, chances} = await app.read();
  assert.deepEqual([hold, button, chances], ['게임 끝', '다음 게임', '0']);
});
appTest('무한히 다시 굴리기에는 기회가 나오지 않음', {saved: {n: {...NONE, D6: 3}, rules: [{name: '무한', text: '다시 굴리기'}], rule: 0}}, async app => {
  const {hold, chances} = await rollUntilCounted(app);
  assert.deepEqual([hold, chances], ['고정 후 다시 굴리기', null]);
});
