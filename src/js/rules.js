/* 규칙 해석기. 한 줄이 출력 하나이고 "이름 = 고르기 계산" 꼴. "D20, D6 4개 사용"은 쓸 주사위를 정하는 줄. 문법은 저장소의 README.md에 정리되어 있음 */
import {KINDS} from './dice-kinds.js';

const fail = message => { throw new Error(message); };

/* ---------- 낱말로 나누기 ---------- */
/* [종류, 모양]. 위에서부터 맞춰 보므로 긴 말이 먼저 와야 함. 여기 없는 말은 틀린 것으로 봄 */
const WORDS = [
  ['주사위', 'D\\s*(\\d+)'],
  ['딱', '(\\d+)\\s*인'],
  ['숫자', '(\\d+)'],
  ['(', '\\('], [')', '\\)'], ['+', '\\+'], ['-', '-'], ['~', '~'],
  ['합', '합계|총합|합'], ['개수', '개수|갯수'], ['각각', '각각|하나씩|따로'],
  ['한글 숫자', '(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\\s*개'], ['개', '개'],
  ['아닌 것', '아닌\\s*(?:것|주사위|결과)|제외하고|제외한|제외|빼고|뺀|말고|이외|외'],
  ['중', '가운데서|가운데|중에서|중에|중의|중'],
  ['에서', '에서'], ['부터', '부터'], ['까지', '까지'],
  ['나머지', '나머지'], ['모두', '모두|모든|전부|전체'], ['가장', '가장|제일'], ['보다', '보다'],
  ['이상', '이상'], ['이하', '이하'], ['초과', '초과'], ['미만', '미만'],
  ['사용', '사용(?:합니다|한다|함)?'], ['만', '만'],
  ['높은', '높은|큰|상위'], ['낮은', '낮은|작은|하위'],
  ['와', ',|/|·|와|과|하고|이랑|랑|및|또는|이나|나'],
  ['뜻 없는 말', '것|주사위|결과'], ['조사', '이|가|을|를|의|인'],
].map(([type, shape]) => ({type, pattern: new RegExp(`(?:${shape})`, 'iy')}));

const KOREAN_NUMBERS = {한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10};
const NO_PARTICLE_AFTER = [undefined, '(', '+', '-', '~', '와', '높은', '낮은', '가장'];

const matchWord = (source, at) => {
  for (const {type, pattern} of WORDS) {
    pattern.lastIndex = at;
    const match = pattern.exec(source);
    if (match) return {type, text: match[0], inner: match[1]};
  }
  return null;
};

const tokenize = source => {
  const tokens = [];
  let at = 0, previous;
  while (at < source.length) {
    if (/\s/.test(source[at])) { at++; continue; }
    const word = matchWord(source, at);
    const afterSpace = at > 0 && /\s/.test(source[at - 1]);
    const strayParticle = word?.type === '조사' && (afterSpace || NO_PARTICLE_AFTER.includes(previous));
    if (!word || strayParticle) fail(`모르는 말입니다: ${source.slice(at).split(/\s/)[0].slice(0, 12)}`);

    const {type, text, inner} = word;
    at += text.length;
    previous = type;
    if (type === '뜻 없는 말' || type === '조사') continue;
    if (type === '주사위') {
      const kind = `D${+inner}`;
      if (!KINDS.includes(kind)) fail(`없는 주사위입니다: D${inner}`);
      tokens.push({type, kind, text: kind});
    } else if (type === '한글 숫자') {
      tokens.push({type: '숫자', number: KOREAN_NUMBERS[inner], text}, {type: '개', text: '개'});
    } else {
      tokens.push({type, text, number: inner && Math.min(+inner, 99999)});
    }
  }
  return tokens;
};

/* ---------- 고르기 ----------
   select(주사위들, 이미 쓰인 번호들)  고른 주사위만 남김
   kinds     고를 수 있는 종류
   kindOnly  결과와 상관없이 종류만으로 고름
   text      대표 표현으로 바꾼 글
   simple    괄호 없이 다른 말에 이을 수 있음
   inner     괄호로 묶은 것이면 괄호 안의 글 */
const everyKind = () => new Set(KINDS);
const COMPARISONS = {
  이상: (value, limit) => value >= limit,
  이하: (value, limit) => value <= limit,
  초과: (value, limit) => value > limit,
  미만: (value, limit) => value < limit,
};

const byKind = kind => ({
  select: dice => dice.filter(die => die.kind === kind),
  kinds: new Set([kind]), kindOnly: true, text: kind, simple: true,
});
const unusedDice = () => ({
  select: (dice, used) => dice.filter(die => !used.has(die.index)),
  kinds: everyKind(), kindOnly: false, text: '나머지', simple: true,
});
const allDice = () => ({
  type: '모두', select: dice => dice, kinds: everyKind(), kindOnly: true, text: '모두', simple: true,
});
const byValue = (test, text) => ({
  type: '범위', select: dice => dice.filter(die => test(die.value)), kinds: everyKind(), kindOnly: false, text,
});
const compare = (word, limit) => byValue(value => COMPARISONS[word](value, limit), `${limit} ${word}`);
const byRank = (highest, count) => ({ // 주사위는 높은 결과부터 놓여 있음
  type: '순위',
  select: dice => highest ? dice.slice(0, count) : dice.slice(Math.max(0, dice.length - count)),
  kinds: everyKind(), kindOnly: false, text: `${highest ? '높은' : '낮은'} ${count}개`,
});
const except = target => {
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
const either = targets => targets.length === 1 ? targets[0] : {
  select: (dice, used) => {
    const chosen = new Set(targets.flatMap(target => target.select(dice, used)));
    return dice.filter(die => chosen.has(die));
  },
  kinds: new Set(targets.flatMap(target => [...target.kinds])),
  kindOnly: targets.every(target => target.kindOnly),
  text: targets.map(target => target.text).join(', '),
};

/* 차례로 좁힌 조건들을 대표 표현으로 적음: 종류를 결과 조건 앞에 두고, 이상과 이하는 하나로 합침 */
const describe = steps => {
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

/* ---------- 문장 읽기 ---------- */
const CALCULATIONS = ['합', '개수', '각각'];
const SELECTION_END = [')', '+', '-', ...CALCULATIONS];
const TERM_END = [')', '+', '-'];
const DICE_START = ['주사위', '나머지', '('];
const NEEDS_GROUPING = '조건 뒤에 다른 주사위를 이으려면 괄호로 묶으십시오. 예: (D6 중 6 이상)과 D8';
const NO_PLUS_BETWEEN_KINDS = '종류를 이을 때는 +가 아니라 쉼표나 와를 쓰십시오';

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.at = 0;
  }

  get token() { return this.tokens[this.at]; }
  get previous() { return this.tokens[this.at - 1]; }
  is(...types) { return !!this.token && types.includes(this.token.type); }
  take() { return this.tokens[this.at++]; }
  takeIf(type) { return this.is(type) && !!this.take(); }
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

/* ---------- 쓸 주사위 정하기 ---------- */
const USAGE_EXAMPLE = '예: D20, D6 4개 사용';

/* [종류, 개수]들을 읽음. 개수를 적지 않으면 undefined */
const parseUsage = tokens => {
  const usage = new Map();
  let at = 0;
  const takeIf = type => tokens[at]?.type === type && tokens[at++];
  while (!takeIf('사용')) {
    const {kind} = takeIf('주사위') || fail(tokens[at].type === '모두' || !at ? `쓸 주사위의 종류를 적으십시오. ${USAGE_EXAMPLE}`
      : `여기에는 쓸 수 없는 말입니다: ${tokens[at].text}`);
    if (usage.has(kind)) fail(`같은 종류를 두 번 적었습니다: ${kind}`);
    const count = takeIf('숫자');
    if (count && !takeIf('개')) fail(`${kind} ${count.number}개처럼 적으십시오`);
    if (count?.number === 0) fail('개수는 1개부터 적으십시오');
    usage.set(kind, count?.number);
    takeIf('만');
    if (takeIf('와') && tokens[at]?.type === '사용') fail('쉼표 뒤에 주사위를 적으십시오. 예: D20, D6 사용');
  }
  if (!usage.size) fail(`쓸 주사위의 종류를 적으십시오. ${USAGE_EXAMPLE}`);
  if (at < tokens.length) fail(`사용은 줄의 끝에 적으십시오. ${USAGE_EXAMPLE}`);
  return usage;
};
const describeUsage = usage => `${[...usage].map(([kind, count]) => count ? `${kind} ${count}개` : kind).join(', ')} 사용`;
/* 정한 종류가 정한 개수만큼 있고, 다른 종류는 없는지 */
const matchesUsage = (usage, dice) => KINDS.every(kind => {
  const rolled = dice.filter(die => die.kind === kind).length;
  if (!usage.has(kind)) return rolled === 0;
  return rolled === (usage.get(kind) ?? Math.max(1, rolled));
});

/* ---------- 규칙 한 벌 ---------- */
const EQUALS = /[=＝:：]/;
const normalize = text => text.normalize('NFKC').replace(/[−–—]/g, '-').replace(/[∼〜～]/g, '~').replace(/、/g, ',');
const compact = text => text.replace(/\s/g, '').toUpperCase();

const parseLine = line => {
  const equals = line.search(EQUALS), source = normalize(line.slice(equals + 1));
  const tokens = tokenize(source);
  if (tokens.some(token => token.type === '사용')) {
    if (equals >= 0) fail(`쓸 주사위는 = 없이 따로 한 줄에 적으십시오. ${USAGE_EXAMPLE}`);
    const usage = parseUsage(tokens), text = describeUsage(usage);
    return {usage, text, isCanonical: compact(text) === compact(source)};
  }
  const parser = new Parser(tokens);
  if (!parser.token) fail('= 뒤에 계산할 것을 적으십시오');
  parser.checkParentheses();
  const terms = parser.terms();
  if (parser.token) fail(`여기에는 쓸 수 없는 말입니다: ${parser.token.text}`);
  if (terms.some(term => term.calculation === '각각') && terms.filter(term => term.select).length > 1) {
    fail('각각에는 숫자만 더하거나 뺄 수 있습니다');
  }
  const text = terms.map(({sign, text}, i) => {
    if (i) return `${sign > 0 ? ' + ' : ' - '}${text}`;
    return sign > 0 ? text : `-${text}`;
  }).join('');
  return {terms, text, isCanonical: compact(text) === compact(source)};
};

/* 줄마다 {name, no, terms, text(앱이 읽은 뜻), isCanonical}. 쓸 주사위를 정한 줄은 terms 대신 usage, 잘못 적은 줄은 error가 있음 */
export const parseRules = text => {
  const rules = text.split('\n').map((line, i) => ({line, no: i + 1})).filter(({line}) => line.trim()).map(({line, no}) => {
    const name = EQUALS.test(line) ? line.split(EQUALS)[0].trim() : '';
    try { return {name, no, ...parseLine(line)}; } catch (error) { return {name, no, error: error.message}; }
  });
  const [, second] = rules.filter(rule => rule.usage);
  if (second) Object.assign(second, {usage: undefined, error: `쓸 주사위는 한 줄에 모아 적으십시오. ${USAGE_EXAMPLE}`});
  return rules;
};

/* dice: 높은 결과부터 늘어놓은 {kind, value}들. 출력 [이름, 값]들과 계산에 쓰인 주사위 번호를 돌려줌 */
export const applyRules = (rules, dice) => {
  const used = new Set(), pool = dice.map(({kind, value}, index) => ({kind, value, index}));
  const signed = value => String(value).replace('-', '−');
  const outputs = rules.filter(rule => !rule.usage).map(({name, error, terms}) => {
    if (error) return [name, '?'];
    let total = 0, separate = null;
    for (const {sign, number, select, calculation} of terms) {
      if (!select) { total += sign * number; continue; }
      const chosen = select(pool, new Set(used));
      chosen.forEach(die => used.add(die.index)); // '나머지'는 윗줄과 같은 줄 앞쪽에서 쓰이지 않은 것
      if (calculation === '각각') separate = chosen.map(die => sign * die.value);
      else if (calculation === '개수') total += sign * chosen.length;
      else total += sign * chosen.reduce((sum, die) => sum + die.value, 0);
    }
    return [name, separate ? separate.map(value => signed(value + total)).join(', ') || '–' : signed(total)];
  });
  const last = outputs[outputs.length - 1], isWrongDice = rules.some(({usage}) => usage && !matchesUsage(usage, dice));
  if (last && last[1] !== '?' && isWrongDice) last[1] += ' ?';
  return {outputs, used};
};
