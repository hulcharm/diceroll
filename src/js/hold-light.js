/* 고정한 주사위를 감싸는 빛과 윤곽선 */
import {shapeOf} from './geometry.js';
import {scene} from './table.js';

const HALO_SIZE = 2.75, RIM_SIZE = 1.07; // 주사위에 견준 크기
const paintHalo = () => {
  const size = 128, paper = Object.assign(document.createElement('canvas'), {width: size, height: size}), c = paper.getContext('2d');
  const light = c.createRadialGradient(64, 64, 34, 64, 64, 64);
  for (const [at, alpha] of [[0, 0.6], [0.35, 0.3], [0.7, 0.08], [1, 0]]) light.addColorStop(at, `rgba(255,226,140,${alpha})`);
  c.fillStyle = light;
  c.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(paper);
};
let haloMap = null; // 캔버스는 오래 두면 비워질 수 있으므로, 처음 쓸 때 그려 바로 올림
export const lightUp = die => {
  haloMap ||= paintHalo();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({map: haloMap, transparent: true, depthWrite: false, opacity: 0}));
  halo.renderOrder = 5;
  const rim = new THREE.Mesh(die.mesh.geometry, new THREE.MeshBasicMaterial({color: '#ffe9a6', side: THREE.BackSide, transparent: true}));
  rim.scale.setScalar(RIM_SIZE);
  rim.renderOrder = 6;
  die.mesh.renderOrder = 7;
  die.mesh.add(rim);
  scene.add(halo);
  return {halo, rim};
};
export const putOut = (die, {halo, rim}) => {
  die.mesh.remove(rim);
  die.mesh.renderOrder = 0;
  scene.remove(halo);
  halo.material.dispose();
  rim.material.dispose();
};
/* brightness는 0..1 */
export const followDie = ({mesh, kind}, {halo, rim}, brightness) => {
  halo.material.opacity = rim.material.opacity = brightness;
  rim.visible = brightness > 0;
  halo.position.copy(mesh.position);
  halo.scale.setScalar(shapeOf(kind).radius * HALO_SIZE * mesh.scale.x);
};
