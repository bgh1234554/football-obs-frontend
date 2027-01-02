const { fsmTestThemes } = require('../fsm-themes');
// 점수 영역 클릭 시 열리는 합계 점수 빠른 입력이 테마 탭 입력과 같은 state를 바꾸는지 확인한다.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { openPage, settle } = require('../helpers');

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    const page = await openPage(browser, { dpr: 1, platform: 'Win32', viewport: { width: 1920, height: 1080 } });
    page.on('pageerror', error => errors.push(error.message));
    for (const theme of ['cl', 'default', 'seriea', 'coppaitalia', 'mls']) {
      await page.evaluate(theme => applyTheme(theme, null), theme);
      await page.waitForFunction(() => !pendingThemeLink);
      await page.evaluate(() => {
        state.homeName = '올랭피크 리옹'; state.awayName = '크리스탈 팰리스';
        state.homeScore = 3; state.awayScore = 2; state.aggEnabled = false; state.aggHomeBase = 0; state.aggAwayBase = 0;
        state.boardScale = 85; render(); fsmBoardRender(); reapplyBoardScale();
      });
      await settle(page);
      const panel = page.locator('#boardAggControls');
      assert.equal(await panel.isHidden(), true, `${theme}: closed by default`);
      const wrapHeight = () => page.evaluate(() => document.getElementById('boardStageWrap').getBoundingClientRect().height);
      const closedHeight = await wrapHeight();

      // 점수 칸 클릭으로 열고, 다시 클릭하면 닫힌다.
      await page.locator('#team-score-left').click();
      await settle(page);
      assert.equal(await panel.isVisible(), true, `${theme}: opens on score click`);
      // 배율 레이어(will-change: transform)는 축소 이미지로 그려 글씨가 번지므로 메뉴는 그 밖에 띄운다.
      assert.equal(await panel.evaluate(node => document.getElementById('boardStageInner').contains(node)), false, `${theme}: menu outside scaled board layer`);
      // 메뉴 아래쪽 스위치는 설정창과 양방향으로 맞춘다.
      for (const [category, name] of [['goalScene', '골 애니메이션'], ['boardFlashSound', '점수·득점자 알림음']]) {
        const option = panel.getByRole('checkbox', { name });
        const before = await option.isChecked();
        await option.locator('..').click();
        assert.equal(await page.evaluate(key => getSetting(key), category), before ? 'off' : 'on');
        assert.equal(await page.locator(`#settingsBackdrop [data-settings-cat="${category}"]`).isChecked(), !before);
        await page.evaluate(([key, value]) => setSetting(key, value), [category, before ? 'on' : 'off']);
        assert.equal(await option.isChecked(), before);
      }
      const scoreRange = panel.locator('[data-scale-key="boardScale"] input');
      await scoreRange.fill('90');
      await settle(page);
      assert.equal(await page.evaluate(() => state.boardScale), 90);
      assert.equal(await page.locator('#boardScaleRange').inputValue(), '90');
      // 최대 배율도 클릭 메뉴와 테마 탭에 동일하게 반영됩니다.
      await scoreRange.fill('125');
      await settle(page);
      assert.equal(await page.evaluate(() => state.boardScale), 125);
      assert.equal(await page.locator('#boardScaleRange').inputValue(), '125');
      await panel.locator('.fsm-scale-control button').click();
      assert.equal(await scoreRange.inputValue(), '85');
      // 실제 포인터 드래그 중 메뉴가 움직이거나 숨겨져 range 조작이 끊기면 안 됩니다.
      await page.evaluate(() => { state.manualMode = true; activatePage('main-small'); fsmBoardRender(); });
      await settle(page);
      if (await panel.isHidden()) await page.locator('#team-score-left').click();
      const scores = panel.locator('.manual-score-quick');
      assert.equal(await scores.isVisible(), true, 'manual score controls shown');
      const baseline = await page.evaluate(() => [state.homeScore, state.awayScore]);
      for (const side of ['home', 'away']) {
        await scores.locator(`[data-score-action="${side}Plus"]`).click();
        await settle(page);
        assert.equal(await scores.locator(`[data-score-value="${side}"]`).textContent(), String(baseline[side === 'home' ? 0 : 1] + 1));
        await scores.locator(`[data-score-action="${side}Minus"]`).click();
      }
      assert.deepEqual(await page.evaluate(() => [state.homeScore, state.awayScore]), baseline);
      // 승부차기 중에는 일반 점수를 잠그고, 종료하면 다시 조절할 수 있습니다.
      const previousHalf = await page.evaluate(() => state.half);
      const psoToggle = scores.getByRole('checkbox', { name: '승부차기 (PSO)' });
      await psoToggle.check();
      await settle(page);
      assert.equal(await page.evaluate(() => state.half), 'PK');
      assert.equal(await page.locator('#manualPsoMode').isChecked(), true);
      assert.equal(await page.evaluate(() => state.psoModeForced), true);
      const hintPosition = await scores.evaluate(node => {
        const toggle = node.querySelector('.manual-score-pso-toggle').getBoundingClientRect();
        const hint = node.querySelector('.manual-score-quick-hint').getBoundingClientRect();
        return toggle.right <= hint.left && toggle.top < hint.bottom && toggle.bottom > hint.top;
      });
      assert(hintPosition, 'PSO checkbox sits left of shortcut hints');
      for (const action of ['homePlus', 'homeMinus', 'awayPlus', 'awayMinus']) {
        assert.equal(await scores.locator(`[data-score-action="${action}"]`).isDisabled(), true);
        await scores.locator(`[data-score-action="${action}"]`).dispatchEvent('click');
      }
      assert.deepEqual(await page.evaluate(() => [state.homeScore, state.awayScore]), baseline, 'PK blocks even dispatched score clicks');
      await psoToggle.uncheck();
      await settle(page);
      assert.equal(await page.evaluate(() => state.half), previousHalf);
      assert.equal(await page.locator('#manualPsoMode').isChecked(), false);
      await page.evaluate(() => document.getElementById('manualPsoMode').click());
      await settle(page);
      assert.equal(await psoToggle.isChecked(), true, 'theme toggle syncs back to quick menu');
      await psoToggle.uncheck();
      await settle(page);
      assert.equal(await scores.locator('[data-score-action="homePlus"]').isEnabled(), true);
      const order = await panel.evaluate(node => {
        const scale = node.querySelector('.fsm-scale-control').getBoundingClientRect();
        const scores = node.querySelector('.manual-score-quick').getBoundingClientRect();
        const aggregate = node.querySelector('.agg-quick-toggle').getBoundingClientRect();
        return scale.bottom <= scores.top && scores.bottom <= aggregate.top;
      });
      assert(order, 'actual scores sit between scale and aggregate');
      await page.evaluate(() => { state.manualMode = false; render(); fsmBoardRender(); });
      await settle(page);
      assert.equal(await scores.isHidden(), true, 'automatic mode hides score controls');
      await page.evaluate(() => { state.manualMode = true; render(); fsmBoardRender(); });
      const sliderBox = await scoreRange.boundingBox();
      const menuBox = await panel.boundingBox();
      const heightBeforeDrag = await wrapHeight();
      await page.evaluate(() => {
        window.scaleStorageWrites = 0;
        window.scaleOriginalSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function(...args) { window.scaleStorageWrites++; return window.scaleOriginalSetItem.apply(this, args); };
      });
      await page.mouse.move(sliderBox.x + sliderBox.width / 2, sliderBox.y + sliderBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(sliderBox.x + sliderBox.width * .85, sliderBox.y + sliderBox.height / 2, { steps: 12 });
      const duringDrag = await panel.boundingBox();
      assert(Math.abs(duringDrag.x - menuBox.x) < 1 && Math.abs(duringDrag.y - menuBox.y) < 1, 'menu stays fixed while dragging');
      assert(Math.abs(duringDrag.width - menuBox.width) < 1, 'menu keeps its width while dragging');
      assert(Number(await scoreRange.inputValue()) > 88, 'native range drag reaches the pointer');
      assert.equal(await wrapHeight(), heightBeforeDrag, 'drag does not resize the surrounding panels');
      assert.equal(await page.evaluate(() => window.scaleStorageWrites), 0, 'drag does not serialize state on every movement');
      await page.mouse.up();
      assert((await wrapHeight()) > heightBeforeDrag, 'final height applied after release');
      assert(await page.evaluate(() => window.scaleStorageWrites > 0), 'final scale persisted');
      // 메뉴는 점수판 배율과 무관한 고정 크기라 배율을 키운 뒤에도 폭이 같다.
      await settle(page);
      assert(Math.abs((await panel.boundingBox()).width - menuBox.width) < 1, `${theme}: menu width does not follow the board scale`);
      await page.evaluate(() => { Storage.prototype.setItem = window.scaleOriginalSetItem; });
      await panel.locator('.fsm-scale-control button').click();
      await page.locator('#team-score-right').click();
      assert.equal(await panel.isHidden(), true, `${theme}: toggles closed`);
      await page.locator('.score-div').click({ force: true });
      await settle(page);
      assert.equal(await panel.isVisible(), true, `${theme}: opens on divider click`);

      // 표시 토글과 +/- , 직접 입력이 테마 탭 입력과 같은 값을 바꾼다.
      await panel.locator('[data-agg-action="toggle"]').click();
      await panel.locator('[data-agg-action="homePlus"]').click();
      await panel.locator('[data-agg-action="homePlus"]').click();
      await panel.locator('[data-agg-action="homePlus"]').click();
      await panel.locator('[data-agg-action="homeMinus"]').click();
      await panel.locator('[data-agg-input="away"]').fill('2');
      await settle(page); await settle(page);
      // 메뉴는 아래 패널 위에 겹쳐 뜰 뿐 점수판 영역 높이에 들어가지 않는다(다시 그린 뒤에도).
      assert.equal(await wrapHeight(), closedHeight, `${theme}: open menu must not grow board area`);
      const result = await page.evaluate(() => ({
        enabled: state.aggEnabled, home: state.aggHomeBase, away: state.aggAwayBase,
        themeToggle: document.getElementById('aggToggle').checked,
        themeHome: document.getElementById('aggHomeBase').value, themeAway: document.getElementById('aggAwayBase').value,
        totals: [...document.querySelectorAll('.fsm-board .total')].map(node => node.textContent),
        totalVisible: getComputedStyle(document.querySelector('.fsm-board .total-score')).display !== 'none',
        pressed: document.querySelector('#boardAggControls .agg-quick-toggle').getAttribute('aria-pressed'),
        summary: document.querySelector('#boardAggControls .agg-quick-total').textContent,
        unsupported: document.getElementById('boardAggControls').classList.contains('is-unsupported'),
        noticeShown: getComputedStyle(document.querySelector('#boardAggControls .agg-quick-unsupported')).display !== 'none',
        saved: JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => (localStorage.getItem(key) || '').includes('"aggHomeBase"')) || 'null'))
      }));
      assert.deepEqual([result.enabled, result.home, result.away], [true, 2, 2], `${theme}: ${JSON.stringify(result)}`);
      assert.deepEqual([result.themeToggle, result.themeHome, result.themeAway], [true, '2', '2'], `${theme}: theme tab synced`);
      assert.equal(result.pressed, 'true');
      assert.equal(result.summary, '합계 5 : 4');
      assert.equal(result.saved?.aggHomeBase, 2, `${theme}: persisted`);
      assert.equal(result.noticeShown, false, `${theme}: no unsupported notice`);
      assert.equal(result.unsupported, false);
      assert.equal(result.totalVisible, true, `${theme}: aggregate shown`);
      assert.deepEqual(result.totals, ['5', '4'], `${theme}: totals`);

      // 패널은 점수 영역 가운데 아래에 열리고 화면 밖으로 나가지 않는다.
      const geometry = await page.evaluate(() => {
        const panel = document.getElementById('boardAggControls').getBoundingClientRect();
        const main = document.querySelector('.fsm-board .scoreboard-main').getBoundingClientRect();
        const score = document.querySelector('.fsm-board .score-div').getBoundingClientRect();
        return { panelTop: panel.top, panelCenter: (panel.left + panel.right) / 2, scoreCenter: (score.left + score.right) / 2, mainBottom: main.bottom, left: panel.left, right: panel.right };
      });
      assert(geometry.panelTop >= geometry.mainBottom - 1, `${theme}: below board ${JSON.stringify(geometry)}`);
      assert(Math.abs(geometry.panelCenter - geometry.scoreCenter) < 40, `${theme}: centered ${JSON.stringify(geometry)}`);
      assert(geometry.left >= 0 && geometry.right <= 1920, `${theme}: inside viewport`);
      const stage = await page.locator('#boardStageInner').boundingBox();

      // 입력칸에서 숫자를 쳐도 단축키(탭 전환 등)가 동작하지 않는다.
      const before = await page.evaluate(() => document.querySelector('.page.active')?.id);
      await panel.locator('[data-agg-input="home"]').fill('');
      await panel.locator('[data-agg-input="home"]').type('4');
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => state.aggHomeBase), 4, `${theme}: typed value`);
      assert.equal(await page.evaluate(() => document.querySelector('.page.active')?.id), before, `${theme}: no shortcut`);

      // Esc와 바깥 클릭으로 닫힌다.
      await page.keyboard.press('Escape');
      assert.equal(await panel.isHidden(), true, `${theme}: Esc closes`);
      await page.locator('#team-score-left').click();
      await page.mouse.click(5, 600);
      assert.equal(await panel.isHidden(), true, `${theme}: outside click closes`);
      console.log('PASS', theme, 'aggregate quick controls');
    }
    // 합계 미지원 테마도 크기 조절은 열리지만 합계 입력과 표시는 숨깁니다.
    for (const theme of ['pl', 'dfb']) {
      await page.evaluate(theme => { state.aggEnabled = true; applyTheme(theme, null); }, theme);
      await page.waitForFunction(() => !pendingThemeLink);
      await page.evaluate(() => { render(); fsmBoardRender(); });
      await settle(page);
      const panel = page.locator('#boardAggControls');
      await page.locator('#team-score-left').click({ force: true });
      await page.locator('.score-div').click({ force: true });
      await page.locator('#team-score-left').focus().catch(() => {});
      await page.keyboard.press('Enter');
      await settle(page);
      const blocked = await page.evaluate(() => ({
        cursor: getComputedStyle(document.getElementById('team-score-left')).cursor,
        role: document.getElementById('team-score-left').getAttribute('role'),
        tabIndex: document.getElementById('team-score-left').getAttribute('tabindex'),
        totalShown: [...document.querySelectorAll('.fsm-board .total-score')].some(node => getComputedStyle(node).display !== 'none')
      }));
      assert.equal(await panel.isVisible(), true, `${theme}: size menu available`);
      assert.equal(await panel.locator('.agg-quick-toggle').isHidden(), true);
      assert.equal(await panel.locator('[data-agg-input="home"]').isHidden(), true, `${theme}: home aggregate input hidden`);
      assert.equal(await panel.locator('[data-agg-input="away"]').isHidden(), true, `${theme}: away aggregate input hidden`);
      for (const action of ['homePlus', 'homeMinus', 'awayPlus', 'awayMinus']) {
        assert.equal(await panel.locator(`[data-score-action="${action}"]`).isVisible(), true, `${theme}: actual score button visible`);
      }
      assert.equal(await panel.getByRole('checkbox', { name: '승부차기 (PSO)' }).isVisible(), true);
      assert.equal(blocked.role, 'button', `${theme}: size control accessible`);
      assert.equal(blocked.tabIndex, '0');
      assert.equal(blocked.totalShown, false, `${theme}: aggregate hidden even when enabled`);
      console.log('PASS', theme, 'size controls available without aggregate controls');
      await page.keyboard.press('Escape');
    }
    // 지원하는 점수판으로 돌아오면 다시 열린다.
    await page.evaluate(() => applyTheme('cl', null));
    await page.waitForFunction(() => !pendingThemeLink);
    await page.evaluate(() => { render(); fsmBoardRender(); });
    await settle(page);
    await page.mouse.click(1900, 1000);
    await page.locator('#team-score-left').focus();
    await page.keyboard.press('Enter');
    await settle(page);
    assert.equal(await page.locator('#boardAggControls').isVisible(), true, 'cl: menu opens again after leaving unsupported board');
    await page.keyboard.press('Escape');
    for (const side of ['home', 'away']) {
      const name = page.locator(`#${side}Card .team-name .text`);
      const before = await page.locator('#board').evaluate(node => node.getBoundingClientRect().width);
      await page.locator(`#${side}Card`).click();
      const menu = page.locator('#scoreboardTeamEditMenu');
      const menuWidth = await menu.evaluate(node => node.offsetWidth);
      const fullName = menu.locator('input[data-settings-cat="teamName"]');
      const fullNameBefore = await fullName.isChecked();
      await fullName.locator('..').click();
      assert.equal(await page.locator('#settingsBackdrop input[data-settings-cat="teamName"]').isChecked(), !fullNameBefore);
      assert.equal(await menu.evaluate(node => node.offsetWidth), menuWidth, 'name toggle keeps the team menu width');
      await page.evaluate(before => setSetting('teamName', before ? 'long' : 'short'), fullNameBefore);
      await menu.locator('input[type="range"]').fill('70');
      await settle(page);
      assert(await page.locator('#board').evaluate((node, before) => node.getBoundingClientRect().width < before, before));
      assert.equal(await page.locator('#boardScaleRange').inputValue(), '70');
      assert.equal(await menu.locator('output').textContent(), '70%');
      await menu.locator('.fsm-scale-control button').click();
      assert.equal(await menu.locator('input[type="range"]').inputValue(), '85');
      await page.keyboard.press('Escape');
    }
    // 카메라 뷰도 드래그 중 주변 배치를 유지하고 놓을 때 최종 높이를 적용합니다.
    await page.evaluate(() => { activatePage('main-big'); state.boardScale = 50; reapplyBoardScale(); });
    await page.mouse.click(1900, 1000);
    await page.locator('#team-score-left').click();
    const cameraRange = page.locator('#boardAggControls input[type="range"]');
    const cameraBox = await cameraRange.boundingBox();
    const cameraHeight = await page.locator('#boardStageWrap').evaluate(node => node.offsetHeight);
    const cameraBoardWidth = await page.locator('#board').evaluate(node => node.getBoundingClientRect().width);
    await page.mouse.move(cameraBox.x + 7, cameraBox.y + cameraBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(cameraBox.x + cameraBox.width - 7, cameraBox.y + cameraBox.height / 2, { steps: 15 });
    await settle(page);
    assert.equal(await page.locator('#boardStageWrap').evaluate(node => node.offsetHeight), cameraHeight, 'camera surrounding panels stay fixed during drag');
    assert((await page.locator('#board').evaluate(node => node.getBoundingClientRect().width)) > cameraBoardWidth, 'camera board previews scale during drag');
    await page.mouse.up();
    await settle(page);
    assert((await page.locator('#boardStageWrap').evaluate(node => node.offsetHeight)) > cameraHeight, 'camera final height applied after release');
    await cameraRange.fill('50');
    await settle(page);
    assert.equal(await page.locator('#boardStageWrap').evaluate(node => node.offsetHeight), cameraHeight, 'camera height restored at 50%');
    // 같은 프레임의 입력은 합치고, 프레임 전에 놓아도 마지막 값을 보존합니다.
    const burst = await page.evaluate(async () => {
      const range = document.querySelector('#boardAggControls input[type="range"]');
      range.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      const initial = document.getElementById('boardStageInner').style.transform;
      for (const value of [55, 60, 65, 70]) {
        range.value = value;
        range.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const deferred = document.getElementById('boardStageInner').style.transform === initial;
      await new Promise(resolve => requestAnimationFrame(resolve));
      const previewed = document.getElementById('boardStageInner').style;
      // 드래그 중에는 zoom을 그대로 두고 transform만 바꾸므로 둘을 곱한 값이 화면에 보이는 배율이다.
      const preview = Number(previewed.zoom || 1) * Number(previewed.transform.match(/scale\(([\d.]+)\)/)?.[1]);
      range.value = 80;
      range.dispatchEvent(new Event('input', { bubbles: true }));
      finishScoreboardScaleDrag();
      await new Promise(resolve => requestAnimationFrame(resolve));
      const stage = document.getElementById('boardStageInner');
      return { deferred, preview, final: Number(stage.style.zoom), transform: stage.style.transform };
    });
    assert.ok(burst.deferred, 'scale burst waits for the next frame');
    assert.ok(Math.abs(burst.preview - .7) < .001, 'scale burst previews the latest value');
    assert.equal(burst.final, .8, 'release lays out the board at the final scale');
    assert.equal(burst.transform, '', 'release removes the preview transform');
    assert.equal(await page.evaluate(() => {
      const original = window.addEventListener;
      let added = 0;
      window.addEventListener = function(type, ...args) {
        if (type === 'pointerup') added++;
        return original.call(this, type, ...args);
      };
      try {
        for (let i = 0; i < 10; i++) createScoreboardScaleControl('boardScale', 'Scale');
      } finally { window.addEventListener = original; }
      return added;
    }), 0, 'recreating controls must not add global pointerup listeners');
    await page.evaluate(() => {
      // 패널 없는 팀명 메뉴에서도 종료 후 재배율 적용과 저장이 실행되어야 합니다.
      state.boardScale = 65;
      window.fsmScaleDrag = { panel: null, styles: [['left', '0px']] };
      window.dispatchEvent(new PointerEvent('pointerup'));
    });
    assert.equal(await page.evaluate(() => window.fsmScaleDrag), null);
    assert.equal(await page.locator('#boardScaleRange').inputValue(), '65');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('obs-scoreboard-state-v2')).boardScale), 65);

    // 창모드/전체화면의 기본값·수동값·초기화는 각각 저장하고 실제 배율과 모든 입력창을 맞춘다.
    const tablet = await openPage(browser, { dpr: 2, platform: 'Linux', viewport: { width: 1024, height: 768 }, touch: true, mobile: true });
    await tablet.locator('#team-score-left').tap();
    const quick = tablet.locator('#boardAggControls');
    const eventSound = quick.getByRole('checkbox', { name: '신규 이벤트 알림음' });
    const boardSound = quick.getByRole('checkbox', { name: '점수·득점자 알림음' });
    await eventSound.locator('..').tap();
    assert(await eventSound.isChecked());
    assert(!(await boardSound.isChecked()));
    const settings = tablet.locator('#settingsBackdrop');
    await tablet.evaluate(() => openSettingsPopup());
    await tablet.getByRole('button', { name: '설정 검색', exact: true }).tap();
    await tablet.getByRole('searchbox', { name: '설정 검색어' }).fill('알림음');
    const settingEvent = settings.locator('[data-settings-cat="eventSpotlightSound"]');
    const settingBoard = settings.locator('[data-settings-cat="boardFlashSound"]');
    assert(await settingEvent.isChecked());
    assert(!(await settingBoard.isChecked()));
    await settingBoard.locator('..').tap();
    await settingEvent.locator('..').tap();
    await tablet.evaluate(() => closeSettingsPopup());
    if (await quick.isHidden()) await tablet.locator('#team-score-left').tap();
    assert(await boardSound.isChecked());
    assert(!(await eventSound.isChecked()));
    await tablet.close();
    const modes = await openPage(browser, { dpr: 1, platform: 'Win32', viewport: { width: 1920, height: 950 } });
    modes.on('pageerror', error => errors.push(error.message));
    await modes.evaluate(() => { clearPolling(); activatePage('main-big'); });
    const expectScale = async expected => {
      await settle(modes);
      const result = await modes.evaluate(() => {
        const stage = document.getElementById('boardStageInner');
        return { value: getBoardScale(), range: document.getElementById('boardScaleRange').value,
          ratio: stage.getBoundingClientRect().width / stage.offsetWidth,
          menus: [...document.querySelectorAll('.fsm-scale-control input')].map(input => input.value) };
      });
      assert.equal(result.value, expected);
      assert.equal(result.range, String(expected));
      assert(Math.abs(result.ratio - expected / 100) < .002, `rendered scale: ${JSON.stringify(result)}`);
      assert(result.menus.every(value => value === String(expected)));
    };
    const editScale = async value => {
      await modes.evaluate(() => activatePage('theme'));
      await modes.locator('#boardScaleRange').fill(String(value));
      await expectScale(value);
    };
    await expectScale(85);
    await modes.evaluate(() => document.documentElement.requestFullscreen());
    await expectScale(100);
    await editScale(110);
    await modes.evaluate(() => document.exitFullscreen());
    await expectScale(85);
    await editScale(90);
    await modes.evaluate(() => document.documentElement.requestFullscreen());
    await expectScale(110);
    await modes.reload();
    await modes.evaluate(() => { clearPolling(); activatePage('theme'); });
    if (!(await modes.evaluate(() => !!document.fullscreenElement))) {
      await modes.evaluate(() => document.documentElement.requestFullscreen());
    }
    await expectScale(110);
    await modes.locator('#boardScaleReset').click();
    await expectScale(100);
    await modes.evaluate(() => document.exitFullscreen());
    await expectScale(90);
    await modes.locator('#boardScaleReset').click();
    await expectScale(85);
    // 기본값 적용 뒤 85%로 직접 되돌린 전체화면 값은 다음 로드에서도 유지한다.
    await modes.evaluate(() => document.documentElement.requestFullscreen());
    await editScale(85);
    await modes.reload();
    await modes.evaluate(() => { clearPolling(); activatePage('main-big'); });
    if (!(await modes.evaluate(() => !!document.fullscreenElement))) {
      await modes.evaluate(() => document.documentElement.requestFullscreen());
    }
    await expectScale(85);
    await modes.locator('#team-score-left').click();
    await modes.locator('#boardAggControls .fsm-scale-control button').click();
    await expectScale(100);
    await modes.keyboard.press('Escape');
    if (await modes.evaluate(() => !!document.fullscreenElement)) await modes.evaluate(() => document.exitFullscreen());
    await expectScale(85);
    // F11에 쓰이는 display-mode 경로는 모든 테마에서 두 뷰의 배율 전환을 검증한다.
    await modes.evaluate(() => {
      window.testBoardFullscreen = false;
      Object.defineProperty(boardFullscreenMedia, 'matches', { configurable: true, get: () => window.testBoardFullscreen });
    });
    for (const theme of fsmTestThemes()) {
      await modes.evaluate(theme => applyTheme(theme, null), theme);
      await modes.waitForFunction(() => !pendingThemeLink);
      const { contrast, foreign, boardPair } = await modes.evaluate(() => {
        // 추가시간 칸까지 보이는 상태의 점수판 색과 비교한다.
        const previousExtra = [state.extra, state.extraShown];
        state.extra = 3; state.extraShown = true;
        render(); fsmBoardRender();
        // 테마 전환 애니메이션 중간색이 아니라 최종 점수판 색과 비교한다.
        document.getAnimations().forEach(animation => animation.finish());
        const menu = getComputedStyle(document.getElementById('boardAggControls'));
        // 메뉴 배경·글자색은 점수판 요소가 실제로 칠하는 색(배경·글자·테두리·그라디언트) 중에서만 고른다.
        const probe = document.createElement('i');
        document.body.append(probe);
        const rgb = value => { probe.style.color = ''; probe.style.color = value; return getComputedStyle(probe).color; };
        const used = new Set();
        const pairs = new Set();
        const boardParts = [...document.querySelectorAll('#board *')]
          .filter(node => !node.closest('#boardAggControls, #boardPsoControls'));
        for (const node of [document.getElementById('board'), ...boardParts]) {
          for (const pseudo of [null, '::before', '::after']) {
            const style = getComputedStyle(node, pseudo);
            const text = [style.color, style.backgroundColor, style.borderTopColor, style.borderBottomColor,
              style.borderLeftColor, style.borderRightColor, style.backgroundImage].join(' ');
            for (const color of text.match(/rgba?\([^)]*\)/g) || []) used.add(rgb(color));
            if (!pseudo) pairs.add(`${rgb(style.backgroundColor)}|${rgb(style.color)}`);
          }
        }
        const root = getComputedStyle(document.documentElement);
        const [surface, text] = ['--board-menu-surface', '--board-menu-text'].map(name => rgb(root.getPropertyValue(name).trim()));
        const foreign = [surface, text].filter(color => !used.has(color));
        probe.remove();
        [state.extra, state.extraShown] = previousExtra;
        render(); fsmBoardRender();
        return { contrast: teamColorContrastRatio(menu.color, menu.backgroundColor), foreign, boardPair: pairs.has(`${surface}|${text}`) };
      });
      // 글자 대비 4.5:1 이상이거나, 타이머처럼 점수판 한 칸이 실제로 쓰는 배경·글자 조합을 그대로 쓴다
      // (EFL 챔피언십·리그 원·EFL 컵은 타이머 칸 조합).
      assert(contrast >= 4.5 || boardPair, `${theme}: menu text contrast ${contrast}`);
      assert.deepEqual(foreign, [], `${theme}: menu colors not used by the scoreboard`);
      for (const view of ['main-big', 'main-small']) {
        await modes.evaluate(view => activatePage(view), view);
        for (const fullscreen of [true, false]) {
          await modes.evaluate(fullscreen => { window.testBoardFullscreen = fullscreen; window.dispatchEvent(new Event('resize')); }, fullscreen);
          await expectScale(fullscreen ? 100 : 85);
        }
      }
    }
    console.log('PASS scoreboard scale: windowed/fullscreen defaults, separate persistence, reload, both reset controls and all themes/views.');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
