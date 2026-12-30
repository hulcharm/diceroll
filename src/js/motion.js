/* 휴대폰을 흔들어 굴리고, 기울기를 읽음. 센서를 쓰려면 브라우저마다 다른 허락을 받아야 함 */
import {vec} from './geometry.js';
import {isRolling, roll, showIdleText} from './roll.js';
import {save, state} from './state.js';
import {flashAlert} from './status.js';
import {forgetTilt, readTilt} from './tilt.js';
import {$, setPressed} from './util.js';

const WEAKEST = 6, STRONGEST = 45; // 흔들기로 보는 가속도(m/s²)
const SIGNAL_WAIT = 2000; // 이만큼 기다려도 신호가 없으면 센서가 없는 것으로 봄
const {userAgent} = navigator;
const isIOS = /iPhone|iPad|iPod/.test(userAgent) || /Macintosh/.test(userAgent) && navigator.maxTouchPoints > 1;
const iosBrowser = /CriOS|FxiOS|EdgiOS/.test(userAgent) ? '브라우저를' : '사파리를';
const Motion = window.DeviceMotionEvent;
const mustAsk = typeof Motion?.requestPermission === 'function'; // 아이폰과 최신 안드로이드 크롬

const MESSAGES = {
  refused: '센서 접근이 거부되어 흔들기를 껐습니다',
  refusedBefore: isIOS
    ? `센서가 거부되어 있습니다. ${iosBrowser} 완전히 종료했다가 다시 여십시오.`
    : '센서가 거부되어 있습니다. 브라우저의 사이트 설정에서 동작 센서를 허용하십시오.',
  blockedPage: `여기서는 센서를 쓸 수 없습니다. ${isIOS ? 'Safari' : '브라우저'}에서 열어 주십시오`,
  noSensor: '이 기기에서는 흔들기를 쓸 수 없습니다',
};

let enabled = state.shake; // 지금 흔들기가 켜져 있는지. 센서를 못 써서 꺼진 것은 저장하지 않으므로 state.shake와 다를 수 있음
let listening = false, connecting = false, hasSignal = false, mayComeLate = false;

/* ---------- 흔들기 읽기 ---------- */
let lastShake = {time: 0, strength: 0, x: 0, y: 0};
const readShake = event => {
  const {acceleration} = event;
  if (!acceleration || !Number.isFinite(acceleration.x)) return;
  if (!hasSignal) {
    hasSignal = true;
    if (mayComeLate && state.shake && !enabled) { // 신호가 늦게 온 기기
      listening = true;
      setEnabled(true);
    }
    showIdleText();
  }
  const size = Math.hypot(acceleration.x, acceleration.y, acceleration.z);
  if (!enabled) return;
  // 주사위가 관성으로 쏠리는 방향. iOS는 다른 브라우저와 부호가 반대
  const sign = isIOS ? 1 : -1, angle = -(screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
  const toScreen = ({x, y, z}) => vec(x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle), z).multiplyScalar(sign);
  const gravity = event.accelerationIncludingGravity;
  if (Number.isFinite(gravity?.x)) readTilt(toScreen(gravity).negate(), size);
  if (size < WEAKEST) return;
  const {x, y, z} = toScreen(acceleration);
  const strength = (size - WEAKEST) / (STRONGEST - WEAKEST), time = performance.now();
  const turnedBack = x * lastShake.x + y * lastShake.y < 0;
  if (time - lastShake.time <= (turnedBack ? 70 : 140) && strength <= lastShake.strength + 0.2) return;
  lastShake = {time, strength, x, y};
  roll({x, y, z}, strength);
};

/* ---------- 켜고 끄기 ---------- */
const setEnabled = on => {
  enabled = on;
  if (!on) forgetTilt();
  setPressed('shake-button', on);
};
const turnOff = message => {
  setEnabled(false);
  showIdleText();
  if (message && !isRolling()) flashAlert(message);
};

/* 클로드 아티팩트는 페이지가 따로 허락을 받아야 함. 다른 곳에서는 'unknown'으로 남음 */
const page = {
  permissions: null, state: 'unknown', asked: false,
  async read() {
    try {
      this.permissions = await window.claude?.use?.('permissions') || null;
      if (this.permissions) this.state = String(await this.permissions.state('motion'));
    } catch { /* 허락을 다루지 못하는 곳에서는 바로 연결해 봄 */ }
  },
  /* 허락하면 페이지가 새로 열리고, 첫 터치 때 이어서 연결됨 */
  async request() {
    try {
      await this.permissions.request(['motion']);
      this.state = String(await this.permissions.state('motion'));
    } catch { /* 답이 없으면 그대로 진행 */ }
  },
};
const noSensorMessage = () => page.state === 'unavailable' ? MESSAGES.blockedPage : MESSAGES.noSensor;

/* 센서에 연결함. 누가 시작했는지에 따라 실패를 알리는 방식이 다름:
   'open' 앱을 열자마자 조용히, 'touch' 켜 둔 상태에서 화면을 처음 만졌을 때, 'button' 흔들기 버튼을 눌렀을 때 */
const connect = async startedBy => {
  const byButton = startedBy === 'button', atOpen = startedBy === 'open';
  if (listening || connecting || !enabled) return;
  if (!Motion) return turnOff(byButton && noSensorMessage());
  connecting = true;
  try {
    if (mustAsk) {
      const askedAt = performance.now();
      let answer;
      try {
        answer = await Motion.requestPermission();
      } catch { // 손가락이 닿기 전이면 거절이 아니라 오류가 남. 다음 터치 때 다시 시도
        if (byButton && page.state === 'unavailable') turnOff(MESSAGES.blockedPage);
        return;
      }
      if (answer === 'denied') {
        const answeredByUser = performance.now() - askedAt > 400; // 묻는 창 없이 바로 돌아온 답은 예전에 거부한 것
        if (atOpen) return turnOff();
        if (byButton && page.state === 'unavailable') return turnOff(MESSAGES.blockedPage);
        return turnOff(!byButton || answeredByUser ? MESSAGES.refused : MESSAGES.refusedBefore);
      }
    }
    listening = true;
    addEventListener('devicemotion', readShake);
    setTimeout(checkSignal, SIGNAL_WAIT, startedBy);
  } finally {
    connecting = false;
  }
};
const checkSignal = startedBy => {
  if (hasSignal || !enabled) return;
  listening = false;
  if (startedBy === 'open' && mustAsk) return; // 듣기는 이어 가고, 다음 터치 때 다시 확인
  if (startedBy === 'open') mayComeLate = true;
  else removeEventListener('devicemotion', readShake);
  turnOff(startedBy === 'button' && noSensorMessage());
};
const turnOn = async () => {
  page.asked = true;
  state.shake = true;
  setEnabled(true);
  save();
  if (page.permissions && page.state !== 'granted' && page.state !== 'unavailable') {
    await page.request();
    if (page.state === 'denied') return turnOff(MESSAGES.refused);
  }
  connect('button');
};
$('shake-button').onclick = () => {
  if (!enabled) return turnOn();
  state.shake = false;
  setEnabled(false);
  save();
  showIdleText();
};

/* iOS는 페이지를 새로 열 때마다 손가락이 닿은 뒤에야 센서를 내주므로, 켜 둔 상태면 첫 터치 때 연결함 */
const connectOnTouch = event => {
  if (!enabled || listening || event.target.closest?.('#shake-button')) return;
  if (page.state === 'prompt') { if (!page.asked) turnOn(); } else if (mustAsk) connect('touch');
};
export const startMotion = async () => {
  setPressed('shake-button', enabled);
  addEventListener('touchend', connectOnTouch, true);
  addEventListener('click', connectOnTouch, true);
  await page.read();
  if (!enabled) return;
  if (page.state === 'denied' || page.state === 'unavailable') turnOff();
  else if (page.state !== 'prompt') connect('open');
};
