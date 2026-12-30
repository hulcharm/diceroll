/* 화면 없이 node에서 앱의 코드를 불러올 수 있게, 브라우저에만 있는 것을 채워 둠. 다른 것보다 먼저 불러와야 함 */
import * as THREE from 'three';

const stored = new Map();
Object.assign(globalThis, {
  THREE,
  document: {getElementById: () => null},
  location: {pathname: '/diceroll/'},
  localStorage: {getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value)},
});
