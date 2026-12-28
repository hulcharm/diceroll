/* 주사위의 모양. 길이 1은 D6 한 변(실물 25 mm). THREE는 index.html에서 불러온 전역 */

export const FILLET = 1.8 / 16; // 모서리 둥글기: 16 mm 주사위의 1.8 mm와 같은 비율
// 필렛을 넣기 전의 꼭짓점까지 거리. D4는 깎인 뒤의 높이가 18.3 mm가 되도록 20% 키움
const RADIUS = {D4: 1.0287, D6: Math.sqrt(3) / 2, D8: 0.866, D10: 0.8, D12: 0.747, D20: 0.86};
const FILLET_STEPS = 6;

export const vec = (x, y, z) => new THREE.Vector3(x, y, z);

export const random = () => {
  const bits = new Uint32Array(1);
  crypto.getRandomValues(bits);
  return bits[0] / 4294967296;
};
const gaussian = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
/* 모든 방향이 똑같이 나오는 회전 */
export const randomRotation = () => new THREE.Quaternion(gaussian(), gaussian(), gaussian(), gaussian()).normalize();

const memoize = make => {
  const made = {};
  return kind => made[kind] ||= make(kind);
};

/* 숫자를 읽는 방향. D4는 바닥에 닿은 면으로 값을 정하므로 아래쪽 */
export const readingDirection = kind => kind === 'D4' ? -1 : 1;

const cornersOf = kind => {
  const golden = (1 + Math.sqrt(5)) / 2, inverse = 1 / golden, signs = [1, -1], corners = [];
  if (kind === 'D4') corners.push(vec(1, 1, 1), vec(1, -1, -1), vec(-1, 1, -1), vec(-1, -1, 1));
  if (kind === 'D6' || kind === 'D12') {
    for (const a of signs) for (const b of signs) for (const c of signs) corners.push(vec(a, b, c));
  }
  if (kind === 'D8') for (const a of signs) corners.push(vec(a, 0, 0), vec(0, a, 0), vec(0, 0, a));
  if (kind === 'D10') {
    corners.push(vec(0, 0, 1), vec(0, 0, -1));
    for (let k = 0; k < 10; k++) {
      corners.push(vec(Math.cos(k * Math.PI / 5), Math.sin(k * Math.PI / 5), k % 2 ? -0.10557281 : 0.10557281));
    }
  }
  if (kind === 'D12') {
    for (const a of signs) for (const b of signs) {
      corners.push(vec(0, a * inverse, b * golden), vec(a * inverse, b * golden, 0), vec(b * golden, 0, a * inverse));
    }
  }
  if (kind === 'D20') {
    for (const a of signs) for (const b of signs) {
      corners.push(vec(0, a, b * golden), vec(a, b * golden, 0), vec(b * golden, 0, a));
    }
  }
  const longest = Math.max(...corners.map(corner => corner.length()));
  return corners.map(corner => corner.multiplyScalar(RADIUS[kind] / longest));
};

/* 면 하나. up은 숫자의 위쪽, outline은 면 가운데를 원점으로 한 꼭짓점들(반시계) */
const makeFace = (kind, corners, ids, normal, distance) => {
  const center = ids.reduce((sum, id) => sum.add(corners[id]), vec(0, 0, 0)).multiplyScalar(1 / ids.length);
  const first = corners[ids[0]];
  let up = first.clone().sub(center);
  if (kind === 'D6') { // 꼭짓점이 아니라 변의 가운데가 위
    const nearest = ids.slice(1).sort((a, b) => corners[a].distanceTo(first) - corners[b].distanceTo(first))[0];
    up = first.clone().add(corners[nearest]).multiplyScalar(0.5).sub(center);
  }
  if (kind === 'D10') up = corners[ids.find(id => id < 2)].clone().sub(center); // 뾰족한 끝이 위
  up.normalize();
  const right = up.clone().cross(normal);
  const flatten = id => {
    const offset = corners[id].clone().sub(center);
    return [offset.dot(right), offset.dot(up)];
  };
  const angle = id => { const [x, y] = flatten(id); return Math.atan2(y, x); };
  ids.sort((a, b) => angle(a) - angle(b));
  const outline = ids.map(flatten);
  const edgeDistances = outline.map(([x0, y0], i) => {
    const [x1, y1] = outline[(i + 1) % outline.length];
    return Math.abs(x0 * y1 - y0 * x1) / Math.hypot(x1 - x0, y1 - y0);
  });
  return {
    normal, distance, up, ids, outline, value: 0,
    outerRadius: Math.max(...outline.map(([x, y]) => Math.hypot(x, y))),
    innerRadius: Math.min(...edgeDistances),
  };
};

const findFaces = (kind, corners) => {
  const faces = [], seen = new Set(), count = corners.length;
  for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) for (let c = b + 1; c < count; c++) {
    const normal = corners[b].clone().sub(corners[a]).cross(corners[c].clone().sub(corners[a]));
    if (normal.length() < 1e-6) continue;
    normal.normalize();
    let distance = normal.dot(corners[a]);
    if (distance < 0) { normal.negate(); distance = -distance; }
    if (corners.some(corner => normal.dot(corner) > distance + 1e-3)) continue; // 다른 꼭짓점이 바깥에 있으면 면이 아님
    const ids = corners.map((_, i) => i).filter(i => Math.abs(normal.dot(corners[i]) - distance) < 1e-3);
    if (seen.has(ids.join())) continue;
    seen.add(ids.join());
    faces.push(makeFace(kind, corners, ids, normal, distance));
  }
  return faces;
};

const numberFaces = (kind, faces) => {
  if (kind === 'D4') { // 바닥에 닿은 면의 맞은편 꼭짓점이 값
    for (const face of faces) face.value = [1, 2, 3, 4].find(value => !face.ids.includes(value - 1));
    return;
  }
  let pair = 0;
  for (const face of faces) { // 마주 보는 면의 합이 같도록
    if (face.value) continue;
    const opposite = faces.find(other => other.normal.dot(face.normal) < -0.999);
    pair++;
    face.value = pair % 2 ? pair : faces.length + 1 - pair;
    opposite.value = faces.length + 1 - face.value;
  }
};

export const shapeOf = memoize(kind => {
  const corners = cornersOf(kind), faces = findFaces(kind, corners);
  numberFaces(kind, faces);
  const height = faces[0].distance, coreScale = (height - FILLET) / height;
  const nearestFace = Math.max(...faces.slice(1).map(face => face.normal.dot(faces[0].normal)));
  return {
    corners, faces, coreScale, height,
    core: corners.map(corner => corner.clone().multiplyScalar(coreScale)), // 필렛만큼 안으로 줄인 다면체
    radius: RADIUS[kind] * coreScale + FILLET,
    // 이보다 기울어 멈추면 기댄 것으로 봄. 이웃 면과의 각도의 절반이 값이 바뀌는 경계
    leanLimit: Math.cos(Math.acos(nearestFace) / 2 * 0.45),
  };
});

/* 필렛 다면체: 안으로 줄인 다면체에 필렛 반지름의 공을 굴린 모양. 면 사이의 거리는 그대로임 */
export const solidOf = memoize(kind => {
  const {coreScale, core, faces} = shapeOf(kind), wrapsNumbers = kind === 'D4'; // D4의 숫자는 모서리의 둥근 곳까지 이어짐
  const positions = [], normals = [], uvs = [], geometry = new THREE.BufferGeometry();
  const vertexCount = () => positions.length / 3;
  const addVertex = (center, normal, uv = [0, 0]) => {
    positions.push(center.x + normal.x * FILLET, center.y + normal.y * FILLET, center.z + normal.z * FILLET);
    normals.push(normal.x, normal.y, normal.z);
    uvs.push(...uv);
  };
  const faceUv = (face, x, y) => [0.5 + x / (2 * face.outerRadius), 0.5 + y / (2 * face.outerRadius)];

  faces.forEach((face, index) => {
    const start = vertexCount();
    for (let i = 1; i < face.ids.length - 1; i++) {
      for (const j of [0, i, i + 1]) addVertex(core[face.ids[j]], face.normal, faceUv(face, ...face.outline[j]));
    }
    geometry.addGroup(start, vertexCount() - start, index);
  });

  const roundStart = vertexCount(), wrapped = faces.map(() => []);
  const addTriangle = (...vertices) => { // [중심, 법선] 셋. 바깥을 향하도록 순서를 맞춤
    const outward = vertices.reduce((sum, [, normal]) => sum.add(normal), vec(0, 0, 0));
    const [a, b, c] = vertices.map(([center, normal]) => center.clone().addScaledVector(normal, FILLET));
    const facesOut = b.sub(a).cross(c.sub(a)).dot(outward) > 0;
    const ordered = facesOut ? vertices : [vertices[0], vertices[2], vertices[1]];
    if (!wrapsNumbers) return ordered.forEach(vertex => addVertex(...vertex));
    let nearest = 0;
    faces.forEach((face, i) => { if (face.normal.dot(outward) > faces[nearest].normal.dot(outward) + 1e-6) nearest = i; });
    wrapped[nearest].push(...ordered);
  };

  for (let i = 0; i < faces.length; i++) for (let j = i + 1; j < faces.length; j++) { // 모서리
    const shared = faces[i].ids.filter(id => faces[j].ids.includes(id));
    if (shared.length !== 2) continue;
    const [a, b] = shared.map(id => core[id]);
    const normalAt = t => faces[i].normal.clone().lerp(faces[j].normal, t).normalize();
    for (let step = 0; step < FILLET_STEPS; step++) {
      const from = normalAt(step / FILLET_STEPS), to = normalAt((step + 1) / FILLET_STEPS);
      addTriangle([a, from], [b, from], [a, to]);
      addTriangle([b, from], [b, to], [a, to]);
    }
  }
  core.forEach((corner, id) => { // 꼭짓점
    const around = faces.filter(face => face.ids.includes(id)).map(face => face.normal);
    const axis = around.reduce((sum, normal) => sum.add(normal), vec(0, 0, 0)).normalize();
    const x = around[0].clone().sub(axis.clone().multiplyScalar(around[0].dot(axis))).normalize(), y = axis.clone().cross(x);
    const angle = normal => Math.atan2(normal.dot(y), normal.dot(x));
    around.sort((a, b) => angle(a) - angle(b));
    around.forEach((a, i) => {
      const b = around[(i + 1) % around.length];
      const at = (s, t) => [corner, axis.clone().multiplyScalar(1 - (s + t) / FILLET_STEPS)
        .addScaledVector(a, s / FILLET_STEPS).addScaledVector(b, t / FILLET_STEPS).normalize()];
      for (let s = 0; s < FILLET_STEPS; s++) for (let t = 0; s + t < FILLET_STEPS; t++) {
        addTriangle(at(s, t), at(s + 1, t), at(s, t + 1));
        if (s + t < FILLET_STEPS - 1) addTriangle(at(s + 1, t), at(s + 1, t + 1), at(s, t + 1));
      }
    });
  });

  if (wrapsNumbers) {
    wrapped.forEach((vertices, index) => {
      const face = faces[index], right = face.up.clone().cross(face.normal), start = vertexCount();
      for (const [center, normal] of vertices) {
        const point = center.clone().addScaledVector(normal, FILLET);
        addVertex(center, normal, faceUv(face, point.dot(right) / coreScale, point.dot(face.up) / coreScale));
      }
      geometry.addGroup(start, vertices.length, index);
    });
  } else geometry.addGroup(roundStart, vertexCount() - roundStart, faces.length);

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return {geometry, ...massOf(positions)};
});

/* 삼각형으로 둘러싸인 입체의 부피와 관성. 둥글린 모양 그대로 계산함 */
const massOf = positions => {
  let mass = 0;
  const squares = [0, 0, 0];
  for (let i = 0; i < positions.length; i += 9) {
    const a = positions.slice(i, i + 3), b = positions.slice(i + 3, i + 6), c = positions.slice(i + 6, i + 9);
    const volume = (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    mass += volume;
    for (let k = 0; k < 3; k++) {
      squares[k] += volume / 10 * (a[k] * a[k] + b[k] * b[k] + c[k] * c[k] + a[k] * b[k] + b[k] * c[k] + c[k] * a[k]);
    }
  }
  const [x, y, z] = squares;
  return {mass, inertia: {x: y + z, y: x + z, z: x + y}};
};

/* 겉모양이 원래와 똑같이 겹치는 회전들(D6는 24가지). 더해도 자세와 움직임은 그대로이고 숫자의 자리만 바뀜 */
export const symmetriesOf = memoize(kind => {
  const {corners} = shapeOf(kind), same = (a, b) => Math.abs(a - b) <= 1e-4;
  const frame = (a, b) => {
    const x = a.clone().normalize(), z = a.clone().cross(b).normalize();
    return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z);
  };
  const a = corners[0], b = corners.find(corner => corner.clone().cross(a).length() > 0.1);
  const undo = frame(a, b).transpose(), found = [];
  for (const c of corners) for (const d of corners) {
    if (!same(c.length(), a.length()) || !same(d.length(), b.length()) || !same(c.dot(d), a.dot(b))) continue;
    const turn = frame(c, d).multiply(undo);
    const overlaps = corners.every(corner => {
      const moved = corner.clone().applyMatrix4(turn);
      return corners.some(other => other.distanceTo(moved) < 1e-3);
    });
    if (overlaps) found.push(new THREE.Quaternion().setFromRotationMatrix(turn));
  }
  return found;
});

/* face가 위로 오고, 숫자의 위쪽이 화면에서 angle만큼 돌아간 자세 */
export const rotationShowing = (kind, face, angle = 0) => {
  const normal = vec(0, 0, readingDirection(kind)), up = vec(Math.sin(angle), Math.cos(angle), 0);
  const target = new THREE.Matrix4().makeBasis(up.clone().cross(normal), up, normal);
  const current = new THREE.Matrix4().makeBasis(face.up.clone().cross(face.normal), face.up, face.normal);
  return new THREE.Quaternion().setFromRotationMatrix(target.multiply(current.transpose()));
};
