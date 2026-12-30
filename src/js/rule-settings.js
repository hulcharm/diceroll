/* 규칙 해석기 4: 출력을 만들지 않고 굴리는 법을 정하는 줄. 쓸 주사위와 다시 굴릴 횟수 */
import {TokenReader, fail} from './rule-words.js';

/* ---------- 쓸 주사위 정하기 ----------
   묶음 {kinds, min, max}들로 읽음. 개수는 바로 앞에 이어 적은 종류들을 합친 수이고, 적지 않으면 종류마다 한 개 이상 */
const USAGE_EXAMPLE = '예: D20 1개, D6 4개 사용';

class UsageReader extends TokenReader {
  usage() {
    const groups = [], seen = new Set();
    let waiting = []; // 아직 개수가 나오지 않은 종류들
    const addGroups = (kindLists, {min, max}) => {
      for (const kinds of kindLists) groups.push({kinds, min, max});
      waiting = [];
    };
    while (!this.is('사용')) {
      if (this.is('주사위')) {
        const {kind} = this.take();
        if (seen.has(kind)) fail(`같은 종류를 두 번 적었습니다: ${kind}`);
        seen.add(kind);
        waiting.push(kind);
      } else if (waiting.length && this.is('각각')) {
        this.take();
        addGroups(waiting.map(kind => [kind]), this.count());
      } else if (waiting.length && this.is('합쳐서', '숫자')) {
        this.takeIf('합쳐서');
        addGroups([waiting], this.count());
      } else if (!seen.size) fail(`쓸 주사위의 종류를 적으십시오. ${USAGE_EXAMPLE}`);
      else fail(`여기에는 쓸 수 없는 말입니다: ${this.token.text}`);
      this.takeIf('만');
      if (this.takeIf('와') && !this.is('주사위')) fail('쉼표 뒤에 주사위를 적으십시오. 예: D20, D6 사용');
    }
    if (!seen.size) fail(`쓸 주사위의 종류를 적으십시오. ${USAGE_EXAMPLE}`);
    addGroups(waiting.map(kind => [kind]), {min: 1, max: Infinity});
    this.take();
    if (this.token) fail(`사용은 줄의 끝에 적으십시오. ${USAGE_EXAMPLE}`);
    return groups;
  }

  /* 4개, 4개 이하, 2개 이상 4개 이하, 2~4개, 2개에서 4개까지 */
  count() {
    if (!this.is('숫자')) fail('몇 개인지 적으십시오. 예: D6, D8 각각 4개 사용');
    const {number} = this.take(), hasUnit = this.takeIf('개');
    let min = number, max = number;
    if (this.is('~', '에서', '부터')) {
      this.take();
      if (!this.is('숫자')) fail(`몇 개까지인지 적으십시오. 예: ${number}~${number + 2}개`);
      max = this.take().number;
      if (!this.takeIf('개')) fail(`${number}~${max}개처럼 적으십시오`);
      this.takeIf('까지');
    } else if (!hasUnit) fail(`${number}개처럼 적으십시오`);
    else if (this.is('이상', '초과')) {
      if (this.take().type === '초과') min++;
      max = this.is('숫자') ? this.upperLimit() : Infinity;
    } else if (this.is('이하', '미만')) {
      if (this.take().type === '미만') max--;
      min = Math.min(1, max); // 쓴다고 했으므로 하나는 있어야 함
    }
    if (max < min) fail(`작은 수를 먼저 적으십시오. 예: ${max}~${min}개`);
    if (!max) fail('개수는 1개부터 적으십시오');
    return {min, max};
  }
  upperLimit() {
    const {number} = this.take();
    if (!this.takeIf('개') || !this.is('이하', '미만')) fail('2개 이상 4개 이하처럼 적으십시오');
    return this.take().type === '미만' ? number - 1 : number;
  }
}
const describeCount = ({min, max}) => {
  if (max === Infinity) return `${min}개 이상`;
  if (min === max) return `${min}개`;
  return min === 1 ? `${max}개 이하` : `${min}~${max}개`;
};
const describeUsage = usage => `${usage.map(group => {
  const {kinds, min, max} = group, anyCount = min === 1 && max === Infinity;
  return [kinds.join(', '), kinds.length > 1 && '합쳐서', !(anyCount && kinds.length === 1) && describeCount(group)].filter(Boolean).join(' ');
}).join(', ')} 사용`;
/* 묶음마다 개수가 맞고, 적지 않은 종류는 없는지 */
export const matchesUsage = (usage, dice) => {
  const countOf = kinds => dice.filter(die => kinds.includes(die.kind)).length;
  return countOf(usage.flatMap(group => group.kinds)) === dice.length
    && usage.every(({kinds, min, max}) => countOf(kinds) >= min && countOf(kinds) <= max);
};

/* 지금의 개수 counts({종류: 개수})를 규칙에 맞게 되도록 조금만 바꾼 개수. 모두 합쳐 limit개까지. 맞출 수 없으면 null */
export const countsFor = (usage, counts, limit) => {
  if (usage.reduce((sum, {min}) => sum + min, 0) > limit) return null;
  const next = Object.fromEntries(Object.keys(counts).map(kind => [kind, usage.some(({kinds}) => kinds.includes(kind)) ? counts[kind] : 0]));
  const total = kinds => kinds.reduce((sum, kind) => sum + next[kind], 0);
  const fewest = kinds => kinds.reduce((a, b) => next[b] < next[a] ? b : a); // 같으면 먼저 적은 종류
  const most = kinds => kinds.reduce((a, b) => next[b] >= next[a] ? b : a); // 같으면 나중에 적은 종류
  for (const {kinds, min, max} of usage) {
    while (total(kinds) < min) next[fewest(kinds)]++;
    while (total(kinds) > max) next[most(kinds)]--;
  }
  while (total(Object.keys(next)) > limit) next[most(usage.filter(({kinds, min}) => total(kinds) > min).flatMap(({kinds}) => kinds))]--;
  return next;
};

/* ---------- 다시 굴리기 ---------- */
const REROLL_EXAMPLE = '예: 2번 다시 굴리기';
/* 다시 굴릴 수 있는 횟수. 적지 않으면 Infinity */
const readRerolls = tokens => {
  const words = tokens.map(({type}) => type).join(' '), [{number: upTo, written}] = tokens, number = written ? +written : upTo; // 계산하는 수와 달리 상한이 없음
  if (words === '다시 굴리기' || words === '무한히 다시 굴리기') return Infinity;
  if (!/^숫자 번 (까지 )?다시 굴리기$/.test(words)) fail(`다시 굴리기 앞에는 횟수만 적으십시오. ${REROLL_EXAMPLE}`);
  if (!number) fail(`횟수는 1번부터 적으십시오. ${REROLL_EXAMPLE}`);
  return number;
};
const describeRerolls = rerolls => `${rerolls === Infinity ? '무한히' : `${rerolls}번`} 다시 굴리기`;

/* ---------- 정하는 줄의 종류 ----------
   word가 있는 줄을 read로 읽어 규칙의 key에 넣음. 규칙 한 벌에 한 줄씩만 적을 수 있음 */
export const SETTINGS = [
  {
    word: '사용', key: 'usage', read: tokens => new UsageReader(tokens).usage(), describe: describeUsage,
    named: `쓸 주사위는 = 없이 따로 한 줄에 적으십시오. ${USAGE_EXAMPLE}`, repeated: `쓸 주사위는 한 줄에 모아 적으십시오. ${USAGE_EXAMPLE}`,
  },
  {
    word: '다시 굴리기', key: 'rerolls', read: readRerolls, describe: describeRerolls,
    named: `다시 굴리기는 = 없이 따로 한 줄에 적으십시오. ${REROLL_EXAMPLE}`, repeated: '다시 굴리기는 한 줄만 적으십시오',
  },
];
export const isSetting = rule => SETTINGS.some(({key}) => rule[key]);
