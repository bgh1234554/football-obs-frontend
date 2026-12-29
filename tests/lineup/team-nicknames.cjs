const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { openPage, settle } = require('../helpers');

(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ deviceScaleFactor: 1, viewport: { width: 1920, height: 1080 } });
    const page = await openPage(context, { platform: 'Win32' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', dialog => dialog.accept());
    const fixture = await page.evaluate(async () => {
      activatePage('main-small');
      setSetting('statsAutoSwipe', 'off');
      /** 4-4-2 그리드를 가진 선발 11명을 만든다 (offset = 시작 playerId). */
      const roster = offset => Array.from({ length: 11 }, (_, i) => ({ playerId: offset + i, number: i + 1, name: `선수 ${i}`, grid: buildManualGridValues('4-4-2')[i] }));
      const f = { matchInfo: { fixtureId: 10001, homeTeamId: 101, awayTeamId: 202,
        homeTeamName: '홈팀 전체 이름', homeTeamNameShort: '홈팀', awayTeamName: '원정팀 전체 이름', awayTeamNameShort: '원정팀',
        homeScore: 2, awayScore: 1, status: 'NS' },
        homeLineup: { formation: '4-4-2', startXi: roster(1000), substitutes: [] },
        awayLineup: { formation: '4-4-2', startXi: roster(2000), substitutes: [] },
        homeInjuries: [], awayInjuries: [], events: [], playerStats: [] };
      /** API 대신 테스트 경기 데이터의 복사본을 돌려준다. */
      fetchFixture = async () => structuredClone(f);
      await fetchAndApplyFixtureData(f.matchInfo.fixtureId, { silent: true });
      setPlayerNickname(1000, '선수 별명');
      return f;
    });
    /** 점수판과 패널에 표시된 홈/원정 팀 이름을 읽는다. */
    const displayed = () => page.evaluate(() => ({
      home: document.querySelector('#team-text-left').textContent,
      away: document.querySelector('#team-text-right').textContent,
      homeLabels: [...document.querySelectorAll('[data-team-nickname-side="home"]')].map(el => el.textContent),
      awayLabels: [...document.querySelectorAll('[data-team-nickname-side="away"]')].map(el => el.textContent),
    }));
    /** 점수판은 수정 선택 메뉴를 거쳐 이름 편집기로 진입한다. 패널 라벨은 바로 진입한다. */
    const openEditor = async selector => {
      await page.locator(selector).click();
      if (selector === '#homeName' || selector === '#awayName') {
        await page.locator('#scoreboardTeamEditMenu [data-team-edit="name"]').click();
      }
    };
    /** selector 라벨을 클릭해 팀 닉네임을 name으로 저장한다. */
    const edit = async (selector, name) => {
      await openEditor(selector);
      await page.locator('#teamNickInput').fill(name);
      await page.locator('#teamNickSave').click();
      await settle(page);
    };
    // 닉네임이 API 단축명이나 풀네임과 같아도 점수판이 여러 개일 때 다른 길이로 바꾸지 않는다.
    assert.deepEqual(await page.evaluate(() => {
      const info = currentBoard().poll.data.matchInfo, identity = scoreboardTeamIdentity('home'), before = state.boardLongNames;
      const original = [info.homeTeamName, info.homeTeamNameShort];
      Object.assign(info, { homeTeamName: '긴 이름', homeTeamNameShort: '짧은' });
      const shown = [['짧은', true], ['긴 이름', false]].map(([nickname, long]) => {
        setTeamNickname(identity, nickname); state.boardLongNames = { teamName: long };
        return scoreboardTeamLabel('home', 1);
      });
      setTeamNickname(identity, ''); state.boardLongNames = before;
      [info.homeTeamName, info.homeTeamNameShort] = original;
      return shown;
    }), ['짧은', '긴 이름']);
    await edit('#homeName', '홈 별명');
    let names = await displayed();
    assert.equal(names.home, '홈 별명');
    assert(names.homeLabels.length >= 3 && names.homeLabels.every(n => n === '홈 별명'), JSON.stringify(names));
    await edit('#benchPanel [data-team-nickname-side="away"]', '원정 별명');
    names = await displayed();
    assert.equal(names.away, '원정 별명');
    assert(names.awayLabels.every(n => n === '원정 별명'), JSON.stringify(names));
    await edit('#injuryPanel [data-team-nickname-side="home"]', '<b>홈 별명</b>');
    assert.equal(await page.locator('#homeName b').count(), 0);
    await edit('.page.active .dp-lineup-team-name[data-team-nickname-side="home"]', '피치 별명');
    await page.evaluate(() => { setSetting('teamName', 'long'); });
    await settle(page);
    assert.equal((await displayed()).home, '피치 별명');
    await page.evaluate(async () => { await fetchAndApplyFixtureData(10001, { silent: true }); });
    assert.equal((await displayed()).home, '피치 별명');
    await page.evaluate(() => { activatePage('main-big'); setSetting('splitLineup', 'on'); });
    await settle(page);
    await edit('.page.active .dp-lineup-team-name[data-team-nickname-side="home"]', '피치 별명');
    await page.evaluate(() => setSetting('splitLineup', 'off'));
    assert.equal(await page.locator('.page.active .is-formation-only [data-team-nickname-side]').count(), 0);
    await page.evaluate(() => { activatePage('main-small'); state.boardScale = 75; reapplyBoardScale(); });
    await openEditor('#homeName');
    const popup = await page.locator('#teamNickPopup').boundingBox();
    assert(popup.x >= 0 && popup.y >= 0 && popup.x + popup.width <= 1920 && popup.y + popup.height <= 1080);
    await page.locator('#teamNickCancel').click();

    // 새로고침과 홈/원정이 바뀐 다른 경기에서도 ID로 같은 닉네임을 찾는다.
    await page.reload();
    await settle(page);
    assert.equal((await displayed()).home, '피치 별명');
    await page.evaluate(async f => {
      const m = f.matchInfo;
      for (const field of ['TeamId', 'TeamName', 'TeamNameShort']) [m[`home${field}`], m[`away${field}`]] = [m[`away${field}`], m[`home${field}`]];
      m.fixtureId = 10002;
      /** 홈/원정을 바꾼 테스트 경기 데이터를 돌려준다. */
      fetchFixture = async () => f;
      await fetchAndApplyFixtureData(10002, { silent: true });
    }, fixture);
    assert.equal((await displayed()).away, '피치 별명');
    assert.equal((await displayed()).home, '원정 별명');

    // 키보드 진입과 취소, 빈 값 저장, 개별 초기화를 확인한다.
    await page.locator('#awayName').focus();
    await page.keyboard.press('Enter');
    await page.locator('#scoreboardTeamEditMenu [data-team-edit="name"]').press('Enter');
    await page.locator('#teamNickInput').fill('저장하지 않음');
    await page.keyboard.press('Escape');
    assert.equal((await displayed()).away, '피치 별명');
    await edit('#awayName', '   ');
    assert.equal((await displayed()).away, '홈팀 전체 이름');
    await openEditor('#homeName');
    await page.locator('#teamNickClear').click();
    assert.equal((await displayed()).home, '원정팀 전체 이름');

    // 설정 목록 삭제와 팀 전체 초기화는 선수 닉네임에 영향을 주지 않는다.
    await edit('#homeName', '목록 삭제');
    await page.locator('#showTeamNicknameListBtn').evaluate(el => el.click());
    await page.locator('[data-team-nick-delete="202"]').click();
    assert.equal((await displayed()).home, '원정팀 전체 이름');
    await page.locator('#teamNickListClose').click();
    await edit('#awayName', '전체 삭제');
    await page.locator('#clearAllTeamNicknamesBtn').evaluate(el => el.click());
    assert.equal((await displayed()).away, '홈팀 전체 이름');
    assert.equal(await page.evaluate(() => getPlayerNickname(1000)), '선수 별명');

    // 다른 창의 저장 및 삭제도 점수판과 패널을 바로 갱신한다.
    const other = await page.context().newPage();
    await other.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>storage peer</title>' }));
    await other.goto('http://localhost/');
    await other.evaluate(() => {
      localStorage.setItem('obs.team.nicknames.v1', JSON.stringify({ '202': { name: '원정팀 전체 이름', nickname: '다른 창 별명' } }));
    });
    await page.waitForFunction(() => document.querySelector('#team-text-left').textContent === '다른 창 별명');
    assert.equal((await displayed()).home, '다른 창 별명');
    await other.evaluate(() => localStorage.removeItem('obs.team.nicknames.v1'));
    await page.waitForFunction(() => document.querySelector('#team-text-left').textContent === '원정팀 전체 이름');
    await other.close();
    await page.evaluate(() => {
      resetFixtureDrivenState({ clearFixtureId: true, clearCache: true });
      state.homeName = '수동 팀'; state.manualMode = true; render();
    });
    await edit('#homeName', '수동 별명');
    assert.equal((await displayed()).home, '수동 별명');
    assert.equal(await page.evaluate(() => readTeamNicknames()['n:수동 팀'].nickname), '수동 별명');
    await page.evaluate(() => {
      state.teamNicknameTeams = { home: teamNicknameIdentity({ homeTeamId: 999, homeTeamName: '이전 API 팀' }, 'home') };
      setTeamNickname(state.teamNicknameTeams.home, '이전 API 별명');
      el.manualHomeName.value = '새 수동 팀';
      el.manualHomeName.dispatchEvent(new Event('input'));
    });
    assert.equal((await displayed()).home, '새 수동 팀');
    assert.deepEqual(errors, []);
    console.log('PASS: team nickname click paths, persistence, polling, swapped teams, name settings, reset isolation, storage refresh and manual fallback.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
