/* 주사위가 부딪히는 소리를 계산함. 녹음(2BACH, WallyDM)을 재서 얻은 원리:
   천을 댄 바닥과 벽은 짧은 압력 한 번과 그 되돌림이고, 셀수록 폭이 좁아져 또렷해짐.
   주사위끼리는 6 kHz 언저리의 떨림 여러 개가 2~3 ms 만에 사라짐 */
const KIND_SIZE = {D4: 0.804, D6: 1, D8: 0.957, D10: 1, D12: 1.058, D20: 1.184}; // 무게로 본 크기
const LENGTH = 60, FADE_OUT = 3; // ms
const between = (low, high) => low + (high - low) * Math.random();

class HitSound {
  constructor(rate) {
    this.rate = rate;
    this.ms = rate / 1000;
    this.samples = new Float32Array(Math.ceil(LENGTH * this.ms));
  }
  /* 사라지는 떨림. decay는 1/e로 줄어드는 시간(ms) */
  ring(start, frequency, amount, decay) {
    const {samples} = this, step = 2 * Math.PI * frequency / this.rate, fade = Math.exp(-1 / (decay * this.ms));
    if (step > 2.9) return; // 이 기기가 낼 수 없는 높은 소리
    for (let i = Math.round(start), t = 0, level = amount; i < samples.length && level > amount * 0.002; i++, t++, level *= fade) {
      samples[i] += level * Math.sin(step * t);
    }
  }
  /* 폭이 width(ms)인 뾰족한 눌림과, 넓이가 같은 느린 되돌림. 눌림이 가장 센 때를 돌려줌 */
  press(start, width, amount) {
    const {samples, ms} = this, sigma = width * ms / 2.355, center = start + 2.6 * sigma;
    const reboundTime = Math.max(0.85, width * 1.1) * ms, rebound = sigma * Math.sqrt(2 * Math.PI) / (reboundTime * Math.E) * 1.05;
    const end = Math.min(samples.length, center + 9 * reboundTime);
    for (let i = Math.floor(start); i < end; i++) {
      const x = (i - center) / sigma, t = (i - center) / reboundTime;
      samples[i] += amount * (Math.exp(-x * x / 2) - (t > 0 ? rebound * t * Math.exp(1 - t) : 0));
    }
    return center;
  }
  /* 천에 쓸리는 소리 */
  rub(slide) {
    const {samples, ms} = this, amount = Math.min(1, slide / 3) * 0.16;
    for (let i = 0, high = 0, low = 0; i < samples.length; i++) {
      high += 0.42 * (between(-1, 1) - high);
      low += 0.12 * (high - low);
      const t = i / ms;
      samples[i] += (high - low) * amount * Math.min(1, t / 2) * Math.exp(-t / (5 + 4 * slide));
    }
  }

  hitCloth(start, width, amount, isWall) {
    const center = this.press(start, width, amount), sharpness = Math.min(1, 0.3 / width);
    for (let i = 0; i < 12; i++) { // 천 밑의 판이 잔잔히 떪. 약하게 부딪히면 거의 없음
      this.ring(center, 600 * 2 ** between(0, 2.3), amount * 0.075 * sharpness * between(0.4, 1.5), between(1, 2.6));
    }
    if (!isWall) return;
    for (const frequency of [560, 840, 1180]) this.ring(center, frequency * between(0.93, 1.07), amount * 0.13, between(2.6, 4.6));
  }
  cloth({surface, kind, speed, slide}) {
    const isWall = surface === 'wall';
    const width = Math.min(1.5, Math.max(0.2, 0.26 * (speed / 1.6) ** -0.75)) * KIND_SIZE[kind] * (isWall ? 0.75 : 1) * between(0.88, 1.14);
    this.hitCloth(0, width, 0.9, isWall);
    if (Math.random() < 0.35) this.hitCloth(between(1.2, 6) * this.ms, width * between(1, 1.4), 0.9 * between(0.25, 0.7), isWall); // 모서리가 잇달아 닿음
    this.rub(slide);
    return this.finish(0.85 * Math.min(1.15, (speed / 1.8) ** 1.35));
  }
  dice({kind, other, speed}) {
    for (const body of [kind, other]) for (let i = 0; i < 9; i++) {
      const spread = Math.random() + Math.random() + Math.random() - 1.5;
      const frequency = 6200 * Math.exp(spread * 0.55) / KIND_SIZE[body];
      this.ring(between(0, 0.06) * this.ms, frequency, 0.2 * between(0.5, 1.4), i < 6 ? between(0.25, 0.6) : between(1, 2));
    }
    for (let i = 0; i < 3; i++) this.ring(0, between(2100, 3600), 0.03, between(0.8, 1.6));
    return this.finish(0.4 * Math.min(1.15, (speed / 1.8) ** 1.1));
  }
  finish(level) {
    const {samples} = this, fade = FADE_OUT * this.ms;
    for (let i = 0; i < samples.length; i++) samples[i] *= level * Math.min(1, (samples.length - i) / fade);
    return samples;
  }
}
/* hit: {surface: 'floor' | 'wall' | 'dice', kind, other: 맞부딪힌 주사위, speed: 똑바로 부딪힌 속도(m/s), slide: 옆으로 스친 속도} */
export const synthesizeHit = (hit, rate) => {
  const sound = new HitSound(rate);
  return hit.surface === 'dice' ? sound.dice(hit) : sound.cloth(hit);
};
/* 방에서 되돌아오는 희미한 여운. 부딪힌 소리보다 30 dB쯤 작고, 높은 소리가 먼저 사라짐 */
export const synthesizeEcho = rate => {
  const samples = new Float32Array(Math.ceil(rate * 0.32));
  for (let i = 0, smooth = 0; i < samples.length; i++) {
    const t = i / rate, openness = 0.75 * Math.exp(-t / 0.06) + 0.12;
    smooth += openness * (between(-1, 1) - smooth);
    const level = 0.85 * Math.exp((0.02 - t) / 0.02) + 0.15 * Math.exp((0.02 - t) / 0.075);
    samples[i] = t < 0.004 ? 0 : smooth / Math.sqrt(openness / (2 - openness) / 3) * 0.0037 * level;
  }
  return samples;
};
