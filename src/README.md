# 원본 코드

웹사이트가 쓰는 파일은 저장소 맨 위의 `index.html`이고, 이 폴더의 원본에서 만들어집니다. `index.html`을 직접 고치지 마십시오.

- `app.html`: 화면, 모양, 동작
- `physics.js`: 주사위 물리 계산
- `rules.js`: 규칙 해석기
- `build.mjs`: 위의 셋을 합치고 줄여 `index.html`을 만드는 도구

## 만들기

Node.js가 필요합니다.

```
cd src
npm install
npm run build
```
