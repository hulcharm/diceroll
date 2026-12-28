// 원본(app.html, physics.js, rules.js)을 합치고 줄여 저장소 맨 위의 index.html을 만듭니다.
import {readFileSync, writeFileSync} from 'node:fs';
import {minify} from 'terser';
import {transform} from 'lightningcss';

const at = name => new URL(name, import.meta.url);
const read = name => readFileSync(at(name), 'utf8');
const html = read('app.html')
  .replace('/*PHYSICS*/', () => read('physics.js'))
  .replace('/*RULES*/', () => read('rules.js'));

const SCRIPT = /<script type="module">([\s\S]*?)<\/script>/, STYLE = /<style>([\s\S]*?)<\/style>/;
const {code: js} = await minify(html.match(SCRIPT)[1], {
  module: true, toplevel: true, ecma: 2020, mangle: true,
  compress: {passes: 3, unsafe_arrows: false}, format: {comments: false},
});
const css = transform({
  code: Buffer.from(html.match(STYLE)[1]), minify: true,
  targets: {ios_saf: 15 << 16 | 4 << 8, chrome: 100 << 16}, // iOS 15.4, Chrome 100부터
}).code.toString();

const out = html
  .replace(SCRIPT, () => '\u0001').replace(STYLE, () => '\u0002')
  .replace(/>\s+</g, '><').replace(/\n\s*/g, '')
  .replace('\u0001', () => `<script type="module">${js}</script>`)
  .replace('\u0002', () => `<style>${css}</style>`);
writeFileSync(at('../index.html'), out);
console.log(`index.html ${(Buffer.byteLength(out) / 1024).toFixed(0)}KB`);
