const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { openPage } = require('./helpers');
const fixture = require('../fixtures/1637598-lineup.json');

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await openPage(browser, { dpr: 1, platform: 'Win32', viewport: { width: 1280, height: 900 } });
    await page.evaluate(() => activatePage('tactics'));
    const initialTeams = await page.evaluate(() => ({ home: structuredClone(tacticsState.homePositions), away: structuredClone(tacticsState.awayPositions) }));
    for (const side of ['home', 'away']) {
      const other = side === 'home' ? 'away' : 'home';
      await page.locator(`#tactics-show-${other}`).uncheck();
      assert.equal(await page.locator(`.tactics-token[data-team="${other}"]`).count(), 0);
      assert.equal(await page.locator(`.tactics-token[data-team="${side}"]`).count(), 11);
      assert.equal(await page.locator(`.td-team-label-${other}`).isVisible(), false);
      const spread = await page.evaluate(side => {
        const positions = tacticsState[`${side}Positions`];
        const xs = positions.map(p => p.x);
        positions[0] = { x: 33, y: 44 };
        tacticsApplyFm();
        return { width: Math.max(...xs) - Math.min(...xs), moved: positions[0], kept: tacticsState[`${side}Positions`][0] };
      }, side);
      assert(spread.width > 70);
      assert.deepEqual(spread.kept, spread.moved);
      await page.screenshot({ path: `screenshots/tests/tactics-single-${side}.png` });
      await page.locator(`#tactics-show-${other}`).check();
      assert.deepEqual(await page.evaluate(() => ({ home: tacticsState.homePositions, away: tacticsState.awayPositions })), initialTeams);
      assert.equal(await page.locator('.tactics-token').count(), 22);
    }
    const swap = page.getByRole('button', { name: '진영 바꾸기', exact: true });
    const beforeSwap = await page.evaluate(() => {
      tacticsState.homePositions[0] = { x: 23, y: 37 };
      tacticsRenderTokens();
      return structuredClone(tacticsState.homePositions);
    });
    await swap.click();
    assert.deepEqual(await page.evaluate(() => tacticsState.homePositions), beforeSwap.map(p => ({ x: 100 - p.x, y: p.y })));
    await page.evaluate(() => tacticsApplyFm());
    assert.equal(await page.evaluate(() => tacticsState.homePositions[0].x), 77, '포메이션 갱신 뒤에도 반전된 수동 좌표 유지');
    await swap.click();
    assert.deepEqual(await page.evaluate(() => tacticsState.homePositions), beforeSwap, '두 번 바꾸면 수동 배치 복원');
    const drawingSwap = await page.evaluate(() => {
      const drawing = { type: 'arrow', x1: 15, y1: 25, x2: 40, y2: 65, color: '#ffffff' };
      tdDrawings.push(drawing);
      tdHistoryPush({ type: 'draw', drawing });
      tacticsState.ballPosition = { x: 30, y: 45 };
      tacticsToggleOrientation();
      tacticsSwapEnds();
      const mirrored = { drawing: structuredClone(drawing), ball: structuredClone(tacticsState.ballPosition) };
      tdUndo();
      const removed = !tdDrawings.includes(drawing);
      tdRedo();
      const restored = tdDrawings.includes(drawing);
      tacticsSwapEnds();
      tacticsToggleOrientation();
      const original = structuredClone(drawing);
      tdUndo();
      return { mirrored, removed, restored, original };
    });
    assert.deepEqual(drawingSwap.mirrored.drawing, { type: 'arrow', x1: 85, y1: 25, x2: 60, y2: 65, color: '#ffffff' });
    assert.deepEqual(drawingSwap.mirrored.ball, { x: 70, y: 45 });
    assert(drawingSwap.removed && drawingSwap.restored, '진영 반전 뒤에도 그림 되돌리기/다시 실행 유지');
    assert.equal(drawingSwap.original.x1, 15);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.evaluate(() => tacticsToggleFullscreen());
    await page.waitForFunction(() => !!document.fullscreenElement);
    assert.equal(await swap.locator('.td-btn-label').isVisible(), false);
    const topbar = await page.locator('#tactics-topbar').evaluate(bar => {
      const boxes = [...bar.children].map(e => e.getBoundingClientRect()).filter(r => r.width && r.height);
      return { singleRow: Math.max(...boxes.map(r => r.top)) < Math.min(...boxes.map(r => r.bottom)), fits: boxes.every(r => r.right <= innerWidth) };
    });
    assert(topbar.singleRow && topbar.fits, JSON.stringify(topbar));

    await page.evaluate(() => document.exitFullscreen());
    const result = await page.evaluate(fixture => {
      fixture.matchInfo.status = '2H';
      fixture.matchInfo.elapsed = 65;
      const apply = data => {
        applyLineupPanels(structuredClone(data));
        applyTacticsTimeline(structuredClone(data));
      };
      const positions = () => JSON.parse(JSON.stringify({
        home: tacticsState.homePositions,
        away: tacticsState.awayPositions,
      }));
      apply(fixture);
      const initial = positions();
      // 드래그가 저장하는 좌표를 양 팀에 설정하고 실제 폴링 적용 순서를 반복한다.
      tacticsState.homePositions[0] = { x: 37, y: 41 };
      tacticsState.awayPositions[0] = { x: 62, y: 59 };
      const moved = positions();
      for (let i = 0; i < 3; i++) apply(fixture);
      const refreshed = positions();
      const token = document.querySelector('.tactics-token[data-team="home"]');
      const rendered = { left: token.style.left, top: token.style.top };
      fixture.matchInfo.fixtureId += 1;
      apply(fixture);
      return { initial, moved, refreshed, rendered, switched: positions() };
    }, fixture);
    assert.deepEqual(result.refreshed, result.moved, '반복 폴링 시 양 팀의 수동 좌표 유지');
    assert.deepEqual(result.rendered, { left: '37%', top: '59%' }, '갱신된 토큰도 이동 좌표에 표시');
    assert.deepEqual(result.switched, result.initial, '다른 경기 선택 시 기본 좌표 적용');
    const modes = await page.evaluate(() => {
      const select = document.getElementById('tactics-home-fm');
      const source = structuredClone(tacticsState.sourceLineup);
      select.value = '5-4-1';
      tacticsApplyFm();
      source.home.formation = '3-5-2';
      tacticsApplyLineup(source, { preservePositions: true });
      const manual = tacticsState.lineup.home.formation;
      select.value = 'auto';
      tacticsApplyFm();
      return { manual, automatic: tacticsState.lineup.home.formation, first: select.options[0].value };
    });
    assert.deepEqual(modes, { manual: '5-4-1', automatic: '3-5-2', first: 'auto' });
    await page.evaluate(() => activatePage('tactics'));
    const trigger = page.locator('.td-fm-home .td-fm-trigger');
    for (const side of ['home', 'away']) {
      await page.locator(`.td-fm-${side} .td-fm-trigger`).click();
      await page.locator(`#tactics-${side}-fm-menu [data-value="4-2-4"]`).click();
      assert.equal(await page.locator(`#tactics-${side}-fm-label`).textContent(), '4-2-4');
      const depths = await page.locator(`.tactics-token[data-team="${side}"]`).evaluateAll(
        tokens => tokens.map(token => parseFloat(token.style.left)));
      const lines = [...new Set(depths)].sort((a, b) => side === 'home' ? a - b : b - a);
      assert.deepEqual(lines.map(x => depths.filter(depth => depth === x).length), [1, 4, 2, 4]);
    }
    await trigger.click();
    await page.keyboard.press('Escape');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    await trigger.click();
    await page.screenshot({ path: 'screenshots/tests/tactics-formation-menu.png' });
    await page.keyboard.press('Escape');
    // 강제 터치 배치와 실제 터치 입력 모두에서 메뉴는 세로 목록이고 컨트롤끼리 겹치지 않는다.
    for (const { width, height, touch } of [
      { width: 1920, height: 1080, touch: false },
      { width: 1366, height: 768, touch: false },
      { width: 1024, height: 768, touch: true },
      { width: 768, height: 1024, touch: true },
      { width: 844, height: 390, touch: true },
      { width: 390, height: 844, touch: true }
    ]) {
      const preview = await openPage(browser, { dpr: 1, platform: touch ? 'Linux armv8l' : 'Win32',
        touch, viewport: { width, height } });
      try {
        await preview.evaluate(() => { activatePage('tactics'); setSetting('tacticsTouchLayout', 'on'); });
        for (const side of ['home', 'away']) {
          await preview.locator(`.td-fm-${side} .td-fm-trigger`).click();
          const menu = preview.locator(`#tactics-${side}-fm-menu`);
          const geometry = await menu.evaluate(menu => {
            const box = menu.getBoundingClientRect();
            const buttons = [...menu.querySelectorAll('button')].map(button => button.getBoundingClientRect());
            return { left: box.left, right: box.right, viewport: innerWidth,
              horizontalOverflow: menu.scrollWidth - menu.clientWidth,
              list: buttons.slice(0, 3).map(button => ({ left: button.left, top: button.top, bottom: button.bottom })) };
          });
          assert(geometry.left >= -1 && geometry.right <= geometry.viewport + 1, JSON.stringify({ width, height, side, geometry }));
          assert(geometry.horizontalOverflow <= 1);
          assert(geometry.list[1].top >= geometry.list[0].bottom - 1 && geometry.list[2].top >= geometry.list[1].bottom - 1);
          await menu.locator('[data-value="5-4-1"]').click();
          assert.equal(await preview.locator(`#tactics-${side}-fm`).inputValue(), '5-4-1');
        }
        const touchSwap = preview.getByRole('button', { name: '진영 바꾸기', exact: true });
        assert(await touchSwap.isVisible());
        assert.equal(await touchSwap.locator('.td-btn-label').isVisible(), false);
        await touchSwap.click();
        assert.equal(await touchSwap.getAttribute('aria-pressed'), 'true');
        await touchSwap.click();
        await preview.locator('#td-topbar-more-btn').click();
        const sliders = await preview.locator('#tactics-topbar .td-topbar-secondary .td-alpha-slider').evaluateAll(inputs => inputs.map(input => {
          const rect = input.getBoundingClientRect(), parent = input.parentElement.getBoundingClientRect();
          const reset = input.parentElement.querySelector('.td-slider-reset').getBoundingClientRect();
          return { width: rect.width, left: parent.left, right: parent.right, resetRight: reset.right, viewport: innerWidth };
        }));
        for (const slider of sliders) {
          assert(slider.width >= 65, JSON.stringify({ width, height, slider }));
          assert(slider.left >= -1 && slider.right <= slider.viewport + 1 && slider.resetRight <= slider.right + 1);
        }
        await preview.screenshot({ path: `screenshots/tests/tactics-touch-${width}x${height}.png` });
      } finally { await preview.close(); }
    }
    // 선발이 늦게 공개된 팀만 지난 경기 기록을 표시하고 공식 명단으로 바뀌면 편집을 종료한다.
    const previous = structuredClone(fixture);
    previous.homeLineup.substitutes = previous.homeLineup.substitutes.slice(0, 9);
    previous.matchInfo.fixtureId += 123;
    previous.events = [];
    previous.playerStats = [];
    const starter = previous.homeLineup.startXi[0], substitute = previous.homeLineup.substitutes[0];
    previous.homeInjuries = [{ playerId: starter.playerId, name: starter.name, reason: 'Injury' }];
    previous.homeLineup.previousFixture = {
      fixtureId: 1001, includesSubstitutes: true,
      playerStats: [{ playerId: starter.playerId, rating: '7.8', captain: true }],
      events: [
        { type: 'Goal', detail: 'Normal Goal', side: 'home', playerId: starter.playerId, elapsed: 25 },
        { type: 'subst', side: 'home', playerId: starter.playerId, assistId: substitute.playerId, elapsed: 65 },
      ],
    };
    const load = data => page.evaluate(data => {
      applyLineupPanels(data);
      applyTacticsTimeline(data);
    }, data);
    await page.evaluate(() => {
      activatePage('tactics');
      setSetting('subReflect', 'on');
      setSetting('lineupShowSubTime', 'on');
      setSetting('lineupShowGoals', 'on');
      setSetting('lineupShowRating', 'on');
    });
    await load(previous);
    const info = await page.evaluate(() => {
      const data = lineupPanelState.lastEffectiveData;
      const pitch = document.querySelector('.layout-small .dp-lineup-vertical-pitch');
      return {
        captain: !!pitch.querySelector('.dp-lineup-captain-badge'),
        injuries: data.homeInjuries.length, events: data.events.length, stats: data.playerStats.length,
        starter: data.homeLineup.startXi[0].playerId, bench: data.homeLineup.substitutes[0].playerId,
        badges: pitch.querySelectorAll('.lp-previous-match').length,
        benchBadges: document.querySelectorAll('#benchPanel .lp-previous-match').length,
        out: pitch.querySelector('.dp-node-sub-out')?.textContent, incoming: !!pitch.querySelector('.dp-node-sub-in'),
        rating: pitch.querySelector('.dp-node-rating')?.textContent, goal: !!pitch.querySelector('.dp-node-goal'),
      };
    });
    const { out, ...details } = info;
    assert.deepEqual(details, { captain: true, injuries: 1, events: 0, stats: 0, starter: starter.playerId, bench: substitute.playerId,
      badges: 1, benchBadges: 1, incoming: false, rating: '7.8', goal: true });
    assert.match(out, /65/);
    const edit = page.locator('#btn-tactics-manual-names');
    assert(await edit.isEnabled());
    await page.evaluate(() => openTacticsNamesPanel());
    assert(await page.locator('.tn-tab[data-side="away"]').isDisabled());
    const homeForm = page.locator('[data-tn-side-panel="home"]');
    const pitchTokens = homeForm.locator('.tn-pitch .dp-grid-token');
    const formation = homeForm.locator('.tn-formation-select');
    await formation.selectOption('4-2-3-1');
    await homeForm.locator('[name="tn-name-home-1"]').fill('오른쪽 수비');
    await homeForm.locator('[name="tn-number-home-1"]').fill('98');
    assert.equal(await pitchTokens.nth(1).innerText(), '98');
    await pitchTokens.nth(1).dragTo(pitchTokens.nth(2));
    assert.equal(await homeForm.locator('[name="tn-name-home-2"]').inputValue(), '오른쪽 수비');
    assert.equal(await homeForm.locator('[name="tn-number-home-2"]').inputValue(), '98');
    await page.locator('[name="tn-name-home-0"]').fill('복귀 선수');
    await page.locator('[name="tn-number-home-0"]').fill('99');
    await page.locator('#tacticsNamesSave').click();
    await load(previous);
    const edited = await page.evaluate(() => ({
      name: tacticsState.lineup.home.players[0].nameKo,
      number: tacticsState.lineup.home.players[0].number,
      id: lineupPanelState.lastEffectiveData.homeLineup.startXi[0].playerId,
      stale: !!document.querySelector('.layout-small .dp-lineup-vertical-pitch :is(.dp-node-goal,.dp-node-rating,.dp-node-sub-out)'),
    }));
    assert.deepEqual(edited, { name: '복귀 선수', number: '99', id: null, stale: false });
    // 전술판에서 바꾼 명단은 다시 연 편집창에도 같은 순서로 표시한다.
    await page.evaluate(() => openTacticsNamesPanel());
    assert.equal(await formation.inputValue(), '4-2-3-1');
    assert.equal(await homeForm.locator('[name="tn-name-home-2"]').inputValue(), '오른쪽 수비');
    await pitchTokens.nth(2).click();
    await pitchTokens.nth(1).click();
    assert.equal(await homeForm.locator('[name="tn-name-home-1"]').inputValue(), '오른쪽 수비');
    const modal = page.locator('#tacticsNamesBackdrop .dp-manual-modal');
    const bounds = await modal.boundingBox();
    const noOverflow = grid => grid.scrollHeight <= grid.clientHeight;
    assert(await homeForm.locator('[data-roster="start"] .dp-manual-grid').evaluate(noOverflow));
    const starterBox = await homeForm.locator('[name="tn-name-home-0"]').boundingBox();
    const numberField = homeForm.locator('[name="tn-number-home-0"]');
    const wheel = deltaY => numberField.evaluate((input, deltaY) => {
      const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY });
      input.dispatchEvent(event);
      return [input.value, event.defaultPrevented];
    }, deltaY);
    assert.deepEqual(await wheel(-100), ['99', true]);
    assert.deepEqual(await wheel(100), ['98', true]);
    await numberField.fill('0');
    assert.deepEqual(await wheel(100), ['0', true]);
    await numberField.fill('99');
    await homeForm.locator('[data-page="bench"]').click();
    assert.equal((await homeForm.locator('[name="tn-bench-name-home-0"]').boundingBox()).height, starterBox.height);
    const addButton = homeForm.locator('.tn-add');
    const benchGrid = homeForm.locator('[data-roster="bench"] .dp-manual-grid');
    assert.equal(await benchGrid.locator('.tn-player').count(), 9);
    assert(await benchGrid.evaluate(noOverflow));
    await addButton.click();
    await addButton.click();
    assert.equal(await benchGrid.locator('.tn-player').count(), 11);
    assert(await benchGrid.evaluate(noOverflow));
    assert.deepEqual(await modal.boundingBox(), bounds);
    const benchBox = await homeForm.locator('[name="tn-bench-name-home-0"]').boundingBox();
    await homeForm.locator('[data-page="start"]').click();
    assert.equal((await homeForm.locator('[name="tn-name-home-0"]').boundingBox()).height, benchBox.height);
    await homeForm.locator('[data-page="bench"]').click();
    await benchGrid.locator('.tn-player').nth(9).locator('input').last().fill('후보 A');
    await benchGrid.locator('.tn-player').nth(10).locator('input').last().fill('후보 B');
    const swapTab = homeForm.locator('[data-page="swap"]');
    await swapTab.click();
    assert.deepEqual(await modal.boundingBox(), bounds);
    for (const column of ['start', 'bench']) {
      const list = homeForm.locator(`[data-column="${column}"]`);
      assert.equal(await list.locator('.dp-grid-row').count(), 11);
      assert(await list.evaluate(noOverflow));
      assert(Math.abs((await list.locator('.dp-grid-row').first().boundingBox()).height - benchBox.height) < 0.1);
    }
    await homeForm.locator('[data-page="bench"]').click();
    await addButton.click();
    assert(await benchGrid.evaluate(noOverflow));
    const fullBounds = await modal.boundingBox();
    const addBounds = await addButton.boundingBox();
    await addButton.click();
    assert.equal(await benchGrid.evaluate(noOverflow), false);
    assert.deepEqual(await modal.boundingBox(), fullBounds);
    for (let i = 0; i < 12; i++) await addButton.click();
    assert.deepEqual(await addButton.boundingBox(), addBounds);
    assert(await benchGrid.evaluate(grid => grid.scrollTop > 0 && grid.scrollHeight > grid.clientHeight));
    assert.deepEqual(await modal.boundingBox(), fullBounds);
    await homeForm.locator('[data-page="start"]').click();
    const pitchBox = await homeForm.locator('.tn-pitch .dp-grid-pitch').boundingBox();
    const starters = homeForm.locator('[data-roster="start"] .tn-player');
    const first = await starters.first().boundingBox();
    const last = await starters.last().boundingBox();
    assert(Math.abs(pitchBox.y - first.y) < 1);
    assert(Math.abs(pitchBox.y + pitchBox.height - last.y - last.height) < 1);
    await homeForm.locator('[data-page="bench"]').click();
    const added = homeForm.locator('[data-roster="bench"] .tn-player').last();
    await added.locator('input').first().fill('98');
    await added.locator('input').last().fill('추가 후보');
    const firstStarter = homeForm.locator('[data-column="start"] .dp-grid-row').first();
    const candidate = homeForm.locator('[data-column="bench"] .dp-grid-row').last();
    await swapTab.click();
    // 교체 탭은 원본 입력 행에서 다시 만드는 미리보기다. 미리보기만 바뀌는 오류를 잡기 위해
    // 선발·벤치의 실제 입력 행 순서를 읽어 두 선수 외에는 이동하지 않았는지 확인한다.
    const order = () => homeForm.evaluate(panel => ['start', 'bench'].map(role =>
      [...panel.querySelectorAll(`[data-roster="${role}"] .tn-player`)].slice(1, 3).map(row => row.dataset.key)));
    const beforeOrder = await order();
    for (const column of ['start', 'bench']) {
      const rows = homeForm.locator(`[data-column="${column}"] .dp-grid-row`);
      await rows.nth(1).dragTo(rows.nth(2));
    }
    const swappedOrder = beforeOrder.map(keys => keys.reverse());
    assert.deepEqual(await order(), swappedOrder);
    await candidate.dragTo(firstStarter);
    assert.match(await firstStarter.innerText(), /추가 후보/);
    await page.locator('#tacticsNamesSave').click();
    await load(previous);
    assert.equal(await page.evaluate(() => tacticsState.lineup.home.players[0].nameKo), '추가 후보');
    assert(await page.evaluate(() => {
      const team = tacticsState.lineup.home;
      const player = team.bench.find(p => p.name === '복귀 선수');
      return tacticsBenchSwap('home', tacticsBenchPlayerKey(player), team.players[0]._benchKey);
    }));
    await page.evaluate(() => openTacticsNamesPanel());
    assert.equal(await homeForm.locator('[name="tn-name-home-0"]').inputValue(), '복귀 선수');
    assert.deepEqual(await order(), swappedOrder);
    await swapTab.click();
    assert.match(await candidate.innerText(), /추가 후보/);
    await firstStarter.dragTo(candidate);
    assert.match(await firstStarter.innerText(), /추가 후보/);
    await page.locator('#tacticsNamesCancel').click();
    await load({ ...previous, awayLineup: null });
    assert.equal(await page.evaluate(() => tacticsState.lineup.home.players[0].nameKo), '복귀 선수');
    // 지난 경기 선발이 이번 경기 후보라면 같은 선수라도 과거 기록은 선발에만 표시한다.
    const mixed = structuredClone(previous);
    mixed.homeLineup.previousFixture.fixtureId++;
    mixed.homeLineup.previousFixture.includesSubstitutes = false;
    mixed.homeLineup.substitutes = [starter];
    await load(mixed);
    assert.deepEqual(await page.evaluate(() => {
      const team = lineupPanelState.lastEffectiveData.homeLineup;
      return [team.startXi[0], team.substitutes[0]].map(player => [
        lpGetPlayerRating(player.playerId, 'home', player),
        !!lpGetPlayerEventsForPlayer(player, 'home'),
        lpIsCaptain(player.playerId, player, 'home'),
      ]);
    }), [[7.8, true, true], [null, false, false]]);
    assert.equal(await page.locator('#benchPanel .lp-previous-match').count(), 0);
    await page.evaluate(() => openTacticsNamesPanel());
    await load({ ...previous, homeLineup: fixture.homeLineup });
    assert(await edit.isDisabled());
    assert.equal(await page.locator('#tacticsNamesBackdrop.open,.lp-previous-match').count(), 0);
    assert.notEqual(await page.evaluate(() => tacticsState.lineup.home.players[0].nameKo), '복귀 선수');
    // 한쪽 공식 명단만 발표되면 다른 팀의 초안과 교체 대기 내역은 그대로 남아야 한다.
    const bothPrevious = structuredClone(previous);
    bothPrevious.matchInfo.fixtureId += 500;
    bothPrevious.awayLineup.previousFixture = { ...previous.homeLineup.previousFixture, fixtureId: 2002 };
    await load(bothPrevious);
    await page.evaluate(() => openTacticsNamesPanel());
    const draft = homeForm.locator('[name="tn-name-home-0"]');
    await draft.fill('홈 초안');
    await page.locator('.tn-tab[data-side="away"]').click();
    await load({ ...bothPrevious, awayLineup: fixture.awayLineup });
    assert(await page.locator('.tn-tab[data-side="away"]').isDisabled());
    assert(await draft.isVisible());
    assert.equal(await draft.inputValue(), '홈 초안');
    await swapTab.click();
    const keyboardSub = homeForm.locator('[data-column="bench"] .dp-grid-row').first();
    await keyboardSub.press('Enter');
    await firstStarter.press('Space');
    assert.match(await keyboardSub.innerText(), /홈 초안/);
    const beforeSave = await page.evaluate(() => {
      window.originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === DETAIL_MANUAL_STORAGE_KEY) throw new DOMException('full', 'QuotaExceededError');
        window.originalSetItem.call(this, key, value);
      };
      return tacticsBenchState.changes.length;
    });
    await page.locator('#tacticsNamesSave').click();
    assert(await modal.isVisible());
    assert.match(await keyboardSub.innerText(), /홈 초안/);
    assert.equal(await page.evaluate(() => {
      Storage.prototype.setItem = window.originalSetItem;
      return tacticsBenchState.changes.length;
    }), beforeSave);
    await page.locator('#tacticsNamesSave').click();
    assert.equal(await modal.isVisible(), false);
    await page.evaluate(() => ttApplyTimelineToTactics(20));
    assert(await page.evaluate(() => tacticsState.lineup.home.bench.some(p => p.nameKo === '홈 초안' || p.name === '홈 초안')));
    console.log('tactics-poll-positions: passed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
