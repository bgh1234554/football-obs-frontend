// 테마 탭 표시 테스트(js/theme/board-test.js): 모든 버튼이 오류 없이 실행되고, 저장값과 경기 상태를 바꾸지 않으며, 끝내면 원래대로 돌아온다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { serveApp } = require('../helpers');

const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/1637598-lineup.json'), 'utf8'));
const KEYS = ['homeScore', 'awayScore', 'notes', 'redHome', 'redAway', 'subsUsed', 'subsLinked', 'half', 'pk', 'pkScore',
  'extra', 'extraShown', 'aggEnabled', 'aggHomeBase', 'aggAwayBase'];

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 950 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.context().route('**/*', route => serveApp(route));
    await page.goto('http://localhost/');
    await page.clock.install();
    const advance = async ms => { await page.clock.runFor(ms); };
    const read = () => page.evaluate(keys => ({
      state: JSON.stringify(keys.map(key => state[key])),
      saved: JSON.stringify(keys.map(key => JSON.parse(localStorage.getItem(SKEY))[key])),
      active: boardTest.status().active, polling: !!_pollWake,
    }), KEYS);
    const alertText = () => page.evaluate(() => document.querySelector('.ev-spotlight.is-visible:not([hidden])')?.textContent || '');

    for (const linked of [false, true]) {
      await page.evaluate(({ fixture, linked }) => {
        activatePage('theme');
        document.getElementById('boardTestCard').open = true;
        if (linked) {
          fixture.matchInfo.status = '2H';
          _lastFixtureData = fixture;
          _lastFetchId = String(fixture.matchInfo.fixtureId);
          applyFixtureToState(fixture, {});
          schedulePoll(fixture);
        }
        persist();
      }, { fixture, linked });
      const before = await read();
      assert.equal(before.polling, linked);

      // 1. 등록된 모든 테스트를 홈/원정에서 실행하고 하나씩 되돌린다.
      const ids = await page.locator('[data-board-test]').evaluateAll(nodes => nodes.map(node => node.dataset.boardTest));
      for (const side of ['home', 'away']) for (const id of ids) {
        await page.evaluate(({ id, side }) => { boardTest.run(id, side); persist(); }, { id, side });
        await advance(2000);
        const during = await read();
        assert(during.active, `${id}: 테스트 중`);
        assert.equal(during.saved, before.saved, `${id}: 테스트 값은 저장하지 않는다`);
        assert.equal(during.polling, false, `${id}: 자동 갱신을 멈춘다`);
        await page.evaluate(() => boardTest.stop());
        assert.deepEqual(await read(), before, `${id}: 끝내면 원래대로 돌아온다`);
        assert.equal(await alertText(), '', `${id}: 끝내면 알림도 치운다`);
      }

      // 2. 알림이 꺼져 있고 카메라 뷰가 아니어도 테스트 알림은 보이고, 골은 점수와 득점자에 쌓인다.
      // 골 애니메이션이 끝난 뒤 알림을 띄우는 순서는 goal-player.cjs가 검사하므로 여기서는 끈다.
      await page.evaluate(() => { setSetting('eventSpotlight', 'off'); setSetting('goalScene', 'off'); });
      const score = await page.evaluate(() => state.homeScore);
      for (let i = 0; i < 2; i++) await page.locator('[data-board-test="goal"]').click();
      await advance(200);
      assert.match(await alertText(), /E. 홀란/);
      assert.equal(await page.evaluate(() => state.homeScore), score + 2);
      assert.match(await page.evaluate(() => state.notes.home), /손흥민[\s\S]*E. 홀란/);

      // 3. 골 취소는 마지막 테스트 골만 뺀다.
      await page.evaluate(() => boardTest.run('varGoalCancel', 'home'));
      assert.equal(await page.evaluate(() => state.homeScore), score + 1);
      assert.doesNotMatch(await page.evaluate(() => state.notes.home), /E. 홀란/);

      // 취소를 기다리는 사이 다시 누르면 그 골만 한 번 취소하고 다른 이벤트는 남긴다.
      await page.evaluate(() => { boardTest.stop(); boardTest.run('red', 'home'); boardTest.run('varGoalCancel', 'home'); boardTest.run('varGoalCancel', 'home'); });
      const red = await page.evaluate(() => state.redHome);
      await advance(2000);
      assert.deepEqual(await page.evaluate(() => [state.homeScore, state.redHome]), [score, red]);

      // 이어서 띄울 테스트 알림은 이벤트 패널을 다시 그려도 남고, 그사이 골 장면이 시작되면 끝난 뒤에 보인다.
      if (linked) {
        await page.evaluate(() => { applyEventsPanel(_lastFixtureData); boardTest.run('alertQueue', 'home'); applyEventsPanel(_lastFixtureData); });
        await advance(200);
        assert.match(await alertText(), /손흥민/);
        await advance(5400);
        assert.match(await alertText(), /카세미루/);
        await page.evaluate(() => { boardTest.run('yellow', 'home'); window.__busy = goalPlayer.busy; goalPlayer.busy = () => true; });
        await advance(200);
        assert.equal(await alertText(), '');
        await page.evaluate(() => { goalPlayer.busy = window.__busy; document.dispatchEvent(new CustomEvent('goal:end')); });
        await advance(200);
        assert.match(await alertText(), /카세미루/);
      }
      await page.evaluate(() => boardTest.run('goal', 'home'));

      // 4. 실제 타이머 조작이나 화면 이동은 테스트를 먼저 끝낸다.
      await page.locator('#extraPlus').click();
      const changed = await page.evaluate(() => ({ active: boardTest.status().active, score: state.homeScore, extra: state.extra }));
      assert.deepEqual({ active: changed.active, score: changed.score }, { active: false, score });
      assert(changed.extra > 0, '직접 바꾼 추가시간은 남는다');
      await page.evaluate(() => { boardTest.run('red', 'away'); activatePage('main-big'); });
      assert.equal((await read()).active, false);

      // 5. 테스트 중에 새 응답이 반영되면 테스트 값 위에 쌓이지 않는다. 오래 두면 저절로 끝난다.
      if (linked) {
        await page.evaluate(() => { boardTest.run('goal', 'home'); applyFixtureToState(_lastFixtureData, { resetRunning: false }); });
        assert.equal(await page.evaluate(() => state.homeScore), score);
      }
      await page.evaluate(() => boardTest.run('goal', 'home'));
      await advance(121000);
      assert.equal((await read()).active, false);
    }

    // 6. 수동 모드의 퇴장 단축키와 별도 창에서 고친 점수는 테스트를 끝낸 원래 값에 반영된다.
    await page.evaluate(() => { activatePage('theme'); state.manualMode = true; showManualSection(true); syncManualInputs(); render(); persist(); document.activeElement?.blur(); });
    const real = await page.evaluate(() => ({ score: state.homeScore, red: state.redHome || 0 }));
    await page.evaluate(() => boardTest.run('red', 'home'));
    await page.keyboard.press('Shift+KeyQ');
    assert.deepEqual(await page.evaluate(() => [boardTest.status().active, state.redHome]), [false, real.red + 1]);
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => { Popout.open('theme', {}); })]);
    popup.on('pageerror', error => errors.push(error.message));
    await popup.waitForFunction(() => window.boardTest && document.getElementById('page-theme').classList.contains('active'));
    await popup.evaluate(() => { document.getElementById('boardTestCard').open = true; });
    await popup.locator('[data-board-test="goal"]').click();
    assert.equal(await page.evaluate(() => state.homeScore), real.score + 1);
    await popup.evaluate(() => document.activeElement?.blur());
    await popup.keyboard.press('KeyQ');
    await page.waitForFunction(expected => !boardTest.status().active && state.homeScore === expected, real.score + 1, { polling: 50 }).catch(() => {});
    assert.deepEqual(await page.evaluate(() => [boardTest.status().active, state.homeScore]), [false, real.score + 1]);
    assert.equal(await popup.evaluate(() => state.homeScore), real.score + 1);
    assert.deepEqual(errors, []);
    console.log('PASS: board test buttons');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
