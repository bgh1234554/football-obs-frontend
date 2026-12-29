const { fsmTestThemes } = require('../fsm-themes');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { serveApp, waitForAnimations } = require('../helpers');
// 전환 도중의 크기는 fsm-theme-transitions에서 검사하고 여기서는 전환 후의 정렬을 잰다.
const finishLayout = page => waitForAnimations(page, '.fsm-board', { finish: true });

// 배율을 바꾸기 전후 모두 실제로 자리를 차지하는 칸을 기준으로 득점자 간격을 잰다.
function measureAlignment(includeText) {
  const main = document.querySelector('.scoreboard-main');
  const board = main.getBoundingClientRect();
  const scale = board.width / main.offsetWidth;
  const home = document.querySelector('#homeNoteSide').getBoundingClientRect();
  const away = document.querySelector('#awayNoteSide').getBoundingClientRect();
  const slots = [...main.children].filter(node => {
    const style = getComputedStyle(node);
    return style.display !== 'none' && style.position !== 'absolute';
  }).map(node => node.getBoundingClientRect());
  const gaps = [
    home.right - Math.min(...slots.map(r => r.left)) + 5 * scale,
    away.left - Math.max(...slots.map(r => r.right)) - 5 * scale
  ];
  if (!includeText) return { gaps };

  const center = rect => rect.top + rect.height / 2;
  const strip = document.querySelector('.fsm-board').dataset.fsmColorEdge === 'strip';
  const cards = [...document.querySelectorAll('.teams-left,.teams-right')].map(node => {
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    const top = parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop);
    const bottom = parseFloat(style.borderBottomWidth) + parseFloat(style.paddingBottom)
      + (strip && style.boxShadow !== 'none' ? 1 : 0);
    return center(rect) + (top - bottom) * rect.height / node.offsetHeight / 2;
  });
  // 글꼴 상자에서 실제 글자 획의 중심까지 차이를 화면 배율로 환산한다.
  const ctx = document.createElement('canvas').getContext('2d');
  const inks = [...document.querySelectorAll('.team-name .text')].map(node => {
    const style = getComputedStyle(node);
    ctx.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
    const m = ctx.measureText(node.textContent);
    const offset = m.fontBoundingBoxAscent - m.fontBoundingBoxDescent
      - m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const rect = node.getBoundingClientRect();
    return center(rect) + offset * rect.height / parseFloat(style.lineHeight) / 2;
  });
  const paddings = [...document.querySelectorAll('.note')].map(node => getComputedStyle(node).paddingLeft);
  return { gaps, main: center(board), home: center(home), away: center(away), cards, inks, paddings };
}

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => serveApp(route));
    await page.goto('http://localhost/');
    await page.evaluate(() => document.fonts.ready);
    await finishLayout(page);

    for (const theme of fsmTestThemes()) {
      await page.evaluate(theme => applyTheme(theme, null), theme);
      await page.waitForFunction(() => !pendingThemeLink);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => {
        Object.assign(state, {
          homeName: '루마니아', awayName: '스웨덴', noteEnabled: true,
          notes: { home: "12' Home scorer", away: "13' Away scorer" },
          boardScale: 100, homeScore: 0, awayScore: 1, seconds: 5400
        });
        render();
        fsmBoardRender();
      });
      await finishLayout(page);
      const m = await page.evaluate(measureAlignment, true);
      const context = JSON.stringify({ theme, ...m });
      assert(Math.abs(m.main - m.home) < 1 && Math.abs(m.main - m.away) < 1, context);
      assert(m.gaps.every(gap => Math.abs(gap) < 1), context);
      assert.deepEqual(m.paddings, ['0px', '0px'], context);
      // 홈과 원정의 기준선을 맞추면 각 팀명 중심이 최대 0.5px 벗어날 수 있어 1px까지 허용한다.
      assert.equal(m.inks.length, 2, context);
      m.inks.forEach((ink, i) => assert(Math.abs(ink - m.cards[i]) <= 1, context));

      for (const pct of [75, 50, 100]) {
        // 배율만 바꾼 직후와 다시 그린 직후의 팀명 세로 위치가 같아야 한다.
        const [scaled, rendered] = await page.evaluate(pct => {
          const read = () => [...document.querySelectorAll('.fsm-board .team-name .text')].map(e => e.style.transform);
          state.boardScale = pct;
          initBoardScale();
          const scaled = read();
          render();
          fsmBoardRender();
          return [scaled, read()];
        }, pct);
        assert.deepEqual(scaled, rendered, `${theme} ${pct}%`);
        await finishLayout(page);
        const { gaps } = await page.evaluate(measureAlignment, false);
        assert(gaps.every(gap => Math.abs(gap) < 1), JSON.stringify({ theme, pct, gaps }));
      }
      console.log('PASS', theme, '5px scorer gap maintained after transitions and scaling');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
