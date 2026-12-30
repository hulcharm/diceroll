/* 휴대폰의 기울기. 굴릴 때는 광원이 방의 한 곳에 고정된 것처럼 빛의 방향을 돌리고, 메뉴에서는 휴대폰이 향하는 쪽으로 고개를 돌려 상자의 옆을 봄.
   방향은 모두 화면을 기준으로 함: x는 오른쪽, y는 위쪽, z는 화면에서 나오는 쪽 */
import {vec} from './geometry.js';
import {SUN} from './shadow.js';
import {clamp, prefersReducedMotion} from './util.js';

const RADIAN = Math.PI / 180;
const SMOOTHING = 60, EASING = 50; // 중력의 떨림을 거르는 시간과, 화면이 따라가는 시간(ms)
const SHAKING = 2.2, CALM_DOWN = 220; // 이보다 세게 움직이는 동안(m/s²)과 그 직후(ms)에는 기울기를 믿지 않음
const NOTICEABLE = 0.25 * RADIAN; // 이보다 적게 기울면 화면을 다시 그리지 않음
const LOWEST_LIGHT = 48 * RADIAN; // 광원이 이보다 눕지 않게 해, 그림자가 지나치게 길어지는 것을 막음
const POSTURE = {limit: 35 * RADIAN, patience: 1200, time: 900}; // 이보다 크게 기운 채로 있으면 자세를 바꾼 것으로 보고 천천히 맞춤
/* 메뉴에서 고개를 옆으로(aside), 위아래로(upright) 돌리는 각도의 한계와, 기울인 각도에 대한 비율(gain). 손의 떨림은 한 번 더 걸러(smoothing) 여유(slack)만큼은 무시하고,
   still보다 적게 움직인 채로 patience(ms)가 지나면 그 자세를 가운데로 삼음 */
const SWAY = {aside: 5 * RADIAN, upright: 2.5 * RADIAN, gain: 0.36, smoothing: 60, slack: 1.2 * RADIAN, still: 4 * RADIAN, patience: 3000, time: 900, step: 0.04 * RADIAN};

export const sunlight = SUN.clone(); // 지금 햇빛이 오는 쪽. 굴리는 상자에만 쓰고, 책상의 그림자는 늘 SUN을 따름
export const roomTurn = new THREE.Matrix3(); // 처음 자세에서 본 방을 지금 화면에 맞추는 회전
export const sway = {x: 0, y: 0}; // 고개를 오른쪽과 위쪽으로 돌린 각도

let up = null, posture = null; // 중력의 반대쪽: 지금과, 광원의 기준
const look = {up: null, steady: null, posture: null, rest: null, stillTime: 0, menu: 0, reach: 0}; // 시야: 떨림을 거른 지금, 여유를 뺀 지금, 기준, 가만히 있는지 볼 기준, 움직이는 정도
let lastRead = 0, lastShaken = -Infinity, awayTime = 0, isAdjusting = false;
const room = new THREE.Quaternion(), target = new THREE.Quaternion(), matrix = new THREE.Matrix4(), IDENTITY = new THREE.Quaternion();
const tilt = {onChange: () => {}};
export const onTilt = callback => { tilt.onChange = callback; };

const approach = (elapsed, time) => 1 - Math.exp(-elapsed / time);
/* 시야가 따라갈 자세를 새로 정함 */
const readLook = elapsed => {
  look.up.lerp(up, approach(elapsed, SWAY.smoothing)).normalize();
  const gap = look.up.angleTo(look.steady);
  if (gap > SWAY.slack) look.steady.lerp(look.up, 1 - SWAY.slack / gap).normalize(); // 여유를 넘은 만큼만 끌려감
  if (look.up.angleTo(look.rest) > SWAY.still) {
    look.rest.copy(look.up);
    look.stillTime = 0;
  } else look.stillTime += elapsed;
  if (look.stillTime > SWAY.patience) look.posture.lerp(look.steady, approach(elapsed, SWAY.time)).normalize();
};
const startLook = () => {
  for (const key of ['up', 'steady', 'posture', 'rest']) look[key] = up.clone();
  look.stillTime = 0;
};
const swayTarget = () => {
  if (!look.reach || !look.up || prefersReducedMotion()) return {x: 0, y: 0};
  /* 오른쪽을 들어 올리면 화면은 오른쪽을, 위쪽을 들어 올리면 위쪽을 향함 */
  const facing = vec(0, 0, 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(look.posture, look.steady));
  const angle = Math.acos(clamp(facing.z, -1, 1)), across = Math.hypot(facing.x, facing.y) || 1;
  const limited = (part, most) => look.reach * most * Math.tanh(part / across * angle * SWAY.gain / most);
  return {x: limited(facing.x, SWAY.aside), y: limited(facing.y, SWAY.upright)};
};

/* gravity는 중력의 반대쪽 가속도, shaking은 중력을 뺀 가속도의 크기(m/s²) */
export const readTilt = (gravity, shaking) => {
  const now = performance.now(), elapsed = Math.min(100, now - lastRead);
  lastRead = now;
  if (shaking > SHAKING) lastShaken = now;
  if (now - lastShaken < CALM_DOWN || !(gravity.length() > 4)) return;
  gravity.normalize();
  if (!up) {
    up = gravity.clone();
    posture = gravity.clone();
  } else up.lerp(gravity, approach(elapsed, SMOOTHING)).normalize();

  const away = up.angleTo(posture);
  awayTime = away > POSTURE.limit ? awayTime + elapsed : 0;
  if (awayTime > POSTURE.patience) isAdjusting = true;
  if (isAdjusting) {
    posture.lerp(up, approach(elapsed, POSTURE.time)).normalize();
    if (away < RADIAN) isAdjusting = false;
  }
  target.setFromUnitVectors(posture, up);
  if (look.reach) {
    if (look.up) readLook(elapsed); else startLook();
  }
  const {x, y} = swayTarget(), hasTurned = Math.hypot(x - shown.sway.x, y - shown.sway.y) > SWAY.step;
  if (!hasTurned && (look.menu === 1 || target.angleTo(shown.light) <= NOTICEABLE)) return; // 메뉴에서는 빛이 움직이지 않음
  shown.light.copy(target);
  shown.sway = {x, y};
  tilt.onChange();
};
const shown = {light: new THREE.Quaternion(), sway: {x: 0, y: 0}}; // 마지막으로 다시 그리게 했을 때의 기울기
/* 센서를 껐을 때. 빛과 시야가 처음 자리로 돌아감 */
export const forgetTilt = () => {
  if (!up) return;
  up = posture = look.up = null;
  awayTime = 0;
  isAdjusting = false;
  shown.light.copy(target.copy(IDENTITY));
  tilt.onChange();
};

/* 한 프레임만큼 따라감. menu는 메뉴가 열린 정도(0..1)로, 열수록 빛은 책상의 햇빛과 같아짐. reach는 시야를 움직이는 정도(0..1) */
export const moveTilt = (elapsed, menu, reach) => {
  if (!reach) look.up = null; // 다시 볼 때는 그때의 자세가 기준
  Object.assign(look, {menu, reach});
  const share = approach(elapsed, EASING), wanted = swayTarget();
  const swayLeft = Math.hypot(wanted.x - sway.x, wanted.y - sway.y), swayMoving = swayLeft > 2e-4;
  sway.x = swayMoving ? sway.x + (wanted.x - sway.x) * share : wanted.x;
  sway.y = swayMoving ? sway.y + (wanted.y - sway.y) * share : wanted.y;

  const goal = target.clone().slerp(IDENTITY, menu), left = room.angleTo(goal), lightMoving = left > 1e-3;
  if (left > 0) {
    if (lightMoving) room.slerp(goal, share);
    else room.copy(goal);
    roomTurn.setFromMatrix4(matrix.makeRotationFromQuaternion(room));
    sunlight.copy(SUN).applyQuaternion(room).normalize();
    const across = Math.hypot(sunlight.x, sunlight.y), lowest = Math.sin(LOWEST_LIGHT);
    if (across > lowest || sunlight.z < 0) {
      const scale = lowest / (across || 1);
      sunlight.set(sunlight.x * scale, sunlight.y * scale, Math.cos(LOWEST_LIGHT));
    }
    sunlight.multiplyScalar(SUN.length());
  }
  return {isMoving: swayMoving || lightMoving, hasLightMoved: left > 0};
};
