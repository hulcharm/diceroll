/* 규칙을 적는 데 쓰는 도구: 키워드 넣기, 복사와 붙여넣기 */
import {clearNotice, showNote, showNotice, updatePreview} from './editor-preview.js';
import {copyText, readCopiedText, ruleFromText, textOfRule} from './rule-share.js';
import {sounds} from './sound.js';
import {$, app, element} from './util.js';

const KEYWORDS = ['D4', 'D6', 'D8', 'D10', 'D12', 'D20', '모두', '나머지', '아닌 것', '높은', '낮은', '중', '이상', '이하', '합', '개수', '각각', '사용', '다시 굴리기'];
export const MAX_LENGTH = 1000;

const editor = $('editor'), nameField = $('rule-name'), textField = $('rule-text');

/* ---------- 키워드 ---------- */
export const keepKeyboard = button => { button.onpointerdown = button.onmousedown = event => event.preventDefault(); }; // 자판이 닫히지 않게 함
/* 커서 자리에 넣고, 이어서 숫자를 치기 좋게 한 칸 띄움 */
const insertKeyword = keyword => {
  const after = textField.value.slice(textField.selectionEnd);
  let before = textField.value.slice(0, textField.selectionStart);
  if (/[^\s(]$/.test(before)) before += ' ';
  before += keyword;
  if (!/^\)|^[^\S\n]+\S/.test(after)) before += ' ';
  if (before.length + after.length > MAX_LENGTH) return;
  textField.value = before + after;
  textField.focus({preventScroll: true});
  textField.setSelectionRange(before.length, before.length);
  updatePreview();
};
for (const keyword of KEYWORDS) {
  const button = element('button', '', keyword);
  button.type = 'button';
  keepKeyboard(button);
  button.onclick = () => insertKeyword(keyword);
  $('keywords').append(button);
}

/* ---------- 복사와 붙여넣기 ---------- */
const fillEditor = ({name, text}) => {
  if (name) nameField.value = name.slice(0, nameField.maxLength);
  textField.value = text.slice(0, MAX_LENGTH);
  textField.setSelectionRange(MAX_LENGTH, MAX_LENGTH);
  editor.scrollTop = 0;
  clearNotice();
  updatePreview();
  sounds.ruleCircled();
};
const pasteRule = (received, {isFromApp = false} = {}) => {
  const rule = ruleFromText(received);
  fillEditor(rule);
  showNotice(rule.count > 1 ? '첫 번째 규칙만 붙여넣었습니다' : isFromApp ? '앱에서 복사한 규칙을 붙여넣었습니다' : '붙여넣었습니다');
};
keepKeyboard($('copy-button'));
$('copy-button').onclick = async () => {
  const text = textField.value.trim();
  if (!text) return showNote('규칙을 적으십시오');
  const isShared = await copyText(textOfRule({name: nameField.value.trim(), text}));
  showNotice(isShared ? '규칙을 복사했습니다' : '앱 안에서만 붙여넣을 수 있게 복사했습니다');
};
keepKeyboard($('paste-button'));
$('paste-button').onclick = async () => {
  const copied = await readCopiedText();
  if (!copied || !app.classList.contains('editing')) return;
  if (copied.text.trim()) return pasteRule(copied.text, copied);
  const isTouch = matchMedia('(pointer: coarse)').matches;
  showNotice(copied.isFromApp ? `여기서는 ${isTouch ? '내용 칸을 길게 눌러' : '내용 칸에 Ctrl+V로'} 붙여넣으십시오` : '복사한 텍스트가 없습니다');
};
/* 칸에 직접 붙여넣은 텍스트에 [이름]이 있으면 이름과 내용을 나누어 채움 */
for (const field of [nameField, textField]) {
  field.addEventListener('paste', event => {
    const received = event.clipboardData?.getData('text/plain') || '';
    if (ruleFromText(received).name === null) return;
    event.preventDefault();
    pasteRule(received);
  });
}
