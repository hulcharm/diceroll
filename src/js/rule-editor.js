/* 규칙을 적는 화면. 목록이 적힌 앞 종이를 들어 올린 채 뒷장에 적고, 종이를 다시 덮으면 저장됨 */
import {keepKeyboard, MAX_LENGTH} from './editor-input.js';
import {paintEditorPage} from './editor-page.js';
import {clearNotice, fitTextField, placeNotes, previewRecord, showNote, updateNote, updatePreview} from './editor-preview.js';
import {LAG} from './flipbook.js';
import {resizeTable} from './game.js';
import {showManual} from './manual.js';
import {drawTurningSheet, FlyingSheet, freeScratch, makeTearingSheet, paperSize} from './paper.js';
import {finishRuleBook, holdPencil, isEditorOpen, layOutRules, makeRuleSheet, ruleBook, ruleOverlay} from './rule-book.js';
import {sounds} from './sound.js';
import {save, state} from './state.js';
import {$, animate, app, isUp, prefersReducedMotion, setPressed, smoothstep} from './util.js';

const RAISE_TIME = 560, LOWER_TIME = 420, SPRING_BACK_TIME = 380, TEAR_HEAD_START = 230;

const book = $('rule-book'), editor = $('editor'), nameField = $('rule-name'), textField = $('rule-text');
let editedIndex = -1; // 고치는 규칙의 번호. -1이면 새 규칙
let lifted = null; // 들고 있는 종이 {sheet, raised: 0(덮임)..1(들림), lowering, stop()}
let tornSheet = null; // 찢겨 날아가는 종이

/* ---------- 화면 상태 ---------- */
/* 적던 규칙이 있으면, 메뉴를 닫았다 다시 열어도 이어서 적음 */
export const updateEditorMode = () => {
  const open = isUp('rule-book') && isEditorOpen(), wasOpen = app.classList.contains('editing');
  const hasControls = open && !lifted?.lowering; // 종이를 내리기 시작하면 버튼과 포스트잇이 먼저 나감
  askToDelete(false);
  app.classList.toggle('editing', open);
  app.classList.toggle('editor-controls', hasControls);
  $('pencil-badge').classList.toggle('off', !isUp('rule-book') || hasControls);
  updateManual();
  if (wasOpen && !open) {
    document.activeElement?.blur();
    setTimeout(resizeTable, 350); // 자판이 닫힌 뒤의 크기에 맞춤
  }
};
/* 규칙 설명서는 포스트잇과 함께 들어오고 나감 */
const updateManual = () => {
  const isReady = app.classList.contains('editor-controls') && app.classList.contains('notes-in');
  showManual(isReady && $('help-button').getAttribute('aria-pressed') === 'true', {isHurried: !isReady});
};
export const askToDelete = asking => {
  $('delete-confirm').classList.toggle('up', asking);
  $('delete-button').setAttribute('aria-expanded', asking);
};

/* ---------- 종이 들고 내리기 ---------- */
const drawLifted = raised => {
  lifted.raised = raised;
  const c = ruleOverlay.begin(), flying = tornSheet && !tornSheet.gone;
  if (flying) tornSheet.drawAttached(c);
  drawTurningSheet(c, lifted.sheet, paperSize(book),
    at => Math.PI * (0.54 + 0.34 * at) * smoothstep(raised * (1 + LAG) - LAG * (1 - at)));
  if (flying) tornSheet.drawTorn(c);
};
const moveSheet = (sheet, {lowering, onLowered}) => {
  const from = lifted ? lifted.raised : lowering ? 1 : 0, to = lowering ? 0 : 1;
  lifted?.stop();
  const moving = lifted = {sheet, lowering, raised: from, stop() {}};
  app.classList.remove('notes-in');
  if (!prefersReducedMotion()) sounds.pageTurned();
  moving.stop = animate(prefersReducedMotion() ? 0 : lowering ? LOWER_TIME : RAISE_TIME, t => {
    drawLifted(from + (to - from) * smoothstep(t));
    if (lowering || t < 0.28 || app.classList.contains('notes-in')) return;
    app.classList.add('notes-in'); // 올라가는 종이 밑으로 포스트잇이 들어옴
    updateManual();
  }, () => {
    if (!lowering) return;
    lifted = null;
    ruleOverlay.hide();
    onLowered();
  });
};
/* 취소, 삭제, 저장 버튼을 스프링 바로 위에 둠 */
const placeActions = () => {
  const top = Math.max(6, book.offsetTop - 72), actions = $('editor-actions');
  actions.style.top = `${top}px`;
  actions.style.setProperty('--top', `${top}px`);
  actions.classList.toggle('low', top < 72);
};

/* ---------- 열고 닫기 ---------- */
const openEditor = index => {
  finishRuleBook();
  editedIndex = index;
  const rule = state.rules[index], sheet = makeRuleSheet();
  nameField.value = rule?.name || '';
  textField.value = rule?.text || '';
  $('delete-button').style.visibility = rule ? '' : 'hidden';
  $('preview-dice').replaceChildren();
  editor.hidden = false;
  $('rule-list').classList.add('away');
  updateEditorMode();
  editor.scrollTop = 0;
  clearNotice();
  textField.setSelectionRange(MAX_LENGTH, MAX_LENGTH);
  placeActions();
  updatePreview();
  moveSheet(sheet, {lowering: false});
  holdPencil(false);
};
const hideEditor = () => {
  editor.hidden = true;
  editor.style.visibility = '';
  $('rule-list').classList.remove('away');
  updateEditorMode();
};
export const closeEditor = () => {
  if (!isEditorOpen() || lifted?.lowering) return;
  document.activeElement?.blur();
  moveSheet(makeRuleSheet(), {lowering: true, onLowered: hideEditor});
  updateEditorMode();
};
/* 저장했으면 true */
const saveRule = () => {
  const text = textField.value.trim();
  if (!text) {
    showNote('규칙을 적으십시오');
    return false;
  }
  const isNew = editedIndex < 0, index = isNew ? state.rules.length : editedIndex;
  state.rules[index] = {name: nameField.value.trim() || `규칙 ${index + 1}`, text};
  if (isNew) state.selectedRule = index;
  save();
  layOutRules(index);
  closeEditor();
  return true;
};
const deleteRule = () => {
  if (!lifted || lifted.lowering) return;
  const torn = prefersReducedMotion() ? null : makeTearingSheet(paintEditorPage(previewRecord), paperSize(book));
  state.rules.splice(editedIndex, 1);
  if (state.selectedRule === editedIndex) state.selectedRule = -1;
  else if (state.selectedRule > editedIndex) state.selectedRule--;
  save();
  layOutRules();
  document.activeElement?.blur();
  editor.style.visibility = 'hidden';

  const sheet = makeRuleSheet();
  const lower = () => moveSheet(sheet, {
    lowering: true,
    onLowered() {
      tornSheet = null;
      freeScratch();
      app.classList.remove('tearing');
      hideEditor();
    },
  });
  if (torn) { // 적던 종이가 뜯겨 나가기 시작한 다음에 목록을 덮음
    lifted.stop();
    lifted.lowering = true;
    app.classList.add('tearing');
    sounds.pagesTorn();
    tornSheet = new FlyingSheet(torn, {room: book.offsetLeft});
    lifted.stop = animate(TEAR_HEAD_START, () => drawLifted(1), lower);
  } else lower();
  updateEditorMode();
};
export const resizeEditor = () => {
  if (!lifted || lifted.lowering) return;
  lifted.stop();
  fitTextField();
  lifted.sheet = makeRuleSheet();
  placeActions();
  drawLifted(1);
  placeNotes();
};

/* ---------- 손가락으로 종이 내리기. editor-pull.js가 씀 ---------- */
/* 종이가 들린 정도(0..1). 들고 있지 않거나 이미 덮는 중이면 null */
export const howRaised = () => lifted && !lifted.lowering ? lifted.raised : null;
/* 내려올 종이에 지금의 목록을 그려 둠 */
export const grabSheet = () => { if (howRaised() !== null) lifted.sheet = makeRuleSheet(); };
export const dragSheet = raised => {
  if (howRaised() === null) return;
  lifted.stop();
  drawLifted(raised);
};
/* 덮었으면 true. 아무것도 적지 않은 새 규칙은 저장하지 않고 그냥 덮음 */
export const coverPage = () => {
  if (editedIndex < 0 && !textField.value.trim() && !nameField.value.trim()) {
    closeEditor();
    return true;
  }
  if (!saveRule()) return false;
  const button = $('save-button'); // 저장되었음을 알리려고 저장 버튼만 튀어 올랐다가 늦게 나감
  button.classList.add('saved');
  setTimeout(() => button.classList.remove('saved'), 900);
  return true;
};
export const springBack = () => {
  const from = lifted.raised;
  lifted.stop = animate(SPRING_BACK_TIME * (1 - from), t => drawLifted(from + (1 - from) * t));
};

/* ---------- 버튼과 입력 ---------- */
ruleBook.onEdit = openEditor;
$('cancel-button').onclick = closeEditor;
$('save-button').onclick = saveRule;
$('delete-button').onclick = () => askToDelete(!isUp('delete-confirm'));
$('delete-confirm').onclick = deleteRule;
addEventListener('pointerdown', event => {
  if (isUp('delete-confirm') && !event.target.closest('#delete-button,#delete-confirm')) askToDelete(false);
}, true);

textField.oninput = () => {
  clearNotice();
  updatePreview();
};
document.addEventListener('selectionchange', () => { if (document.activeElement === textField) updateNote(); });
nameField.onkeydown = event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  if (!event.isComposing) textField.focus();
};
const toggleTool = (id, onToggle) => {
  keepKeyboard($(id));
  $(id).onclick = () => {
    setPressed(id, $(id).getAttribute('aria-pressed') !== 'true');
    onToggle();
  };
};
toggleTool('keyword-button', () => $('keyword-note').classList.toggle('on'));
toggleTool('help-button', updateManual);
