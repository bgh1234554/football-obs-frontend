const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { openPage, settle, pageDelay } = require('../helpers');
const root = path.resolve(__dirname, '../..');

(async () => {
  const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
  try {
    const page = await openPage(browser, { viewport: { width: 1920, height: 1080 }, dpr: 1, platform: 'Win32' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const data = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/1637598-lineup.json'), 'utf8'));
    data.homeLineup.formation = '3-4-3';
    data.events = [{ type: 'Card', detail: 'Yellow Card', elapsed: 10, side: 'home', playerId: 1, playerName: '선수' }];
    data.homeInjuries = [{ playerId: 1, playerName: '부상 선수', reason: 'Injury' }];
    data.awayInjuries = [];
    data.teamStats = [{ side: 'home', totalShots: 4 }, { side: 'away', totalShots: 2 }];
    await page.evaluate(async data => {
      clearPolling();
      setSetting('statCycleAuto', 'off');
      fetchFixture = async () => structuredClone(data);
      await fetchAndApplyFixtureData(data.matchInfo.fixtureId, { silent: true });
      clearPolling(); activatePage('main-small');
    }, data);
    assert.equal(await page.evaluate(() => getSetting('lineupSubNameHighlight')), 'off');
    const substitutionNames = await page.evaluate(() => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const time = { elapsed: 62 };
      const cases = [
        { events: { subIn: { time } } }, { events: { subOut: { time } } },
        { events: { subIn: { time }, subOut: { time } } },
        { events: { subIn: { time }, yellow: {} } }, { events: { subOut: { time }, red: {} } },
        { events: { subOut: { time } }, extra: 'dp-lineup-outscorer' }
      ];
      host.innerHTML = cases.map(({ events, extra }) => buildLineupNodePairHtml(
        { playerId: 999, name: '교체 테스트', number: 7 }, {}, 'home', { left: 50, top: 50 }, extra || '', { events, rating: null }
      ).name).join('');
      const colors = () => [...host.querySelectorAll('.dp-lineup-name')].map(el => getComputedStyle(el).color);
      try {
        const off = colors();
        setSetting('lineupSubNameHighlight', 'on');
        const on = colors();
        const modes = [];
        setSetting('greenscreen', 'on');
        for (const intensity of ['strong', 'purple', 'moderate', 'mild', 'natural']) {
          setSetting('greenscreenIntensity', intensity);
          // 교체 투입 이름에는 현재 강도의 크로마키 문자색 보정을 적용한다.
          const sample = document.createElement('span');
          sample.style.color = chromaSafeText(on[0]);
          host.append(sample);
          modes.push({ actual: colors(), expected: getComputedStyle(sample).color });
          sample.remove();
        }
        setSetting('greenscreen', 'off');
        const restored = colors();
        setSetting('lineupSubNameHighlight', 'off');
        return { off, on, modes, restored, disabled: colors() };
      } finally { host.remove(); }
    });
    assert.equal(substitutionNames.on[0], 'rgb(51, 199, 113)');
    assert.equal(substitutionNames.on[1], 'rgb(244, 181, 181)');
    assert.equal(substitutionNames.on[2], substitutionNames.on[1], 'OUT takes priority after IN');
    for (const index of [3, 4, 5]) assert.equal(substitutionNames.on[index], substitutionNames.off[index], 'cards and OUT contribution column retain their name colors');
    for (const { actual, expected } of substitutionNames.modes) {
      assert.equal(actual[0], expected, 'substitute names use the active chroma text color');
      assert.equal(actual[1], 'rgb(244, 181, 181)');
    }
    assert.deepEqual(substitutionNames.restored, substitutionNames.on);
    assert.deepEqual(substitutionNames.disabled, substitutionNames.off);
    await page.evaluate(() => openSettingsPopup());
    await page.locator('[data-sp-tab="lineup"]').click();
    const nameHighlight = page.locator('input[data-settings-cat="lineupSubNameHighlight"]');
    assert.equal(await nameHighlight.isChecked(), false);
    await nameHighlight.locator('..').click();
    assert.equal(await page.evaluate(() => getSetting('lineupSubNameHighlight')), 'on');
    await nameHighlight.scrollIntoViewIfNeeded();
    await nameHighlight.locator('..').click();
    await page.evaluate(() => closeSettingsPopup());
    const popup = page.getByRole('dialog', { name: '패널 글자 크기' });
    const slider = popup.getByRole('slider', { name: '글자 크기' });
    const change = async value => slider.evaluate((input, value) => { input.value = String(value); input.dispatchEvent(new Event('input', { bubbles: true })); }, value);
    const close = async () => page.mouse.click(page.viewportSize().width - 6, 8);
    // 대시보드 전체화면 기본값과 직접 조정한 값은 일반 화면과 분리해서 저장한다.
    await page.evaluate(() => document.documentElement.requestFullscreen());
    await settle(page);
    assert.deepEqual(await page.evaluate(() => ['lineupNameSize', 'benchInjuryNameSize'].map(getSetting)), [16, 14]);
    assert.equal(await page.evaluate(() => getSetting('lineupTokenScale')), 115);
    await page.evaluate(() => setSetting('lineupTokenScale', 90));
    await page.locator('#benchPanel [data-panel-font]').first().click();
    await change(18);
    const panelTransparency = popup.getByRole('slider', { name: '패널 투명도', exact: true });
    // 연속 드래그 중에는 저장/재렌더 신호 없이 배경만 미리 보고, 놓을 때 한 번 확정한다.
    const drag = await panelTransparency.evaluate(input => {
      const before = getSetting('panelAlpha');
      let changes = 0;
      const listener = event => { if (event.detail.category === 'panelAlpha') changes++; };
      document.addEventListener('settings:change', listener);
      for (const value of [10, 30, 50, 70, 80]) {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const preview = { saved: getSetting('panelAlpha'), changes, alpha: document.documentElement.style.getPropertyValue('--panel-alpha') };
      input.dispatchEvent(new Event('change', { bubbles: true }));
      document.removeEventListener('settings:change', listener);
      return { before, preview, changes, saved: getSetting('panelAlpha') };
    });
    assert.equal(drag.preview.saved, drag.before);
    assert.equal(drag.preview.changes, 0);
    assert.equal(drag.preview.alpha, '0.2');
    assert.equal(drag.changes, 1);
    assert.equal(drag.saved, 80);
    await panelTransparency.fill('65');
    assert.equal(await page.evaluate(() => getSetting('panelAlpha')), 65);
    assert.equal(await page.locator('#settingsBackdrop [data-settings-slider="panelAlpha"]').inputValue(), '65');
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--panel-alpha')), '0.35');
    await page.evaluate(() => setSetting('panelAlpha', 40));
    assert.equal(await panelTransparency.inputValue(), '40');
    await popup.getByRole('button', { name: '패널 투명도 초기화', exact: true }).click();
    assert.equal(await page.evaluate(() => getSetting('panelAlpha') === SETTINGS_DEFAULTS.panelAlpha), true);
    await page.evaluate(() => setSetting('greenscreen', 'on'));
    assert.equal(await panelTransparency.isDisabled(), true);
    await page.evaluate(() => setSetting('greenscreen', 'off'));
    await popup.locator('.panel-font-reset').first().click();
    assert.equal(await page.evaluate(() => getSetting('benchInjuryNameSize')), 14);
    await close();
    await page.evaluate(() => { setSetting('lineupNameSize', 19); setSetting('benchInjuryNameSize', 17); });
    await page.reload();
    await settle(page);
    await page.evaluate(() => activatePage('main-small'));
    assert.deepEqual(await page.evaluate(() => ['lineupNameSize', 'benchInjuryNameSize'].map(getSetting)), [19, 17]);
    assert.equal(await page.evaluate(() => getSetting('lineupTokenScale')), 90);
    await page.evaluate(() => { resetSettingsToDefaults(); clearPolling(); });
    assert.deepEqual(await page.evaluate(() => ['lineupNameSize', 'benchInjuryNameSize'].map(getSetting)), [16, 14]);
    await page.evaluate(() => document.fullscreenElement ? document.exitFullscreen() : undefined);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.evaluate(() => {
      Object.defineProperty(screen, 'height', { configurable: true, value: innerHeight + 100 });
      window.dispatchEvent(new Event('resize'));
    });
    await settle(page);
    assert.deepEqual(await page.evaluate(() => ['lineupNameSize', 'benchInjuryNameSize'].map(getSetting)), [14, 13]);
    assert.equal(await page.evaluate(() => getSetting('lineupTokenScale')), 100);
    await page.evaluate(() => setSetting('lineupTokenScale', 85));

    await page.evaluate(() => {
      Object.defineProperty(screen, 'height', { configurable: true, value: innerHeight });
      window.dispatchEvent(new Event('resize'));
    });
    assert.deepEqual(await page.evaluate(() => ['--lp-name-base-size', '--dp-item-name-size'].map(key => document.documentElement.style.getPropertyValue(key))), ['16px', '14px']);
    await page.evaluate(() => {
      Object.defineProperty(screen, 'height', { configurable: true, value: innerHeight + 100 });
      setSetting('lineupNameSize', 18);
      Object.defineProperty(screen, 'height', { configurable: true, value: innerHeight });
    });
    assert.equal(await page.evaluate(() => getSetting('lineupNameSize')), 18);
    assert.equal(await page.evaluate(() => getSetting('lineupTokenScale')), 115);
    await page.evaluate(() => {
      setSetting('lineupTokenScale', 90);
      resetPanelFontSetting('lineupTokenScale');
    });
    assert.equal(await page.evaluate(() => getSetting('lineupTokenScale')), 115);
    await page.evaluate(() => {
      Object.defineProperty(screen, 'height', { configurable: true, value: innerHeight + 100 });
    });
    assert.equal(await page.evaluate(() => getSetting('lineupTokenScale')), 85);
    await page.evaluate(() => {
      Object.defineProperty(screen, 'height', { configurable: true, value: innerHeight });
      setSetting('lineupTokenScale', 100);
    });
    await page.evaluate(() => {
      Object.defineProperty(screen, 'height', { configurable: true, value: innerHeight + 100 });
      resetSettingsToDefaults();
      window.dispatchEvent(new Event('resize'));
    });
    await page.evaluate(async data => {
      setSetting('statCycleAuto', 'off');
      fetchFixture = async () => structuredClone(data);
      await fetchAndApplyFixtureData(data.matchInfo.fixtureId, { silent: true });
      clearPolling(); activatePage('main-small');
    }, data);
    // 선수명 크기와 라벨·아이콘의 배율이 함께 바뀌어야 한다.
    const eventMetrics = () => page.locator('.lp-events-s .ev-row:has(.ev-icon)').first().evaluate(row => {
      const font = selector => parseFloat(getComputedStyle(row.querySelector(selector)).fontSize);
      const icon = row.querySelector('.ev-icon > .football-icon').getBoundingClientRect();
      return { label: font('.ev-label'), time: font('.ev-time'), iconWidth: icon.width, iconHeight: icon.height };
    });
    const baseSize = await page.evaluate(() => getSetting('eventNameSize'));
    const baseMetrics = await eventMetrics();
    await page.locator('.lp-events-s .ev-title').click();
    const largerSize = Number(await slider.getAttribute('max'));
    await change(largerSize);
    const largerMetrics = await eventMetrics();
    for (const key of Object.keys(baseMetrics)) {
      assert(Math.abs(largerMetrics[key] / baseMetrics[key] - largerSize / baseSize) < 0.02, `${key} follows event font scale`);
    }
    await popup.getByRole('button', { name: '초기화', exact: true }).click();
    await close();
    for (const [selector, category] of [
      ['.lp-events-s .ev-title', 'eventNameSize'],
      ['.lp-stat-s .st-title-bar', 'statsNameSize'],
      ['#benchPanel .dp-title', 'benchInjuryNameSize'],
      ['#injuryPanel .dp-title', 'benchInjuryNameSize'],
    ]) {
      await page.locator(selector).click();
      assert(await popup.isVisible(), selector);
      const nameSetting = category === 'benchInjuryNameSize' ? 'roster' : category === 'eventNameSize' ? 'event' : null;
      if (nameSetting) {
        assert.equal(await popup.locator('.sp-label-sub').count(), 0);

        const toggle = popup.locator(`input[data-settings-cat="${nameSetting}"]`);
        const before = await toggle.isChecked();
        await toggle.locator('..').click();
        assert.equal(await page.locator(`#settingsBackdrop input[data-settings-cat="${nameSetting}"]`).isChecked(), !before);
        await page.evaluate(({ category, before }) => setSetting(category, before ? getSwitchSides(category).on : getSwitchSides(category).off), { category: nameSetting, before });
        assert.equal(await toggle.isChecked(), before);
      }
      const range = page.locator(`input[data-settings-slider="${category}"]`);
      assert.equal(await slider.getAttribute('min'), await range.getAttribute('min'));
      assert.equal(await slider.getAttribute('max'), await range.getAttribute('max'));
      const before = Number(await slider.inputValue());
      await slider.focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await range.inputValue(), String(before + 1));
      assert.equal(await popup.locator('output').first().textContent(), `${before + 1}px`);
      await popup.getByRole('button', { name: '초기화', exact: true }).click();
      assert.equal(await slider.inputValue(), String(await page.evaluate(category => SETTINGS_DEFAULTS[category], category)));
      await close();
      assert.equal(await popup.count(), 0);
    }
    // 제목 주변 필터는 기존 기능을 유지한다.
    await page.locator('.lp-events-s .ev-filter-btn').first().click();
    assert.equal(await popup.count(), 0);
    await page.keyboard.press('Escape');
    // 닫을 때 현재 내용 기준 높이를 다시 맞추며, 창이 사라진 뒤에도 값은 유지된다.
    await page.locator('#benchPanel .dp-title').click();
    await change(18);
    await close();
    await settle(page);
    assert.equal(await page.evaluate(() => getSetting('benchInjuryNameSize')), 18);
    assert(await page.locator('#benchPanel').evaluate(panel => {
      const split = panel.querySelector('.dp-split');
      return split.clientHeight > 0 && split.getBoundingClientRect().bottom <= panel.getBoundingClientRect().bottom;
    }), 'bench list remains inside the recalculated panel');
    // 작은 캠 하프라인은 선수 노드를 피해 누를 수 있어야 한다.
    const smallLine = page.locator('.layout-small .dp-lineup-marking-midline');
    await smallLine.click({ position: { x: 10, y: 1 } });
    assert.equal(Number(await slider.getAttribute('max')), await page.evaluate(() => LINEUP_NAME_SIZE_MAX));
    assert.equal(await popup.locator('.panel-font-heading').first().textContent(), '선발 라인업 이름 크기');
    // 바둑알과 아이콘은 아래 끝을 고정하고 모두 같은 배율로 바뀐다.
    const tokenSlider = popup.getByRole('slider', { name: '선발 라인업 선수 크기' });
    assert.equal(await tokenSlider.getAttribute('min'), '75');
    assert.equal(await tokenSlider.getAttribute('max'), '150');
    const geometry = () => page.evaluate(() => [...document.querySelectorAll('.layout-small .dp-lineup-node')].map(node => {
      const r = node.getBoundingClientRect();
      return { bottom: r.bottom, width: r.width, scale: getComputedStyle(node).getPropertyValue('--lp-token-scale') };
    }));
    const originalTokens = await geometry();
    await tokenSlider.evaluate(input => { input.value = '75'; input.dispatchEvent(new Event('input', { bubbles: true })); });
    await settle(page);
    const smallTokens = await geometry();
    smallTokens.forEach((node, i) => {
      assert(Math.abs(node.bottom - originalTokens[i].bottom) < 0.1);
      assert(Math.abs(node.width / originalTokens[i].width - 0.75) < 0.01);
    });
    await tokenSlider.evaluate(input => { input.value = '150'; input.dispatchEvent(new Event('input', { bubbles: true })); });
    await settle(page);
    assert(await page.evaluate(() => Number(getSetting('lineupTokenScale')) <= Math.floor(lpGetTokenScaleLimit() * 100 + 0.01)));
    assert.equal(new Set((await geometry()).map(node => node.scale)).size, 1);
    // 카메라 뷰의 부착 라벨은 화면 경계, 원은 피치 경계로 제한하고 팀명은 계산에서 제외한다.
    const cameraBounds = await page.evaluate(() => {
      activatePage('main-big');
      const node = document.querySelector('.layout-big .dp-lineup-node');
      const badge = document.createElement('span');
      badge.className = 'dp-node-badge dp-node-sub-in';
      badge.textContent = "→73'";
      node.appendChild(badge);
      const initial = lpGetTokenScaleLimit();
      const chips = [...document.querySelectorAll('.layout-big .dp-lineup-team-chip, .layout-big .dp-lineup-team-name-tag')];
      const styles = chips.map(el => el.style.display);
      chips.forEach(el => { el.style.display = 'none'; });
      const withoutTeams = lpGetTokenScaleLimit();
      chips.forEach((el, i) => { el.style.display = styles[i]; });
      const item = lpTokenGeometry()[0];
      const mark = item.parts.find(p => p.bounds.left === 0 && p.bounds.right === document.documentElement.clientWidth);
      const circle = item.parts.find(p => p.bounds === item.bounds);
      const visibleOverflow = getComputedStyle(node.closest('.dp-lineup-vertical-pitch')).overflow;
      const result = { initial, withoutTeams, screen: !!mark, pitch: !!circle, visibleOverflow };
      badge.remove(); activatePage('main-small');
      return result;
    });
    assert.equal(cameraBounds.initial, cameraBounds.withoutTeams, 'team labels never constrain player size');
    assert(cameraBounds.screen && cameraBounds.pitch, 'badges and circles use separate boundaries');
    assert.equal(cameraBounds.visibleOverflow, 'visible', 'camera badges can extend beyond pitch');
    const substitutionLayers = await page.evaluate(() => {
      activatePage('main-big');
      const pitch = document.querySelector('.layout-big .dp-lineup-vertical-pitch');
      const host = document.createElement('div');
      host.style.cssText = 'position:absolute;left:80px;top:80px;width:200px;height:120px;z-index:20';
      pitch.appendChild(host);
      const results = [];
      try {
        for (const kind of ['subIn', 'subOut']) {
          const labeled = buildLineupNodePairHtml({ playerId: 991, number: 1, name: '교체 선수' }, {}, 'home', { left: 60, top: 50 }, '', { events: { [kind]: { time: { elapsed: 62 } } }, rating: null });
          const neighbor = buildLineupNodePairHtml({ playerId: 992, number: 2, name: '옆 선수' }, {}, 'home', { left: 40, top: 50 }, '', { events: {}, rating: null });
          for (const reverse of [false, true]) {
            host.innerHTML = reverse ? neighbor.circle + labeled.circle : labeled.circle + neighbor.circle;
            const badge = host.querySelector('.dp-node-sub-in, .dp-node-sub-out');
            const circle = host.querySelector('[data-player-id="992"] .dp-lineup-circle');
            badge.style.pointerEvents = circle.style.pointerEvents = 'auto';
            const a = badge.getBoundingClientRect(), b = circle.getBoundingClientRect();
            const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
            const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
            results.push(right > left && bottom > top && !!document.elementFromPoint((left + right) / 2, (top + bottom) / 2)?.closest('.dp-node-sub-in, .dp-node-sub-out'));
          }
        }
      } finally { host.remove(); activatePage('main-small'); }
      return results;
    });
    assert(substitutionLayers.every(Boolean), 'IN/OUT labels paint above neighboring circles in either DOM order');
    await smallLine.click({ position: { x: 10, y: 1 } });
    // 경계 가까이 있는 선수 하나가 전체 확대 한도를 결정한다.
    const clipping = await page.evaluate(() => {
      const node = document.querySelector('.layout-small .dp-lineup-node');
      const top = node.style.top;
      node.style.top = '5px';
      setSetting('lineupTokenScale', 150);
      const scale = Number(getComputedStyle(node).getPropertyValue('--lp-token-scale'));
      const geometry = lpTokenGeometry();
      const inside = geometry.every(a => a.parts.every(p => a.x + p.left * scale >= a.bounds.left - 0.01
        && a.x + p.right * scale <= a.bounds.right + 0.01
        && a.bottom + p.top * scale >= a.bounds.top - 0.01
        && a.bottom + p.bottom * scale <= a.bounds.bottom + 0.01));
      node.style.top = top;
      setSetting('lineupTokenScale', 100);
      return { scale, inside };
    });
    assert(clipping.scale < 1 && clipping.inside, 'all tokens and icons stop before any clipping boundary');
    await page.evaluate(() => setSetting('lineupTokenScale', 100));
    assert.equal(await popup.locator('.sp-label-sub').count(), 0);
    const hideFormation = popup.getByRole('checkbox', { name: '포메이션 설정 버튼', exact: true });
    // 공간이 부족한 메뉴는 행을 줄이지 않고 마지막 설정까지 내부 스크롤로 접근한다.
    await popup.evaluate(el => { el.style.maxHeight = '180px'; pmClampPopupToViewport(el); });
    await popup.getByRole('checkbox', { name: '선수 얼굴 표시' }).locator('..').scrollIntoViewIfNeeded();
    assert(await popup.evaluate(el => el.scrollHeight > el.clientHeight && el.scrollTop > 0), 'quick menu scroll reaches the last setting');
    const scrollBounds = await popup.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight;
    });
    assert(scrollBounds, 'scrollable quick menu remains inside the viewport');
    await popup.evaluate(el => { el.style.removeProperty('max-height'); el.scrollTop = 0; pmClampPopupToViewport(el); });
    assert.equal(await hideFormation.isChecked(), true);
    assert.equal(await popup.locator('.quick-setting-row').last().getByRole('checkbox').getAttribute('aria-label'), '선수 얼굴 표시');
    assert.equal(await popup.locator('[data-settings-cat="splitLineup"]').count(), 0);
    assert(await page.locator('[data-formation-edit]').count() > 0);
    await hideFormation.locator('..').click();
    assert.equal(await page.evaluate(() => getSetting('lineupShowFormationButton')), 'off');
    assert.equal(await page.locator('[data-formation-edit]').evaluateAll(buttons => buttons.every(button => getComputedStyle(button).display === 'none')), true);
    await page.evaluate(() => setSetting('lineupShowFormationButton', 'on'));
    assert.equal(await hideFormation.isChecked(), true);
    assert.equal(await page.locator('[data-formation-edit]').evaluateAll(buttons => buttons.every(button => getComputedStyle(button).display !== 'none')), true);
    for (const category of ['lineup', 'lineupHideInitial', 'lineupSubNameHighlight', 'lineupShowOutScorers', 'lineupNode']) {
      const toggle = popup.locator(`input[data-settings-cat="${category}"]`);
      const setting = page.locator(`#settingsBackdrop input[data-settings-cat="${category}"]`);
      const before = await toggle.isChecked();
      await toggle.locator('..').click();
      assert.equal(await setting.isChecked(), !before);
      await page.evaluate(category => {
        const { off, on } = getSwitchSides(category);
        setSetting(category, getSetting(category) === on ? off : on);
      }, category);
      assert.equal(await toggle.isChecked(), before);
    }
    await change(20);
    assert.equal(await page.evaluate(() => getSetting('lineupNameSize')), 20);
    await close();
    // 하프라인이 선수와 겹쳐도 양쪽 터치라인에서 같은 메뉴를 열 수 있습니다.
    for (const side of ['left', 'right', 'top', 'bottom']) {
      const line = page.locator(`.layout-small .dp-lineup-touchline.is-${side}`);
      const box = await line.boundingBox();
      const position = ['top', 'bottom'].includes(side) ? { x: box.width / 2, y: 6 } : { x: 6, y: 35 };
      await line.click({ position });
      assert(await popup.locator('.sp-row:has(input[data-settings-cat="lineup"])').isVisible());
      const transparency = popup.getByRole('slider', { name: '라인업 투명도', exact: true });
      await transparency.fill('70');
      assert.equal(await page.evaluate(() => getSetting('pitchAlpha')), 70);
      assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--lp-pitch-alpha')), '0.3');
      assert.equal(await page.locator('#settingsBackdrop [data-settings-slider="pitchAlpha"]').inputValue(), '70');
      await page.evaluate(() => setSetting('pitchAlpha', 35));
      assert.equal(await transparency.inputValue(), '35');
      await popup.getByRole('button', { name: '라인업 투명도 초기화', exact: true }).click();
      assert.equal(await page.evaluate(() => getSetting('pitchAlpha') === SETTINGS_DEFAULTS.pitchAlpha), true);
      if (['left', 'right'].includes(side)) {
        const menu = await popup.boundingBox();
        assert(Math.abs(menu.y - (box.y + position.y)) < 15, 'menu opens near the clicked point on a long boundary');
      }
      await close();
    }
    // F11처럼 너비는 같고 높이만 달라져도 네 칼럼이 화면 너비를 모두 채운다.
    await page.setViewportSize({ width: 1920, height: 950 });
    const rightGap = () => {
      const layout = document.querySelector('.layout-small');
      const last = layout.querySelector('.lp-cam-chat');
      return layout.getBoundingClientRect().right - last.getBoundingClientRect().right - (parseFloat(getComputedStyle(layout).paddingRight) || 0);
    };
    // 창 크기 변경 뒤 칼럼 재계산은 예약 작업이라 끝날 때까지 기다린다(시간 초과면 아래 검사가 실제 값을 보여 준다).
    await page.waitForFunction(`Math.abs((${rightGap})()) < 2`, null, { timeout: 3000 }).catch(() => {});
    const gap = await page.evaluate(rightGap);
    assert(Math.abs(gap) < 2, `height-only resize must not leave an unused right margin: ${gap}`);
    await page.evaluate(() => activatePage('main-big'));
    await settle(page);
    const lines = page.locator('.layout-big .dp-lineup-marking-midline');
    assert.equal(await lines.count(), 2);
    for (let i = 0; i < 2; i++) {
      // 3-4-3에서 하프라인을 덮는 선수는 그대로 누를 수 있게 두고, 키보드 진입도 확인합니다.
      await lines.nth(i).focus();
      await page.keyboard.press('Enter');
      assert.deepEqual(await popup.locator('input[type="checkbox"]').evaluateAll(inputs => inputs.map(input => input.dataset.settingsCat)),
        ['lineup', 'lineupHideInitial', 'lineupSubNameHighlight', 'lineupShowOutScorers', 'lineupShowFormationButton', 'lineupNode', 'splitLineup', 'bigLineupVisible']);
      await change(19 + i);
      assert.equal(await page.evaluate(() => getSetting('lineupNameSize')), 19 + i);
      await close();
    }
    for (const side of ['left', 'right', 'top', 'bottom']) {
      const line = page.locator(`.layout-big .dp-lineup-touchline.is-${side}`).first();
      const box = await line.boundingBox();
      await line.click({ position: ['top', 'bottom'].includes(side) ? { x: box.width / 2, y: 6 } : { x: 6, y: 35 } });
      assert(await popup.isVisible());
      await close();
    }
    // 분할을 끈 큰 캠에서도 같은 하프라인 편집기를 사용한다.
    await lines.first().focus();
    await page.keyboard.press('Enter');
    const splitToggle = popup.getByRole('checkbox', { name: '라인업 분할' });
    await splitToggle.locator('..').click();
    assert.equal(await page.locator('#settingsBackdrop [data-settings-cat="splitLineup"]').isChecked(), false);
    await close();
    await settle(page);
    assert.equal(await lines.count(), 1);
    await lines.first().focus();
    await page.keyboard.press('Enter');
    assert(await popup.isVisible());
    assert.equal(await splitToggle.isChecked(), false);
    await page.evaluate(() => setSetting('splitLineup', 'on'));
    assert.equal(await splitToggle.isChecked(), true);
    assert.equal(await lines.count(), 2);
    await splitToggle.locator('..').click();
    await page.keyboard.press('Escape');
    assert.equal(await popup.count(), 0);
    // 큰 캠의 순환 패널 제목도 같은 설정으로 연결된다.
    for (const mode of ['events', 'stats', 'bench_home', 'bench_away', 'injuries', 'match_info']) {
      await page.evaluate(mode => { _lpStatCycle.mode = mode; lpStatUpdateVisibility(); }, mode);
      const heading = page.locator('.layout-big .lp-stat [data-panel-font]:visible').first();
      if (mode.startsWith('bench_')) await heading.locator('[data-long-name]').click();
      else await heading.click();
      assert(await popup.isVisible(), mode);
      const category = await page.evaluate(mode => _STAT_CYCLE_AUTO_SETTING_KEY[mode], mode);
      assert.equal(await popup.getByRole('checkbox', {name:'패널 순환에 포함'}).getAttribute('data-settings-cat'), category);
      await close();
    }
    await page.evaluate(() => document.documentElement.requestFullscreen());
    await settle(page);
    await page.locator('.layout-big .dp-lineup-touchline.is-right').first().click({ position: { x: 6, y: 35 } });
    await change(20);
    assert.equal(await popup.evaluate(node => node.parentElement === document.fullscreenElement), true);
    await page.evaluate(() => document.exitFullscreen());
    await settle(page);
    assert.equal(await popup.count(), 0);
    assert.equal(await page.evaluate(() => getSetting('lineupNameSize')), 20);
    // 신규 이벤트 알림도 클릭 메뉴에서 같은 배율을 조절하고, 알림 종료 뒤에도 메뉴를 유지한다.
    await page.evaluate(() => {
      activatePage('main-big'); setSetting('eventSpotlight', 'board');
      const source = document.createElement('div'); source.innerHTML = '<div class="ev-list"></div>';
      evSpotlightAfterRender('scale-menu-test', [source]);
      source.firstChild.append(evCreateRow({ type: 'Goal', detail: 'Normal Goal', side: 'home', playerName: '테스트 선수', elapsed: 88 }, { matchInfo: { status: '2H', elapsed: 88 } }, 'scale-menu-goal'));
      evSpotlightMarkNewEvents(); evSpotlightAfterRender('scale-menu-test', [source]);
    });
    await page.locator('.ev-spotlight.is-visible').click();
    const spotlightMenu = page.getByRole('dialog', { name: '신규 이벤트 표시 크기', exact: true });
    const spotlightScale = spotlightMenu.getByRole('slider', { name: '신규 이벤트 표시 크기', exact: true });
    await spotlightScale.fill('150');
    assert.equal(await page.evaluate(() => getSetting('eventSpotlightScale')), 150);
    assert.equal(await page.locator('[data-settings-slider="eventSpotlightScale"]').inputValue(), '150');
    assert.equal(await spotlightMenu.locator('output').textContent(), '150%');
    await page.locator('.ev-spotlight').waitFor({ state: 'hidden', timeout: 7000 });
    assert(await spotlightMenu.isVisible());
    await spotlightMenu.getByRole('button', { name: '초기화', exact: true }).click();
    // 초기화는 창모드 100%, 전체화면 125%로 돌아간다.
    assert.equal(await page.evaluate(() => getSetting('eventSpotlightScale')), await page.evaluate(() => isScreenFullscreen()) ? 125 : 100);
    await page.keyboard.press('Escape');
    assert.equal(await spotlightMenu.count(), 0);
    assert.deepEqual(errors, []);
    await page.reload();
    await settle(page);
    assert.equal(await page.locator('input[data-settings-slider="lineupNameSize"]').inputValue(), '20');
    // 두 뷰의 스탯 초기화 높이는 글씨 크기와 무관하고 글씨 설정은 보존한다.
    for (const view of ['main-small', 'main-big']) {
      await page.evaluate(view => activatePage(view), view);
      await settle(page);
      await page.evaluate(() => resetPanelFontSetting('statsNameSize'));
      // 대시보드는 전체화면(창 높이 = 화면 높이)일 때 전체화면 기본값 16px을 쓴다.
      const defaultSize = view === 'main-big' || await page.evaluate(() => isDashboardFullscreen()) ? 16 : 12;
      assert.equal(await page.evaluate(() => getSetting('statsNameSize')), defaultSize);
      assert.equal(await page.locator('input[data-settings-slider="statsNameSize"]').inputValue(), String(defaultSize));
      await page.evaluate(() => setSetting('statsNameSize', 18));
      assert.equal(await page.evaluate(() => getSetting('statsNameSize')), 18);
      const heights = await page.evaluate(() => {
        const panel = document.querySelector('#page-main-small.active .lp-stat-s, #page-main-big.active .lp-stat');
        const reset = () => {
          if (document.querySelector('#page-main-small.active')) resetSmallStatsHeight();
          else {
            localStorage.removeItem(BIG_CHAT_FRACTION_KEY);
            localStorage.removeItem(BIG_CHAT_H_KEY);
            localStorage.removeItem(BIG_STAT_H_KEY);
            applyStoredBigPanelHeights();
          }
          return panel.getBoundingClientRect().height;
        };
        setSetting('statsNameSize', 12);
        const baseline = reset();
        setSetting('statsNameSize', STATS_NAME_SIZE_MAX);
        const enlarged = reset();
        const font = getSetting('statsNameSize');
        setSetting('statsNameSize', 12);
        return { baseline, enlarged, font, max: STATS_NAME_SIZE_MAX };
      });
      assert(heights.baseline > 0);
      assert(Math.abs(heights.baseline - heights.enlarged) < 1, JSON.stringify({ view, ...heights }));
      assert.equal(heights.font, heights.max);
    }
    // 큰 글씨의 미출전 사유는 읽을 수 있는 비율을 유지하고, 좁으면 다음 줄을 사용한다.
    await page.evaluate(() => { activatePage('main-big'); _lpStatCycle.mode = 'injuries'; lpStatUpdateVisibility(); });
    await settle(page);
    await page.evaluate(() => resetPanelFontSetting('benchInjuryNameSize'));
    assert.equal(await page.evaluate(() => getSetting('benchInjuryNameSize')), 16);
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--dp-item-name-size')), '16px');
    await page.evaluate(() => setSetting('benchInjuryNameSize', 18));
    assert.equal(await page.evaluate(() => getSetting('benchInjuryNameSize')), 18);
    await page.evaluate(() => {
      resetPanelFontSetting('benchInjuryNameSize');
      Object.defineProperty(screen, 'height', { configurable: true, value: innerHeight + 100 });
      activatePage('main-small');
    });
    assert.equal(await page.evaluate(() => getSetting('benchInjuryNameSize')), 13);
    await page.evaluate(() => activatePage('main-big'));
    const reasonFits = await page.evaluate(() => {
      const panel = document.querySelector('[data-injury-cycle-panel]');
      const original = panel.innerHTML;
      const results = [];
      for (const size of [13, 18, 21]) {
        setSetting('benchInjuryNameSize', size);
        for (const width of [220, 290, 330]) {
          panel.innerHTML = `<div style="width:${width}px">${buildInjuryListHtml([
            { playerId: 987001, name: '에밀리아노 마르티네스', number: 1, reason: 'Special Leave', type: 'Missing Fixture' },
            { playerId: 987002, name: '리스 제임스', number: 24, reason: 'Knee Injury', type: 'Missing Fixture' }
          ], true, { inlineReason: true })}</div>`;
          fitInjuryReasons(panel);
          for (const label of panel.querySelectorAll('.dp-item-name')) {
            const reason = label.querySelector('.ic-reason');
            results.push({
              size, width,
              ratio: parseFloat(getComputedStyle(reason).fontSize) / parseFloat(getComputedStyle(label).fontSize),
              overflow: label.scrollWidth - label.clientWidth,
              newline: label.classList.contains('ic-reason-newline')
            });
          }
        }
      }
      panel.innerHTML = original;
      return results;
    });
    for (const result of reasonFits) {
      assert(result.ratio >= 8 / 13 - 0.01, JSON.stringify(result));
      assert(result.overflow <= 1, JSON.stringify(result));
    }
    assert(reasonFits.some(result => result.size === 21 && result.newline), 'large names move reasons to a readable new line');
    // 패널 폭을 유지한 채 높이만 줄여 스크롤바가 생겨도 실제 명단 폭으로 다시 피팅한다.
    const scrollFits = await page.evaluate(async () => {
      const panel = document.createElement('div');
      panel.style.cssText = 'position:fixed;left:0;top:0;width:270px';
      panel.innerHTML = `<div class="dp-list" style="height:600px;overflow-y:auto">${buildInjuryListHtml(
        Array.from({ length: 8 }, (_, i) => ({ playerId: 987100 + i, name: '에밀리아노 마르티네스', number: i + 1, reason: 'Knee Injury', type: 'Missing Fixture' })),
        true, { inlineReason: true })}</div>`;
      document.body.append(panel);
      const original = window.fitInjuryReasons;
      let calls = 0;
      window.fitInjuryReasons = function (...args) { calls++; return original.apply(this, args); };
      const wait = async () => { for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame); };
      try {
        queueFitInjuryReasons(panel);
        await wait();
        const list = panel.firstElementChild;
        const results = [];
        for (const height of [60, 600]) {
          const before = { width: list.clientWidth, calls, panelWidth: panel.clientWidth };
          list.style.height = `${height}px`;
          await wait();
          const html = list.innerHTML;
          original(panel);
          results.push({ changedWidth: before.width !== list.clientWidth, refitted: calls > before.calls,
            samePanelWidth: before.panelWidth === panel.clientWidth, freshMatches: html === list.innerHTML,
            scrolling: list.scrollHeight > list.clientHeight,
            fits: [...list.querySelectorAll('.dp-item-name')].every(label => label.scrollWidth <= label.clientWidth + 1) });
        }
        return results;
      } finally {
        window.fitInjuryReasons = original;
        panel.remove();
      }
    });
    assert.deepEqual(scrollFits.map(result => result.scrolling), [true, false]);
    for (const result of scrollFits) {
      assert(result.changedWidth && result.refitted && result.samePanelWidth, JSON.stringify(result));
      assert(result.freshMatches && result.fits, JSON.stringify(result));
    }
    // 경기 정보와 상대전적도 제목 메뉴·설정 슬라이더·저장을 공유한다.
    await page.evaluate(() => {
      applyHthPanel({ matches: [{
        fixtureId: 999001, date: '2025-01-01T12:00:00Z', status: 'PEN',
        homeTeamId: 1, awayTeamId: 2,
        homeTeamName: '첼시', awayTeamName: '토트넘 홋스퍼',
        homeTeamLogo: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
        awayTeamLogo: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
        homeScore: 2, awayScore: 2, homePenaltyScore: 5, awayPenaltyScore: 4,
        leagueName: '긴 대회 이름 테스트', venueName: '긴 경기장 이름 테스트'
      }] }, lineupPanelState.lastFixture);
    });
    for (const [mode, category, selector, content] of [
      ['match_info', 'matchInfoNameSize', '.mi-panel-title', '.mi-value'],
      ['hth', 'hthNameSize', '[data-hth-panel] .ev-title', '.hth-team-name']
    ]) {
      await page.evaluate(mode => { _lpStatCycle.mode = mode; lpStatUpdateVisibility(); }, mode);
      await settle(page);
      const heading = page.locator(`.layout-big ${selector}`).first();
      await heading.click();
      assert.equal(await popup.getAttribute('data-category'), category);
      const initial = await page.locator(`.layout-big ${content}`).first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
      await change(21);
      assert.equal(await page.locator(`input[data-settings-slider="${category}"]`).inputValue(), '21');
      const enlarged = await page.locator(`.layout-big ${content}`).first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
      assert(enlarged > initial);
      await close();
      for (const width of [250, 460]) {
        const geometry = await page.evaluate(({ width, mode }) => {
          const panel = document.querySelector('.layout-big .lp-stat');
          applyBigColWidth(panel.closest('.layout-big'), width);
          panel.style.width = `${width}px`;
          hthCheckMetaWrap();
          const body = panel.querySelector(mode === 'hth' ? '.hth-list' : '.mi-body');
          const teams = [...body.querySelectorAll('.hth-team-side')].map(team => {
            const name = team.querySelector('.hth-team-name').getBoundingClientRect();
            const logo = team.querySelector('.hth-logo-box').getBoundingClientRect();
            return { overlapY: Math.min(name.bottom, logo.bottom) - Math.max(name.top, logo.top),
              overlapX: Math.min(name.right, logo.right) - Math.max(name.left, logo.left) };
          });
          return { width: body.clientWidth, overflow: body.scrollWidth - body.clientWidth, teams };
        }, { width, mode });
        assert(geometry.width > 0);
        assert(geometry.overflow <= 1, JSON.stringify({ mode, width, ...geometry }));
        for (const team of geometry.teams) {
          assert(team.overlapY > 0 && team.overlapX <= 0, JSON.stringify({ width, team }));
        }
        if (mode === 'hth') {
          const words = await page.locator('.layout-big .hth-team-away .hth-team-name').first().evaluate(label => {
            const text = label.firstChild;
            return label.textContent.split(' ').map(word => {
              const start = label.textContent.indexOf(word);
              const range = document.createRange();
              range.setStart(text, start); range.setEnd(text, start + word.length);
              return range.getClientRects().length;
            });
          });
          // 아주 좁은 영역에서는 긴 단어도 나눌 수 있지만, 충분한 폭에서는 단어를 보존한다.
          if (width === 460) assert(words.every(lines => lines === 1), JSON.stringify(words));
        }
      }
      if (mode === 'hth') {
        const fallback = await page.evaluate(async () => {
          setSetting('teamName', 'long');
          const list = document.querySelector('.layout-big .hth-list');
          const row = hthCreateRow({
            homeTeamName: '아주 긴 홈팀 정식 전체 이름 테스트', awayTeamName: '아주 긴 원정팀 정식 전체 이름 테스트',
            homeTeamId: 901, awayTeamId: 902,
            homeScore: 10, awayScore: 11
          }, { matchInfo: { homeTeamId: 902, awayTeamId: 901, homeTeamNameShort: '원정', awayTeamNameShort: '홈팀' } });
          list.append(row);
          row.style.width = '300px';
          hthCheckMetaWrap();
          const narrow = [...row.querySelectorAll('.hth-team-name')].map(el => el.textContent);
          row.style.width = '1200px';
          hthCheckMetaWrap();
          const restored = [...row.querySelectorAll('.hth-team-name')].every(el => el.textContent === el.dataset.longName);
          setSetting('teamName', 'short');
          await new Promise(requestAnimationFrame);
          const shortMode = [...row.querySelectorAll('.hth-team-name')].map(el => el.textContent);
          const initialShort = hthCreateRow({ homeTeamName: '정식 홈 이름', homeTeamNameShort: '홈', awayTeamName: '정식 원정 이름' }, {});
          const shortFallback = [...initialShort.querySelectorAll('.hth-team-name')].map(el => el.textContent);
          setSetting('teamName', 'long');
          await new Promise(requestAnimationFrame);
          row.style.width = '300px';
          row.querySelectorAll('.hth-team-name').forEach(el => { el.dataset.shortName = el.dataset.longName; });
          hthCheckMetaWrap();
          const capped = [...row.querySelectorAll('.hth-team-name')].every(el => {
            const range = document.createRange(); range.selectNodeContents(el);
            return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size <= 3
              && el.textContent === el.dataset.longName;
          });
          row.remove();
          return { narrow, restored, capped, shortMode, shortFallback };
        });
        assert.deepEqual(fallback.narrow, ['홈팀', '원정']);
        assert.deepEqual(fallback.shortMode, ['홈팀', '원정'], '풀네임 OFF는 넓은 패널에서도 단축명을 사용');
        assert.deepEqual(fallback.shortFallback, ['홈', '정식 원정 이름'], '단축명이 없으면 원래 이름을 사용');
        assert(fallback.restored, '넓어진 패널은 풀네임을 복원해야 한다');
        assert(fallback.capped, '단축명도 길면 풀네임을 최대 세 줄로 축소해야 한다');
        const cycleButton = page.locator('.layout-big .lp-stat-cycle-btn').first();
        await cycleButton.hover();
        const choices = page.locator('.lp-stat-mode-choices');
        await pageDelay(page, 200);
        assert.equal(await choices.count(), 0, '0.5초 전에 목록이 나타나면 안 된다');
        await choices.waitFor({ state: 'visible' });
        const centerX = async locator => locator.evaluate(el => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; });
        const iconCenters = [await centerX(cycleButton.locator('svg')), await centerX(choices.locator('svg').first())];
        assert(Math.abs(iconCenters[0] - iconCenters[1]) < 1, JSON.stringify(iconCenters));
        assert(await choices.locator('button').count() > 1);
        const modeOrder = ['stats', 'events', 'others', 'bench_home', 'bench_away', 'injuries', 'hth', 'fixtures', 'match_info'];
        const availableModes = await page.evaluate(() => lpStatAvailableModes());
        assert.deepEqual(availableModes, modeOrder.filter(mode => availableModes.includes(mode)));
        assert.deepEqual(await page.locator('.sp-panel-mode-toggles input').evaluateAll(inputs => inputs.map(input => input.dataset.settingsCat)),
          ['statCycleModeStats', 'statCycleModeEvents', 'statCycleModeOthers', 'statCycleModeBenchHome', 'statCycleModeBenchAway', 'statCycleModeInjuries', 'statCycleModeHth', 'statCycleModeTeamFixtures', 'statCycleModeMatchInfo']);
        assert.equal(await choices.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
        await choices.getByRole('button', { name: '이벤트', exact: true }).click();
        assert.equal(await page.evaluate(() => _lpStatCycle.mode), 'events');
        assert.equal(await choices.count(), 0);
        await page.evaluate(() => { _lpStatCycle.mode = 'hth'; lpStatUpdateVisibility(); });
        await page.mouse.move(900, 20);
        await choices.waitFor({ state: 'hidden' });
        const originalZoom = await page.evaluate(() => { const value = document.documentElement.style.zoom; document.documentElement.style.zoom = '1.25'; return value; });
        await page.mouse.move(1, 1);
        await settle(page);
        await cycleButton.evaluate(btn => lpStatShowModeChoices(btn));
        await choices.waitFor({ state: 'visible' });
        const scaledCenters = [await centerX(cycleButton.locator('svg')), await centerX(choices.locator('svg').first())];
        assert(Math.abs(scaledCenters[0] - scaledCenters[1]) < 1, JSON.stringify(scaledCenters));
        await page.mouse.move(900, 20);
        await settle(page);
        await page.evaluate(value => { document.documentElement.style.zoom = value; }, originalZoom);
        const widths = await page.evaluate(() => {
          const list = document.querySelector('.layout-big .hth-list');
          const row = hthCreateRow({
            homeTeamName: '로고 없는 홈팀', awayTeamName: '로고 없는 원정팀',
            homeTeamId: 987001, awayTeamId: 987002, homeScore: 1, awayScore: 0, status: 'FT'
          }, null);
          list.append(row);
          const widths = [...row.querySelectorAll('.hth-team-side')].map(team => ({
            team: team.clientWidth, name: team.querySelector('.hth-team-name').clientWidth,
            logo: !!team.querySelector('.hth-logo-box')
          }));
          row.remove();
          return widths;
        });
        for (const width of widths) {
          assert.equal(width.logo, false);
          assert(width.name >= width.team - 1, JSON.stringify(width));
        }
      }
      if (mode === 'match_info') {
        const scroll = await page.evaluate(() => {
          const panel = document.querySelector('.layout-big .lp-stat');
          const previous = panel.style.cssText;
          panel.style.height = '180px'; panel.style.flex = '0 0 180px';
          const body = panel.querySelector('.mi-body');
          body.scrollTop = body.scrollHeight;
          const result = { top: body.scrollTop, height: body.clientHeight, total: body.scrollHeight };
          panel.style.cssText = previous;
          return result;
        });
        assert(scroll.top > 0 && scroll.total > scroll.height, JSON.stringify(scroll));
      }
      await heading.click();
      await popup.locator('.panel-font-reset').first().click();
      await close();
      await page.locator(`input[data-settings-slider="${category}"]`).evaluate(input => {
        input.value = '19'; input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      assert.equal(await page.evaluate(category => getSetting(category), category), 19);
    }
    // 대시보드에서도 상대전적 제목으로 조절하며 커진 목록은 패널 안에서 스크롤한다.
    await page.evaluate(() => {
      activatePage('main-small');
      hthSetMode('hth');
      setSetting('hthNameSize', 21);
    });
    await settle(page);
    await page.locator('.lp-events-s [data-hth-panel] .ev-title').click();
    assert.equal(await popup.getAttribute('data-category'), 'hthNameSize');
    await close();
    for (const view of ['main-small', 'main-big']) {
      const scroll = await page.evaluate(view => {
        activatePage(view);
        const parent = document.querySelector(view === 'main-small' ? '.lp-events-s' : '.layout-big .lp-stat');
        if (view === 'main-small') hthSetMode('hth');
        else { _lpStatCycle.mode = 'hth'; lpStatUpdateVisibility(); }
        parent.style.height = '180px'; parent.style.flex = '0 0 180px';
        const list = parent.querySelector('.hth-list');
        if (view === 'main-big') {
          const match = _hthState.hthData.matches[0];
          applyHthPanel({matches:Array.from({length:8},(_,i)=>({...match,fixtureId:800000+i}))}, _hthState.fixtureData);
          return {pages:_lpPages.hth.pages.length};
        }
        const row = list.firstElementChild;
        for (let i = 0; i < 8; i++) list.append(row.cloneNode(true));
        list.scrollTop = list.scrollHeight;
        return { top: list.scrollTop, height: list.clientHeight, total: list.scrollHeight,
          overflow: getComputedStyle(list).overflowY,
          parentHeight: parent.getBoundingClientRect().height };
      }, view);
      if (view === 'main-big') { assert(scroll.pages>1); continue; }
      assert(scroll.top > 0 && scroll.total > scroll.height, JSON.stringify({ view, ...scroll }));
      assert.equal(scroll.overflow, 'auto');
    }
    // 긴 상대전적도 행마다 강제 레이아웃을 만들지 않고 이름/메타정보를 함께 측정한다.
    await page.evaluate(() => {
      const match = _hthState.hthData.matches[0];
      applyHthPanel({ matches: Array.from({ length: 40 }, (_, i) => ({ ...match, fixtureId: 900000 + i })) }, _hthState.fixtureData);
    });
    await settle(page);
    const hthMetrics = await page.context().newCDPSession(page);
    await hthMetrics.send('Performance.enable');
    // 실행 시간(ms)은 PC 성능이나 다른 테스트 부하에 따라 달라진다. 여기서는 브라우저가
    // 실제로 수행한 LayoutCount 증가량을 검사해, 40경기의 각 팀명마다 강제 레이아웃이
    // 생기는 이전 구조로 돌아가는 것을 막는다. 8회는 단계별 일괄 측정의 여유 범위이며
    // 패널의 색상이나 특정 행의 고정 픽셀 크기를 검사하는 값은 아니다.
    const layoutCount = async () => (await hthMetrics.send('Performance.getMetrics')).metrics.find(metric => metric.name === 'LayoutCount').value;
    const beforeFitLayouts = await layoutCount();
    // 마지막 클래스 변경까지 레이아웃에 반영한 뒤 카운터를 읽어 미뤄진 작업도 포함한다.
    await page.evaluate(() => { hthCheckMetaWrap(); document.querySelector('.layout-big .hth-list').scrollHeight; });
    const fitLayouts = await layoutCount() - beforeFitLayouts;
    assert(fitLayouts <= 8, `HTH fitting must batch layout reads/writes for 40 matches; actual layouts: ${fitLayouts}`);
    await hthMetrics.detach();
    await page.evaluate(() => { setSetting('hthNameSize', 19); });
    await page.reload(); await settle(page);
    assert.deepEqual(await page.evaluate(() => ['matchInfoNameSize', 'hthNameSize'].map(getSetting)), [19, 19]);
    // 설정창의 모든 슬라이더는 자기 항목만 초기화하며 입력값과 표시값도 함께 갱신한다.
    await page.evaluate(() => { activatePage('main-big'); openSettingsPopup(); });
    const settingsSliders = await page.locator('#settingsBackdrop input[data-settings-slider]').evaluateAll(inputs => inputs.map(input => ({
      category: input.dataset.settingsSlider,
      tab: input.closest('[data-sp-tab-section]').dataset.spTabSection,
      min: Number(input.min), max: Number(input.max)
    })));
    assert.equal(await page.locator('#settingsBackdrop [data-settings-slider-reset]').count(), settingsSliders.length);
    for (const { category, tab, min, max } of settingsSliders) {
      await page.locator(`[data-sp-tab="${tab}"]`).click();
      const input = page.locator(`#settingsBackdrop input[data-settings-slider="${category}"]`);
      const defaultValue = await page.evaluate(category => ['benchInjuryNameSize', 'statsNameSize'].includes(category) ? 16 : fullscreenSettingDefault(category) ?? SETTINGS_DEFAULTS[category], category);
      await input.evaluate((input, value) => {
        input.value = String(value); input.dispatchEvent(new Event('input', { bubbles: true }));
      }, defaultValue === max ? min : max);
      const untouched = await page.evaluate(category => Object.fromEntries(
        [...document.querySelectorAll('#settingsBackdrop input[data-settings-slider]')]
          .filter(input => input.dataset.settingsSlider !== category)
          .map(input => [input.dataset.settingsSlider, getSetting(input.dataset.settingsSlider)])
      ), category);
      await page.locator(`[data-settings-slider-reset="${category}"]`).click();
      // 자동 크기는 설정에 auto로 저장하고 슬라이더에는 현재 화면의 픽셀값을 표시한다.
      const value = await page.evaluate(category => getSetting(category), category);
      if (category === 'lineupNameSize') {
        assert.equal(await page.evaluate(() => settingsState.lineupNameSize), 'auto');
        assert(Number.isFinite(value) && value >= min && value <= max, category);
      } else assert.equal(value, defaultValue, category);
      const expected = category === 'lineupNameSize' ? value : defaultValue;
      assert.equal(Number(await input.inputValue()), expected, category);
      assert.match(await input.locator('..').locator('.sp-slider-value').innerText(), new RegExp(`^${expected}(px|%)$`));
      assert.deepEqual(await page.evaluate(keys => Object.fromEntries(keys.map(key => [key, getSetting(key)])), Object.keys(untouched)), untouched);
    }
    await page.locator('[data-sp-tab="events"]').click();
    await page.evaluate(() => closeSettingsPopup());
    // 양쪽 뷰의 팬 반응 닫기는 기존 설정과 토스트를 사용하고 설정에서 다시 켤 수 있다.
    for (const view of ['main-big', 'main-small']) {
      await page.evaluate(view => { activatePage(view); setSetting('fanReaction', 'on'); }, view);
      await settle(page);
      const fan = page.locator(view === 'main-big' ? '.layout-big .lp-chat-big' : '.layout-small .lp-cam-chat');
      const closeFan = fan.locator('.fan-reaction-close');
      if (view === 'main-big') {
        await fan.locator('.dp-title').click();
        const menu = page.getByRole('dialog', { name: '팬 반응 패널 설정' });
        await menu.locator('[data-settings-cat="fanReaction"]').locator('..').click();
        assert.equal(await page.evaluate(() => getSetting('fanReaction')), 'off');
        assert.match(await page.locator('.board-toast.is-visible').textContent(), /카메라 뷰 패널 표시 → 팬 반응/);
        await page.keyboard.press('Control+z');
        assert.equal(await page.evaluate(() => getSetting('fanReaction')), 'on');
      }
      const closeOpacity = async opacity => { await closeFan.evaluate((button, opacity) => new Promise(resolve => { const check = () => getComputedStyle(button).opacity === opacity ? resolve() : requestAnimationFrame(check); check(); setTimeout(resolve, 3000); }), opacity); };
      await page.mouse.move(0, 0);
      await closeOpacity('0');
      assert.equal(await closeFan.evaluate(button => getComputedStyle(button).opacity), '0');
      await fan.hover();
      await closeOpacity('1');
      assert.equal(await closeFan.evaluate(button => getComputedStyle(button).opacity), '1');
      await closeFan.click();
      assert.equal(await page.evaluate(() => getSetting('fanReaction')), 'off');
      assert.match(await page.locator('.board-toast.is-visible').textContent(), /설정 → 패널\/스탯 → 카메라 뷰 패널 표시 → 팬 반응/);
      await page.evaluate(() => openSettingsPopup());
      await page.locator('[data-sp-tab="events"]').click();
      await page.locator('input[data-settings-cat="fanReaction"]').locator('..').click();
      await page.evaluate(() => closeSettingsPopup());
      assert.equal(await page.evaluate(() => getSetting('fanReaction')), 'on');
      assert.equal(await page.locator('.board-toast.is-visible').count(), 0);
    }
    // 큰 명단 글씨에서도 긴 이름·IN/OUT 배지가 다음 선수와 겹치거나 열 사이에서 분리되지 않는다.
    await page.evaluate(() => { activatePage('main-big'); setSetting('roster', 'long'); _lpStatCycle.mode = 'bench_home'; lpStatUpdateVisibility(); });
    for (const size of [16, 21]) {
      for (const width of [250, 340, 500]) {
        const layout = await page.evaluate(({ size, width }) => {
          setSetting('benchInjuryNameSize', size);
          const panel = document.querySelector('.layout-big .lp-stat');
          applyBigColWidth(panel.closest('.layout-big'), width);
          panel.style.width = `${width}px`; panel.style.height = '420px'; panel.style.flex = '0 0 420px';
          const players = Array.from({ length: 16 }, (_, i) => ({ playerId: 99000 + i, number: i + 1,
            name: i === 0 ? 'R. 로프터스-치크' : `선수 ${i}`, nameKoLong: i === 0 ? '루벤 로프터스치크' : '곤살루 아주 긴 선수 이름' }));
          lineupPanelState.context = {
            eventsByPlayer: new Map(players.map(p => [lpEventPersonKey(p.playerId, 'home', p.name), { subIn: { time: { elapsed: 73 } }, subOut: { time: { elapsed: 90, extra: 1 } } }])),
            ratingByPlayer: new Map(players.map(p => [String(p.playerId), 7])), captainSet: new Set()
          };
          const host = panel.querySelector('[data-bench-home-panel]');
          host.innerHTML = buildBenchCyclePanelHtml(players, '긴 이름 테스트', '#60a5fa', 'home');
          lpBenchCycleRebalance(host);
          const body = host.querySelector('.bc-body');
          const rows = [...body.querySelectorAll('.dp-item')];
          const conflicts = [];
          for (const row of rows) {
            const r = row.getBoundingClientRect();
            for (const item of row.querySelectorAll('.dp-item-name, .dp-sub-marker, .dp-rating')) {
              for (const rect of item.getClientRects()) if (rect.bottom > r.bottom + 1 || rect.top < r.top - 1) conflicts.push('row height');
            }
            const name = row.querySelector('.dp-item-name');
            for (const marker of row.querySelectorAll('.dp-sub-marker')) {
              const a = name.getBoundingClientRect(), b = marker.getBoundingClientRect();
              if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) conflicts.push('name/marker overlap');
            }
          }
          const first = rows[0].querySelector('.dp-item-name');
          return { conflicts, scroll: body.classList.contains('bc-scroll-mode'),
            hiddenHeight: first.scrollHeight - first.clientHeight, breaks: first.querySelectorAll('wbr').length,
            text: first.textContent, overflow: body.scrollWidth - body.clientWidth };
        }, { size, width });
        assert.deepEqual(layout.conflicts, [], JSON.stringify({ size, width, layout }));
        assert.equal(layout.text, '루벤 로프터스치크');
        assert.equal(layout.breaks, 1);
        assert(layout.hiddenHeight <= 1 && layout.overflow <= 1, JSON.stringify({ size, width, layout }));
        if (size === 21 && width === 250) assert(layout.scroll);
      }
    }
    const tacticsPreview = await page.evaluate(() => {
      setSetting('greenscreen', 'off');
      const input = document.querySelector('[data-settings-slider="tacticsAlpha"]');
      const saved = getSetting('tacticsAlpha');
      input.value = saved === 35 ? '40' : '35';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const result = {
        value: input.value,
        label: document.querySelector('[data-settings-slider-value="tacticsAlpha"]').textContent,
        alpha: document.documentElement.style.getPropertyValue('--td-pitch-alpha'),
        unchanged: getSetting('tacticsAlpha') === saved
      };
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return result;
    });
    assert.equal(tacticsPreview.label, `${tacticsPreview.value}%`, '전술판 투명도 라벨은 드래그 중 갱신');
    assert.equal(Number(tacticsPreview.alpha), (100 - Number(tacticsPreview.value)) / 100);
    assert(tacticsPreview.unchanged, '드래그 미리보기는 설정 저장을 지연');
    console.log('PASS panel font controls, proportional injury reasons, fixed stats reset heights, new font settings and multiline roster rows');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
