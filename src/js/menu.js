/* 메뉴 열고 닫기와 메뉴 버튼 */
import {buildBins, leaveBins} from './bins.js';
import {changeDiceFor, finishDiceChange, landFloatingDice, sim, wake} from './game.js';
import {releaseHeld} from './input.js';
import {resizeLogBook, showLogBook} from './log-book.js';
import {holdPencil, isHoldingPencil, resizeRuleBook, ruleBook, showRuleBook} from './rule-book.js';
import {enlargeManual, isManualLarge} from './manual.js';
import {buildSamples, closeSample, openedSample} from './samples.js';
import {closeEditor, resizeEditor, updateEditorMode} from './rule-editor.js';
import {unlockSound} from './sound.js';
import {save, state} from './state.js';
import {view} from './table.js';
import {$, app, isUp, setPressed} from './util.js';

/* 노트는 한 번에 하나만 펼침. book은 'log', 'rules', null */
const showBook = book => {
  closeSample();
  showLogBook(book === 'log');
  showRuleBook(book === 'rules');
  updateEditorMode();
};
const setMenuOpen = open => {
  if (!sim) return;
  if (open) {
    buildBins();
    buildSamples();
  }
  finishDiceChange();
  if (!open && view.open) leaveBins();
  view.open = open;
  releaseHeld();
  showBook(null);
  app.classList.toggle('menu-open', open);
  app.classList.remove('flashing', 'clean');
  $('menu-toggle').setAttribute('aria-expanded', open);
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
const toggleBook = (id, book) => {
  showBook(isUp(id) ? null : book);
  wake(); // 열려 있던 색 견본이 닫힘
};
$('log-button').onclick = () => toggleBook('log-book', 'log');
$('rules-button').onclick = () => toggleBook('rule-book', 'rules');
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
