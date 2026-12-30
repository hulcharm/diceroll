/* 앱을 두루 써 보는 순서. 걸음마다 see(이름)을 불러 그때의 화면을 살핌. compare.js가 씀 */
const NONE = {D4: 0, D6: 0, D8: 0, D10: 0, D12: 0, D20: 0};
const WIDE = {width: 1440, height: 900};
const YAHTZEE = {name: '야찌', text: 'D6 5개 사용\n2번 다시 굴리기'};
const LOG = Array.from({length: 23}, (_, i) => i % 3 === 0 ? [['D6', i % 6 + 1], ['D20', i % 20 + 1]]
  : {d: [['D20', i % 20 + 1, 1], ['D8', i % 8 + 1, 1, 1], ['D6', i % 6 + 1, 0]], r: [['명중', String(i % 20 + 1)], ['피해', '7 ?']]});

const typeRule = (app, text) => app.page.evaluate(text => {
  const field = document.getElementById('rule-text');
  field.value = text;
  field.dispatchEvent(new Event('input'));
}, text);
/* 아직 고정하지 않았고 손이 닿는 첫 주사위 */
const nextDie = async app => {
  const {dice} = await app.read();
  for (const [i, die] of dice.entries()) {
    const spot = await app.spotOf(i);
    if (!die.endsWith('*') && await app.canTouch(...spot)) return i;
  }
  return -1;
};
const holdSome = async (app, count) => {
  for (let i = 0; i < count; i++) {
    const next = await nextDie(app);
    if (next >= 0) await app.tapDie(next);
  }
};

export const WALKS = {
  /* 굴리고, 꺼내고 넣고, 꾸미고, 노트를 봄 */
  async dice(open, see) {
    const app = await open({saved: {n: {...NONE, D4: 1, D6: 2, D10: 1, D12: 1, D20: 1}, log: LOG, logVersion: 2}});
    await see(app, '처음');
    await app.roll();
    await see(app, '굴림');
    await app.tapAt(330, 560);
    await see(app, '화면 비움');
    await app.tapAt(330, 560);
    await app.roll(0.01);
    await see(app, '약한 굴림');
    await app.roll();
    await app.tap('#menu-toggle');
    await see(app, '메뉴');
    await app.tapAt(167, 615);
    await see(app, 'D8 꺼냄');
    await app.page.mouse.click(101, 615, {button: 'right'});
    await app.pass(1500);
    await see(app, 'D6 하나 넣음');
    await app.page.mouse.move(101, 615);
    await app.page.mouse.down();
    await app.pass(700);
    await app.page.mouse.up();
    await app.pass(2000);
    await see(app, 'D6 모두 넣음');
    await app.tapDie(0);
    await see(app, '눌러서 넣음');
    await app.tap('#decorate-button');
    await see(app, '꾸미기');
    for (const [x, y] of [[60, 120], [330, 300], [200, 200], [120, 330]]) await app.tapAt(x, y);
    await see(app, '견본 누름');
    await app.key('Escape');
    if (await app.page.evaluate(() => !document.querySelector('#app').classList.contains('menu-open'))) await app.tap('#menu-toggle');
    await app.tap('#log-button');
    await see(app, '기록');
    await app.page.mouse.move(200, 300);
    await app.page.mouse.wheel(0, -600);
    await app.pass(1500);
    await see(app, '기록 앞장');
    await app.tap('#wipe-badge');
    await see(app, '기록 삭제 물음');
    await app.tap('#wipe-confirm');
    await see(app, '기록 삭제');
    await app.tap('#menu-toggle');
    await app.roll();
    await see(app, '다시 굴림');
    return app;
  },
  /* 규칙을 고르고, 적고, 지움 */
  async rules(open, see) {
    const app = await open({saved: {n: {...NONE, D6: 3, D8: 1}, log: LOG.slice(0, 2), logVersion: 2}});
    await app.tap('#menu-toggle');
    await app.tap('#rules-button');
    await see(app, '규칙');
    await app.tapAt(80, 365);
    await see(app, '규칙 고름');
    await app.page.evaluate(() => document.querySelectorAll('.rule-page.on .use-button')[1].click());
    await app.pass(6000);
    await see(app, '주사위 꺼내기');
    await app.tap('#rules-button');
    await app.tap('#pencil-badge');
    await see(app, '연필');
    await app.page.evaluate(() => document.querySelectorAll('.rule-page.on .rule button:not(.use-button)')[1].click());
    await app.pass(2000);
    await see(app, '규칙 고치기');
    await app.tap('#keyword-button');
    await app.tap('#help-button');
    await see(app, '키워드와 설명서');
    await app.tap('#keywords button:nth-child(7)');
    await see(app, '키워드 넣음');
    await typeRule(app, '명중 = 높은 1개 + 2\n두 번 다시 굴리기\n쓸모 = D7');
    await see(app, '틀린 규칙');
    await typeRule(app, '명중 = D20 중에서 가장 높은 것\n피해 = 나머지의 합\nD20 1개, D6 4개 이하 사용\n여러 번 다시 굴리기');
    await see(app, '긴 규칙');
    await app.tap('#copy-button');
    await see(app, '복사');
    await app.tap('#save-button');
    await app.pass(1500);
    await see(app, '저장');
    await app.tap('#pencil-badge');
    await app.page.evaluate(() => document.querySelectorAll('.rule-page.on .rule button:not(.use-button)')[1].click());
    await app.pass(2000);
    await app.tap('#delete-button');
    await see(app, '삭제 물음');
    await app.tap('#delete-confirm');
    await app.pass(1500);
    await see(app, '삭제');
    await app.tap('#pencil-badge');
    await app.page.evaluate(() => document.querySelector('.rule-page.on #new-rule, #new-rule').click());
    await app.pass(2000);
    await see(app, '새 규칙');
    await typeRule(app, 'D20 사용');
    await see(app, '사용만 적음');
    await app.tap('#cancel-button');
    await app.key('Escape');
    await app.key('Escape');
    await app.roll();
    await see(app, '규칙으로 굴림');
    return app;
  },
  /* 야찌를 끝까지 하고, 도중에 규칙과 주사위를 바꿈 */
  async hold(open, see) {
    const app = await open({saved: {n: {...NONE, D6: 5}, rules: [YAHTZEE, {name: '높은', text: '높은 2개'}], rule: 0}});
    await see(app, '고정 모드');
    await app.roll();
    await see(app, '첫 굴림');
    await app.roll();
    await see(app, '잠김');
    await holdSome(app, 2);
    await see(app, '둘 고정');
    await app.tapDie((await app.read()).dice.findIndex(die => die.endsWith('*')));
    await see(app, '하나 풂');
    await app.tapAt(330, 640);
    await see(app, '숨김');
    await app.tapAt(330, 640);
    await app.tap('#hold-button');
    await see(app, '고정 완료');
    await app.roll();
    await see(app, '둘째 굴림');
    await app.tap('#hold-button');
    await app.roll();
    await see(app, '게임 끝');
    await app.tap('#hold-button');
    await see(app, '다음 게임');
    await app.roll();
    await holdSome(app, 1);
    await app.tap('#menu-toggle');
    await see(app, '고정한 채 메뉴');
    await app.tapAt(230, 615);
    await see(app, '고정한 채 꺼냄');
    await app.tap('#menu-toggle');
    await see(app, '메뉴 닫음');
    await app.roll();
    await holdSome(app, 1);
    await app.tap('#menu-toggle');
    await app.tap('#log-button');
    await see(app, '고정한 기록');
    await app.tap('#rules-button');
    await app.page.evaluate(() => document.querySelectorAll('.rule-page.on .rule-button')[2].click());
    await app.pass(500);
    await app.tap('#menu-toggle');
    await see(app, '고정 모드 꺼짐');
    return app;
  },
  /* 주사위가 많고 횟수가 많을 때 */
  async many(open, see) {
    const app = await open({saved: {n: {...NONE, D6: 8, D10: 4, D20: 8}, rules: [{name: '무한', text: '다시 굴리기'}], rule: 0}});
    await app.roll();
    await see(app, '무한');
    await holdSome(app, 3);
    await see(app, '셋 고정');
    await holdSome(app, 8);
    await see(app, '많이 고정');
    await app.tap('#hold-button');
    await app.roll();
    await see(app, '다시 굴림');
    await app.close();
    const counted = await open({saved: {n: {...NONE, D6: 2}, rules: [{name: '많이', text: '40번 다시 굴리기'}], rule: 0}, seed: 11});
    await see(counted, '숫자');
    await counted.roll();
    await holdSome(counted, 2);
    await counted.tap('#hold-button');
    await see(counted, '모두 고정하고 완료');
    return counted;
  },
  /* 넓은 화면 */
  async wide(open, see) {
    const app = await open({size: WIDE, saved: {n: {...NONE, D6: 5, D20: 2}, log: LOG, logVersion: 2, rules: [YAHTZEE], rule: 0, dice: 'ruby', felt: 'green'}});
    await app.roll();
    await see(app, '굴림');
    await app.tap('#menu-toggle');
    await see(app, '메뉴');
    await app.tap('#log-button');
    await see(app, '기록');
    await app.tap('#rules-button');
    await app.tap('#pencil-badge');
    await app.page.evaluate(() => document.querySelectorAll('.rule-page.on .rule button:not(.use-button)')[1].click());
    await app.pass(2000);
    await app.tap('#keyword-button');
    await app.tap('#help-button');
    await see(app, '규칙 고치기');
    return app;
  },
};
