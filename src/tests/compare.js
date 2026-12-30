/* 코드를 정리한 앞뒤로 앱이 똑같은지 비교함: npm run compare -- 정리하기 전의 src 폴더
   화면이 다르면 두 화면을 tests/difference/에 남김 */
import {mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {startBrowser} from './browser.js';
import {WALKS} from './walk.js';

const source = resolve(process.env.INIT_CWD || '.', process.argv[2] || ''), folder = fileURLToPath(new URL('difference/', import.meta.url));
const only = process.argv.slice(3);

const record = async source => {
  const browser = await startBrowser({source}), seen = new Map();
  await Promise.all(Object.entries(WALKS).filter(([name]) => !only.length || only.includes(name)).map(async ([name, walk]) => {
    const app = await walk(browser.open, async (app, step) => {
      seen.set(`${name} ${step}`, {facts: JSON.stringify(await app.read()), picture: await app.shoot()});
    });
    seen.set(`${name} 오류`, {facts: app.errors.join(), picture: Buffer.alloc(0)});
  }));
  await browser.close();
  return seen;
};

rmSync(folder, {recursive: true, force: true});
const before = await record(source), after = await record(undefined);
let differences = 0;
for (const [step, {facts, picture}] of before) {
  const now = after.get(step), isSameFacts = now?.facts === facts, isSamePicture = !!now && picture.equals(now.picture);
  if (isSameFacts && isSamePicture) continue;
  differences++;
  console.log(`다름: ${step}${isSameFacts ? '' : `\n  앞 ${facts}\n  뒤 ${now?.facts}`}`);
  if (isSamePicture || !now) continue;
  mkdirSync(folder, {recursive: true});
  writeFileSync(`${folder}${step} 앞.png`, picture);
  writeFileSync(`${folder}${step} 뒤.png`, now.picture);
}
console.log(`${before.size}가지 가운데 ${differences}가지가 다릅니다`);
process.exit(differences ? 1 : 0);
