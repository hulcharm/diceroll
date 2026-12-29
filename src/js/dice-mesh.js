/* 주사위 하나의 모양과 겉모습. 같은 종류의 주사위는 모양과 재질을 나눠 씀 */
import {createDieMaterial, createGlow, setGlow} from './dice-material.js';
import {paintNumbers} from './dice-numbers.js';
import {shapeOf, solidOf} from './geometry.js';
import {freeCanvas} from './util.js';

const CELLS = {D4: 448, D6: 352, D8: 320, D10: 320, D12: 320, D20: 288}; // 면 하나를 그리는 칸의 크기(px)

/* 겹치는 꼭짓점을 합쳐 가볍게 함 */
const mergeVertices = (positions, normals, uvs) => {
  const seen = new Map(), index = [], merged = {position: [], normal: [], uv: []};
  for (let i = 0; i < positions.length / 3; i++) {
    const position = positions.slice(i * 3, i * 3 + 3), normal = normals.slice(i * 3, i * 3 + 3), uv = uvs.slice(i * 2, i * 2 + 2);
    const key = [...position, ...normal, ...uv].map(x => Math.round(x * 1e4)).join();
    if (!seen.has(key)) {
      seen.set(key, seen.size);
      merged.position.push(...position);
      merged.normal.push(...normal);
      merged.uv.push(...uv);
    }
    index.push(seen.get(key));
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries(merged)) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, name === 'uv' ? 2 : 3));
  }
  geometry.setIndex(index);
  return geometry;
};

/* 모든 면의 숫자를 그림 한 장에 모아, 주사위 하나를 한 번에 그리게 함 */
const createShape = kind => {
  const {faces} = shapeOf(kind), {geometry} = solidOf(kind), {position, normal, uv} = geometry.attributes;
  const groups = geometry.groups.filter(group => group.materialIndex < faces.length);
  let reach = 0.5;
  for (const {start, count} of groups) {
    for (let i = start * 2; i < (start + count) * 2; i++) reach = Math.max(reach, Math.abs(uv.array[i] - 0.5));
  }
  const columns = Math.ceil(Math.sqrt(faces.length)), rows = Math.ceil(faces.length / columns), fit = 0.5 / reach;
  const atlasUv = new Float32Array(position.count * 2).fill(0.004); // 숫자가 없는 곳은 바탕을 가리킴
  for (const {start, count, materialIndex} of groups) {
    const centerX = materialIndex % columns + 0.5, centerY = Math.floor(materialIndex / columns) + 0.5;
    for (let i = start; i < start + count; i++) {
      atlasUv[i * 2] = (centerX + (uv.array[i * 2] - 0.5) * fit) / columns;
      atlasUv[i * 2 + 1] = 1 - (centerY - (uv.array[i * 2 + 1] - 0.5) * fit) / rows;
    }
  }
  return {geometry: mergeVertices(position.array, normal.array, atlasUv), layout: {columns, rows, cell: CELLS[kind], fit}};
};

const shapes = {}, materials = {}; // 종류마다 하나
let chosenStyle = null;
const dieShapeOf = kind => shapes[kind] ||= createShape(kind);
const dress = (kind, style) => {
  const map = new THREE.CanvasTexture(paintNumbers(kind, style, dieShapeOf(kind).layout));
  map.anisotropy = 8;
  return createDieMaterial(kind, style, map);
};
export const createDieMesh = kind => new THREE.Mesh(dieShapeOf(kind).geometry, materials[kind] ||= dress(kind, chosenStyle));
/* 굴리는 주사위. 맑은 종류일 때는 그림자에 빛도 떨어뜨림 */
export const createRollingDie = kind => createDieMesh(kind).add(createGlow(kind));
/* 종류가 정해진 견본 주사위 */
export const createSampleDie = (kind, style) => new THREE.Mesh(dieShapeOf(kind).geometry, dress(kind, style));
/* 이미 만든 주사위의 재질을 그 자리에서 바꿔, 나눠 쓰는 주사위가 모두 바뀌게 함 */
export const setDiceStyle = style => {
  chosenStyle = style;
  setGlow(style);
  for (const [kind, material] of Object.entries(materials)) {
    const old = material.uniforms.numbers.value, {fragmentShader, defines, uniforms} = dress(kind, style);
    Object.assign(material, {fragmentShader, defines, needsUpdate: true});
    for (const [name, {value}] of Object.entries(uniforms)) if (!(name in THREE.UniformsLib.lights)) material.uniforms[name].value = value;
    old.dispose();
    freeCanvas(old.image);
  }
};
