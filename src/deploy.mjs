// 지금 브랜치를 빌드해 gh-pages 브랜치에 넣고 올림. GitHub Pages가 그 브랜치를 웹에 내보냄
//   main      → 맨 위의 index.html
//   try-이름  → try/이름/index.html
// npm run deploy              지금 브랜치를 배포
// npm run deploy -- 삭제 try-이름   시안을 내림
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const PAGES = 'gh-pages', TRIAL = /^try-([\w-]+)$/;
const directoryOf = branch => branch === 'main' ? '' : `try/${TRIAL.exec(branch)[1]}/`;
const here = fileURLToPath(new URL('.', import.meta.url));
const git = (...args) => execFileSync('git', args, {cwd: here, encoding: 'utf8'}).trim();
const stop = message => { console.error(message); process.exit(1); };

const [command, removed] = process.argv.slice(2), branch = git('branch', '--show-current');
if (command && !(command === '삭제' && TRIAL.test(removed))) stop('쓰는 법: npm run deploy 또는 npm run deploy -- 삭제 try-이름');
if (!command && branch !== 'main' && !TRIAL.test(branch)) stop(`main이나 try-이름 브랜치에서만 배포할 수 있습니다. 지금은 ${branch}`);
if (!command && git('status', '--porcelain')) stop('커밋하지 않은 변경이 있습니다. 먼저 커밋하십시오');

const folder = mkdtempSync(join(tmpdir(), 'pages-')), inPages = (...args) => git('-C', folder, ...args);
const exists = !!git('ls-remote', '--heads', 'origin', PAGES);
if (exists) git('fetch', '--quiet', 'origin', PAGES);
git('worktree', 'add', '--quiet', '--detach', folder, exists ? 'FETCH_HEAD' : 'HEAD');
try {
  if (!exists) {
    inPages('checkout', '--quiet', '--orphan', `new-${PAGES}`);
    inPages('rm', '-rfq', '.');
    writeFileSync(join(folder, '.nojekyll'), ''); // 파일을 변환하지 않고 그대로 내보내게 함
  }
  if (command) {
    const directory = join(folder, directoryOf(removed));
    if (!existsSync(directory)) throw new Error(`배포된 시안이 아닙니다: ${removed}`);
    rmSync(directory, {recursive: true});
  } else {
    const target = join(folder, directoryOf(branch));
    mkdirSync(target, {recursive: true});
    execFileSync('node', ['build.mjs', join(target, 'index.html')], {cwd: here});
  }
  inPages('add', '-A');
  if (!inPages('status', '--porcelain')) console.log('바뀐 것이 없습니다');
  else {
    inPages('commit', '--quiet', '-m', command ? `${removed} 내림` : `${branch} ${git('rev-parse', '--short', 'HEAD')}`);
    inPages('push', '--quiet', 'origin', `HEAD:refs/heads/${PAGES}`);
    console.log(command ? `${removed}을 내렸습니다` : `배포했습니다: /${directoryOf(branch)}?v=${git('rev-parse', '--short', 'HEAD')}`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  git('worktree', 'remove', '--force', folder);
  if (!exists) try { git('branch', '-D', `new-${PAGES}`); } catch { /* 커밋하기 전에 멈췄으면 없음 */ }
}
