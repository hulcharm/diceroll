/* 주사위의 재질. 무늬는 주사위 속까지 이어진 입체 무늬이고, 비치는 재질은 눈길이 속을 지나 닿는 뒷면을 계산함 */
import {CLOTH_TILE, clothMapOf, tintOf} from './cloth.js';
import {shapeOf} from './geometry.js';
import {roomTurn, sunlight} from './tilt.js';

/* 이어지는 3차원 잡음. 화소마다 계산하지 않고 이 그림에서 읽음 */
const NOISE_SIZE = 32;
let noise = null;
const createNoise = () => {
  let seed = 20261229;
  const data = Uint8Array.from({length: NOISE_SIZE ** 3}, () => (seed = seed * 16807 % 2147483647) % 256);
  const texture = new THREE.DataTexture3D(data, NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
  return Object.assign(texture, {
    format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, unpackAlignment: 1, needsUpdate: true,
  });
};

/* 맑은 주사위를 지난 햇빛. 주사위를 공으로 어림해, p가 그림자 속인 정도와 햇빛이 모인 정도(0..1)를 구함 */
const GLASS_LIGHT = `
float shadeAt(vec3 p, vec3 center, float radius) {
  vec3 L = normalize(sun), toCenter = center - p;
  return smoothstep(1.2, .8, length(toCenter - L * dot(toCenter, L)) / radius);
}
float gatheredAt(vec3 p, vec3 center, float radius) {
  vec3 L = normalize(sun);
  vec2 away = -normalize(L.xy + 1e-4), q = p.xy - center.xy + L.xy / L.z * (center.z - p.z) - away * radius * .1;
  q = vec2(dot(q, away) * .72, dot(q, vec2(-away.y, away.x))) / radius;
  return exp(-dot(q, q) * 6.) * shadeAt(p, center, radius);
}`;

const VERTEX = `
#include <common>
#include <shadowmap_pars_vertex>
varying vec3 vPosition, vNormal, vToEye, vWorld;
varying vec2 vUv;
varying mat3 vTurn;
varying vec3 vCenter;
void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.);
  vec3 transformedNormal = normalMatrix * normal;
  vPosition = position;
  vNormal = normal;
  vUv = uv;
  vWorld = worldPosition.xyz;
  vTurn = mat3(modelMatrix);
  vCenter = modelMatrix[3].xyz;
  float grown = dot(vTurn[0], vTurn[0]);
  vToEye = (cameraPosition - worldPosition.xyz) * vTurn / grown;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
  #include <shadowmap_vertex>
}`;

const FRAGMENT = `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
precision highp sampler3D;
varying vec3 vPosition, vNormal, vToEye, vWorld;
varying vec2 vUv;
varying mat3 vTurn;
varying vec3 vCenter;
uniform sampler2D numbers, cloth;
uniform sampler3D noise;
uniform vec4 planes[20];
uniform int planeCount;
uniform vec3 clothTint, body, second, third, ink, edge, sun, floorColor;
uniform mat3 roomTurn; // 휴대폰이 기운 만큼 방을 돌림
uniform float inkMetal, metal, roughness, density, size, reach;

float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 hash3(vec3 p) { return vec3(hash(p), hash(p + 17.3), hash(p + 41.7)); }
float smoothNoise(vec3 p) { vec3 f = fract(p); return texture(noise, (floor(p) + f * f * (3. - 2. * f) + .5) / ${NOISE_SIZE}.).r; }
float cloud(vec3 p) { float sum = 0., share = .5; for (int i = 0; i < 5; i++) { sum += share * smoothNoise(p); p = p * 2.03 + 7.1; share *= .5; } return sum; }

/* 주사위에 비치는 방: 위는 밝은 천장, 아래는 바닥에 깔린 천, 햇빛 쪽에는 창 */
vec3 room(vec3 d, float blur) {
  vec3 L = normalize(sun), X = normalize(cross(vec3(0, 1, 0), L)), Y = cross(L, X);
  vec3 color = mix(floorColor * .75 + .27, vec3(.56, .55, .53), smoothstep(-.35, .75, d.z));
  color += .42 * smoothstep(.28, 0., abs(d.z - .12)) * (.55 + .45 * dot(normalize(d.xy + 1e-4), normalize(L.xy)));
  float toSun = dot(d, L), soft = .02 + blur * .7;
  vec2 q = abs(vec2(dot(d, X), dot(d, Y)) / max(toSun, .05));
  float window = toSun > 0. ? smoothstep(.42 + soft, .42 - soft, q.x) * smoothstep(.55 + soft, .55 - soft, q.y) * (1. - .75 * smoothstep(.03 + blur, 0., q.x) * (1. - blur)) : 0.;
  float strip = smoothstep(.12 + soft, .12 - soft, abs(dot(d, roomTurn * normalize(vec3(.75, -.45, .5))) - .86));
  return color + window * vec3(1.9, 1.85, 1.75) * (1. - .55 * blur) + strip * .35 * (1. - blur);
}
/* 속에 박힌 반짝이. 깊이가 다른 네 겹 */
vec3 glitter(vec3 p, vec3 ray, vec3 V) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < 4; i++) {
    vec3 q = (p + ray * (.03 + float(i) * .11)) * 13., cell = floor(q), r = hash3(cell + float(i) * 9.);
    if (r.x > .2) continue;
    float near = smoothstep(.17, 0., length(fract(q) - .25 - .5 * r.yzx));
    float flash = pow(abs(dot(normalize(hash3(cell + 3.3) - .5), normalize(V + normalize(sun)))), 6.);
    sum += near * (.35 + 2.4 * flash) * mix(vec3(1.), .6 + .6 * cos(6.28 * (r.z + vec3(0, .33, .67))), .45);
  }
  return sum;
}
${GLASS_LIGHT}
/* from에서 d쪽으로 보이는 바닥의 천. 주사위 그림자 속은 어둡고, 주사위를 지난 햇빛이 모인 곳은 붉게 밝음 */
vec3 floorAt(vec3 from, vec3 d) {
  float scale = length(vTurn[0]), radius = reach * scale, ground = vCenter.z - size * scale;
  vec3 p = from + d * min(max(from.z - ground, 0.) / max(-d.z, .1), 6. * radius);
  vec3 seen = texture2D(cloth, p.xy / ${CLOTH_TILE}.).rgb * clothTint, bright = mix(seen, vec3(.2 + dot(seen, vec3(.33))), .6);
  return seen * (1. - .72 * shadeAt(p, vCenter, radius)) + bright * body * 3.6 * gatheredAt(p, vCenter, radius);
}
/* 맑은 주사위 너머로 보이는 것. 눈길은 뒷면에서 꺾여 나가고, 너무 비스듬하면 되비쳐 다른 면으로 나감. path는 유리 속을 지난 거리 */
vec3 throughGlass(vec3 ray, vec3 back, inout float path) {
  float scale = length(vTurn[0]);
  mat3 turn = vTurn / scale;
  vec3 face = normalize(back) * turn, from = vPosition + ray * path * size, leaving = refract(ray, -face, 1.5);
  if (dot(leaving, leaving) < .01) {
    vec3 again = reflect(ray, face);
    float away = 1e3;
    for (int i = 0; i < 20; i++) {
      if (i >= planeCount) break;
      float toward = dot(again, planes[i].xyz), t = (planes[i].w - dot(from, planes[i].xyz)) / toward;
      if (toward > .001 && t > .001 && t < away) { away = t; face = planes[i].xyz; }
    }
    away = min(away, 2. * size);
    from += again * away;
    path += away / size;
    leaving = refract(again, -face, 1.5);
    if (dot(leaving, leaving) < .01) leaving = reflect(again, face); // 두 번 되비친 다음은 더 따라가지 않음
  }
  vec3 d = normalize(turn * leaving);
  return mix(floorAt(vCenter + vTurn * from, d), vec3(.3 + .3 * d.z), smoothstep(-.25, .15, d.z));
}
/* p: 주사위 안의 자리, n: 면의 방향, ray: 속으로 꺾여 들어간 눈길, depth: 뒷면까지의 거리, inside: 뒷면의 밝기, back: 뒷면의 방향 */
void surface(vec3 p, vec3 n, vec3 ray, vec3 V, float depth, float inside, vec3 back, inout vec3 color, inout float rough, inout float lit, inout vec3 glow) {
  SURFACE
}
void main() {
  float scale = length(vTurn[0]);
  mat3 turn = vTurn / scale;
  vec3 n = normalize(vNormal), toEye = normalize(vToEye), N = normalize(turn * n), V = normalize(turn * toEye), L = normalize(sun);
  vec3 painted = texture2D(numbers, vUv).rgb;
  float inked = painted.r * (1. - painted.g), edged = painted.g;
  vec3 dx = dFdx(vWorld) / scale, dy = dFdy(vWorld) / scale, r1 = cross(dy, N), r2 = cross(N, dx);
  float det = dot(dx, r1);
  det = abs(det) < 1e-9 ? 1e-9 : det;
  #ifdef EDGED
    float flatness = 0.;
    for (int i = 0; i < 20; i++) { if (i >= planeCount) break; flatness = max(flatness, dot(n, planes[i].xyz)); }
    edged = max(edged, smoothstep(.9985, .985, flatness));
  #endif
  vec3 ray = refract(-toEye, n, 1. / 1.5), back = N;
  float depth = 1., inside = 1.;
  #ifdef CLEAR
    /* 뒷면들을 거리에 따라 섞어, 뒷면의 모서리가 조각난 무늬로 비치지 않게 함 */
    float total = 0., nearest = 1e3;
    back = vec3(0.); depth = 0.;
    for (int i = 0; i < 20; i++) {
      if (i >= planeCount) break;
      float toward = dot(ray, planes[i].xyz);
      if (toward > .001) nearest = min(nearest, max(planes[i].w - dot(vPosition, planes[i].xyz), 0.) / toward / size);
    }
    for (int i = 0; i < 20; i++) {
      if (i >= planeCount) break;
      float toward = dot(ray, planes[i].xyz);
      if (toward <= .001) continue;
      float away = max(planes[i].w - dot(vPosition, planes[i].xyz), 0.) / toward / size, share = exp(CLEAR * (nearest - away)) * toward;
      back += planes[i].xyz * share;
      depth += away * share;
      total += share;
    }
    back = turn * back / max(total, 1e-20);
    depth /= max(total, 1e-20);
    inside = mix(1.15, mix(DARKEST, 1.15, smoothstep(-.8, .9, dot(back, -L))), smoothstep(.2, 1., depth)); // 얇은 곳은 어두워지지 않음
  #endif

  vec3 color = body, glow = vec3(0.);
  float rough = roughness, shine = metal, lit = 1.;
  surface(vPosition / size, n, ray, V, depth, inside, back, color, rough, lit, glow);

  #ifdef CARVED
    /* 끌로 판 숫자: 바닥은 거칠고, 햇빛 쪽 벽 밑에는 그늘이, 반대쪽 모서리에는 밝은 테가 생김 */
    #define GRAIN(a) (smoothNoise((a) * vec3(26., 26., 9.)) * .55 + smoothNoise((a) * vec3(70., 70., 22.)) * .45)
    vec2 uvX = dFdx(vUv), uvY = dFdy(vUv);
    if (texture2D(numbers, vUv, 4.).r > .002) { // 흐린 그림으로 숫자의 둘레인지 보고, 나머지 나무 표면에서는 계산하지 않음
      vec3 q = vPosition / size, toSun = L - N * dot(L, N);
      float grain = GRAIN(q), e = .012;
      vec3 slope = vec3(GRAIN(q + vec3(e, 0, 0)), GRAIN(q + vec3(0, e, 0)), GRAIN(q + vec3(0, 0, e))) / e - grain / e;
      slope -= n * dot(slope, n);
      vec2 step_ = (uvX * dot(toSun, r1) + uvY * dot(toSun, r2)) / det * .15 / max(dot(L, N), .35);
      float shade = 0., lip = 0.;
      for (int i = 1; i <= 8; i++) shade += 1. - textureGrad(numbers, vUv + step_ * float(i) / 8., uvX, uvY).r;
      for (int i = 1; i <= 3; i++) lip += textureGrad(numbers, vUv + step_ * float(i) * .13, uvX, uvY).r;
      color *= 1. + .55 * lip / 3. * (1. - inked);
      color = mix(color, color * mix(.78, .13, smoothstep(.05, .5, shade / 8.)) * (.74 + .52 * grain), inked);
      rough = mix(rough, 1., inked);
      N = normalize(mix(N, normalize(N - turn * slope * .045), inked));
    }
  #else
    color = mix(color, ink, inked);
    shine = mix(shine, inkMetal, inked);
    rough = mix(rough, .25, inked * inkMetal);
  #endif
  color = mix(color, edge, edged);
  shine = mix(shine, 1., edged);
  rough = mix(rough, .22, edged);
  lit = mix(lit, 1., max(inked, edged));
  glow *= 1. - max(inked, edged);

  /* 숫자와 선의 높이만큼 면을 기울임 */
  vec2 across = dFdx(vUv) * .5, along = dFdy(vUv) * .5;
  float slopeX = texture2D(numbers, vUv - across).b - texture2D(numbers, vUv + across).b, slopeY = texture2D(numbers, vUv - along).b - texture2D(numbers, vUv + along).b;
  N = normalize(N - (slopeX * r1 + slopeY * r2) * RELIEF / det);

  float shadow = getShadowMask(), facing = max(dot(N, L), 0.), toView = max(dot(N, V), 0.);
  vec3 reflectance = mix(vec3(.045), color, shine);
  vec3 mirror = reflectance + (max(vec3(1. - rough), reflectance) - reflectance) * pow(1. - toView, 5.);
  float sharpness = mix(420., 14., sqrt(rough));
  float spot = pow(max(dot(N, normalize(L + V)), 0.), sharpness) * (sharpness + 8.) / 80.;
  #ifdef GLOSS
    /* 둥근 모서리에 맺히는 등불들. 등불은 화면의 흰색보다 훨씬 밝아서, 조금만 비쳐도 하얗게 보임.
       가까이 있는 등불로 여겨, 모서리의 일부에만 맺히고 양 끝이 가늘어지게 함 */
    #define GLINT(lamp, outer, inner) smoothstep(outer, inner, dot(N, normalize(normalize(lamp - place * .55) + V)))
    vec3 place = (vWorld - vCenter) / (reach * scale);
    float flatness = 0.;
    for (int i = 0; i < 20; i++) { if (i >= planeCount) break; flatness = max(flatness, dot(n, planes[i].xyz)); }
    float lamps = GLINT(L, .972, .99) * mix(.3, 1., shadow) + .9 * GLINT(roomTurn * vec3(.62, -.42, .66), .98, .994) + .6 * GLINT(roomTurn * vec3(-.62, -.5, .6), .984, .995);
    lamps *= mix(1., .12, smoothstep(.99, .9995, flatness)); // 넓은 면이 통째로 하얘져 숫자를 가리지 않게 함
    glow += (1. - inked) * lamps * GLOSS * mix(vec3(1.), color + .6, shine);
  #endif
  vec3 result = color * (1. - shine) * mix(1., .5 + .62 * facing * mix(.35, 1., shadow), lit);
  result += min(room(reflect(-V, N), rough), vec3(mix(9., 1.18, shine))) * mirror + mirror * spot * facing * shadow + glow;
  result *= 1. - .35 * inked * smoothstep(0., .6, 1. - painted.b);
  gl_FragColor = vec4(result, 1.);
}`;

/* 주사위를 공으로 어림할 때의 반지름 */
const reachOf = kind => (shapeOf(kind).height + shapeOf(kind).radius) / 2;
/* 주사위에 비치는 바닥. 모든 주사위가 나눠 씀 */
const floor = {floorColor: {value: new THREE.Color()}, clothTint: {value: new THREE.Color()}, cloth: {value: null}};
export const setFloorBehind = cloth => {
  floor.floorColor.value.set(cloth.floor);
  floor.clothTint.value.copy(tintOf(cloth));
  floor.cloth.value = clothMapOf(cloth);
};

export const createDieMaterial = (kind, style, numbers) => {
  const {faces, height} = shapeOf(kind), color = value => ({value: new THREE.Color(value || '#000')});
  noise ||= createNoise();
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT.replace('SURFACE', () => style.surface || '').replace('RELIEF', (style.relief ?? 0.02).toFixed(3)),
    defines: {...style.isEdged && {EDGED: ''}, ...style.density && {CLEAR: style.sharpness.toFixed(1), DARKEST: style.darkest.toFixed(2)}, ...style.isCarved && {CARVED: ''}, ...style.gloss && {GLOSS: style.gloss.toFixed(2)}},
    extensions: {derivatives: true},
    lights: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      numbers: {value: numbers}, noise: {value: noise}, sun: {value: sunlight}, roomTurn: {value: roomTurn}, ...floor,
      planes: {value: Array.from({length: 20}, (_, i) => faces[i] ? new THREE.Vector4(...faces[i].normal.toArray(), faces[i].distance) : new THREE.Vector4())},
      planeCount: {value: faces.length}, size: {value: height}, reach: {value: reachOf(kind)},
      body: color(style.body), second: color(style.second), third: color(style.third), ink: color(style.ink), edge: color(style.edge),
      inkMetal: {value: style.inkMetal || 0}, metal: {value: style.metal || 0}, roughness: {value: style.roughness}, density: {value: style.density || 0},
    },
  });
};

/* 맑은 주사위의 그림자 속에 떨어지는 붉은빛. 주사위에 붙여 두면 늘 그 밑의 바닥에 그려지고, 주사위가 높이 뜨면 흐려짐 */
const glowSquare = new THREE.PlaneGeometry(1, 1);
const glowMaterial = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, visible: false,
  uniforms: {sun: {value: sunlight}, tint: {value: new THREE.Color()}, ...floor},
  vertexShader: `
uniform vec3 sun;
varying vec3 vWorld, vCenter;
varying float vRadius;
void main() {
  vCenter = modelMatrix[3].xyz;
  vRadius = length(modelMatrix[0].xyz);
  vWorld = vec3(vCenter.xy - sun.xy / sun.z * vCenter.z + position.xy * vRadius * 5., .008);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}`,
  fragmentShader: `
uniform vec3 sun, tint, clothTint;
uniform sampler2D cloth;
varying vec3 vWorld, vCenter;
varying float vRadius;
${GLASS_LIGHT}
void main() {
  vec3 seen = texture2D(cloth, vWorld.xy / ${CLOTH_TILE}.).rgb * clothTint;
  float low = smoothstep(4., 1.2, vCenter.z / vRadius);
  gl_FragColor = vec4(mix(seen, vec3(.2 + dot(seen, vec3(.33))), .6) * tint * 1.1 * gatheredAt(vWorld, vCenter, vRadius) * low, 1.);
}`,
});
export const createGlow = kind => {
  const mesh = new THREE.Mesh(glowSquare, glowMaterial);
  mesh.scale.setScalar(reachOf(kind)); // 셰이더는 크기만 읽음
  mesh.frustumCulled = false; // 자리를 셰이더가 정함
  mesh.renderOrder = 1; // 그림자 다음
  return mesh;
};
export const setGlow = ({body, isClear}) => {
  glowMaterial.visible = !!isClear;
  glowMaterial.uniforms.tint.value.set(body);
};
