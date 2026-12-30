/* 규칙 해석기 3: 고르고 계산하는 줄을 읽음 */
import {COMPARISONS, allDice, byKind, byRank, byValue, compare, describe, either, everyKind, except, unusedDice} from './rule-conditions.js';
import {TokenReader, fail} from './rule-words.js';

const CALCULATIONS = ['합', '개수', '각각'];
const SELECTION_END = [')', '+', '-', ...CALCULATIONS];
const TERM_END = [')', '+', '-'];
const DICE_START = ['주사위', '나머지', '('];
const NEEDS_GROUPING = '조건 뒤에 다른 주사위를 이으려면 괄호로 묶으십시오. 예: (D6 중 6 이상)과 D8';
const NO_PLUS_BETWEEN_KINDS = '종류를 이을 때는 +가 아니라 쉼표나 와를 쓰십시오';

class SelectionReader extends TokenReader {
  get selectionEnded() { return !this.token || this.is(...SELECTION_END); }
  get termEnded() { return !this.token || this.is(...TERM_END); }

  checkParentheses() {
    let depth = 0;
    for (const {type} of this.tokens) {
      if (type === '(') depth++;
      if (type === ')' && --depth < 0) fail('여는 괄호가 없습니다');
    }
    if (depth) fail('괄호를 닫으십시오');
  }

  /* 지금 있는 괄호 안이 고르기가 아니라 셈인지 */
  get parenthesesHoldArithmetic() {
    let depth = 0;
    for (let j = this.at + 1; j < this.tokens.length; j++) {
      const {type} = this.tokens[j];
      if (type === '(') depth++;
      else if (type === ')' && depth) depth--;
      else if (type === ')') return j === this.at + 2 && this.tokens[j - 1].type === '숫자';
      else if (!depth && ['+', '-', ...CALCULATIONS].includes(type)) return true;
    }
    return false;
  }

  /* 항 = 숫자 | (셈) | 고르기 [합|개수|각각]. 더하고 뺄 것들을 부호와 함께 한 줄로 폄 */
  terms(outerSign = 1) {
    const terms = [];
    let sign = outerSign;
    for (let first = true; ; first = false) {
      if (this.is('+', '-')) sign = this.take().type === '-' ? -outerSign : outerSign;
      else if (!first) return terms;
      if (this.termEnded) {
        const emptyParentheses = first && !['+', '-'].includes(this.previous?.type);
        fail(emptyParentheses ? '괄호 안이 비어 있습니다' : '+나 - 뒤가 비어 있습니다');
      }
      if (this.is('(') && this.parenthesesHoldArithmetic) terms.push(...this.arithmeticInParentheses(sign));
      else terms.push({sign, ...this.term()});
    }
  }

  arithmeticInParentheses(sign) {
    this.take();
    const terms = this.terms(sign);
    if (!this.takeIf(')')) fail('괄호를 닫으십시오');
    this.takeIf('합');
    if (!this.termEnded) fail(NO_PLUS_BETWEEN_KINDS);
    return terms;
  }

  term() {
    const next = this.tokens[this.at + 1];
    if (this.is('숫자') && (!next || TERM_END.includes(next.type))) {
      const {number} = this.take();
      return {number, text: String(number)};
    }
    const selection = this.selection();
    let calculation = '합';
    if (this.is(...CALCULATIONS)) {
      calculation = this.take().type;
      if (!this.termEnded) fail(`${calculation} 뒤에는 +나 -만 올 수 있습니다`);
    }
    const omitSum = calculation === '합' && selection.endsWithRank;
    return {select: selection.select, calculation, text: omitSum ? selection.text : `${selection.text} ${calculation}`};
  }

  /* 고르기: 왼쪽부터 차례로 좁혀 감 */
  selection() {
    const steps = []; // {step, kindsBefore}
    let kinds = everyKind(), kindOnly = true;
    let hasDice = false, hasRank = false, linked = true; // 마지막 '중' 뒤로 이미 나온 것, 방금 '중'으로 이었는지
    const narrow = step => {
      const left = new Set([...kinds].filter(kind => step.kinds.has(kind)));
      if (!left.size) fail('고를 주사위가 없습니다. 여러 종류는 D6, D8처럼 이으십시오');
      steps.push({step, kindsBefore: kinds});
      kinds = left;
      kindOnly &&= step.kindOnly;
      linked = false;
    };

    while (!this.selectionEnded) {
      const {type, text} = this.token;
      if (this.is(...DICE_START)) {
        const example = type === '(' ? 'D6' : text;
        if (hasRank) fail(`높은 ${example} 2개나 ${example} 중 높은 2개처럼 적으십시오`);
        if (hasDice) fail(NEEDS_GROUPING);
        const group = this.group();
        narrow(group);
        hasDice = !group.isUnused;
      } else if (this.takeIf('모두')) {
        if (!this.is(...DICE_START)) narrow(allDice());
      } else if (type === '딱') {
        const {number} = this.take();
        narrow(byValue(value => value === number, `${number}인 것`));
      } else if (type === '숫자') {
        narrow(this.range());
      } else if (this.is('가장', '높은', '낮은')) {
        const {highest, group, count} = this.rank(hasDice);
        if (group) { narrow(group); hasDice = true; }
        narrow(byRank(highest, count));
        hasRank = true;
      } else if (this.is('중', '에서')) {
        if (linked) fail(`${text} 앞에 고를 주사위를 적으십시오`);
        this.take();
        if (this.selectionEnded) fail(`${text} 뒤에 고를 것을 적으십시오`);
        linked = true;
        hasDice = hasRank = false;
      } else if (type === '아닌 것') {
        if (linked) fail(`${text} 앞에 뺄 주사위를 적으십시오. 예: D4 아닌 것`);
        this.take();
        const {step, kindsBefore} = steps.pop();
        kinds = kindsBefore;
        narrow(except(step));
      } else {
        this.failInSelection(linked);
      }
    }
    return {
      select: (dice, used) => steps.reduce((left, {step}) => step.select(left, used), dice),
      kinds, kindOnly, ...describe(steps.map(({step}) => step)),
    };
  }

  /* 종류나 괄호를 와, 쉼표로 이은 것. 뒤에 '아닌 것'이 오면 이은 것 전체를 뺌 */
  group() {
    const startsWithUnused = this.is('나머지');
    const members = [this.member()];
    for (;;) {
      if (this.is('와')) {
        const {text} = this.take(), word = text === ',' ? '쉼표' : text;
        if (!this.is(...DICE_START)) {
          fail(this.selectionEnded ? `${word} 뒤에 주사위를 적으십시오. 예: D6, D8`
            : `${word} 뒤의 조건은 괄호로 묶으십시오. 예: D4와 (6 이상)`);
        }
        members.push(this.member());
      } else if (this.is('주사위') && this.previous.type === '주사위') {
        members.push(this.member());
      } else if (this.is('(') || this.is(...DICE_START) && this.previous.type === ')') {
        fail('괄호 앞뒤를 와나 중으로 이으십시오. 예: (6 이상) 중 D6');
      } else break;
    }
    let group = either(members);
    while (this.takeIf('아닌 것')) group = except(group);
    return {...group, type: '묶음', isUnused: members.length === 1 && startsWithUnused};
  }

  member() {
    if (this.is('주사위')) return byKind(this.take().kind);
    if (this.takeIf('나머지')) return unusedDice();
    if (this.parenthesesHoldArithmetic) fail(NO_PLUS_BETWEEN_KINDS);
    this.take();
    if (this.is(')')) fail('괄호 안이 비어 있습니다');
    const inside = this.selection();
    if (!this.takeIf(')')) fail('괄호를 닫으십시오');
    return inside.simple ? inside : {...inside, text: `(${inside.text})`, simple: true, inner: inside.text};
  }

  /* 6 이상, 6보다 큰, 3~5, 3에서 5까지 */
  range() {
    const {number} = this.take();
    const type = this.token?.type;
    if (type in COMPARISONS) {
      this.take();
      return compare(type, number);
    }
    if (type === '보다') {
      this.take();
      if (this.takeIf('높은')) return compare('초과', number);
      if (this.takeIf('낮은')) return compare('미만', number);
      fail(`${number}보다 큰 것이나 ${number}보다 작은 것으로 적으십시오`);
    }
    if (this.is('~', '에서', '부터')) {
      this.take();
      if (!this.is('숫자', '딱')) fail(`어디까지인지 적으십시오. 예: ${number}~${number + 2}`);
      const last = this.take().number;
      this.takeIf('까지');
      if (last < number) fail(`작은 수를 먼저 적으십시오. 예: ${last}~${number}`);
      return byValue(value => value >= number && value <= last, `${number}~${last}`);
    }
    fail(type === '개' ? `앞에 높은이나 낮은을 적으십시오. 예: 높은 ${number}개`
      : `${number} 이상이나 ${number}인 것처럼 적으십시오`);
  }

  /* 높은 2개, 높은 D6 2개, 가장 낮은 것 */
  rank(hasDice) {
    const most = this.is('가장') && this.take();
    if (!this.is('높은', '낮은')) fail(`${most.text} 뒤에 높은이나 낮은을 적으십시오`);
    const {type, text} = this.take();
    let group = null, count = 1;
    if (this.is(...DICE_START)) {
      if (hasDice) fail(NEEDS_GROUPING);
      group = this.group();
    }
    if (this.is('숫자')) {
      count = this.take().number;
      if (!this.takeIf('개')) fail(`${text} ${count}개처럼 적으십시오`);
    } else if (!most) fail(`몇 개인지 적으십시오. 예: ${text} 1개`);
    return {highest: type === '높은', group, count};
  }

  failInSelection(linked) {
    const {type, text} = this.token;
    if (type === '와') {
      fail(linked ? `${text === ',' ? '쉼표' : text} 앞에 주사위를 적으십시오. 예: D6, D8`
        : '계산은 +로 이으십시오. 고른 것끼리 이으려면 괄호로 묶으십시오');
    }
    if (type === '개') fail('개 앞에는 높은 2개처럼 적으십시오');
    if (type === '보다' || type in COMPARISONS) fail(`${text} 앞에 숫자를 적으십시오. 예: 6 이상`);
    fail(`여기에는 쓸 수 없는 말입니다: ${text}`);
  }
}

/* {terms: 더하고 뺄 것들, text: 앱이 읽은 뜻} */
export const readCalculation = tokens => {
  const reader = new SelectionReader(tokens);
  if (!reader.token) fail('= 뒤에 계산할 것을 적으십시오');
  reader.checkParentheses();
  const terms = reader.terms();
  if (reader.token) fail(`여기에는 쓸 수 없는 말입니다: ${reader.token.text}`);
  if (terms.some(term => term.calculation === '각각') && terms.filter(term => term.select).length > 1) {
    fail('각각에는 숫자만 더하거나 뺄 수 있습니다');
  }
  const text = terms.map(({sign, text}, i) => {
    if (i) return `${sign > 0 ? ' + ' : ' - '}${text}`;
    return sign > 0 ? text : `-${text}`;
  }).join('');
  return {terms, text};
};
