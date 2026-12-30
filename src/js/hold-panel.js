/* 주사위 고정 모드의 창과 버튼. 왼쪽 아래의 창은 남은 기회를, 고정한 주사위 밑의 버튼은 다음에 할 일을 보임 */
import {$, app, element} from './util.js';

const ICONS = {
  pin: '<path d="M8 3.5h8M9.5 3.5v6L6.5 14h11l-3-4.5v-6" fill="currentColor"/><path d="M12 14v7"/>',
  noPin: '<path d="M8 3.5h8M9.5 3.5v6L6.5 14h11l-3-4.5v-6M12 14v7" transform="rotate(40 12 12)"/><path d="M4 4.5l16 15.5"/>',
  next: '<path d="M4.5 12h14.5M13 5.5l6.5 6.5-6.5 6.5"/>',
};
const LABELS = {ready: '주사위 고정 모드', rolling: '주사위 고정 모드', choose: '고정 후 다시 굴리기', over: '게임 끝'};

const panel = element('div', 'glass off'), title = element('div', 'hold-title'), chances = element('div', 'hold-row'), lamps = element('span', 'lamps');
export const button = element('button', 'tool');
panel.id = 'hold-panel';
panel.setAttribute('role', 'status');
button.id = 'hold-button';
chances.append('굴리기 기회', lamps);
panel.append(title, chances);
app.append(panel, button);

export const topOfPanel = () => panel.offsetTop;

/* 메뉴 버튼 앞까지 한 줄에 들어가는 불의 수. 이보다 많으면 숫자와 불 하나로 나타냄 */
const LAMP_STEP = 17, PANEL_END = 330, PANEL_PADDING = 15, GAP = 10; // px
const lampRoom = () => Math.floor((Math.min($('menu-toggle').offsetLeft - GAP, PANEL_END) - panel.offsetLeft - lamps.offsetLeft - PANEL_PADDING) / LAMP_STEP);
const createLamp = (isLit, isNext) => element('i', `lamp${isLit ? ' lit' : ''}${isLit && isNext ? ' now' : ''}`);
const showChances = (left, total, isReady) => {
  const isCounted = total !== Infinity;
  chances.hidden = !isCounted;
  if (!isCounted) return;
  if (total > lampRoom()) lamps.replaceChildren(element('b', '', String(left)), createLamp(left > 0, isReady));
  else lamps.replaceChildren(...Array.from({length: total}, (_, i) => createLamp(i < left, isReady && i === left - 1)));
  chances.setAttribute('aria-label', `굴리기 기회 ${left}번 남음`);
};
const showButton = (phase, hasHeld) => {
  const [icon, label] = phase === 'over' ? ['next', '다음 게임'] : hasHeld ? ['pin', '고정 완료'] : ['noPin', '고정 안 함'];
  button.classList.toggle('shown', phase === 'choose' || phase === 'over');
  if (button.textContent !== label) button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg><span>${label}</span>`;
};
/* 고정 모드가 꺼져 있으면(total이 0) 둘 다 화면 밖으로 내보냄 */
export const showHold = ({phase, total, used, held}) => {
  panel.classList.toggle('off', !total);
  if (!total) return button.classList.remove('shown');
  title.textContent = LABELS[phase];
  showChances(total - used, total, phase === 'ready');
  showButton(phase, held.length > 0);
};
