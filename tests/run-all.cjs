const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const testsRoot = __dirname;
// --audit(--all-themes): 전체 검사. 점수판 테스트는 모든 테마, 조합 검사는 모든 조합을 돈다(TEST_AUDIT=1, test:audit).
const args = process.argv.slice(2);
if (args.includes('--audit') || args.includes('--all-themes')) process.env.TEST_AUDIT = '1';
const filters = args.filter(arg => !arg.startsWith('--'));
const projectRoot = path.resolve(testsRoot, '..');
const testFiles = fs.readdirSync(testsRoot, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && entry.name !== 'manual' && entry.name !== 'node_modules')
  .flatMap(entry => fs.readdirSync(path.join(testsRoot, entry.name))
    .filter(name => name.endsWith('.cjs'))
    .map(name => path.join(entry.name, name)))
  .sort()
  // `node run-all.cjs scoreboard lineup`처럼 폴더나 파일 이름 일부를 주면 그 테스트만 돌린다.
  .filter(file => !filters.length || filters.some(part => file.replaceAll('\\', '/').includes(part)));

const durations = [];
// --jobs=N: 파일 N개를 동시에 돌린다. 출력은 파일마다 모아 끝난 순서대로 보여준다.
const jobs = Math.max(1, Number(args.find(arg => arg.startsWith('--jobs='))?.slice(7)) || 1);

async function run(file) {
  if (jobs === 1) process.stdout.write(`\nRUN ${file}\n`);
  const started = Date.now();
  let output = '';
  const ok = await new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(testsRoot, file)], {
      cwd: projectRoot,
      stdio: jobs === 1 ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    });
    if (jobs > 1) for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
    child.once('error', error => { output += `${error.stack || error}\n`; resolve(false); });
    child.once('exit', code => resolve(code === 0));
  });
  // 파일별 실행 시간을 남겨 느린 테스트를 찾을 수 있게 한다.
  const seconds = (Date.now() - started) / 1000;
  durations.push([file, seconds]);
  if (jobs > 1) process.stdout.write(`\nRUN ${file}\n${output}`);
  process.stdout.write(`TIME ${file} ${seconds.toFixed(1)}s${ok ? '' : ' FAILED'}\n`);
  return ok;
}

(async () => {
  const failed = [];
  // 오래 걸리는 점수판 테스트부터 시작해 동시 실행의 끝이 한 파일에 몰리지 않게 한다.
  const queue = jobs === 1 ? [...testFiles] : [...testFiles].sort((a, b) => Number(b.startsWith('scoreboard')) - Number(a.startsWith('scoreboard')));
  const started = Date.now();
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    while (queue.length) {
      const file = queue.shift();
      if (!await run(file)) failed.push(file);
    }
  }));
  console.log('\nSlowest files:');
  for (const [file, seconds] of [...durations].sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${seconds.toFixed(1).padStart(7)}s  ${file}`);
  console.log(`Total ${((Date.now() - started) / 60000).toFixed(1)} min`);
  console.log(`\n${testFiles.length - failed.length}/${testFiles.length} tests passed.`);
  if (failed.length) {
    console.error(`Failed: ${failed.sort().join(', ')}`);
    process.exitCode = 1;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
