/* 규칙을 적는 동안 보여 주는 것: 계산한 결과, 앱이 읽은 뜻이나 틀린 까닭, 포스트잇의 자리 */
import {sidesOf} from './dice-kinds.js';
import {placeManual} from './manual.js';
import {isEditorOpen, LIST_TOP} from './rule-book.js';
import {parseRules} from './rules.js';
import {scoreDice, showScore} from './score.js';
import {MAX_DICE, state} from './state.js';
import {$, clamp} from './util.js';

const EXAMPLE_DICE = [{kind: 'D8', value: 7}, {kind: 'D6', value: 5}, {kind: 'D6', value: 2}, {kind: 'D4', value: 3}];

const book = $('rule-book'), editor = $('editor'), textField = $('rule-text');
export let previewRecord = null;
let errorText = '';

/* ---------- 결과 ---------- */
/* 보기로 쓸 주사위. 쓸 주사위를 정한 규칙이면 거기에 맞춤 */
const exampleDice = rules => {
  const usage = rules.find(rule => rule.usage)?.usage;
  if (!usage) return EXAMPLE_DICE;
  const kinds = usage.flatMap(({kinds, min, max}) => {
    const count = Math.min(MAX_DICE, max, Math.max(min, kinds.length));
    return Array.from({length: count}, (_, i) => kinds[i % kinds.length]);
  });
  return kinds.slice(0, MAX_DICE).map((kind, i) => ({kind, value: (i * 7 + 4) % sidesOf(kind) + 1}));
};
/* 내용에 맞춰 늘어나는 칸. 좁은 화면의 세로가 짧으면 먼저 이 칸을 두 줄로 줄이고, 더 짧으면 style.css가 이름 아래의 빈칸을 없앰 */
const shortScreen = matchMedia('(max-width: 919px) and (max-height: 645px)');
export const fitTextField = () => {
  textField.rows = shortScreen.matches ? 2 : 3;
  while (textField.rows < 6 && textField.scrollHeight > textField.clientHeight) textField.rows++;
};
/* 마지막 굴림(없으면 보기)을 적던 규칙으로 계산해 보여 줌 */
export const updatePreview = () => {
  const rules = parseRules(textField.value), errors = rules.filter(rule => rule.error), last = state.log[state.log.length - 1];
  fitTextField();
  $('preview-title').textContent = last ? '현재 굴림 결과' : '예시 결과';
  if (!errors.length || !$('preview-dice').childElementCount) {
    const dice = (last?.dice || exampleDice(rules)).map(({kind, value}) => ({kind, value}));
    previewRecord = scoreDice(dice, rules.length ? rules : null);
    showScore($('preview-dice'), previewRecord, {size: 29});
  }
  $('preview-dice').classList.toggle('outdated', !!errors.length); // 틀린 동안에는 바로 전의 결과를 흐리게 남겨 둠
  const [first] = errors;
  errorText = first ? `${rules.length > 1 ? `${first.no}번째 줄: ` : ''}${first.error}${errors.length > 1 ? ` (외 ${errors.length - 1}줄)` : ''}` : '';
  updateNote();
  placeNotes();
};

/* ---------- 규칙 바로 아래의 한 줄 ---------- */
/* 틀렸으면 까닭을, 맞으면 커서가 있는 줄을 앱이 어떻게 읽었는지 알려 줌 */
export const updateNote = () => {
  if (errorText) return showNote(errorText);
  if (performance.now() < noticeUntil) return;
  const line = textField.value.slice(0, textField.selectionStart).split('\n').length;
  const rule = parseRules(textField.value).find(({no}) => no === line);
  showNote(rule && !rule.error && !rule.isCanonical ? `→ ${rule.text}` : '', {soft: true});
};
/* 잠깐 알리는 말. 규칙을 고치거나 시간이 지나면 사라짐 */
const NOTICE_TIME = 4000;
let noticeUntil = 0;
export const clearNotice = () => { noticeUntil = 0; };
export const showNotice = text => {
  if (errorText) return;
  noticeUntil = performance.now() + NOTICE_TIME;
  showNote(text, {soft: true});
  setTimeout(() => { if (isEditorOpen()) updateNote(); }, NOTICE_TIME + 20);
};
export const showNote = (text, {soft = false} = {}) => {
  const note = $('rule-note');
  if (note.textContent === text && note.classList.contains('soft') === soft) return;
  note.textContent = text;
  note.classList.toggle('soft', soft);
  let size = 13;
  note.style.fontSize = `${size}px`;
  while (size > 9.5 && note.scrollWidth > note.clientWidth) note.style.fontSize = `${size -= 0.5}px`; // 한 줄에 들어가게 줄임
};

/* ---------- 포스트잇의 자리 ---------- */
/* 포스트잇은 결과 아래의 빈 자리에 붙임. 자리가 모자라면 결과를 조금 덮음 */
export const placeNotes = () => {
  const preview = $('preview'), notes = $('sticky-notes'), bottom = book.offsetHeight;
  const below = 8 + LIST_TOP + preview.offsetTop + preview.offsetHeight + 4 - editor.scrollTop, top = Math.min(below, bottom - 172);
  notes.style.setProperty('--notes-top', `${top}px`);
  const room = bottom - top;
  notes.classList.toggle('short', room < 236 && innerWidth < 920);
  // 키워드의 위쪽 선이 규칙 설명서의 위쪽 선보다 아래에 오게 함
  $('keyword-note').style.setProperty('--drop', `${clamp(room - $('keyword-note').offsetHeight, 5, 18)}px`);
  placeManual(top);
};
