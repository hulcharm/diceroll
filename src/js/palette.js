/* 고를 수 있는 주사위와 천의 종류. id는 저장에 쓰이므로 바꾸지 않음 */

/* 숫자: font($는 크기. 없으면 Nunito), spacing(자간), margin(면 가장자리와의 사이), mark(6과 9의 표시),
   outline(윤곽만 그릴 때의 굵기), roman(로마 숫자로 적을 때의 가장 큰 높이). 길이는 글자 크기나 면의 안쪽 반지름에 대한 비율
   테두리: isEdged(둥근 모서리를 칠함), inset과 lineWidth(면 안쪽의 선)
   재질: body, second, third, ink, edge(색), inkMetal과 metal(금속), roughness, density(비치는 재질의 짙기), sharpness(뒷면의 모서리가 비치는 또렷함), darkest(그늘진 뒷면의 밝기), gloss(둥근 모서리에 맺히는 흰 빛의 세기), isClear(맑아서 그림자에 빛이 떨어짐), isCarved(음각), relief(숫자의 높이),
   haze(보관함 속에 비치는 색), surface(무늬를 만드는 GLSL. 쓸 수 있는 것은 dice-material.js의 surface 함수에) */
const numbers = {spacing: -0.045, margin: 0.07, mark: 'bar'};
export const DICE_STYLES = [
  {...numbers, id: 'ivory', name: '상아', body: '#f4e7d2', ink: '#5e1420', roughness: 0.45},
  {...numbers, id: 'ruby', name: '루비', body: '#d80f2c', ink: '#ffffff', roughness: 0.03, gloss: 1.3, density: 2, sharpness: 22, darkest: 0.6, isClear: true, surface: `
    float path = depth;
    vec3 seen = throughGlass(ray, back, path);
    color = exp(-density * (path + .1) * (1. - body)) * seen * 1.5;
    lit = 0.;`},
  {...numbers, id: 'galaxy', name: '은하', mark: 'star', font: '800 $px Orbitron', body: '#070a26', second: '#5a1f9e', third: '#12a0b8', haze: '#4b3a9e',
    ink: '#f1f3fa', inkMetal: 0.25, roughness: 0.1, surface: `
    vec3 q = p * 1.7, warp = vec3(cloud(q + 3.), cloud(q + 9.), cloud(q + 15.));
    float violet = cloud(q * 1.1 + 2.6 * warp), teal = cloud(q * 1.5 - 2.2 * warp + 20.), pink = cloud((p + ray * .35) * 1.6 + 2. * warp + 31.);
    color = mix(color, second * .9, smoothstep(.44, .72, violet));
    color = mix(color, third * .85, smoothstep(.53, .76, teal) * .75);
    color = mix(color, vec3(.95, .35, .65), smoothstep(.56, .74, pink) * .6);
    color += vec3(.25, .3, .5) * smoothstep(.6, .8, violet * teal * 2.6);
    lit = .55;
    glow = glitter(p, ray, V);`},
  {...numbers, id: 'gothic', name: '고딕', mark: 'lozenges', font: '800 $px "Grenze Gotisch"', spacing: 0.03, margin: 0.1, outline: 0.066,
    isEdged: true, inset: 0.14, lineWidth: 0.03, body: '#141318', ink: '#e3b552', inkMetal: 1, edge: '#dcab45', roughness: 0.12, relief: 0.012},
  {...numbers, id: 'brass', name: '황동', mark: 'dot', font: '400 $px "Abril Fatface"', spacing: -0.01, margin: 0.08, body: '#d9a648', ink: '#1b130a',
    metal: 1, gloss: 1.2, roughness: 0.24, surface: `
    color *= .93 + .1 * cloud(p * vec3(3., 30., 3.));
    rough = .13 + .12 * cloud(p * vec3(4., 40., 4.));`},
  {...numbers, id: 'marble', name: '대리석', mark: 'line', roman: 1.12, margin: 0.1, body: '#f3f1ec', second: '#7c828b', ink: '#b98a2e', inkMetal: 0.9,
    roughness: 0.14, surface: `
    vec3 warp = vec3(cloud(p * 1.6 + 1.), cloud(p * 1.6 + 8.), cloud(p * 1.6 + 19.));
    float vein = abs(cloud(p * 1.3 + 1.9 * warp) - .48), hair = abs(cloud(p * 2.9 + 1.6 * warp + 40.) - .48);
    color = mix(color * (.93 + .1 * warp.x), second, min(1., smoothstep(.055, 0., vein) * .75 + smoothstep(.022, 0., hair) * .35));`},
  {...numbers, id: 'walnut', name: '호두나무', mark: 'slot', font: '400 $px "Alfa Slab One"', spacing: -0.02, margin: 0.09, body: '#a5683e', second: '#5c3520',
    ink: '#2b170c', isCarved: true, roughness: 0.42, surface: `
    vec3 q = p * vec3(1., 1., .32) + vec3(.7, .35, 0.);
    float knot = cloud(p * vec3(1.6, 1.6, .5)), ring = pow(.5 + .5 * sin((length(q.xy) * 7.5 + knot * 3.4) * 3.1), 1.6);
    color = mix(color, second, ring * .72 + .2 * smoothNoise(p * vec3(70., 70., 5.))) * (.92 + .2 * knot);`},
  {...numbers, id: 'aurora', name: '오로라', body: '#dfeffc', ink: '#1b2f6b', roughness: 0.05, gloss: 1.3, density: 0.8, sharpness: 5, darkest: 0.85, surface: `
    float hue = dot(back, V) * 2.2 + dot(n, normalize(vToEye)) * 2.6 + depth * .7;
    color = exp(-density * depth * (1. - body)) * inside * .8;
    color *= mix(vec3(1.), .925 + .375 * cos(6.283 * (hue + vec3(0., .33, .67))), .62);
    lit = .2;`},
];
/* side와 rim은 상자 벽의 옆면과 윗면. pattern이 없으면 펠트 */
export const CLOTHS = [
  {id: 'burgundy', floor: '#7d2230', side: '#57141f', rim: '#5e1824'},
  {id: 'green', floor: '#1f6144', side: '#123f2c', rim: '#164a34'},
  {id: 'blue', floor: '#24487a', side: '#152a49', rim: '#1a3459'},
  {id: 'black', floor: '#2b2b30', side: '#17171a', rim: '#202024'},
  {id: 'leather', floor: '#74452b', side: '#3c2114', rim: '#472819', pattern: 'leather'},
  {id: 'linen', floor: '#b08758', side: '#6f4f30', rim: '#7e5b39', pattern: 'linen'},
];
export const choiceOf = (list, id) => list.find(choice => choice.id === id) || list[0];
