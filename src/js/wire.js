/* 노트를 묶은 철사. 탁자 위의 노트와 펼친 노트가 같은 부품을 씀 */
import {DESK_SURFACE, Shadow} from './shadow.js';
import {renderer} from './table.js';
import {createCanvas, gradient, pixelRatio} from './util.js';

const paintMetal = () => {
  const [image, c] = createCanvas(128, 128, 1);
  c.fillStyle = gradient(c, [34, 0, 92, 128], [
    [0, '#f7f8f9'], [0.16, '#c9cdd1'], [0.3, '#fff'], [0.42, '#8f959a'], [0.55, '#4b5156'], [0.68, '#777d82'], [0.82, '#b9bec2'], [1, '#565c61'],
  ]);
  c.fillRect(0, 0, 128, 128);
  return new THREE.MeshMatcapMaterial({matcap: new THREE.CanvasTexture(image)});
};
let metal = null;

/* 구멍에서 나와 종이 위쪽을 넘어 뒤로 돌아가는 고리. 구멍마다 두 가닥이 나란히 지나가고, 고리끼리는 뒤쪽의 등뼈로 이어짐.
   xs와 holeY는 구멍의 자리, depth는 맨 위 장에서 고리의 가운데까지의 깊이. 맨 위 장의 높이는 pageZ */
export const createWire = ({xs, holeY, pageZ, depth, radius, thickness, apart}) => {
  metal ||= paintMetal();
  const group = new THREE.Group(), centerY = holeY + Math.sqrt(radius ** 2 - depth ** 2), centerZ = pageZ - depth, place = new THREE.Matrix4();
  const loops = new THREE.InstancedMesh(new THREE.TorusGeometry(radius, thickness, 8, 40).rotateY(Math.PI / 2), metal, xs.length * 2);
  xs.forEach((x, i) => [-1, 1].forEach((side, k) => loops.setMatrixAt(2 * i + k, place.makeTranslation(x + side * apart, centerY, centerZ))));
  const angle = -0.62, y = centerY + radius * Math.cos(angle), z = centerZ + radius * Math.sin(angle), step = xs[1] - xs[0];
  const spine = new THREE.InstancedMesh(new THREE.CylinderGeometry(thickness, thickness, step - 2 * apart, 8).rotateZ(Math.PI / 2), metal, xs.length - 1);
  for (let i = 0; i < xs.length - 1; i++) spine.setMatrixAt(i, place.makeTranslation(xs[i] + step / 2, y, z));
  /* 종이 위로 나온 부분만. 맨 위 장에 그림자를 드리움 */
  const start = Math.acos(depth / radius);
  const over = new THREE.InstancedMesh(new THREE.TorusGeometry(radius, thickness, 6, 20, 2 * start).rotateY(-Math.PI / 2).rotateX(start), metal, xs.length * 2);
  over.instanceMatrix = loops.instanceMatrix;
  over.visible = false;
  group.add(loops, spine, over);
  return {group, loops, spine, over};
};

/* ---------- 정면에서 본 철사 ----------
   펼친 노트에 찍을 그림. 종이의 위쪽 끝이 그림의 가운데 높이에 옴.
   넘어가는 장이 고리 사이를 지나므로, 맨 위 장보다 앞에 있는 부분(front)과 뒤에 있는 부분(back)을 나눔. front에는 종이에 진 그림자도 있음 */
export const COIL_REACH = 30; // 종이의 위쪽 끝에서 그림의 위아래 끝까지(px)
const pixelsOf = (scene, camera, width, height) => {
  const target = new THREE.WebGLRenderTarget(width, height, {stencilBuffer: true}), color = renderer.getClearColor(new THREE.Color()).clone(), alpha = renderer.getClearAlpha();
  const pixels = new Uint8Array(width * height * 4), image = new ImageData(width, height), {data} = image;
  renderer.setClearColor('#000', 0);
  renderer.setRenderTarget(target);
  renderer.state.buffers.stencil.setMask(255);
  renderer.render(scene, camera);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  renderer.setRenderTarget(null);
  renderer.setClearColor(color, alpha);
  target.dispose();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { // 위아래를 뒤집고, 곱해진 투명도를 나눔
    const from = ((height - 1 - y) * width + x) * 4, to = (y * width + x) * 4, a = pixels[from + 3];
    if (!a) continue;
    for (let i = 0; i < 3; i++) data[to + i] = Math.min(255, pixels[from + i] * 255 / a);
    data[to + 3] = a;
  }
  const [canvas, c] = createCanvas(width, height, 1);
  c.putImageData(image, 0, 0);
  return canvas;
};
export const paintCoil = ({width, eye, ...shape}) => {
  const finer = 2 * pixelRatio(), wide = Math.round(width * finer), high = Math.round(2 * COIL_REACH * finer);
  const camera = new THREE.PerspectiveCamera(2 * Math.atan(COIL_REACH / eye) * 180 / Math.PI, width / (2 * COIL_REACH), eye / 2, eye * 2);
  camera.position.set(width / 2, 0, eye);
  const wire = createWire({pageZ: 0, ...shape}), scene = new THREE.Scene(), shades = new THREE.Scene();
  const page = new THREE.Mesh(new THREE.PlaneGeometry(2 * width, 200), new THREE.MeshBasicMaterial({colorWrite: false}));
  page.renderOrder = -1; // 종이보다 뒤에 있는 철사를 가림
  scene.add(page, wire.group);
  wire.group.updateMatrixWorld(true);
  const shadow = new Shadow(DESK_SURFACE, [wire.over]);
  shadow.material.color.set('#2a1c0c');
  shadow.material.opacity = 0.36;
  shadow.lay(new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
  shades.add(shadow);
  const paint = () => {
    const [canvas, c] = createCanvas(width, 2 * COIL_REACH);
    c.imageSmoothingQuality = 'high';
    return [canvas, c, image => c.drawImage(image, 0, 0, width, 2 * COIL_REACH)];
  };
  const [back,, placeBack] = paint(), [front, c, place] = paint();
  page.position.set(width / 2, -100, 0); // 종이의 위쪽 끝 너머로는 뒷부분이 보임
  placeBack(pixelsOf(scene, camera, wide, high));
  c.save();
  c.beginPath();
  c.rect(0, COIL_REACH, width, COIL_REACH);
  c.clip();
  place(pixelsOf(shades, camera, wide, high));
  c.restore();
  page.position.y = 0;
  place(pixelsOf(scene, camera, wide, high));
  for (const mesh of [wire.loops, wire.spine, wire.over, page]) mesh.geometry.dispose();
  return {back, front};
};
