export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const lerp = (from, to, t) => from + (to - from) * t;
export const smoothstep = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const easeInOut = t => t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;

export const $ = id => document.getElementById(id);
export const app = $('app');
export const isUp = id => $(id).classList.contains('up');
export const setPressed = (id, on) => $(id).setAttribute('aria-pressed', on);

export const element = (tag, className = '', text = '') => {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text) made.textContent = text;
  return made;
};

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
export const pixelRatio = () => Math.min(3, devicePixelRatio || 1);

/* 캔버스 크기를 맞추고, CSS 픽셀 단위로 그릴 수 있는 context를 돌려줌 */
export const sizeCanvas = (canvas, width, height, scale = pixelRatio()) => {
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const c = canvas.getContext('2d');
  c.setTransform(scale, 0, 0, scale, 0, 0);
  return c;
};
export const createCanvas = (width, height, scale) => {
  const canvas = document.createElement('canvas');
  return [canvas, sizeCanvas(canvas, width, height, scale)];
};
/* 화면에서 떼어 둔 캔버스는 0으로 줄여야 메모리가 바로 풀림 */
export const freeCanvas = canvas => { canvas.width = canvas.height = 0; };

export const gradient = (c, [x0, y0, x1, y1], stops) => {
  const made = c.createLinearGradient(x0, y0, x1, y1);
  for (const [at, color] of stops) made.addColorStop(at, color);
  return made;
};

/* duration(ms) 동안 onFrame(0..1)을 부름. 첫 프레임은 바로 그림. 돌려준 함수를 부르면 멈춤 */
export const animate = (duration, onFrame, onEnd) => {
  const start = performance.now();
  let request = 0;
  const step = now => {
    const progress = duration > 0 ? clamp((now - start) / duration, 0, 1) : 1;
    request = progress < 1 ? requestAnimationFrame(step) : 0;
    onFrame(progress);
    if (progress === 1) onEnd?.();
  };
  step(start);
  return () => cancelAnimationFrame(request);
};
