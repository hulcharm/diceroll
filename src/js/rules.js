/* 규칙 해석기. 한 줄이 출력 하나이고 "이름 = 고르기 계산" 꼴. "D20 1개, D6 4개 사용"은 쓸 주사위를, "2번 다시 굴리기"는 주사위를 고정하며 다시 굴릴 횟수를 정하는 줄.
   문법은 저장소의 README.md에 정리되어 있음 */
import {readCalculation} from './rule-calculation.js';
import {SETTINGS, isSetting, matchesUsage} from './rule-settings.js';
import {fail, normalize, tokenize} from './rule-words.js';

const EQUALS = /[=＝:：]/;
const compact = text => text.replace(/\s/g, '').toUpperCase();

const readLine = (tokens, hasName) => {
  const setting = SETTINGS.find(({word}) => tokens.some(({type}) => type === word));
  if (!setting) return readCalculation(tokens);
  if (hasName) fail(setting.named);
  const value = setting.read(tokens);
  return {[setting.key]: value, text: setting.describe(value)};
};
const parseLine = line => {
  const equals = line.search(EQUALS), source = normalize(line.slice(equals + 1)), read = readLine(tokenize(source), equals >= 0);
  return {...read, isCanonical: compact(read.text) === compact(source)};
};

/* 줄마다 {name, no, terms, text(앱이 읽은 뜻), isCanonical}. 쓸 주사위를 정한 줄은 terms 대신 usage, 다시 굴릴 횟수를 정한 줄은 rerolls, 잘못 적은 줄은 error가 있음 */
export const parseRules = text => {
  const rules = text.split('\n').map((line, i) => ({line, no: i + 1})).filter(({line}) => line.trim()).map(({line, no}) => {
    const name = EQUALS.test(line) ? line.split(EQUALS)[0].trim() : '';
    try { return {name, no, ...parseLine(line)}; } catch (error) { return {name, no, error: error.message}; }
  });
  for (const {key, repeated} of SETTINGS) {
    const [, second] = rules.filter(rule => rule[key]);
    if (second) Object.assign(second, {[key]: undefined, error: repeated});
  }
  return rules;
};

/* dice: 높은 결과부터 늘어놓은 {kind, value}들. 출력 [이름, 값]들과 계산에 쓰인 주사위 번호를 돌려줌 */
export const applyRules = (rules, dice) => {
  const used = new Set(), pool = dice.map(({kind, value}, index) => ({kind, value, index}));
  const signed = value => String(value).replace('-', '−');
  const outputs = rules.filter(rule => !isSetting(rule)).map(({name, error, terms}) => {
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
