/* 메뉴 열고 닫기와 메뉴 버튼 */
import {leaveBins} from './bins.js';
import {followRule} from './hold.js';
import {resizeLogBook, showLogBook} from './log-book.js';
import {enlargeManual, isManualLarge} from './manual.js';
import {takeNote} from './notes.js';
import {landFloatingDice} from './roll.js';
import {holdPencil, isHoldingPencil, resizeRuleBook, ruleBook, showRuleBook} from './rule-book.js';
import {closeEditor, resizeEditor, updateEditorMode} from './rule-editor.js';
import {closeSample, openSample, openedSample} from './samples.js';
import {unlockSound} from './sound.js';
import {sim, wake} from './stage.js';
import {save, state} from './state.js';
import {changeDiceFor, finishDiceChange} from './supply.js';
import {view} from './table.js';
import {$, app, isUp, setPressed} from './util.js';

export const menu = {
  onToggle() {}, // 메뉴를 열거나 닫을 때 input.js가 할 일
};

/* 노트는 한 번에 하나만 펼침. book은 'log', 'rules', null */
let wanted = null;
const raiseBook = book => {
  showLogBook(book === 'log');
  showRuleBook(book === 'rules');
  updateEditorMode();
};
/* 탁자 위의 노트를 가져온 다음, 펼친 노트가 아래에서 올라옴 */
const showBook = book => {
  closeSample();
  if (book !== wanted) raiseBook(null);
  wanted = book;
  takeNote(book, () => raiseBook(book));
  setPressed('log-button', book === 'log');
  setPressed('rules-button', book === 'rules');
  wake(); // 주사위가 바뀌지 않아도 탁자의 노트는 움직여야 함
};
const setMenuOpen = open => {
  if (!sim) return;
  finishDiceChange();
  if (!open && view.open) leaveBins();
  view.open = open;
  menu.onToggle();
  showBook(null);
  app.classList.toggle('menu-open', open);
  app.classList.remove('flashing', 'clean');
  $('menu-toggle').setAttribute('aria-expanded', open);
  followRule();
  if (open) landFloatingDice();
  wake();
};
export const openLogBook = () => {
  setMenuOpen(true);
  showBook('log');
};

$('menu-toggle').onclick = () => {
  unlockSound();
  setMenuOpen(!view.open);
};
app.addEventListener('putaway', () => showBook(null));
ruleBook.onUse = usage => { // 노트가 내려가 보관함이 보인 다음 주사위를 바꿈
  showBook(null);
  changeDiceFor(usage, 320);
};
export const toggleBook = book => showBook(wanted === book ? null : book);
$('log-button').onclick = () => toggleBook('log');
$('rules-button').onclick = () => toggleBook('rules');
/* 주사위 상자와 천 견본을 함께 엶. 하나라도 열려 있으면 닫음 */
$('decorate-button').onclick = () => {
  if (wanted) showBook(null);
  if (openedSample()) closeSample();
  else openSample('both');
  wake();
};
$('sound-button').onclick = () => {
  state.sound = !state.sound;
  setPressed('sound-button', state.sound);
  save();
  unlockSound();
};
setPressed('sound-button', state.sound);

addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !view.open) return;
  if (isManualLarge()) enlargeManual(false);
  else if (app.classList.contains('editing')) closeEditor();
  else if (isHoldingPencil()) holdPencil(false);
  else if (openedSample()) {
    closeSample();
    wake();
  }
  else setMenuOpen(false);
});
addEventListener('resize', () => {
  resizeLogBook();
  if (isUp('rule-book')) resizeRuleBook();
  resizeEditor();
});
