/* 규칙을 적는 화면. 목록이 적힌 앞 종이를 들어 올린 채 뒷장에 적고, 종이를 다시 덮으면 저장됨 */
import {resizeTable} from './game.js';
import {LAG} from './flipbook.js';
import {drawTurningSheet, FlyingSheet, freeScratch, makeTearingSheet, paperSize} from './paper.js';
import {
  drawGrid, drawTextOf, finishRuleBook, GRID, holdPencil, isEditorOpen, layOutRules, LIST_TOP, makeRuleSheet, ruleBook, ruleOverlay,
} from './rule-book.js';
import {sidesOf} from './dice-kinds.js';
import {placeManual, showManual} from './manual.js';
import {parseRules} from './rules.js';
import {drawBadge, scoreDice, showScore, sketchDice} from './score.js';
import {copyText, readCopiedText, ruleFromText, textOfRule} from './rule-share.js';
import {sounds} from './sound.js';
import {MAX_DICE, save, state} from './state.js';
import {$, animate, app, clamp, createCanvas, element, isUp, pixelRatio, prefersReducedMotion, setPressed, smoothstep} from './util.js';

const KEYWORDS = ['D4', 'D6', 'D8', 'D10', 'D12', 'D20', '모두', '나머지', '아닌 것', '높은', '낮은', '중', '이상', '이하', '합', '개수', '각각', '사용', '다시 굴리기'];
const EXAMPLE_DICE = [{kind: 'D8', value: 7}, {kind: 'D6', value: 5}, {kind: 'D6', value: 2}, {kind: 'D4', value: 3}];
const MAX_LENGTH = 1000;
const RAISE_TIME = 560, LOWER_TIME = 420, SPRING_BACK_TIME = 380, TEAR_HEAD_START = 230;
const INK = '#2c3c70';

const book = $('rule-book'), editor = $('editor'), nameField = $('rule-name'), textField = $('rule-text');
let editedIndex = -1; // 고치는 규칙의 번호. -1이면 새 규칙
let lifted = null; // 들고 있는 종이 {sheet, raised: 0(덮임)..1(들림), lowering, stop()}
let tornSheet = null; // 찢겨 날아가는 종이
let previewRecord = null, errorText = '';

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
const askToDelete = asking => {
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
  noticeUntil = 0;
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
  const torn = prefersReducedMotion() ? null : makeTearingSheet(paintEditorPage(), paperSize(book));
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

/* 찢을 종이: 적던 화면을 그림으로 옮김 */
const paintEditorPage = () => {
  const size = paperSize(book), [canvas, c] = createCanvas(size.width, size.height, Math.min(2, pixelRatio()));
  const origin = book.querySelector('.grid').getBoundingClientRect(), {fontFamily} = getComputedStyle(nameField);
  const boxOf = node => {
    const {left, top, width, height} = node.getBoundingClientRect();
    return {x: left - origin.left, y: top - origin.top, width, height};
  };
  c.fillStyle = '#fbfaf3';
  c.fillRect(0, 0, size.width, size.height);
  drawGrid(c, size, 'rgba(120,150,190,.15)');

  const name = boxOf(nameField);
  c.fillStyle = INK;
  c.textAlign = 'center';
  c.font = `700 17px ${fontFamily}`;
  c.fillText(nameField.value, name.x + name.width / 2, name.y + name.height / 2 + 6);
  c.fillRect(name.x, name.y + name.height - 1.6, name.width, 1.6);

  const text = boxOf(textField);
  c.fillStyle = '#2a201d';
  c.textAlign = 'left';
  c.font = `400 16px ${fontFamily}`;
  wrapText(c, textField.value, text.width - 12).forEach((line, i) => c.fillText(line, text.x + 6, text.y + 18.5 + GRID * i));

  const preview = boxOf($('preview'));
  c.strokeStyle = 'rgba(44,60,112,.45)';
  c.lineWidth = 1.4;
  c.setLineDash([4, 3]);
  c.beginPath();
  c.moveTo(preview.x, preview.y + 0.7);
  c.lineTo(preview.x + preview.width, preview.y + 0.7);
  c.stroke();
  c.setLineDash([]);
  for (const node of [$('preview-title'), ...$('preview-dice').querySelectorAll('.output')]) {
    drawTextOf(node, c, origin, style => style.color);
  }
  c.fillStyle = c.strokeStyle = INK;
  c.textAlign = 'center';
  c.lineJoin = 'round';
  const drawings = $('preview-dice').querySelectorAll('svg');
  sketchDice(previewRecord, 1).forEach((die, i) => {
    const {x, y, width} = boxOf(drawings[i]);
    drawBadge(c, die, x, y + width * 21.5 / 40 + width / 2 - 39, width);
  });
  return canvas;
};
const wrapText = (c, text, width) => text.split('\n').flatMap(line => {
  const lines = [''];
  for (const word of line.split(/(?<= )/)) {
    const last = lines.length - 1;
    if (lines[last] && c.measureText((lines[last] + word).trimEnd()).width > width) lines.push(word);
    else lines[last] += word;
  }
  return lines;
});

/* ---------- 적는 동안 보여 주는 것 ---------- */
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
const fitTextField = () => {
  textField.rows = shortScreen.matches ? 2 : 3;
  while (textField.rows < 6 && textField.scrollHeight > textField.clientHeight) textField.rows++;
};
/* 마지막 굴림(없으면 보기)을 적던 규칙으로 계산해 보여 줌 */
const updatePreview = () => {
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
/* 틀렸으면 까닭을, 맞으면 커서가 있는 줄을 앱이 어떻게 읽었는지 알려 줌 */
const updateNote = () => {
  if (errorText) return showNote(errorText);
  if (performance.now() < noticeUntil) return;
  const line = textField.value.slice(0, textField.selectionStart).split('\n').length;
  const rule = parseRules(textField.value).find(({no}) => no === line);
  showNote(rule && !rule.error && !rule.isCanonical ? `→ ${rule.text}` : '', {soft: true});
};
/* 잠깐 알리는 말. 규칙을 고치거나 시간이 지나면 사라짐 */
const NOTICE_TIME = 4000;
let noticeUntil = 0;
const showNotice = text => {
  if (errorText) return;
  noticeUntil = performance.now() + NOTICE_TIME;
  showNote(text, {soft: true});
  setTimeout(() => { if (isEditorOpen()) updateNote(); }, NOTICE_TIME + 20);
};
const showNote = (text, {soft = false} = {}) => {
  const note = $('rule-note');
  if (note.textContent === text && note.classList.contains('soft') === soft) return;
  note.textContent = text;
  note.classList.toggle('soft', soft);
  let size = 13;
  note.style.fontSize = `${size}px`;
  while (size > 9.5 && note.scrollWidth > note.clientWidth) note.style.fontSize = `${size -= 0.5}px`; // 한 줄에 들어가게 줄임
};
/* 포스트잇은 결과 아래의 빈 자리에 붙임. 자리가 모자라면 결과를 조금 덮음 */
const placeNotes = () => {
  const preview = $('preview'), notes = $('sticky-notes'), bottom = book.offsetHeight;
  const below = 8 + LIST_TOP + preview.offsetTop + preview.offsetHeight + 4 - editor.scrollTop, top = Math.min(below, bottom - 172);
  notes.style.setProperty('--notes-top', `${top}px`);
  const room = bottom - top;
  notes.classList.toggle('short', room < 236 && innerWidth < 920);
  // 키워드의 위쪽 선이 규칙 설명서의 위쪽 선보다 아래에 오게 함
  $('keyword-note').style.setProperty('--drop', `${clamp(room - $('keyword-note').offsetHeight, 5, 18)}px`);
  placeManual(top);
};

/* ---------- 종이를 밀어 덮기 ----------
   화면을 아래로 밀면 들고 있던 종이가 손가락을 따라 내려옴. 충분히 내리면 저장하고, 덜 내리면 다시 들림 */
let pull = null;
let leftToBrowser = false; // 이번 손짓은 글자 고르기에 맡김
let touchedBlank = false;

const startPull = (x, y, event) => {
  const ready = lifted && !lifted.lowering && lifted.raised === 1;
  if (!ready || !event.target.closest?.('#app') || event.target.closest('.sticky-note,#manual')) return;
  pull = {x, y, lastY: y, time: event.timeStamp, speed: 0, active: false, scrollFrom: null};
};
/* 종이를 내리는 중이면 true */
const movePull = (x, y, event) => {
  if (!pull) return false;
  const dx = x - pull.x, dy = y - pull.y, elapsed = event.timeStamp - pull.time;
  if (!pull.active) {
    if (Math.hypot(dx, dy) < 8) return false;
    if (Math.abs(dx) > Math.abs(dy) || elapsed > 350) { // 옆으로 밀거나, 오래 눌렀다 미는 것은 글자를 고르는 동작
      leftToBrowser = !!event.target.closest?.('input,textarea');
      pull = null;
      return false;
    }
    const overflows = editor.scrollHeight > editor.clientHeight + 1 && (dy < 0 || editor.scrollTop > 0);
    if (event.target.closest?.('#editor') && overflows) pull.scrollFrom = editor.scrollTop;
    pull.active = true;
    askToDelete(false);
    if (lifted && !lifted.lowering) lifted.sheet = makeRuleSheet();
  }
  if (pull.scrollFrom !== null) {
    editor.scrollTop = pull.scrollFrom - dy;
    return true;
  }
  if (elapsed > 0) {
    pull.speed = 0.6 * (y - pull.lastY) / elapsed + 0.4 * pull.speed;
    pull.lastY = y;
    pull.time = event.timeStamp;
  }
  if (lifted && !lifted.lowering) {
    lifted.stop();
    drawLifted(1 - clamp(dy / (book.offsetHeight * 1.1), 0, 1));
  }
  return true;
};
const endPull = (event, {released = true} = {}) => {
  const ended = pull;
  pull = null;
  if (!ended?.active || !lifted || lifted.lowering) return false;
  if (ended.scrollFrom !== null) return true;
  const speed = event.timeStamp - ended.time > 90 ? 0 : ended.speed, lowered = 1 - lifted.raised;
  const farEnough = lowered > 0.04 && (speed > 0.45 || lowered > 0.33 && speed > -0.2);
  if (!(released && farEnough && coverPage())) springBack();
  return true;
};
/* 덮었으면 true. 아무것도 적지 않은 새 규칙은 저장하지 않고 그냥 덮음 */
const coverPage = () => {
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
const springBack = () => {
  const from = lifted.raised;
  lifted.stop = animate(SPRING_BACK_TIME * (1 - from), t => drawLifted(from + (1 - from) * t));
};

const isEditing = () => app.classList.contains('editing');
const onlyTouch = event => event.touches.length === 1 ? event.touches[0] : null;
const block = event => { if (event.cancelable) event.preventDefault(); };
addEventListener('touchstart', event => {
  leftToBrowser = touchedBlank = false;
  if (!isEditing()) return;
  const touch = onlyTouch(event);
  if (!touch) {
    endPull(event, {released: false});
    return block(event);
  }
  startPull(touch.clientX, touch.clientY, event);
  if (event.target.closest?.('input,textarea,button,.sticky-note,#manual')) return;
  touchedBlank = true;
  block(event); // 빈 자리에서 시작한 손짓은 처음부터 브라우저에 넘기지 않음
}, {passive: false});
addEventListener('touchmove', event => { // 화면이 통째로 밀리지 않게 함
  if (!isEditing()) return;
  const touch = onlyTouch(event);
  if (touch) movePull(touch.clientX, touch.clientY, event);
  if (!leftToBrowser) block(event);
}, {passive: false});
addEventListener('touchend', event => {
  if (endPull(event)) block(event);
  else if (touchedBlank) document.activeElement?.blur();
  touchedBlank = false;
}, {passive: false});
addEventListener('touchcancel', event => endPull(event, {released: false}));
addEventListener('pointerdown', event => {
  const onField = event.target.closest?.('input,textarea,button');
  if (event.pointerType === 'mouse' && !event.button && isEditing() && !onField) startPull(event.clientX, event.clientY, event);
});
addEventListener('pointermove', event => { if (event.pointerType === 'mouse') movePull(event.clientX, event.clientY, event); });
addEventListener('pointerup', event => { if (event.pointerType === 'mouse') endPull(event); });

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
  noticeUntil = 0;
  updatePreview();
};
document.addEventListener('selectionchange', () => { if (document.activeElement === textField) updateNote(); });
nameField.onkeydown = event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  if (!event.isComposing) textField.focus();
};

const keepKeyboard = button => { button.onpointerdown = button.onmousedown = event => event.preventDefault(); }; // 자판이 닫히지 않게 함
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
const toggleTool = (id, onToggle) => {
  keepKeyboard($(id));
  $(id).onclick = () => {
    setPressed(id, $(id).getAttribute('aria-pressed') !== 'true');
    onToggle();
  };
};
toggleTool('keyword-button', () => $('keyword-note').classList.toggle('on'));
toggleTool('help-button', updateManual);

/* ---------- 복사와 붙여넣기 ---------- */
const fillEditor = ({name, text}) => {
  if (name) nameField.value = name.slice(0, nameField.maxLength);
  textField.value = text.slice(0, MAX_LENGTH);
  textField.setSelectionRange(MAX_LENGTH, MAX_LENGTH);
  editor.scrollTop = 0;
  noticeUntil = 0;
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
  if (!copied || !isEditing()) return;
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
