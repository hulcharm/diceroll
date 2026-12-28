// js/와 style.css를 줄여 index.html에 넣고, 저장소 맨 위에 index.html 한 파일로 만듦
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const path = name => fileURLToPath(new URL(name, import.meta.url));
const bundle = async entry => {
  const {outputFiles} = await build({
    entryPoints: [path(entry)], bundle: true, minify: true, write: false, format: 'esm', charset: 'utf8',
    target: ['es2022', 'safari15.4', 'chrome100'], external: ['https://*'], legalComments: 'none',
  });
  return outputFiles[0].text.trim();
};

const page = readFileSync(path('index.html'), 'utf8').replace(/>\s+</g, '><');
const html = page
  .replace('<!-- style.css -->', `<style>${await bundle('style.css')}</style>`)
  .replace('<!-- main.js -->', `<script type="module">${await bundle(process.argv[3] || 'js/main.js')}</script>`);
writeFileSync(process.argv[2] || path('../index.html'), html);
