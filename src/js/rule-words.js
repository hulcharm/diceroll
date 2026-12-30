/* 규칙 해석기 1: 글을 낱말로 나눔 */
import {KINDS} from './dice-kinds.js';

export const fail = message => { throw new Error(message); };

/* 전각 기호를 반각으로 바꿈 */
export const normalize = text => text.normalize('NFKC').replace(/[−–—]/g, '-').replace(/[∼〜～]/g, '~').replace(/、/g, ',');

/* [종류, 모양]. 위에서부터 맞춰 보므로 긴 말이 먼저 와야 함. 여기 없는 말은 틀린 것으로 봄 */
const WORDS = [
  ['주사위', 'D\\s*(\\d+)'],
  ['딱', '(\\d+)\\s*인'],
  ['숫자', '(\\d+)'],
  ['(', '\\('], [')', '\\)'], ['+', '\\+'], ['-', '-'], ['~', '~'],
  ['다시 굴리기', '다시\\s*굴(?:리기|림|립니다|린다)'], ['무한히', '무한히|무한|계속(?:해서)?|여러\\s*(?:번|회)'],
  ['합쳐서', '합쳐서|합해서'], ['합', '합계|총합|합'], ['개수', '개수|갯수'], ['각각', '각각|하나씩|따로'],
  ['한글 숫자', '(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\\s*(개|번|회)'], ['개', '개'], ['번', '번|회'],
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
    if (match) return {type, text: match[0], inner: match[1], unit: match[2]};
  }
  return null;
};

export const tokenize = source => {
  const tokens = [];
  let at = 0, previous;
  while (at < source.length) {
    if (/\s/.test(source[at])) { at++; continue; }
    const word = matchWord(source, at);
    const afterSpace = at > 0 && /\s/.test(source[at - 1]);
    const strayParticle = word?.type === '조사' && (afterSpace || NO_PARTICLE_AFTER.includes(previous));
    if (!word || strayParticle) fail(`모르는 말입니다: ${source.slice(at).split(/\s/)[0].slice(0, 12)}`);

    const {type, text, inner, unit} = word;
    at += text.length;
    previous = type;
    if (type === '뜻 없는 말' || type === '조사') continue;
    if (type === '주사위') {
      const kind = `D${+inner}`;
      if (!KINDS.includes(kind)) fail(`없는 주사위입니다: D${inner}`);
      tokens.push({type, kind, text: kind});
    } else if (type === '한글 숫자') {
      tokens.push({type: '숫자', number: KOREAN_NUMBERS[inner], text}, {type: unit === '회' ? '번' : unit, text: unit});
    } else {
      tokens.push({type, text, number: inner && Math.min(+inner, 99999), written: inner});
    }
  }
  return tokens;
};

/* 낱말을 앞에서부터 읽음 */
export class TokenReader {
  constructor(tokens) {
    this.tokens = tokens;
    this.at = 0;
  }

  get token() { return this.tokens[this.at]; }
  get previous() { return this.tokens[this.at - 1]; }
  is(...types) { return !!this.token && types.includes(this.token.type); }
  take() { return this.tokens[this.at++]; }
  takeIf(type) { return this.is(type) && !!this.take(); }
}
