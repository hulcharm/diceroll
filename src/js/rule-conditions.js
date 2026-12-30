/* 규칙 해석기 2: 주사위를 고르는 조건. 조건 하나는 다음을 지닌 객체
   select(주사위들, 이미 쓰인 번호들)  고른 주사위만 남김
   kinds     고를 수 있는 종류
   kindOnly  결과와 상관없이 종류만으로 고름
   text      대표 표현으로 바꾼 글
   simple    괄호 없이 다른 말에 이을 수 있음
   inner     괄호로 묶은 것이면 괄호 안의 글 */
import {KINDS} from './dice-kinds.js';
import {fail} from './rule-words.js';

export const everyKind = () => new Set(KINDS);
export const COMPARISONS = {
  이상: (value, limit) => value >= limit,
  이하: (value, limit) => value <= limit,
  초과: (value, limit) => value > limit,
  미만: (value, limit) => value < limit,
};

export const byKind = kind => ({
  select: dice => dice.filter(die => die.kind === kind),
  kinds: new Set([kind]), kindOnly: true, text: kind, simple: true,
});
export const unusedDice = () => ({
  select: (dice, used) => dice.filter(die => !used.has(die.index)),
  kinds: everyKind(), kindOnly: false, text: '나머지', simple: true,
});
export const allDice = () => ({
  type: '모두', select: dice => dice, kinds: everyKind(), kindOnly: true, text: '모두', simple: true,
});
export const byValue = (test, text) => ({
  type: '범위', select: dice => dice.filter(die => test(die.value)), kinds: everyKind(), kindOnly: false, text,
});
export const compare = (word, limit) => byValue(value => COMPARISONS[word](value, limit), `${limit} ${word}`);
export const byRank = (highest, count) => ({ // 주사위는 높은 결과부터 놓여 있음
  type: '순위',
  select: dice => highest ? dice.slice(0, count) : dice.slice(Math.max(0, dice.length - count)),
  kinds: everyKind(), kindOnly: false, text: `${highest ? '높은' : '낮은'} ${count}개`,
});
export const except = target => {
  const kinds = target.kindOnly ? new Set(KINDS.filter(kind => !target.kinds.has(kind))) : everyKind();
  if (!kinds.size) fail('고를 주사위가 남지 않습니다');
  return {
    select: (dice, used) => {
      const removed = new Set(target.select(dice, used));
      return dice.filter(die => !removed.has(die));
    },
    kinds, kindOnly: target.kindOnly,
    text: `${target.simple ? target.text : `(${target.text})`} 아닌 것`,
  };
};
export const either = targets => targets.length === 1 ? targets[0] : {
  select: (dice, used) => {
    const chosen = new Set(targets.flatMap(target => target.select(dice, used)));
    return dice.filter(die => chosen.has(die));
  },
  kinds: new Set(targets.flatMap(target => [...target.kinds])),
  kindOnly: targets.every(target => target.kindOnly),
  text: targets.map(target => target.text).join(', '),
};

/* 차례로 좁힌 조건들을 대표 표현으로 적음: 종류를 결과 조건 앞에 두고, 이상과 이하는 하나로 합침 */
export const describe = steps => {
  const parts = [];
  for (const step of steps) {
    if (step.type === '모두' && steps.length > 1) continue;
    const previous = parts[parts.length - 1];
    const low = previous?.type === '범위' && /^(\d+) 이상$/.exec(previous.text);
    const high = step.type === '범위' && /^(\d+) 이하$/.exec(step.text);
    if (low && high && +low[1] <= +high[1]) {
      parts[parts.length - 1] = {type: '범위', text: `${low[1]}~${high[1]}`};
      continue;
    }
    let at = parts.length;
    if (step.type === '묶음' && !step.isUnused) while (at && parts[at - 1].type === '범위') at--;
    parts.splice(at, 0, step);
  }
  const only = parts.length === 1 ? parts[0] : null;
  return {
    text: only ? only.inner || only.text : parts.map(part => part.text).join(' 중 ') || '모두',
    simple: !!only?.simple && !only.inner,
    endsWithRank: parts[parts.length - 1]?.type === '순위',
  };
};
