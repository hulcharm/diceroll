/* 저장되는 설정과 기록 */
import {KINDS, sidesOf} from './dice-kinds.js';
import {CLOTHS, DICE_STYLES, choiceOf} from './palette.js';

/* 시안은 앱과 같은 사이트의 try/이름/에서 열리므로, 앱의 기록과 섞이지 않게 저장하는 곳을 나눔 */
const trial = /\/try\/([^/]+)\//.exec(location.pathname)?.[1];
const STORAGE_KEY = `dice-app-v1${trial ? `/${trial}` : ''}`;
export const MAX_DICE = 20, MAX_RULES = 30;
export const DEFAULT_RULE = {name: '기본', text: '합 = 모두 합'}; // 다른 규칙을 고르지 않았을 때의 규칙

/* 기록 하나는 {dice: [{kind, value, used, held}], outputs: [[이름, 값]]}. 기본 규칙으로 굴렸으면 used와 outputs가 없고, 계산을 적지 않은 규칙이면 used가 없음. held는 고정했던 주사위 */
export const state = {
  counts: Object.fromEntries(KINDS.map(kind => [kind, kind === 'D6' ? 2 : 0])),
  sound: true,
  shake: true,
  diceStyle: DICE_STYLES[0].id,
  cloth: CLOTHS[0].id,
  log: [],
  firstNumber: 1, // log[0]의 기록 번호
  rules: [ // 처음 여는 브라우저에 넣어 두는 샘플
    {name: '아곤 대결', text: '판정 = D4 아닌 것 중 높은 2개 + D4 중 높은 1개\nD6, D8, D10, D12 2개 이상, D4 0~2개 사용'},
    {name: 'DnD 유리/불리', text: '유리 = 높은 1개\n불리 = 낮은 1개\nD20 2개 사용'},
    {name: '야찌', text: 'D6 5개 사용\n2번 다시 굴리기'},
  ],
  selectedRule: -1, // -1이면 기본 규칙
};

const packRecord = ({dice, outputs}) => {
  const packed = dice.map(({kind, value, used, held}) => [kind, value, ...held ? [used === undefined ? -1 : +used, 1] : used === undefined ? [] : [+used]]);
  return outputs ? {d: packed, r: outputs} : packed;
};
const unpackRecord = saved => {
  const list = Array.isArray(saved) ? saved : saved?.d;
  if (!Array.isArray(list)) return null;
  const dice = list
    .filter(die => Array.isArray(die) && KINDS.includes(die[0]) && Number.isInteger(die[1]) && die[1] > 0 && die[1] <= sidesOf(die[0]))
    .map(([kind, value, used, held]) => ({kind, value, used: used === undefined || used === -1 ? undefined : !!used, ...held && {held: true}}));
  if (!dice.length) return null;
  const outputs = Array.isArray(saved.r) ? saved.r.filter(output => Array.isArray(output) && output.length === 2) : undefined;
  return {dice, outputs: outputs?.map(output => output.map(String))};
};

/* 예전에는 기본 규칙의 기록에도 used와 outputs가 있었음 */
const LOG_VERSION = 2;
const isOldBasicRecord = ({dice, outputs}) => outputs?.length === 1 && outputs[0][0] === '합' && dice.every(die => die.used)
  && +outputs[0][1] === dice.reduce((sum, die) => sum + die.value, 0);
const updateRecord = record => isOldBasicRecord(record) ? {dice: record.dice.map(({kind, value}) => ({kind, value}))} : record;

export const save = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      n: state.counts, snd: state.sound, shake: state.shake, dice: state.diceStyle, felt: state.cloth,
      log: state.log.map(packRecord), first: state.firstNumber, logVersion: LOG_VERSION,
      rules: state.rules, rule: state.selectedRule,
    }));
  } catch { /* 저장을 막아 둔 브라우저에서는 저장하지 않고 씀 */ }
};

const load = () => {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  for (const kind of KINDS) {
    const count = saved.n?.[kind];
    if (Number.isInteger(count) && count >= 0 && count <= MAX_DICE) state.counts[kind] = count;
  }
  if (typeof saved.snd === 'boolean') state.sound = saved.snd;
  if (typeof saved.shake === 'boolean') state.shake = saved.shake;
  state.diceStyle = choiceOf(DICE_STYLES, saved.dice).id;
  state.cloth = choiceOf(CLOTHS, saved.felt).id;
  if (Array.isArray(saved.log)) state.log = saved.log.map(unpackRecord).filter(Boolean);
  if (saved.logVersion !== LOG_VERSION) state.log = state.log.map(updateRecord);
  if (Number.isInteger(saved.first) && saved.first > 0) state.firstNumber = saved.first;
  if (Array.isArray(saved.rules)) {
    state.rules = saved.rules
      .filter(rule => typeof rule?.name === 'string' && typeof rule.text === 'string')
      .map(({name, text}) => ({name, text}));
    if (state.rules[saved.rule]) state.selectedRule = saved.rule;
  }
};
try { load(); } catch { /* 읽을 수 없으면 처음 상태로 시작 */ }
