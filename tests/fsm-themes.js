// 점수판 테스트가 돌 테마 목록을 정한다.
// - 기본 실행: 그리는 방식(fsm-board.js의 FSM_*_THEMES 묶음 조합)마다 대표 테마 하나 + 아직 올리지 않은 변경에서 바뀐 테마.
//   올린(push) 변경은 develop/master에 합칠 때 GitHub Actions의 전체 검사가 확인한다.
// - 전체 검사(TEST_AUDIT=1, `npm run test:audit`, GitHub Actions): 등록된 모든 테마.
// 테마 목록과 묶음은 fsm-board.js 소스에서 읽으므로 새 테마·새 묶음도 자동으로 들어간다.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/core/fsm-board.js'), 'utf8');

/** 소스에서 `const NAME = Object.freeze({ ... })` 같은 블록의 본문을 꺼낸다. */
function block(name, open, close) {
  const start = source.indexOf(`const ${name}`);
  if (start < 0) return '';
  const from = source.indexOf(open, start);
  return source.slice(from + 1, source.indexOf(close, from));
}

const allThemes = [...block('FSM_THEMES', '{', '});').matchAll(/([a-z0-9_]+):\s*'/g)].map(m => m[1]);
const groups = [...source.matchAll(/const (FSM_[A-Z_]+_THEMES)\s*=\s*(?:Object\.freeze\()?\[([^\]]*)\]/g)]
  .map(m => new Set([...m[2].matchAll(/'([^']+)'/g)].map(n => n[1])));
const bases = Object.fromEntries([...block('FSM_THEME_CSS_BASES', '{', '});').matchAll(/'([^']+)':\s*'([^']+)'/g)].map(m => [m[1], m[2]]));

/** applyTheme의 case 목록에서 테마별 CSS 파일과 그 기반 파일들을 읽는다. */
function themeCssFiles() {
  const start = source.indexOf('function applyTheme(');
  const body = source.slice(start, source.indexOf('\n}\n', start));
  const files = {};
  let pending = [];
  for (const line of body.split('\n')) {
    for (const m of line.matchAll(/case '([^']+)':/g)) pending.push(m[1]);
    const css = line.match(/changeCSS\('css\/theme\/([^']+)'/);
    if (css) {
      const chain = [];
      for (let file = css[1]; file; file = bases[file]) chain.push(file);
      for (const theme of pending) files[theme] = chain;
      pending = [];
    }
    if (/\bbreak;/.test(line)) pending = [];
  }
  return files;
}

/** 그리는 방식 묶음 조합마다 첫 테마 하나. */
function representativeThemes() {
  const seen = new Set();
  return allThemes.filter(theme => {
    const key = groups.map(group => group.has(theme) ? 1 : 0).join('');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 아직 올리지 않은 커밋(추적 브랜치 기준, 없으면 origin/develop)과 커밋하지 않은 변경에서 바뀐 테마 CSS를 쓰는 테마. */
function changedThemes() {
  let names = '';
  const git = args => { try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
  const base = git(['merge-base', 'HEAD', '@{upstream}']).trim() || git(['merge-base', 'HEAD', 'origin/develop']).trim();
  if (base) names += git(['diff', '--name-only', base]);
  names += git(['diff', '--name-only', 'HEAD']) + git(['ls-files', '--others', '--exclude-standard', 'css/theme']);
  const changed = new Set(names.split(/\r?\n/).filter(name => name.startsWith('css/theme/')).map(name => name.split('/').pop()));
  const files = themeCssFiles();
  return allThemes.filter(theme => (files[theme] || []).some(file => changed.has(file)));
}

/**
 * 이번 실행에서 검사할 테마 목록.
 * @param {string[]} [pinned] 그 테스트가 꼭 확인해야 하는 테마(예: 띠 테마 대표 'unl').
 * @returns {string[]} FSM_THEMES 순서를 따른 테마 키 목록.
 */
function fsmTestThemes(pinned = []) {
  if (isAuditRun()) return [...allThemes];
  const picked = new Set([...representativeThemes(), ...changedThemes(), ...pinned]);
  return allThemes.filter(theme => picked.has(theme));
}

/** 전체 검사 실행인지. 테마 목록 전체나 모든 조합을 전제로 한 검사에 쓴다. */
function isAuditRun() { return process.env.TEST_AUDIT === '1'; }

module.exports = { fsmTestThemes, isAuditRun, representativeThemes, changedThemes };

if (require.main === module) {
  console.log('representatives', representativeThemes().length, representativeThemes().join(','));
  console.log('changed', changedThemes().join(',') || '(none)');
  console.log('selected', fsmTestThemes().length);
}
