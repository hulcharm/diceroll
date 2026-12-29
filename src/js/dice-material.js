/* 주사위의 재질. 무늬는 주사위 속까지 이어진 입체 무늬이고, 비치는 재질은 눈길이 속을 지나 닿는 뒷면을 계산함 */
import {CLOTH_TILE, clothMapOf, tintOf} from './cloth.js';
import {shapeOf} from './geometry.js';
import {SUN} from './shadow.js';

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
uniform float inkMetal, metal, roughness, density, size;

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
  float strip = smoothstep(.12 + soft, .12 - soft, abs(dot(d, normalize(vec3(.75, -.45, .5))) - .86));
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
/* from에서 d쪽으로 보이는 바닥의 천. 주사위가 드리운 그림자는 공으로 어림함 */
vec3 floorAt(vec3 from, vec3 d) {
  float radius = .5 * size * length(vTurn[0]);
  vec3 L = normalize(sun), p = from + d * min(max(from.z - vCenter.z + radius, 0.) / max(-d.z, .1), 6. * radius), toCenter = vCenter - p;
  float shade = smoothstep(1.25, .8, length(toCenter - L * dot(toCenter, L)) / radius);
  return texture2D(cloth, p.xy / ${CLOTH_TILE}.).rgb * clothTint * (1. - .4 * shade);
}
/* 맑은 주사위 너머로 보이는 것. 눈길은 뒷면에서 다시 꺾여 나가고, 너무 비스듬하면 뒷면에 되비침 */
vec3 throughGlass(vec3 ray, vec3 back, float depth) {
  float scale = length(vTurn[0]);
  vec3 r = normalize(vTurn * ray), face = normalize(back), from = vWorld + r * depth * size * scale, out_ = refract(r, -face, 1.5);
  if (dot(out_, out_) < .01) out_ = reflect(r, face);
  return mix(floorAt(from, out_), vec3(.5 + .25 * out_.z), smoothstep(-.3, .1, out_.z)); // 위로 나가면 방의 빛이 보임
}
/* p: 주사위 안의 자리, n: 면의 방향, ray: 속으로 꺾여 들어간 눈길, depth: 뒷면까지의 거리, inside: 뒷면의 밝기, caustic: 속에서 햇빛이 모인 정도, back: 뒷면의 방향 */
void surface(vec3 p, vec3 n, vec3 ray, vec3 V, float depth, float inside, float caustic, vec3 back, inout vec3 color, inout float rough, inout float lit, inout vec3 glow) {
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
  float depth = 1., inside = 1., caustic = 0.;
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
    /* 햇빛이 속을 지나 반대쪽에 모인 밝은 곳 */
    caustic = pow(max(dot(normalize(reflect(turn * ray, normalize(back))), normalize(vec3(.35, -.5, .75))), 0.), 6.);
  #endif

  vec3 color = body, glow = vec3(0.);
  float rough = roughness, shine = metal, lit = 1.;
  surface(vPosition / size, n, ray, V, depth, inside, caustic, back, color, rough, lit, glow);

  #ifdef CARVED
    /* 끌로 판 숫자: 바닥은 거칠고, 햇빛 쪽 벽 밑에는 그늘이, 반대쪽 모서리에는 밝은 테가 생김 */
    vec3 q = vPosition / size, toSun = L - N * dot(L, N);
    #define GRAIN(a) (smoothNoise((a) * vec3(26., 26., 9.)) * .55 + smoothNoise((a) * vec3(70., 70., 22.)) * .45)
    float grain = GRAIN(q), e = .012;
    vec3 slope = vec3(GRAIN(q + vec3(e, 0, 0)), GRAIN(q + vec3(0, e, 0)), GRAIN(q + vec3(0, 0, e))) / e - grain / e;
    slope -= n * dot(slope, n);
    vec2 step_ = (dFdx(vUv) * dot(toSun, r1) + dFdy(vUv) * dot(toSun, r2)) / det * .15 / max(dot(L, N), .35);
    float shade = 0., lip = 0.;
    for (int i = 1; i <= 8; i++) shade += 1. - texture2D(numbers, vUv + step_ * float(i) / 8.).r;
    for (int i = 1; i <= 3; i++) lip += texture2D(numbers, vUv + step_ * float(i) * .13).r;
    color *= 1. + .55 * lip / 3. * (1. - inked);
    color = mix(color, color * mix(.78, .13, smoothstep(.05, .5, shade / 8.)) * (.74 + .52 * grain), inked);
    rough = mix(rough, 1., inked);
    N = normalize(mix(N, normalize(N - turn * slope * .045), inked));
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
  vec3 result = color * (1. - shine) * mix(1., .5 + .62 * facing * mix(.35, 1., shadow), lit);
  result += min(room(reflect(-V, N), rough), vec3(mix(9., 1.18, shine))) * mirror + mirror * spot * facing * shadow + glow;
  result *= 1. - .35 * inked * smoothstep(0., .6, 1. - painted.b);
  gl_FragColor = vec4(result, 1.);
}`;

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
    defines: {...style.isEdged && {EDGED: ''}, ...style.density && {CLEAR: style.sharpness.toFixed(1), DARKEST: style.darkest.toFixed(2)}, ...style.isCarved && {CARVED: ''}},
    extensions: {derivatives: true},
    lights: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      numbers: {value: numbers}, noise: {value: noise}, sun: {value: SUN}, ...floor,
      planes: {value: Array.from({length: 20}, (_, i) => faces[i] ? new THREE.Vector4(...faces[i].normal.toArray(), faces[i].distance) : new THREE.Vector4())},
      planeCount: {value: faces.length}, size: {value: height},
      body: color(style.body), second: color(style.second), third: color(style.third), ink: color(style.ink), edge: color(style.edge),
      inkMetal: {value: style.inkMetal || 0}, metal: {value: style.metal || 0}, roughness: {value: style.roughness}, density: {value: style.density || 0},
    },
  });
};
