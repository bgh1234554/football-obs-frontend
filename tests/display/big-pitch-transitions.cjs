const { pageDelay } = require('../helpers');
// 실행: node tests/display/big-pitch-transitions.cjs (Playwright 필요).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { isAuditRun } = require('../fsm-themes');
const root = path.resolve(__dirname, '../..');
const frames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const near = (actual, expected, label, tolerance = 1.5) => assert(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} vs ${expected}`);

async function openPage(browser, dpr) {
  const page = await browser.newPage({ viewport: { width: 1920 / dpr, height: 960 / dpr }, deviceScaleFactor: dpr });
  // F11은 자동화 브라우저의 키 이벤트로 전환되지 않아 표시 모드와 화면 크기를 함께 모의한다.
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = query => {
      const result = original(query);
      if (query === '(display-mode: fullscreen)') Object.defineProperty(result, 'matches', { get: () => window.testFullscreen === true });
      return result;
    };
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== 'localhost') {
      if (route.request().resourceType() === 'image') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' });
      return route.abort();
    }
    const file = path.join(root, decodeURIComponent(url.pathname === '/' ? '/overlay_dashboard.html' : url.pathname));
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ body: fs.readFileSync(file), contentType: ({ '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' })[path.extname(file)] || 'application/octet-stream' });
  });
  await page.goto('http://localhost/', { waitUntil: 'load' });
  await frames(page);
  return { page, errors };
}

async function fillLineups(page) {
  await page.evaluate(() => {
    const names = ['스티븐 안투네스', '코디 학포', '버질 판 다이크', '테스트 미드필더', 'Alexander Arnold', '김민재', '손흥민', '황희찬', '이강인', '황인범', '이재성'];
    const grids = ['1:1', '2:1', '2:2', '2:3', '2:4', '3:1', '3:2', '3:3', '4:1', '4:2', '4:3'];
    const lineup = offset => ({ formation: '4-3-3', coach: { name: '테스트 감독' }, startXi: names.map((name, i) => ({ id: offset + i, name, number: i + 1, grid: grids[i], pos: i === 0 ? 'G' : 'M' })), substitutes: [] });
    applyLineupPanels({ matchInfo: { fixtureId: 'test-scale', homeTeamId: 1, awayTeamId: 2, homeTeamName: '네덜란드', awayTeamName: '모로코' }, homeLineup: lineup(100), awayLineup: lineup(200), homeInjuries: [], awayInjuries: [], events: [], playerStats: [] });
  });
  await frames(page);
  await page.evaluate(() => { applyStoredBigPanelHeights(); fitLineupNamePills(); });
}

// 창 크기 변경은 lineup-resize.js가 200ms 뒤 패널 높이를 다시 맞춘다(ResizeObserver 경로는 60/150ms).
// 두 프레임 뒤(resize 이벤트와 ResizeObserver가 예약을 마친 뒤) 페이지 안에서 220ms 타이머를 걸면
// 먼저 걸린 짧은 예약이 항상 먼저 실행되므로, 동시 실행으로 느려져도 재계산이 끝난 뒤에 잰다.
const settle = page => page.evaluate(async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  await frame(); await frame();
  await new Promise(resolve => setTimeout(resolve, 220));
  await frame(); await frame();
});
// 드래그는 창 크기를 바꾸지 않고 드래그 종료 경로에서 바로 맞추므로 두 프레임이면 된다.
async function geometry(page) {
  return page.evaluate(() => {
    const panel = document.querySelector('.layout-big .lp-lineup');
    const r = getDisplayLayoutRect(panel);
    const outer = panel.getBoundingClientRect();
    const layout = panel.closest('.layout-wrap');
    const scale = outer.height / r.height;
    const top = layout.getBoundingClientRect().top + parseFloat(getComputedStyle(layout).paddingTop) * scale;
    return { width: r.width, height: r.height, maxHeight: _lineupGetMaxHeight(panel), fraction: r.height / _lineupGetMaxHeight(panel),
      top: outer.top, minTop: top, bottom: outer.bottom,
      stored: [localStorage.getItem(_lineupSizeKey(LINEUP_EDGE_W_KEY)), localStorage.getItem(_lineupSizeKey(LINEUP_HEIGHT_REFERENCE_KEY)), getSetting('lineupScale')],
      pitches: [...panel.querySelectorAll('.dp-lineup-vertical-pitch')].map(el => {
        const p = el.getBoundingClientRect();
        return { top: p.top, bottom: p.bottom, width: p.width / scale };
      }) };
  });
}
async function check(page) {
  const g = await geometry(page);
  assert(g.top >= g.minTop - 1, 'top clipping: ' + JSON.stringify(g));
  assert(g.height >= 79 && g.fraction <= 1.001, 'height outside limits');
  for (const p of g.pitches) {
    assert(p.top >= g.top - 1 && p.bottom <= g.bottom + 1, 'inner pitch clipped');
    near(p.width, g.width - 2, 'pitch fills panel width', 2);
  }
  return g;
}
async function drag(page, edge, dy, dx = 0) {
  const box = await page.locator('.layout-big .' + edge).boundingBox();
  assert(box);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 5 }); await page.mouse.up();
  await frames(page);
  return check(page);
}
async function viewport(page, dpr, height) {
  await page.evaluate(fullscreen => { window.testFullscreen = fullscreen; }, height === 1080);
  await page.setViewportSize({ width: Math.round(1920 / dpr), height: Math.round(height / dpr) });
  await settle(page);
  return check(page);
}
async function roundTrip(page, dpr, base, other) {
  const before = await check(page);
  const changed = await viewport(page, dpr, other);
  if (dpr === 1 && base === 960 && before.stored[1] == null) {
  }
  // 선발 라인업 피치는 일반 화면과 전체화면에서 같은 픽셀 크기를 쓰고, 공간이 모자라면 모양을 유지한 채 줄인다.
  near(changed.height, Math.min(before.height, changed.maxHeight), 'transition preserves pixel height');
  near(changed.width / changed.height, before.width / before.height, 'transition preserves pitch ratio', 0.003);
  const back = await viewport(page, dpr, base);
  near(back.width, before.width, 'return restores width');
  near(back.height, before.height, 'return restores height');
  assert.deepEqual(back.stored, before.stored, 'transition must not rewrite settings');
}
async function reloadAfterBoardScale(browser) {
  const { page } = await openPage(browser, 1);
  await page.evaluate(() => activatePage('main-big'));
  await settle(page);
  await fillLineups(page); await settle(page);
  const before = await geometry(page);
  near(before.width / before.height, 94 / 210, 'first split pitch uses its natural aspect ratio', 0.005);
  await page.locator('#team-score-left').click();
  const range = page.locator('#boardAggControls input[type="range"]');
  const box = await range.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .9, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.locator('#boardAggControls .fsm-scale-control button').click();
  await settle(page);
  const reset = await geometry(page);
  near(reset.width, before.width, 'board scale reset preserves lineup width');
  near(reset.height, before.height, 'board scale reset restores lineup height');
  await page.reload({ waitUntil: 'load' });
  await page.evaluate(() => activatePage('main-big'));
  await settle(page);
  await fillLineups(page); await settle(page);
  const restored = await geometry(page);
  near(restored.width, reset.width, 'reload preserves lineup width after board scale reset');
  near(restored.height, reset.height, 'reload preserves lineup height after board scale reset');
  await page.close();
  console.log('PASS: initial split pitch ratio, board scale reset and reload');
}
async function independentPitchModes(browser) {
  const { page, errors } = await openPage(browser, 1);
  try {
    await page.evaluate(() => activatePage('main-big'));
    await fillLineups(page); await settle(page);
    await drag(page, 'lp-lineup-top-edge', 100);
    const split = await drag(page, 'lp-lineup-right-edge', 0, -50);
    await page.evaluate(() => setSetting('splitLineup', 'off')); await settle(page);
    const initialCombined = await check(page);
    assert(Math.abs(initialCombined.width - split.width) > 30, 'combined must not inherit the split width');
    await drag(page, 'lp-lineup-top-edge', 90);
    const combined = await drag(page, 'lp-lineup-right-edge', 0, 40);
    for (let i = 0; i < 3; i++) {
      for (const [mode, expected] of [['on', split], ['off', combined]]) {
        await page.evaluate(mode => setSetting('splitLineup', mode), mode); await settle(page);
        const actual = await check(page);
        near(actual.width, expected.width, mode + ' restores its width');
        near(actual.height, expected.height, mode + ' restores its height');
      }
    }
    await page.evaluate(() => {
      const range = document.getElementById('boardScaleRange');
      range.value = '125'; range.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle(page);
    const largerBoard = await check(page);
    near(largerBoard.width, combined.width, 'available free space preserves lineup width');
    near(largerBoard.height, combined.height, 'available free space preserves lineup height');
    await page.evaluate(() => {
      const range = document.getElementById('boardScaleRange');
      range.value = '85'; range.dispatchEvent(new Event('input', { bubbles: true }));
    }); await settle(page);
    const expanded = await drag(page, 'lp-lineup-top-edge', -2000);
    await page.evaluate(() => {
      const range = document.getElementById('boardScaleRange');
      range.value = '125'; range.dispatchEvent(new Event('input', { bubbles: true }));
    }); await settle(page);
    const fitted = await check(page);
    assert(fitted.height < expanded.height - 1, 'test must exhaust available height');
    near(fitted.width / fitted.height, expanded.width / expanded.height, 'insufficient height fits both dimensions together', 0.003);
    await page.evaluate(() => {
      const range = document.getElementById('boardScaleRange');
      range.value = '85'; range.dispatchEvent(new Event('input', { bubbles: true }));
    }); await settle(page);
    near((await check(page)).width, expanded.width, 'board reduction restores the original width');
    await page.evaluate(() => document.documentElement.requestFullscreen()); await settle(page);
    const full = await drag(page, 'lp-lineup-top-edge', -2000);
    await page.evaluate(() => {
      const range = document.getElementById('boardScaleRange');
      range.value = '125'; range.dispatchEvent(new Event('input', { bubbles: true }));
    }); await settle(page);
    const fullFit = await check(page);
    assert(fullFit.height < full.height - 1, 'fullscreen test must exhaust available height');
    near(fullFit.width / fullFit.height, full.width / full.height, 'fullscreen board resize preserves pitch ratio', 0.003);
    await page.evaluate(() => {
      const range = document.getElementById('boardScaleRange');
      range.value = '85'; range.dispatchEvent(new Event('input', { bubbles: true }));
    }); await settle(page);
    await page.evaluate(() => document.exitFullscreen()); await settle(page);
    await page.reload(); await page.evaluate(() => activatePage('main-big'));
    await fillLineups(page); await settle(page);
    near((await check(page)).width, combined.width, 'reload restores combined width');
    await page.evaluate(() => setSetting('splitLineup', 'on')); await settle(page);
    near((await check(page)).width, split.width, 'reload preserves the other mode width');
    await page.evaluate(() => resetAllLayoutSizes()); await settle(page);
    await page.evaluate(() => setSetting('splitLineup', 'off')); await settle(page);
    assert(Math.abs((await check(page)).width - combined.width) > 30, 'global reset clears both modes');
    assert.deepEqual(errors, []);
    console.log('PASS: independent split/combined sizes, repeated switches, board free space and reload');
  } finally { await page.close(); }
}
async function legacy(browser) {
  const { page } = await openPage(browser, 1);
  await page.evaluate(() => activatePage('main-big'));
  await fillLineups(page);
  await page.evaluate(() => {
    _lineupClearAllModeSizes();
    localStorage.setItem(LINEUP_EDGE_W_KEY, '330');
    localStorage.setItem(LINEUP_EDGE_H_KEY, '650');
    // 구버전 저장값으로 처음 시작하는 상태를 만든다.
    lineupHeightReferences.delete(document.querySelector('.layout-big .lp-lineup'));
    activatePage('main-small'); applyStoredLineupEdgeOverrides();
  });
  assert.equal(await page.evaluate(() => localStorage.getItem(LINEUP_EDGE_H_KEY)), '650');
  await page.evaluate(() => { activatePage('main-big'); applyStoredLineupEdgeOverrides(); });
  await settle(page);
  const restored = await check(page);
  near(restored.width, 330, 'legacy width'); near(restored.height, 650, 'legacy height');
  assert.equal(restored.stored[2], 100, 'migration preserves default scale');
  await roundTrip(page, 1, 960, 1080);
  await page.locator('.layout-big .lp-lineup-top-edge').dblclick(); await settle(page);
  const reset = await check(page);
  near(reset.fraction, 1, 'height reset'); near(reset.width, 330, 'height reset preserves width');
  await drag(page, 'lp-lineup-top-edge', 80);
  const resized = await check(page);
  await page.locator('.layout-big .lp-lineup-right-edge').dblclick(); await settle(page);
  const widthReset = await check(page);
  near(widthReset.fraction, resized.fraction, 'width reset preserves height fraction', 0.003);
  assert(widthReset.width > 80, 'width reset must not collapse the pitch');
  await page.evaluate(() => setSetting('lineupScale', 80)); await settle(page);
  near((await check(page)).fraction, 0.8, 'explicit scale setting replaces manual height', 0.003);
  assert.equal(await page.evaluate(() => localStorage.getItem(LINEUP_HEIGHT_FRACTION_KEY)), null);
  await page.close();
  console.log('PASS: legacy height migration and scoped reset');
}
async function cameraPanelHeights(browser) {
  const { page, errors } = await openPage(browser, 1);
  try {
    await page.evaluate(() => activatePage('main-big'));
    await fillLineups(page);
    const measure = async count => {
      await page.evaluate(count => {
        while (boards.length > count) removeBoard(boards.at(-1));
        while (boards.length < count) addBoard(createBoardRoot());
        boards.forEach((board, i) => {
          board.poll.cacheId = String(i + 1);
          withBoard(board, () => {
            state.boardScalePinned = { windowed: true, fullscreen: true };
            state.notes = { home: "12' 마커스 래시포드", away: '' };
            render();
          });
        });
      }, count);
      await settle(page);
      return page.evaluate(() => {
        const height = name => getDisplayLayoutRect(document.querySelector('.layout-big .' + name)).height;
        return { col: height('lp-col'), chat: height('lp-chat-big'), stat: height('lp-stat') };
      });
    };
    const initial = await measure(4);
    await drag(page, 'lp-big-height-resize', 32);
    const adjusted = await measure(4);
    near(adjusted.stat, initial.stat - 32, 'drag sets camera stat height');
    const single = await measure(2);
    assert(single.col > adjusted.col + 50);
    await viewport(page, 1, 1080);
    for (const panel of [single, await measure(2), await measure(4)]) {
      near(panel.stat, adjusted.stat, 'scoreboard rows and fullscreen preserve stat height');
      near(panel.chat - adjusted.chat, panel.col - adjusted.col, 'chat absorbs the height change');
    }
    await viewport(page, 1, 960);
    await page.evaluate(() => setSetting('bigPanelLinked', 'off'));
    const independent = await measure(2);
    await page.setViewportSize({ width: 1920, height: 600 });
    assert((await measure(4)).stat < adjusted.stat);
    await page.setViewportSize({ width: 1920, height: 960 });
    const restored = await measure(2);
    near(restored.stat, adjusted.stat, 'temporary limits preserve the stored stat height');
    near(restored.chat, independent.chat, 'independent chat height is restored');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
async function fullscreenApi(browser) {
  const { page } = await openPage(browser, 1);
  await page.evaluate(() => activatePage('main-big'));
  await fillLineups(page); await settle(page);
  const before = await check(page);
  await page.evaluate(() => document.documentElement.requestFullscreen()); await settle(page);
  const entered = await check(page);
  // 자동화의 Fullscreen API는 뷰포트 높이를 늘리지 않는다. 커진 점수판으로 공간이 부족하면 피치 비율을 유지해 맞춘다.
  const entryHeight = Math.min(before.height, entered.maxHeight);
  near(entered.height, entryHeight, 'Fullscreen API entry fits available height');
  near(entered.width / entered.height, before.width / before.height, 'Fullscreen API entry preserves pitch ratio', .003);
  assert.deepEqual(entered.stored, before.stored, 'fullscreen board scaling must not rewrite lineup settings');
  const widened = await drag(page, 'lp-lineup-right-edge', 0, 20);
  near(widened.height, entered.height, 'fullscreen width edit preserves height');
  assert.equal(JSON.parse(widened.stored[1]).fullscreen, true, 'width edit records fullscreen context');
  const edited = await drag(page, 'lp-lineup-top-edge', 80);
  await page.evaluate(() => document.exitFullscreen());
  const returned = await viewport(page, 1, 960);
  near(returned.height, Math.min(edited.height, returned.maxHeight), 'Fullscreen API edit keeps its pixel height on return');
  near(returned.width / returned.height, edited.width / edited.height, 'Fullscreen API return preserves pitch ratio', 0.003);
  // 피치 초기화와 전체화면 전환은 사용자가 설정한 이름 크기를 보존한다.
  for (const split of ['on', 'off']) {
    await page.locator('.layout-big .lp-lineup-resize').dblclick(); await settle(page);
    await page.evaluate(split => { setSetting('splitLineup', split); setSetting('lineupNameSize', 15); }, split);
    await settle(page);
    await page.evaluate(() => document.documentElement.requestFullscreen()); await settle(page);
    assert.equal(await page.evaluate(() => getSetting('lineupNameSize')), 15);
    await page.locator('.layout-big .lp-lineup-resize').dblclick(); await settle(page);
    const resetPitch = await check(page);
    assert.equal(await page.evaluate(() => getSetting('lineupNameSize')), 15);
    await drag(page, 'lp-lineup-top-edge', 100);
    const narrowedPitch = await drag(page, 'lp-lineup-right-edge', 0, -60);
    await page.locator('.layout-big .lp-lineup-right-edge').dblclick(); await settle(page);
    const widthOnlyReset = await check(page);
    near(widthOnlyReset.width, resetPitch.width, 'fullscreen width reset restores default width after height reduction');
    near(widthOnlyReset.height, narrowedPitch.height, 'fullscreen width reset preserves adjusted height');
    assert.equal(await page.evaluate(() => getSetting('lineupNameSize')), 15);
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--lp-name-base-size')), '15px');
    await page.evaluate(() => document.exitFullscreen()); await settle(page);
    assert.equal(await page.evaluate(() => getSetting('lineupNameSize')), 15);
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--lp-name-base-size')), '15px');
    await page.evaluate(() => document.documentElement.requestFullscreen()); await settle(page);
    assert.equal(await page.evaluate(() => getSetting('lineupNameSize')), 15);
    await page.evaluate(() => document.exitFullscreen()); await settle(page);
    // 일반 화면에서 초기화한 피치에는 이전 전체화면 폰트 상태가 따라오면 안 된다.
    await page.locator('.layout-big .lp-lineup-resize').dblclick(); await settle(page);
    const regularReset = await check(page);
    await page.evaluate(() => document.documentElement.requestFullscreen()); await settle(page);
    const regularEntered = await check(page);
    near(regularEntered.height, Math.min(regularReset.height, regularEntered.maxHeight), 'regular reset fits fullscreen space');
    near(regularEntered.width / regularEntered.height, regularReset.width / regularReset.height, 'regular reset preserves pitch ratio', .003);
    assert.equal(await page.evaluate(() => getSetting('lineupNameSize')), 15);
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--lp-name-base-size')), '15px');
    await page.evaluate(() => document.exitFullscreen()); await settle(page);
  }
  await page.close();
  console.log('PASS: real Fullscreen API entry, edit and return');
}
/** 전체화면 기본 크기는 일반 화면 기본 크기에서 전체화면에 들어온 크기와 같고, 어느 경로로 와도 같은 모양이다. */
async function fullscreenDefaultSize(browser) {
  const { page } = await openPage(browser, 1);
  try {
    await page.evaluate(() => activatePage('main-big'));
    await fillLineups(page); await settle(page);
    const regular = await check(page);
    const entered = await viewport(page, 1, 1080);
    near(entered.height, regular.height, 'fullscreen entry keeps the regular default size');
    await drag(page, 'lp-lineup-resize', -2000);
    await page.locator('.layout-big .lp-lineup-resize').dblclick(); await settle(page);
    const reset = await check(page);
    near(reset.height, regular.height, 'fullscreen reset returns to the regular default size');
    near(reset.width, regular.width, 'fullscreen reset restores the default width');
    await drag(page, 'lp-lineup-top-edge', 120);
    await page.locator('.layout-big .lp-lineup-top-edge').dblclick(); await settle(page);
    near((await check(page)).height, regular.height, 'fullscreen height reset returns to the regular default size');
    await page.evaluate(() => setSetting('lineupScale', 80)); await settle(page);
    near((await check(page)).height, regular.height * 0.8, 'fullscreen scale setting uses the regular screen height', 2);
    await page.evaluate(() => setSetting('lineupScale', 100)); await settle(page);
    // 일반 화면 기록이 없는 상태에서 전체화면으로 처음 열어도 돌아갈 때 모양을 유지하고 이후 기본 크기는 일반 화면 기준이 된다.
    await page.evaluate(() => { resetAllLayoutSizes(); localStorage.removeItem(LINEUP_WINDOWED_BASIS_KEY); });
    await page.reload();
    await page.evaluate(() => { window.testFullscreen = true; });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.evaluate(() => activatePage('main-big'));
    await fillLineups(page); await settle(page);
    const firstFull = await check(page);
    const back = await viewport(page, 1, 960);
    near(back.width / back.height, firstFull.width / firstFull.height, 'first fullscreen load keeps the pitch ratio on return', 0.003);
    near(back.width, regular.width, 'first fullscreen load returns to the regular default width');
    near(back.height, regular.height, 'first fullscreen load returns to the regular default height');
    near((await viewport(page, 1, 1080)).height, regular.height, 'fullscreen default follows the recorded regular screen');
    // 점수판이 두 줄일 때 처음 연 피치도 점수판을 지워 한 줄이 되면 기본 크기로 돌아온다(일반 화면, 전체화면).
    const addRow = async () => {
      await page.evaluate(() => {
        boards[0].poll.cacheId = '1';
        state.boardScalePinned = { windowed: true, fullscreen: true }; // 자동 배율이 한 줄로 맞추지 않게 한다.
        const board = addBoard(createBoardRoot());
        board.poll.cacheId = '2';
        boards.forEach(item => withBoard(item, () => { state.notes = { home: `12' ${'가'.repeat(60)}`, away: '' }; render(); }));
      });
      await settle(page);
      assert.equal(await page.evaluate(() => boards[1].root.dataset.boardRow), '1', 'long scorers need a second row');
    };
    const removeRow = async () => { await page.evaluate(() => removeBoard(boards[1])); await settle(page); return check(page); };
    for (const height of [960, 1080]) {
      await viewport(page, 1, 960);
      await addRow();
      await page.evaluate(() => { localStorage.removeItem(LINEUP_WINDOWED_BASIS_KEY); _lineupClearHeightOverride(document.querySelector('.layout-big .lp-lineup')); });
      await settle(page);
      assert((await check(page)).height < regular.height - 20, 'second scoreboard row shrinks the pitch');
      await viewport(page, 1, height);
      const single = await removeRow();
      near(single.height, regular.height, `pitch grows back after the second row is removed (${height})`);
      near(single.width, regular.width, `pitch width grows back after the second row is removed (${height})`);
    }
    // 창 크기를 바꾼 뒤 두 줄 상태에서 폭을 끌어도, 한 줄로 돌아오면 지금 창에 맞춘 높이와 끌어 놓은 모양을 유지한다.
    // 화면을 가득 채운 피치는 높이가 창에 막혀 차이가 드러나지 않으므로 조금 줄여 둔다.
    await viewport(page, 1, 960);
    await page.evaluate(() => setSetting('lineupScale', 90)); await settle(page);
    const beforeResize = await check(page);
    const resized = await viewport(page, 1, 900);
    assert(resized.height < beforeResize.height - 20, 'resizing the window rescales the pitch');
    await addRow();
    const shrunk = await drag(page, 'lp-lineup-right-edge', 0, -40);
    assert(shrunk.height < resized.height - 20, 'second row shrinks the resized pitch');
    const restored = await removeRow();
    near(restored.height, resized.height, 'width drag in two rows keeps the resized one-row height');
    near(restored.width / restored.height, shrunk.width / shrunk.height, 'width drag in two rows keeps the dragged ratio', .01);
    console.log('PASS: fullscreen default and reset keep the regular pitch size');
  } finally { await page.close(); }
}
async function cameraLineupCycle(browser) {
  const { page, errors } = await openPage(browser, 1);
  try {
    await page.evaluate(() => activatePage('main-big'));
    await fillLineups(page);
    await page.evaluate(() => openSettingsPopup());
    await page.locator('[data-sp-tab="events"]').click();
    const auto = page.locator('[data-settings-cat="bigLineupAuto"]');
    const interval = page.locator('#bigLineupInterval');
    const side = () => page.evaluate(() => getSetting('bigLineupDisplay'));
    const choose = value => page.locator('[data-settings-radio="bigLineupDisplay"][data-settings-radio-value="' + value + '"]').click();
    assert(await auto.isDisabled());
    assert(await interval.isVisible() && await interval.isDisabled());
    await choose('home');
    assert(await auto.isEnabled());
    assert(!await auto.isChecked());
    assert(await interval.isDisabled());
    const before = await interval.boundingBox();
    const toggle = await auto.locator('..').boundingBox();
    near(before.y + before.height / 2, toggle.y + toggle.height / 2, 'switch and interval share a row');
    await auto.locator('..').click();
    assert(await interval.isEnabled());
    near((await interval.boundingBox()).y, before.y, 'enabling cycling keeps interval in place');
    await interval.fill('3');
    await page.getByRole('button', { name: '라인업 전환 주기 감소' }).click();
    assert.equal(await interval.inputValue(), '2.5');
    await page.evaluate(() => closeSettingsPopup());
    await pageDelay(page, 1200);
    await fillLineups(page);
    await page.locator('.layout-big .dp-lineup-vertical-pitch.is-away').waitFor({ timeout: 2100 });
    assert.equal(await side(), 'away');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('obs.settings.v3')).bigLineupDisplay), 'home');
    await page.locator('.layout-big .dp-lineup-switch-team').click();
    assert.equal(await side(), 'home');
    await page.evaluate(() => activatePage('main-small'));
    await pageDelay(page, 2700);
    assert.equal(await side(), 'home');
    await page.evaluate(() => activatePage('main-big'));
    await page.locator('.layout-big .dp-lineup-vertical-pitch.is-away').waitFor({ timeout: 4000 });
    await page.evaluate(() => openSettingsPopup());
    await page.locator('[data-sp-tab="events"]').click();
    await auto.locator('..').click();
    assert(await interval.isVisible() && await interval.isDisabled());
    await pageDelay(page, 2700);
    assert.equal(await side(), 'away');
    await auto.locator('..').click();
    await page.locator('#bigLineupPosition').selectOption('both');
    assert(await auto.isDisabled());
    assert(await interval.isVisible() && await interval.isDisabled());
    assert.equal(await side(), 'all');
    assert.deepEqual(errors, []);
    console.log('PASS: single lineup cycle, polling, manual switch, dashboard pause and both-side lock');
  } finally { await page.close(); }
}

async function cameraLineupPositions(browser) {
  const { page, errors } = await openPage(browser, 1);
  try {
    await page.evaluate(() => activatePage('main-big'));
    await fillLineups(page);
    const measure = async position => {
      if (position) await page.locator('#bigLineupPosition').selectOption(position);
      await settle(page);
      return page.evaluate(() => {
        const layout = document.querySelector('.layout-big');
        const rect = el => el.getBoundingClientRect().toJSON();
        return {
          layout: rect(layout), lineup: rect(layout.querySelector('.lp-lineup')),
          panels: rect(layout.querySelector('.lp-col')),
          pitches: [...layout.querySelectorAll('.dp-lineup-vertical-pitch')].map(rect),
        };
      });
    };
    const left = await measure();
    assert(left.lineup.right < left.panels.left);
    await page.evaluate(() => openSettingsPopup());
    await page.locator('[data-sp-tab="events"]').click();
    const right = await measure('right');
    assert(right.panels.right < right.lineup.left);
    const center = await measure('center');
    near(center.lineup.left + center.lineup.right, center.layout.left + center.layout.right, 'centered lineup');
    await page.evaluate(() => setSetting('splitLineup', 'off'));
    await page.evaluate(() => { setSetting('lineup', 'long'); setSetting('lineupNode', 'photo'); });
    const choose = value => page.locator('[data-settings-radio="bigLineupDisplay"][data-settings-radio-value="' + value + '"]').click();
    const toggle = page.locator('.layout-big .dp-lineup-switch-team');
    for (const position of ['center', 'left', 'right']) {
      await choose('all');
      await page.evaluate(() => setSetting('splitLineup', 'off'));
      const original = await measure(position);
      await page.evaluate(() => setSetting('splitLineup', 'on'));
      await choose('home');
      await page.evaluate(() => closeSettingsPopup());
      for (const side of ['home', 'away']) {
        const single = await measure();
        assert.equal(single.pitches.length, 1);
        const base = await page.evaluate(() => document.documentElement.style.getPropertyValue('--lp-name-base-size'));
        assert.equal(base, position === 'center' ? '12px' : '13px');
        assert.equal(await page.locator('.layout-big .dp-lineup-vertical-pitch.is-' + side).count(), 1);
        const expected = position === 'center' ? center.pitches[1] : original.pitches[0];
        for (const edge of ['left', 'right', 'top', 'bottom']) {
          near(single.pitches[0][edge], expected[edge], position + ' single pitch ' + edge);
        }
        near(single.panels.left, original.panels.left, 'keep match panel position');
        const button = await toggle.boundingBox();
        const team = await page.locator('.layout-big .dp-lineup-team-name-tag').boundingBox();
        near(button.x, team.x, 'switch aligned with team name');
        assert(button.y > team.y + team.height && button.y + button.height < single.pitches[0].bottom);
        assert.equal((await toggle.innerText()).trim(), '');
        await toggle.hover();
        const tooltip = await toggle.evaluate(el => getComputedStyle(el, '::after').content);
        assert(tooltip.includes(side === 'home' ? '원정' : '홈'));
        await toggle.click({ timeout: 3000 });
      }
      await page.evaluate(() => openSettingsPopup());
      await page.locator('[data-sp-tab="events"]').click();
    }
    await choose('all');
    assert.equal(await toggle.count(), 0);
    await page.evaluate(() => setSetting('splitLineup', 'off'));
    await choose('away');
    const both = await measure('both');
    assert.equal(await page.locator('[data-settings-radio="bigLineupDisplay"]:disabled').count(), 3);
    assert.equal(await page.locator('[data-settings-radio="bigLineupDisplay"].is-active').getAttribute('data-settings-radio-value'), 'all');
    assert.equal(await toggle.count(), 0);
    assert.equal(both.panels.width, 0);
    assert.equal(both.pitches.length, 2);
    const [home, away] = both.pitches;
    near(home.left - both.layout.left, both.layout.right - away.right, 'symmetric pitch margins', 3);
    near(home.bottom, away.bottom, 'both pitches bottom aligned');
    for (const pitch of both.pitches) {
      near(pitch.width / pitch.height, 62 / 105, 'both pitch aspect ratio', 0.005);
      near(pitch.height, left.lineup.height * 2 / 3, 'two thirds of the full stacked lineup', 4);
    }
    console.log('PASS: stacked height and individual pitch width/height (px)', left.lineup.height, home.width, home.height);
    assert(home.right < away.left);
    await page.evaluate(() => closeSettingsPopup());
    // 이전 버전에서 양쪽 기본 크기를 저장한 상태로 새로고침한다.
    await page.evaluate(() => {
      const available = (_lineupGetMaxHeight(document.querySelector('.layout-big .lp-lineup')) - 6) / 2;
      const height = available * 0.67;
      const ref = { available, height, viewportHeight: innerHeight, fullscreen: false };
      localStorage.setItem(LINEUP_WINDOWED_BASIS_KEY + '.both', JSON.stringify(ref));
      localStorage.setItem(LINEUP_HEIGHT_REFERENCE_KEY + '.both', JSON.stringify(ref));
      localStorage.setItem(LINEUP_EDGE_W_KEY + '.both', String(Math.round(height * 94 / 105)));
    });
    await page.reload();
    await page.evaluate(() => activatePage('main-big'));
    await fillLineups(page);
    const reloaded = await measure();
    near(reloaded.pitches[1].right, away.right, 'restore both pitches after reload');
    near(reloaded.pitches[1].height, away.height, 'restore both pitch height');
    near(reloaded.pitches[1].width, away.width, 'restore both pitch width');
    await page.evaluate(() => openSettingsPopup());
    await page.locator('[data-sp-tab="events"]').click();
    const restored = await measure('left');
    assert.equal(restored.pitches.length, 1);
    assert.equal(await page.locator('.layout-big .dp-lineup-vertical-pitch.is-away').count(), 1);
    assert.equal(await page.locator('[data-settings-radio="bigLineupDisplay"]:disabled').count(), 0);
    await choose('all');
    assert.equal(await toggle.count(), 0);
    near(restored.panels.width, left.panels.width, 'restore panel width');
    await choose('home');
    await page.evaluate(() => closeSettingsPopup());
    await settle(page);
    const font = () => page.evaluate(() => getSetting('lineupNameSize'));
    await page.evaluate(() => setSetting('lineup', 'short'));
    const initial = await font();
    // 두 자리 등번호와 한글 다섯 글자를 함께 표시해 네 명이 서는 줄까지 확인한다.
    await page.evaluate(() => {
      const data = lineupPanelState.lastFixture;
      const grids = buildManualGridValues('4-4-2');
      data.homeLineup.formation = '4-4-2';
      data.homeLineup.startXi.forEach((player, i) => Object.assign(player, {
        grid: grids[i], name: '미텔슈테트', nameKoLong: '미텔슈테트', number: 11 + i,
      }));
      renderLineupGrid(data, data);
      fitLineupNamePills();
    });
    const rows = await page.locator('.layout-big .dp-lineup-vertical-pitch .dp-lineup-name').evaluateAll(labels =>
      labels.map(label => label.clientHeight < parseFloat(getComputedStyle(label).lineHeight) * 2
        && label.scrollWidth <= label.clientWidth + 1));
    assert.equal(rows.length, 11);
    assert(rows.every(Boolean), 'five Korean characters and the shirt number fit on one line');
    await drag(page, 'lp-lineup-right-edge', 0, -160);
    assert.equal(await font(), initial, 'single pitch preserves its default on resize');
    await page.evaluate(() => setSetting('lineupNameSize', 18));
    await drag(page, 'lp-lineup-right-edge', 0, 160);
    assert.equal(await font(), 18, 'manual size survives pitch resize');
    // 포메이션 없는 목록에서도 키보드로 양 팀을 연속 전환할 수 있어야 한다.
    await page.evaluate(() => {
      const data = lineupPanelState.lastEffectiveData;
      for (const team of [data.homeLineup, data.awayLineup]) {
        team.formation = null;
        team.startXi.forEach(player => { player.grid = null; });
      }
      renderLineupGrid(data, data);
    });
    await page.locator('.layout-big .dp-side-header .dp-lineup-switch-team').focus();
    for (const side of ['away', 'home']) {
      await page.keyboard.press('Enter');
      await settle(page);
      assert.equal(await page.evaluate(() => getSetting('bigLineupDisplay')), side);
      assert(await toggle.evaluate(el => document.activeElement === el));
    }
    await page.evaluate(() => setSetting('bigLineupDisplay', 'all'));
    assert.equal(await toggle.count(), 0);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    await cameraPanelHeights(browser);
    await cameraLineupPositions(browser);
    await cameraLineupCycle(browser);
    await fullscreenDefaultSize(browser);
    await independentPitchModes(browser);
    await reloadAfterBoardScale(browser);
    if (process.argv.includes('--reload-only')) return;
    await legacy(browser);
    await fullscreenApi(browser);
    if (process.argv.includes('--legacy-only')) return;
    // 기본 실행은 정수·소수 배율 하나씩(100%, 150%), 전체 검사(TEST_AUDIT)는 200%까지.
    for (const dpr of isAuditRun() ? [1, 1.5, 2] : [1, 1.5]) {
      const { page } = await openPage(browser, dpr);
      await page.evaluate(() => activatePage('main-big'));
      await fillLineups(page);
      for (const split of ['on', 'off']) {
        await viewport(page, dpr, 960);
        await page.evaluate(value => { setSetting('splitLineup', value); resetAllLayoutSizes(); setSetting('lineupScale', 100); }, split);
        await settle(page);
        await viewport(page, dpr, 960);
        await roundTrip(page, dpr, 960, 1080);
        for (const height of [960, 1080]) {
          await viewport(page, dpr, height);
          for (const edge of ['lp-lineup-top-edge', 'lp-lineup-resize']) {
            const before = await check(page);
            const after = await drag(page, edge, 80 / dpr);
            assert.equal(after.stored[2], 100, 'drag must not rewrite default scale');
            if (edge === 'lp-lineup-top-edge') near(after.width, before.width, 'height drag preserves width');
            else near(after.width / after.height, before.width / before.height, 'corner preserves current ratio', 0.01);
            await roundTrip(page, dpr, height, height === 960 ? 1080 : 960);
            if (dpr === 1) await roundTrip(page, dpr, height, height === 960 ? 1080 : 960);
            await drag(page, edge, -2000 / dpr);
            near((await check(page)).fraction, 1, 'expand to full height', 0.003);
          }
          const before = await check(page);
          const after = await drag(page, 'lp-lineup-right-edge', 0, 20 / dpr);
          near(after.height, before.height, 'width drag preserves height');
          await roundTrip(page, dpr, height, height === 960 ? 1080 : 960);
        }
        const before = await check(page);
        await page.evaluate(() => activatePage('main-small')); await settle(page);
        await page.evaluate(() => activatePage('main-big')); await settle(page);
        near((await check(page)).height, before.height, 'hidden page preserves height');
      }
      const before = await check(page);
      await page.reload({ waitUntil: 'load' });
      await page.evaluate(() => activatePage('main-big')); await fillLineups(page); await settle(page);
      const restored = await check(page);
      near(restored.width, before.width, 'reload restores width');
      near(restored.height, Math.min(before.height, restored.maxHeight), 'reload restores pixel height');
      console.log('PASS: default, all handles, split/combined, viewport round trips and reload at ' + dpr * 100 + '%');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

