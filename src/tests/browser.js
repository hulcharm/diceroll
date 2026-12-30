/* 화면 시험의 틀. 앱을 크로뮴에서 열고, 시간을 마음대로 흘리며, 난수를 고정함.
   그래픽 장치가 없으면 3D를 그리는 데 대부분의 시간이 들므로, 화면을 찍을 때만 그림 */
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';

const here = name => fileURLToPath(new URL(name, import.meta.url));
const PAGE = 'https://dice.test/';
const PHONE = {width: 402, height: 714};
const LIBRARIES = {'three.min.js': 'three/build/three.min.js', 'rapier.es.js': '@dimforge/rapier3d-compat/rapier.es.js'};

/* 앱의 안쪽을 window.T로 꺼내 놓은 페이지 */
const buildPage = async source => {
  const options = {bundle: true, write: false, format: 'esm', charset: 'utf8', external: ['https://*']};
  const at = name => existsSync(`${source}/js/${name}`) ? `./${name}` : './game.js';
  const contents = `import './main.js';
    import * as stage from '${at('stage.js')}';
    import {roll} from '${at('roll.js')}';
    import {camera, drawScene, renderer} from './table.js';
    import {state} from './state.js';
    window.T = {get sim() { return stage.sim; }, wake: stage.wake, roll, camera, drawScene, renderer, state};`;
  const [script, style] = await Promise.all([
    build({...options, stdin: {contents, resolveDir: `${source}/js`}}),
    build({...options, entryPoints: [`${source}/style.css`]}),
  ]);
  return readFileSync(`${source}/index.html`, 'utf8')
    .replace('<!-- style.css -->', () => `<style>${style.outputFiles[0].text}</style>`)
    .replace('<!-- main.js -->', () => `<script type="module">${script.outputFiles[0].text}</script>`);
};

/* 만든 캔버스를 모두 기억해 둠. loseCanvases()가 씀 */
const rememberCanvases = () => {
  const create = document.createElement.bind(document);
  window.canvases = [];
  document.createElement = (tag, ...rest) => {
    const made = create(tag, ...rest);
    if (tag === 'canvas') canvases.push(made);
    return made;
  };
};
const fixRandom = seed => {
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  Math.random = next;
  crypto.getRandomValues = numbers => {
    for (let i = 0; i < numbers.length; i++) numbers[i] = next() * 4294967296;
    return numbers;
  };
};

export const startBrowser = async ({source = here('..')} = {}) => {
  const [html, browser] = await Promise.all([
    buildPage(source),
    chromium.launch({
      executablePath: process.env.CHROMIUM || undefined, channel: process.env.CHROMIUM ? undefined : 'chrome',
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }),
  ]);
  /* saved는 저장된 설정. {n: {종류: 개수}, rules, rule, log, ...} */
  const open = async ({size = PHONE, saved = {}, seed = 7, scale = 1} = {}) => {
    const context = await browser.newContext({viewport: size, deviceScaleFactor: scale, hasTouch: true}), page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = route.request().url(), library = Object.keys(LIBRARIES).find(name => url.endsWith(name));
      if (url === PAGE) return route.fulfill({body: html, contentType: 'text/html; charset=utf-8'});
      if (library) return route.fulfill({path: here(`../node_modules/${LIBRARIES[library]}`), contentType: 'text/javascript', headers: {'Access-Control-Allow-Origin': '*'}});
      return route.fulfill({body: '', contentType: 'text/css'}); // 폰트
    });
    await page.addInitScript(fixRandom, seed);
    await page.addInitScript(rememberCanvases);
    await page.addInitScript(json => { if (!localStorage['dice-app-v1']) localStorage['dice-app-v1'] = json; }, JSON.stringify({snd: false, shake: false, ...saved}));
    await page.clock.install({time: 0});
    await page.goto(PAGE);
    await page.waitForFunction(() => window.T?.sim && !document.getElementById('loading'), null, {timeout: 60000, polling: 50});
    await page.clock.pauseAt(1e6);
    await page.evaluate(() => {
      T.render = T.renderer.render;
      T.renderer.render = () => {};
    });
    return new App(page, errors);
  };
  return {open, close: () => browser.close()};
};

class App {
  constructor(page, errors) {
    this.page = page;
    this.errors = errors;
  }

  /* 시간을 ms만큼 흘림 */
  async pass(ms) { await this.page.clock.runFor(ms); }
  async tap(selector) {
    await this.page.evaluate(id => document.querySelector(id).click(), selector);
    await this.pass(1500);
  }
  async tapAt(x, y) {
    await this.page.mouse.click(x, y);
    await this.pass(1500);
  }
  async key(name) {
    await this.page.keyboard.press(name);
    await this.pass(1500);
  }
  async tapDie(index) { await this.tapAt(...await this.spotOf(index)); }
  async spotOf(index) {
    return this.page.evaluate(i => {
      const spot = T.sim.dice[i].mesh.position.clone().project(T.camera);
      return [(spot.x + 1) / 2 * innerWidth, (1 - spot.y) / 2 * innerHeight];
    }, index);
  }
  /* 버튼이나 결과 종이에 가리지 않은 곳인지 */
  async canTouch(x, y) {
    return this.page.evaluate(([x, y]) => {
      const {bottom} = document.querySelector('#result').getBoundingClientRect();
      return y > bottom + 6 && document.elementFromPoint(x, y)?.id === 'tray';
    }, [x, y]);
  }
  async roll(strength = 1) {
    await this.page.evaluate(strength => T.roll({x: 0.6, y: 0.8}, strength), strength);
    for (let i = 0; i < 20; i++) {
      await this.pass(500);
      if (!await this.page.evaluate(() => T.sim.moving)) break;
    }
    await this.pass(600);
  }
  /* 화면을 읽음. 보이지 않는 것은 null */
  async read() {
    return this.page.evaluate(() => {
      for (const animation of document.getAnimations()) if (animation.effect.getComputedTiming().endTime < Infinity) animation.finish(); // CSS의 움직임은 진짜 시간으로 흐르므로 끝냄
      const isShown = node => node && getComputedStyle(node).visibility === 'visible' && !node.hidden;
      const textOf = selector => { const node = document.querySelector(selector); return isShown(node) ? node.textContent.trim() : null; };
      const lamps = document.querySelector('.hold-row:not([hidden]) .lamps');
      return {
        alert: textOf('#alert'), result: document.querySelector('#result').classList.contains('down') ? document.querySelector('#result-dice').textContent.replace(/\s+/g, ' ').trim() : null,
        hold: textOf('.hold-title'), button: textOf('#hold-button'),
        chances: lamps && isShown(lamps) ? lamps.textContent || lamps.querySelectorAll('.lit').length : null,
        dice: T.sim.dice.map(die => `${die.kind}:${die.value}${die.hold ? '*' : ''}`), saved: JSON.parse(localStorage['dice-app-v1'] || '{}'),
      };
    });
  }
  async shoot(path) {
    await this.page.evaluate(() => {
      T.renderer.render = T.render;
      T.renderer.shadowMap.needsUpdate = true;
      T.drawScene();
      T.renderer.render = () => {};
    });
    return this.page.screenshot({path, animations: 'disabled'});
  }
  /* 화면에 붙어 있지 않은 캔버스를 비움. 아이폰은 메모리를 아끼려고 이렇게 함 */
  async loseCanvases() {
    await this.page.evaluate(() => {
      for (const canvas of canvases) if (!canvas.isConnected) canvas.width = canvas.width;
    });
  }
  async close() { await this.page.context().close(); }
}
