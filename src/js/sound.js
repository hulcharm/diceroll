/* 효과음. 소리 파일 없이 모두 계산해서 만듦 */
import {synthesizeEcho, synthesizeHit} from './dice-sound.js';
import {state} from './state.js';
import {prefersReducedMotion} from './util.js';

let context = null, click = null, smoothPaper = null, roughPaper = null, diceOutput = null;
const DICE_VOLUME = 0.5;
const MAX_HITS = 7; // 한 번에 낼 수 있는 부딪히는 소리의 수

const makeNoise = (seconds, shape) => {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * shape(i / data.length);
  return buffer;
};
/* 크기가 제멋대로 바뀌는 잡음. holdTime은 한 크기가 이어지는 초, loudness는 크기 */
const makePaperNoise = (holdTime, loudness) => {
  let left = 0, level = 0;
  return makeNoise(0.8, () => {
    if (--left <= 0) { left = context.sampleRate * holdTime(); level = loudness(); }
    return level;
  });
};

/* 부딪히는 소리에 방의 여운을 더하고, 한꺼번에 울려도 찢어지지 않게 누름 */
const createDiceOutput = () => {
  const {sampleRate} = context, output = context.createGain(), room = context.createConvolver(), limiter = context.createDynamicsCompressor(), volume = context.createGain();
  const echo = context.createBuffer(2, Math.ceil(sampleRate * 0.32), sampleRate);
  for (const side of [0, 1]) echo.getChannelData(side).set(synthesizeEcho(sampleRate));
  room.normalize = false;
  room.buffer = echo;
  for (const [name, value] of Object.entries({threshold: -9, knee: 8, ratio: 8, attack: 0.001, release: 0.08})) limiter[name].value = value;
  output.connect(limiter);
  output.connect(room).connect(limiter);
  volume.gain.value = DICE_VOLUME;
  limiter.connect(volume).connect(context.destination);
  return output;
};
const playHit = (hit, delay) => {
  const samples = synthesizeHit(hit, context.sampleRate), buffer = context.createBuffer(1, samples.length, context.sampleRate);
  buffer.getChannelData(0).set(samples);
  const source = context.createBufferSource(), pan = context.createStereoPanner();
  source.buffer = buffer;
  pan.pan.value = hit.side * 0.45;
  source.connect(pan).connect(diceOutput);
  source.start(context.currentTime + delay);
};

/* 브라우저는 손가락이 닿은 뒤에만 소리를 내줌 */
export const unlockSound = () => {
  if (!state.sound) return;
  try {
    if (!context) {
      context = new (window.AudioContext || window.webkitAudioContext)();
      diceOutput = createDiceOutput();
      click = makeNoise(0.06, t => Math.exp(-t * 9));
      smoothPaper = makePaperNoise(() => 0.004 + Math.random() * 0.02, () => 0.35 + 0.65 * Math.random());
      roughPaper = makePaperNoise(() => 0.001 + Math.random() * 0.006, () => Math.random() ** 2.5);
    }
    if (context.state !== 'running') context.resume();
  } catch { context = null; }
};
const canPlay = () => state.sound && context?.state === 'running';

const createPlayer = (buffer, sharpness, rate = 1) => {
  const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  filter.type = 'bandpass';
  filter.Q.value = sharpness;
  source.connect(filter).connect(gain).connect(context.destination);
  return {source, frequency: filter.frequency, volume: gain.gain};
};
const playClick = (pitch, loudness, {delay = 0, rate = 0.7, sharpness = 3.5} = {}) => {
  if (!canPlay()) return;
  const {source, frequency, volume} = createPlayer(click, sharpness, rate);
  frequency.value = pitch * (0.92 + Math.random() * 0.16);
  volume.value = loudness;
  source.start(context.currentTime + delay);
};
/* 종이가 스치는 소리. 음높이가 from에서 to로 옮겨 감 */
const playPaper = (duration, loudness, from, to, {delay = 0, sharpness = 0.7, rough = false} = {}) => {
  if (!canPlay()) return;
  const start = context.currentTime + delay, end = start + duration;
  const {source, frequency, volume} = createPlayer(rough ? roughPaper : smoothPaper, sharpness);
  frequency.setValueAtTime(from, start);
  frequency.exponentialRampToValueAtTime(to, end);
  volume.setValueAtTime(0.0001, start);
  volume.linearRampToValueAtTime(loudness, start + duration * 0.3);
  volume.linearRampToValueAtTime(loudness * 0.45, start + duration * 0.6);
  volume.exponentialRampToValueAtTime(0.0001, end);
  source.start(start, Math.random() * 0.2, duration);
};
const playPencil = (duration, loudness, delay = 0) =>
  playPaper(duration, loudness, 3400 + Math.random() * 600, 4600 + Math.random() * 800, {delay, sharpness: 1.6});

export const sounds = {
  /* 한 화면을 그리는 사이에 부딪힌 것들. 센 것부터, 부딪힌 때의 간격을 지켜 냄 */
  diceHit(impacts) {
    if (!impacts.length || !canPlay()) return;
    const start = Math.min(...impacts.map(({time}) => time));
    for (const hit of [...impacts].sort((a, b) => b.speed - a.speed).slice(0, MAX_HITS)) playHit(hit, hit.time - start);
  },
  diceStored() {
    playClick(1900, 0.34, {rate: 1.7});
    playClick(2500, 0.18, {rate: 1.9, delay: 0.038});
    playClick(2200, 0.09, {rate: 1.9, delay: 0.068});
  },
  lidClosed() { playClick(2600, 0.22, {rate: 1.6}); },
  caseOpened() {
    playClick(2100, 0.2, {rate: 1.5});
    playClick(1500, 0.08, {rate: 1.1, delay: 0.05});
  },
  samplePicked() { playClick(2300, 0.22, {rate: 1.8, delay: 0.19}); }, // 튀어 올랐다 떨어질 때
  clothSpread() { playPaper(0.42, 0.045, 500, 1100, {sharpness: 0.5}); },
  clothPicked() { playPaper(0.18, 0.04, 600, 900, {sharpness: 0.5}); },
  pageTurned() { playPaper(0.34, 0.05, 2200, 4200); },
  manualTurned() { playPaper(0.27, 0.032, 2600, 4800); },
  pagesTorn(count = 1) {
    for (let i = 0; i < count; i++) {
      playPaper(0.36, i ? 0.07 : 0.13, 1700, 3600, {rough: true, sharpness: 0.6, delay: i * 0.045});
    }
    for (let i = 0; i < 9; i++) { // 구멍이 차례로 뜯김
      playClick(3000, 0.05 + 0.05 * Math.random(), {rate: 2.2, delay: 0.1 + i * 0.022 + Math.random() * 0.01});
    }
    playPaper(0.42, 0.1, 2600, 650, {sharpness: 0.6, delay: 0.26 + (count - 1) * 0.03}); // 펄럭이며 날아감
  },
  ruleCircled() {
    playPencil(0.2, 0.06);
    playPencil(0.24, 0.075, 0.15);
  },
  pencilArrived() { playPaper(0.3, 0.03, 900, 1800, {delay: prefersReducedMotion() ? 0 : 0.17}); },
};
