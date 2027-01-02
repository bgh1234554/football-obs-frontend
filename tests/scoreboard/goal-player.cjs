// 방송 점수판의 골 애니메이션(js/core/goal-player.js): 점수가 늘 때만 재생하고, 재생할 수 없으면 숫자 깜빡임으로 넘어가며,
// 어떻게 끝나도 최신 점수가 남는다. 장면 그림 자체는 갤러리에서 눈으로 확인한다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { serveApp } = require('../helpers');

const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/1637598-lineup.json'), 'utf8'));

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 950 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => serveApp(route));
    await page.goto('http://localhost/');
    await page.clock.install();
    // 경기 응답이 온 것처럼 점수를 바꾼다. index는 점수판 순서다.
    const respond = (scores, index = 0) => page.evaluate(({ scores, index }) => withBoard(boards[index], () => {
      applyFixtureToState({ ..._lastFixtureData, matchInfo: { ..._lastFixtureData.matchInfo, ...scores } }, { resetRunning: false });
      maybeTriggerFixtureFlash();
    }), { scores, index });
    const read = (index = 0) => page.evaluate(index => {
      const board = boards[index], text = part => boardPartIn(board.root, part).textContent;
      return { home: text('homeScore'), away: text('awayScore'), total: text('totalScoreLeft'), state: board.state.homeScore,
        scenes: board.root.querySelectorAll('.gt').length, flash: board.root.matches('.flash-update') || !!board.root.querySelector('.score.flash-update, [data-fsm-part$="Score"].flash-update'),
        busy: goalPlayer.busy(board) };
    }, index);
    const playing = (index = 0) => page.waitForFunction(index => boards[index].root.querySelector('.gt'), index, { polling: 50 });
    const load = index => page.evaluate(({ fixture, index }) => withBoard(boards[index], () => {
      fixture = structuredClone(fixture);
      Object.assign(fixture.matchInfo, { status: '2H', homeScore: 0, awayScore: 0 });
      _lastFixtureData = fixture;
      applyFixtureToState(fixture, {});
      maybeTriggerFixtureFlash();
    }), { fixture, index });

    await page.evaluate(() => { activatePage('main-big'); Object.assign(state, { aggEnabled: true, aggHomeBase: 2, aggAwayBase: 0 }); });
    await load(0);
    assert.equal((await read()).busy, false, '경기를 처음 불러올 때는 재생하지 않는다');

    // 장면의 팀 이름은 점수판의 풀네임 설정을 따른다.
    await page.evaluate(() => Object.assign(_lastFixtureData.matchInfo, { homeTeamName: '맨체스터 유나이티드', homeTeamNameShort: '맨유' }));
    for (const mode of ['long', 'short']) {
      await page.evaluate(mode => setSetting('teamName', mode), mode);
      await respond({});
      await page.evaluate(() => goalPlayer.preview('home'));
      await playing();
      assert.equal(await page.evaluate(() => boards[0].root.querySelector('.gt-n').textContent), mode === 'long' ? '맨체스터 유나이티드' : '맨유');
      await page.evaluate(() => goalPlayer.stop(boards[0]));
    }

    // 1. 점수는 state에 바로 들어가고, 화면에서는 장면이 숫자를 가린 뒤에 바뀐다. 합계 점수도 함께 바뀐다.
    await respond({ homeScore: 1 });
    await page.evaluate(() => { evSpotlightTest([evCreateMarkerRow({ label: '하프타임', elapsed: 45 })], boards[0]); });
    assert.deepEqual(await read().then(({ home, state, flash }) => ({ home, state, flash })), { home: '0', state: 1, flash: false });
    await playing();
    await page.evaluate(() => render());
    assert.equal((await read()).home, '0', '재생 중에 다시 그려도 이전 점수를 유지한다');
    await page.clock.runFor(1500);
    let now = await read();
    assert.deepEqual([now.home, now.total, now.scenes], ['1', '3', 1]);
    assert.equal(await page.locator('.ev-spotlight.is-visible').count(), 0, '알림은 장면이 끝날 때까지 기다린다');
    await page.clock.runFor(2300);
    assert.deepEqual(await read().then(({ home, scenes, busy }) => ({ home, scenes, busy })), { home: '1', scenes: 0, busy: false });
    assert.equal(await page.locator('.ev-spotlight.is-visible').count(), 1, '장면이 끝나면 알림을 띄운다');
    await respond({ homeScore: 1 });
    assert.equal((await read()).busy, false, '같은 점수를 다시 받으면 재생하지 않는다');

    // 2. 한 번에 두 골이면 한 골씩 이어서 보여 준다. 그사이 취소되면 바로 끝내고 지금 점수를 보여 준다.
    await respond({ homeScore: 3 });
    await playing();
    await page.clock.runFor(1500);
    assert.equal((await read()).home, '2');
    await page.clock.runFor(2200);
    await playing();
    await respond({ homeScore: 2 });
    await page.clock.runFor(100);
    now = await read();
    assert.deepEqual([now.home, now.scenes, now.busy], ['2', 0, false], '득점 취소');

    // 3. 테마를 바꾸면 장면을 치우고 새 테마에 지금 점수를 보여 준다.
    await respond({ awayScore: 1, homeScore: 2 });
    await playing();
    await page.evaluate(() => applyTheme('pl', null));
    await page.clock.runFor(200);
    now = await read();
    assert.deepEqual([now.away, now.scenes, now.busy], ['1', 0, false], '테마 변경');
    await page.waitForFunction(() => !boards[0].theme.pendingLink, null, { polling: 50 });

    // 4. 수동으로 빠르게 올리면 장면 하나로 합치고 마지막 점수를 보여 준다. 내릴 때는 재생하지 않는다.
    await page.evaluate(() => { state.manualMode = true; changeManualScore('home', 1); changeManualScore('home', 1); });
    await playing();
    await page.clock.runFor(1500);
    assert.equal((await read()).home, '4');
    await page.clock.runFor(2300);
    assert.equal((await read()).busy, false, '장면을 줄 세우지 않는다');
    await page.evaluate(() => { changeManualScore('home', -1); });
    now = await read();
    assert.deepEqual([now.home, now.busy], ['3', false]);

    // 5. 점수판마다 따로 재생한다.
    await page.evaluate(() => { state.manualMode = false; addBoard(createBoardRoot()); });
    await load(1);
    await page.evaluate(() => withBoard(boards[1], render));
    await page.waitForFunction(() => stagedBoards().length === 2 && boardPartIn(boards[1].root, 'board').offsetWidth, null, { polling: 50 });
    await load(0);
    await respond({ homeScore: 1 }, 0);
    await respond({ awayScore: 1 }, 1);
    await playing(0); await playing(1);
    // 배율이 걸린 점수판에서도 장면이 점수판 폭을 정확히 덮는다.
    for (const index of [0, 1]) {
      const gap = await page.evaluate(index => {
        const rect = selector => boards[index].root.querySelector(selector).getBoundingClientRect();
        const band = rect('.gt'), left = rect('[data-fsm-part="homeCard"]'), right = rect('[data-fsm-part="awayCard"]');
        return Math.max(Math.max(0, band.left - left.left), Math.max(0, right.right - band.right), band.top - left.top, left.bottom - band.bottom);
      }, index);
      assert(gap <= 1.5, `점수판 ${index + 1}을 덮지 못함: ${gap}`);
    }
    // 첫 득점자나 퇴장 선수가 나타나 점수판 자리가 밀려도 점수판 전체를 깜빡이지 않고 득점자 박스만 깜빡인다.
    await page.evaluate(() => { [...boards].forEach(goalPlayer.stop); state.noteEnabled = boards[1].state.noteEnabled = true; });
    await load(1);
    for (const goal of [true, false]) {
    const moved = await page.evaluate(goal => withBoard(boards[1], () => {
      goalPlayer.stop(boards[1]);
      const { root, el: nodes } = boards[1];
      state.notes = { home: '', away: '' };
      render(); syncBoardPosition(); _flashSnapshot = scoreFlashSnapshot();
      root.querySelectorAll('.flash-update').forEach(node => node.classList.remove('flash-update'));
      const before = root.style.translate;
      if (goal) state.awayScore += 1;
      state.notes = { home: '', away: "90' 긴 이름의 첫 번째 득점자" };
      render(); syncBoardPosition(); maybeTriggerFixtureFlash(); syncBoardPosition();
      return { moved: root.style.translate !== before, busy: goalPlayer.busy(boards[1]), whole: root.classList.contains('flash-update'), note: nodes.awayNoteSide.classList.contains('flash-update') };
    }), goal);
    assert.deepEqual(moved, { moved: true, busy: goal, whole: false, note: true });
    }
    await page.clock.runFor(4000);
    assert.deepEqual([(await read(0)).home, (await read(1)).away, (await read(0)).busy, (await read(1)).busy], ['1', '1', false, false]);

    // 같이보기에서 점수판을 끄면 하단의 그 경기 이벤트 칸에서 재생한다. 두 경기에서 함께 들어가면 차례로 나온다.
    const panel = () => page.evaluate(() => {
      const host = document.querySelector('.gt-panel'), content = document.getElementById('wt-content');
      const rect = node => node.getBoundingClientRect(), band = host && rect(host.querySelector('.gt')), box = rect(content);
      return { mode: content.dataset.mode, other: content.dataset.other || '', shown: !!host, board: !!document.querySelector('#boardStageWrap .gt'),
        fits: !!band && Math.abs(band.width - box.width) < 2 && Math.abs(band.top + band.bottom - box.top - box.bottom) < 4 && band.height <= box.height + 2 };
    });
    const inPanel = () => page.waitForSelector('.gt-panel .gt', { state: 'attached' });
    await page.evaluate(() => {
      activatePage('watch');
      applySelectedFixturePanels(_lastFixtureData, buildEffectiveFixtureData(_lastFixtureData), { isNewFixture: true });
    });
    await page.clock.runFor(300);
    for (const height of [950, 1080]) {
      await page.setViewportSize({ width: 1920, height });
      await page.clock.runFor(300);
      await load(0); await load(1);
      await respond({ homeScore: 1 }, 0);
      await respond({ awayScore: 1 }, 1);
      await inPanel();
      await page.clock.runFor(1500);
      assert.deepEqual(await panel(), { mode: 'events', other: '', shown: true, board: false, fits: true }, `${height}: 선택된 경기`);
      await page.clock.runFor(2300);
      assert.equal((await panel()).shown, false, '이벤트를 이어서 보여 준다');
      assert.equal((await panel()).mode, 'events');
      await page.clock.runFor(5300);
      await inPanel();
      await page.clock.runFor(1500);
      assert.deepEqual(await panel(), { mode: 'events', other: '2', shown: true, board: false, fits: true }, `${height}: 다른 경기`);
      await page.clock.runFor(8000);
      assert.deepEqual([(await read(0)).busy, (await read(1)).busy, (await panel()).shown], [false, false, false]);
    }
    // 패널 전환을 멈춘 채 다른 패널을 보고 있으면 옮기지 않는다. 재생 중 점수판을 켜면 바로 치운다.
    await page.evaluate(() => { document.querySelector('.wt-panel-pause').click(); });
    await page.evaluate(() => { while (document.getElementById('wt-content').dataset.mode === 'events') document.getElementById('wt-choose').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
    await load(0);
    await respond({ homeScore: 1 });
    assert.equal((await read()).busy, false);
    await page.evaluate(() => { document.querySelector('.wt-panel-pause').click(); });
    await load(0);
    await respond({ homeScore: 1 });
    await inPanel();
    await page.evaluate(() => setSetting('watchBoard', 'on'));
    await page.clock.runFor(200);
    assert.deepEqual([(await read()).busy, (await panel()).shown, (await read()).home], [false, false, '1']);
    await page.evaluate(() => { setSetting('watchBoard', 'off'); activatePage('main-big'); });
    await page.setViewportSize({ width: 1920, height: 950 });
    await page.clock.runFor(1000);

    // 6. 설정을 끄거나 점수가 줄었거나 장면을 받지 못하면 예전처럼 숫자를 깜빡인다.
    await page.evaluate(() => setSetting('goalScene', 'off'));
    await respond({ homeScore: 2 });
    now = await read();
    assert.deepEqual([now.home, now.flash, now.busy], ['2', true, false], '설정 OFF');
    await page.evaluate(() => setSetting('goalScene', 'on'));
    await respond({ homeScore: 1 });
    assert.equal((await read()).busy, false, '점수 감소');

    // 7. 엠블럼과 소품은 일괄 변색하지 않는다. 바탕에 직접 놓는 글자와 공통 장면은 대비를 보장한다.
    const palettes = await page.evaluate(async () => {
      const [{ sceneColors }, { clubs, teamInfo }] = await Promise.all([import('/js/gallery/scene-colors.js'), import('/js/gallery/catalog.js')]);
      const bad = [];
      for (const club of clubs) for (const bg of ['#1b3a8f', '#c0392b', '#42c0ff', '#ffe000', '#ffffff', '#111111', '#0f7f4a']) {
        const team = { ...teamInfo(club.id), bg, ink: bg };
        for (const key of [club.scenes[0][0], 'centerCircle']) {
          const scene = sceneColors(team, key);
          if (teamColorContrastRatio(scene.bg, scene.ink) < 4.5 || (key === 'centerCircle' && scene.bg !== bg)) bad.push([club.name, bg, key]);
        }
      }
      const kit = { bg: '#1b3a8f', ink: '#ffe500' };
      const tractor = teamInfo(57);
      const swapped = sceneColors({ ...tractor, bg: tractor.ink, ink: tractor.bg }, 'tractor');
      const arsenal = teamInfo(42);
      const leeds = teamInfo(63);
      const fan = ['peacock', 'peacockScarf', 'peacockDisplay'].map(key =>
        sceneColors({ ...leeds, bg: leeds.ink, ink: leeds.bg }, key));
      return { bad, kit, tractor, swapped, leeds, fan, label: arsenal.ink, goal: sceneColors(arsenal, 'cannon').ink, common: sceneColors({ ...teamInfo(165), ...kit }, 'centerCircle'),
        away: sceneColors({ ...teamInfo(33), ...kit }, 'inferno'), hull: sceneColors({ ...teamInfo(64), bg: '#111111' }, 'maul') };
    });
    assert.deepEqual(palettes.bad, []);
    const { fan, leeds } = palettes;
    for (const palette of fan) assert.deepEqual([palette.bg, palette.scarf, palette.print], [leeds.bg, leeds.ink, leeds.bg],
      '리즈는 공작의 흰 바탕을 유지하고 머플러와 GOAL만 맞바꾼다');
    assert.deepEqual(palettes.common, palettes.kit);
    assert.equal(palettes.goal, palettes.label, '팀명과 같은 면에 놓인 아스날 GOAL은 기본 글자색을 유지한다');
    const { swapped, tractor } = palettes;
    assert.deepEqual([swapped.bg, swapped.track, swapped.print], [tractor.ink, tractor.bg, tractor.ink],
      '입스위치의 색을 맞바꾸면 바탕과 타이어 자국, 그 안의 글자도 함께 반전된다');
    assert.equal(palettes.away.bg, palettes.kit.bg);
    assert.equal(palettes.hull.bg, '#111111');
    assert.ok(palettes.hull.reverse, '어두운 유니폼은 발톱 아래의 밝은 면을 드러낸다');

    // 8. 드래그는 경기 설정이나 장면을 새로 만들지 않고 한 프레임에 마지막 색만 반영한다.
    // 공통 시안은 자체 엠블럼을 사용하므로 외부 로고 서버 없이 검사할 수 있다.
    const gallery = await browser.newPage({ reducedMotion: 'reduce' });
    gallery.on('pageerror', error => errors.push(error.message));
    await gallery.route('**/*', route => serveApp(route));
    await gallery.goto('http://localhost/goal-gallery.html?team=-1&continent=common');
    await gallery.waitForSelector('#seek:enabled');
    const preview = await gallery.evaluate(async () => {
      const frame = document.getElementById('boardFrame').contentWindow;
      const input = document.querySelector('#kitRows input[type=color]');
      const seek = document.getElementById('seek');
      seek.value = '2200';
      seek.dispatchEvent(new Event('input'));
      const canvas = frame.document.querySelector('.scene canvas');
      const original = input.value;
      const paint = frame.previewColors;
      let changes = 0;
      frame.previewColors = (...args) => { changes++; paint(...args); };
      for (const color of ['#aa0203', '#000aaf', '#226699']) {
        input.value = color;
        input.dispatchEvent(new Event('input'));
      }
      await new Promise(requestAnimationFrame);
      const calls = changes;
      input.dispatchEvent(new Event('change'));
      document.getElementById('swapKit').click();
      const swapped = document.getElementById('kit-ink').value;
      document.getElementById('resetKit').click();
      return { calls, swapped, restored: input.value === original, time: seek.value,
        reused: !!canvas && canvas === frame.document.querySelector('.scene canvas') };
    });
    assert.deepEqual(preview, { calls: 1, swapped: '#226699', restored: true, time: '2200', reused: true });
    // 대회 바탕을 쓰는 세 테마는 득점 팀을 바꾸거나 색을 편집해도 팀명과 글자판 배경을 유지한다.
    const cups = await gallery.frames().find(f => f.parentFrame()).evaluate(async () => {
      const { teamInfo, commonClub } = await import('/js/gallery/catalog.js');
      const checks = [];
      for (const league of [2, 3, 848]) {
        const home = teamInfo(commonClub.id), away = teamInfo(commonClub.opponent);
        clearGoal();
        const theme = await previewBoard({ league, home, away });
        for (const swap of [false, true]) {
          clearGoal();
          const paint = prepareGoal(swap ? away : home, theme, 'centerCircle', swap, 3500);
          paint(2300);
          const layer = document.querySelector('.gt'), side = swap ? 'away' : 'home';
          const card = getComputedStyle(document.querySelector('[data-fsm-part="' + side + 'Card"]'));
          const name = getComputedStyle(document.querySelector('[data-fsm-part="' + side + 'Name"]'));
          const stripe = layer.querySelector('.gt-stripe');
          // 팀색 띠는 점수판의 칸과 경계선, 모서리까지 같아야 한다.
          const real = document.querySelector('[data-fsm-part="' + side + (theme === 'cl' ? 'Card' : 'Color') + '"]');
          const edge = node => { const css = getComputedStyle(node); return [css.backgroundImage, css.borderBottom, css.boxShadow, css.borderRadius, css.outline].join(); };
          const surface = theme === 'cl' ? stripe : layer.querySelector('.gt-f').children[Number(swap)];
          previewColors(side, '#123456', '#fedcba', false);
          const style = getComputedStyle(surface);
          checks.push(layer.dataset.cup === theme && style.backgroundColor === card.backgroundColor &&
            style.backgroundImage === card.backgroundImage && getComputedStyle(layer.querySelector('.gt-n')).color === name.color &&
            stripe.offsetWidth > 0 && stripe.offsetHeight > 0 && edge(stripe) === edge(real) &&
            edge(stripe).includes('18, 52, 86') && edge(stripe).includes('254, 220, 186'));
          paint(3500);
          clearGoal();
        }
      }
      return checks;
    });
    assert.deepEqual(cups, Array(6).fill(true), '유럽대항전의 팀색은 득점 팀 쪽 띠에만 적용한다');
    await gallery.close();

    // 9. 갤러리에서 정한 기본 시안이 실제 득점에 나온다. 없어진 시안이 저장돼 있으면 첫 시안으로 돌아간다.
    const host = await browser.newPage({ viewport: { width: 1920, height: 950 }, reducedMotion: 'reduce' });
    host.on('pageerror', error => errors.push(error.message));
    const crest = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#a33"/></svg>';
    const crestUrl = url => url.hostname !== 'localhost' && /\.(png|svg)$/.test(url.pathname);
    const serve = page => page.route('**/*', route => crestUrl(new URL(route.request().url()))
      ? route.fulfill({ body: crest, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' } }) : serveApp(route));
    await serve(host);
    await host.goto('http://localhost/goal-gallery.html?team=66');
    await host.waitForSelector('#seek:enabled');
    await host.click('#variants button:nth-child(2)');
    await host.click('#setDefault');
    assert.equal(await host.getAttribute('#setDefault', 'aria-disabled'), 'true');
    await host.goto('http://localhost/');
    const scene = async () => {
      await host.evaluate(fixture => {
        fixture.matchInfo.homeTeamId = 66;
        applyFixtureToState(fixture, { resetRunning: true }); _lastFixtureData = fixture; render();
        state.homeScore++; goalPlayer.scored('home', state.homeScore - 1, state.homeScore);
      }, fixture);
      await host.waitForSelector('.gt');
      const key = await host.getAttribute('.gt', 'data-scene');
      await host.waitForFunction(() => !goalPlayer.busy(boards[0]));
      return key;
    };
    assert.equal(await scene(), 'floodlights');
    await host.evaluate(() => localStorage.setItem('obs.goal.scenes.v1', '{"66":"gone"}'));
    assert.equal(await scene(), 'villanAce');
    await host.close();

    const offline = await browser.newPage({ viewport: { width: 1920, height: 950 } });
    offline.on('pageerror', error => errors.push(error.message));
    await offline.route('**/*', route => route.request().url().includes('/js/gallery/') ? route.abort() : serveApp(route));
    await offline.goto('http://localhost/');
    await offline.evaluate(() => { state.homeScore = 1; goalPlayer.scored('home', 0, 1); });
    await offline.waitForFunction(() => el.homeScore.classList.contains('flash-update') && !goalPlayer.busy(boards[0]));
    assert.equal(await offline.evaluate(() => el.homeScore.textContent), '1');

    assert.deepEqual(errors, []);
    console.log('goal-player: passed');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
