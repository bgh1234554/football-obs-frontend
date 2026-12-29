const { pageDelay } = require('../helpers');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../..');
const draftRoot = path.resolve(process.argv[2] || root);
(async () => {
  const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 950 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname !== 'localhost') return route.abort();
      const relative = decodeURIComponent(url.pathname === '/' ? '/overlay_dashboard.html' : url.pathname);
      const draftFile = path.join(draftRoot, relative);
      const file = fs.existsSync(draftFile) ? draftFile : path.join(root, relative);
      if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ body: fs.readFileSync(file), contentType: ({ '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' })[path.extname(file)] || 'application/octet-stream' });
    });
    await page.goto('http://localhost/');

    await page.evaluate(() => {
      activatePage('main-big'); setSetting('statCycleAuto','on'); setSetting('statsAutoSwipeSec',2.5);
      const data={matchInfo:{fixtureId:'scroll-test',status:'1H',elapsed:40,homeTeamId:1,awayTeamId:2},events:Array.from({length:20},(_,i)=>({side:'home',teamId:1,type:'Goal',detail:'Normal Goal',elapsed:i+1,playerId:i+1,playerName:'Player '+i}))};
      applyEventsPanel(data,{animate:false}); _lpAutoClear(); window._lpStatMatchInfoAvailable=true; _lpStatCycle.mode='match_info'; lpStatUpdateVisibility();
    });
    await pageDelay(page, 100);
    await page.evaluate(()=>{
      const data=structuredClone(window._eventsLastData);
      data.events.push({side:'home',teamId:1,type:'Goal',detail:'Normal Goal',elapsed:40,playerId:999,playerName:'NEW TEST'});
      window._eventsLastData=data;
      const prepared=lpStatPrepareForNewEvent(); applyEventsPanel(data); if(prepared)lpStatResumeAfterNewEventRendered();
    });
    const snapshot=()=>page.evaluate(()=>{
      const el=document.querySelector('.layout-big .lp-stat .ev-list');
      const row=[...el.children].find(row=>row.textContent.includes('NEW TEST'));
      return {mode:_lpStatCycle.mode,top:el.scrollTop,max:el.scrollHeight-el.clientHeight,
        held:row.classList.contains('ev-row-glow-held'),shadow:getComputedStyle(row).boxShadow,
        transition:getComputedStyle(row).transitionProperty,visible:row.getBoundingClientRect().bottom>el.getBoundingClientRect().top && row.getBoundingClientRect().top<el.getBoundingClientRect().bottom};
    });
    await pageDelay(page, 100);
    let state=await snapshot();
    assert.equal(state.mode,'events'); assert.equal(state.top,0);
    assert(state.visible && state.held); assert(state.transition.includes('transform'));
    assert.notEqual(state.shadow,'none');
    const pager=page.locator('.layout-big [data-events-panel] .lp-page-nav span');
    const last=Number((await pager.innerText()).split('/')[1]);
    assert(last>=3);
    await pageDelay(page, 4300);
    assert.equal(await pager.innerText(),'1 / '+last);
    for (let n=last;n>=1;n--) {
      await page.waitForFunction(n=>_lpPages.events.index===n-1,n,{timeout:4000});
      assert.equal((await snapshot()).top,0);
      if (n===last) {
        await page.evaluate(()=>applyEventsPanel(window._eventsLastData));
        assert.equal(await pager.innerText(),last+' / '+last,'폴링 후에도 읽던 페이지를 유지한다.');
      }
    }
    assert((await snapshot()).held);
    await page.waitForFunction(()=>_lpStatCycle.mode==='match_info',null,{timeout:4000});
    assert.equal((await snapshot()).held,false);
    assert.deepEqual(errors,[]);
    console.log('PASS: visible top insertion, five-second hold, oldest-to-newest pages, polling continuity, glow through completion and previous-panel return.');

    // 여기까지는 실제 시간으로 새 이벤트의 삽입과 이동을 관찰한다. 이후에는 긴 상대전적과
    // 이벤트 구간 알림의 대기를 가상 시계로 진행한다. 실제 시계에서 만든 예약을 먼저
    // 정리하지 않으면 설치 뒤 clearTimeout()으로 정리되지 않는 기존 예약이 남을 수 있다.
    // 그러면 수동으로 선택한 패널이 이전 자동 전환에 의해 바뀌어 검증 결과가 흔들린다.
    await page.evaluate(() => { setSetting('statCycleAuto', 'off'); _lpAutoClear(); });
    await page.clock.install();
    const startedAt = await page.evaluate(() => Date.now());
    const baseFixture = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/1637598-lineup.json'), 'utf8'));
    // 긴 상대전적과 후보명단도 실제 DOM 교체/폴링 뒤 스크롤을 이어간다.
    // 후보를 60명 넣어 기본 패널 크기에서도 2열로 모두 표시할 수 없는 조건을 만든다.
    // 실제 서비스의 명단 정원을 뜻하는 값이 아니라, 스크롤 경로를 확실히 실행하는 데이터다.
    await page.evaluate(async fixture => {
      setSetting('statCycleAuto', 'off');
      window.scrollFixture = structuredClone(fixture);
      const players = Array.from({ length: 60 }, (_, i) => ({ playerId: 90000 + i, number: i + 1, name: `후보 선수 ${i}` }));
      scrollFixture.homeLineup.substitutes = players;
      scrollFixture.awayLineup.substitutes = players;
      fetchFixture = async () => structuredClone(scrollFixture);
      await fetchAndApplyFixtureData(scrollFixture.matchInfo.fixtureId, { silent: true }); clearPolling();
      window.scrollHth = { matches: Array.from({ length: 35 }, (_, i) => ({
        fixtureId: i + 1, date: '2020-01-01T12:00:00Z', homeTeamId: fixture.matchInfo.homeTeamId,
        awayTeamId: fixture.matchInfo.awayTeamId, homeTeamName: '홈 팀', awayTeamName: '원정 팀',
        homeScore: 1, awayScore: 0, leagueName: '테스트 대회',
        venueName: i === 0 ? '경기장 이름이 길어서 날짜와 함께 두 줄에 걸쳐 표시되는 테스트 경기장 이름' : '경기장'
      })) };
      applyHthPanel(scrollHth, scrollFixture);
    }, baseFixture);
    for (const view of ['main-big', 'main-small']) {
      // 두 레이아웃은 같은 페이지로 나뉜다. 이 구간은 자동 전환을 꺼 두어 사용자가 읽던 페이지를 재렌더가 바꾸는 문제와 자동 이동 자체의 문제를 구분한다.
      const panel = view === 'main-big' ? '.layout-big' : '.lp-events-s';
      await page.evaluate(view => {
        setSetting('statCycleAuto', 'off'); activatePage(view); _lpAutoClear();
        if (view === 'main-small') {
          // 창모드에서 스탯 패널과 높이를 나눠 쓰고 경기장 이름 한 건이 두 줄이 되는 상황을 재현한다.
          smallStatsHeightRatio = 1 - 385 / getSmallStatsHeightMetrics().available;
          applySmallStatsHeight();
          hthSetMode('hth');
        }
        else { _lpStatCycle.mode = 'hth'; lpStatUpdateVisibility(); }
      }, view);
      await page.clock.runFor(100);
      {
        const nav=page.locator(panel+' [data-hth-panel] .lp-page-nav');
        assert.match(await page.locator(panel+' .lp-hth-record').innerText(),/최근 12경기/);
        if (view === 'main-small') {
          assert.equal(await nav.locator('span').innerText(), '1 / 4');
          assert.equal(await page.locator(panel+' .hth-row:visible').count(), 3);
          assert(await page.locator(panel+' .hth-list').evaluate(list => list.scrollHeight <= list.clientHeight));
        }
        if (view === 'main-big') {
          // 경기장과 도시 이름이 긴 경기가 섞여도 한 줄로 맞춰 기본 크기에서 세 경기씩 보여 준다.
          await page.evaluate(() => applyHthPanel({ matches: scrollHth.matches.map((match, i) => ({ ...match,
            season: 2025, leagueName: '잉글랜드 프리미어 리그', leagueRound: 'Regular Season - 5',
            venueName: '아메리칸 익스프레스 스타디움', venueCity: i % 2 ? 'Falmer, East Sussex' : 'Brighton' })) }, scrollFixture));
          await page.clock.runFor(100);
          assert.equal(await page.locator(panel+' .hth-row:not(.lp-off-page)').count(), 3);
          assert(await page.locator(panel+' .hth-row:not(.lp-off-page) .hth-meta').evaluateAll(lines => lines.every(line => line.scrollWidth <= line.clientWidth + 1)));
          await page.evaluate(() => applyHthPanel(scrollHth, scrollFixture));
          await page.clock.runFor(100);
        }
        await nav.getByLabel('다음 페이지').click();
        const current=await nav.locator('span').innerText();
        assert.match(current,/^2 /);
        await page.evaluate(()=>applyHthPanel(scrollHth,scrollFixture));
        assert.equal(await nav.locator('span').innerText(),current);
        await nav.getByLabel('이전 페이지').click();
        // 폴링으로 다시 그려도 긴 팀 이름은 잘리지 않고 짧은 이름으로 바뀐다.
        await page.evaluate(()=>{
          const info={...scrollFixture.matchInfo,homeTeamName:'아주 길고 길어서 한 줄에 들어가지 않는 홈팀 정식 전체 이름',homeTeamNameShort:'홈팀'};
          applyHthPanel(scrollHth,{...scrollFixture,matchInfo:info});
        });
        await page.clock.runFor(100);
        assert.equal(await page.locator(panel+' .lp-hth-record b').innerText(),'홈팀');
        await page.evaluate(()=>applyHthPanel(scrollHth,scrollFixture));
        // 더보기를 눌러도 보던 페이지에 머문다.
        await nav.getByLabel('다음 페이지').click();
        await nav.locator('.hth-more').click();
        assert.match(await nav.locator('span').innerText(),/^2 /);
        assert.match(await page.locator(panel+' .lp-hth-record').innerText(),/최근 24경기/);
        await page.evaluate(()=>{ _hthState.extraMatchCount=0; _lpPages.hth.index=0; applyHthPanel(scrollHth,scrollFixture); });
        if (view === 'main-small') await page.evaluate(() => resetSmallStatsHeight());
      }
    }
    await page.evaluate(() => {
      activatePage('main-big'); setSetting('statsAutoSwipeSec', 2.5); setSetting('statCycleAuto', 'on');
      _lpAutoClear(); _lpStatCycle.mode = 'hth'; lpStatUpdateVisibility();
    });
    await page.clock.runFor(2600);
    assert.equal(await page.evaluate(()=>_lpPages.hth.index),1);
    await page.evaluate(()=>applyHthPanel(scrollHth,scrollFixture));
    assert.equal(await page.evaluate(()=>_lpPages.hth.index),1);
    assert(await page.locator('.layout-big .hth-list').evaluate(list=>list.scrollHeight<=list.clientHeight));
    for (const side of ['home', 'away']) {
      await page.evaluate(side => {
        _lpAutoClear(); _lpStatCycle.mode = `bench_${side}`;
        const host = document.querySelector(`.layout-big [data-bench-${side}-panel]`);
        host.removeAttribute('data-bench-scroll');
        const panel = host.closest('.lp-stat'); panel.style.height = '160px'; panel.style.flex = '0 0 160px';
        lpStatUpdateVisibility();
      }, side);
      await page.clock.runFor(800);
      const selector = `.layout-big [data-bench-${side}-panel] .bc-body`;
      const before = await page.locator(selector).evaluate(list => list.scrollTop);
      assert(before > 0, `${side}: hidden bench starts scrolling after layout`);
      const rebalanced = await page.evaluate(side => {
        const panel = document.querySelector(`.layout-big [data-bench-${side}-panel]`);
        const list = panel.querySelector('.bc-body'), before = list.scrollTop;
        lpBenchCycleRebalance(panel);
        return { before, after: list.scrollTop };
      }, side);
      assert.equal(rebalanced.after, rebalanced.before, `${side}: rebalancing retains scroll position`);
      const replacement = await page.evaluate(side => {
        const panel = document.querySelector(`.layout-big [data-bench-${side}-panel]`);
        const previous = panel.querySelector('.bc-body'), top = previous.scrollTop;
        renderBenchCyclePanels(scrollFixture);
        // 브라우저가 제거된 목록에 전달하는 늦은 scroll 이벤트를 재현한다.
        // 새 목록의 위치를 같은 작업 안에서 읽어 다음 프레임의 자동 이동이 잘못된
        // 초기화를 덮어주기 전에, 렌더 함수 자체가 즉시 위치를 넘겼는지 확인한다.
        previous.dispatchEvent(new Event('scroll'));
        return { before: top, after: panel.querySelector('.bc-body').scrollTop };
      }, side);
      assert(Math.abs(replacement.after - replacement.before) <= 1, `${side}: replacement restores position before the next frame: ${JSON.stringify(replacement)}`);
      await page.clock.runFor(200);
      const after = await page.locator(selector).evaluate(list => list.scrollTop);
      assert(after > before, `${side}: polling preserves bench auto scroll`);
    }
    await page.evaluate(() => { activatePage('main-small'); _lpAutoClear(); });
    // 작은 레이아웃은 두 팀의 목록이 동시에 보인다. 한쪽만 우연히 움직인 경우가
    // 통과하지 않도록 두 목록을 모두 확인한 뒤, 한쪽 조작과 전체 자동 해제를 구분한다.
    await page.clock.runFor(1400);
    const smallSelector = '#benchPanel .dp-list';
    const beforeSmall = await page.locator(smallSelector).evaluateAll(lists => lists.map(list => list.scrollTop));
    assert(beforeSmall.every(top => top > 0), 'small camera scrolls both bench lists');
    await page.evaluate(() => renderBenchPanel(scrollFixture, scrollFixture));
    await page.clock.runFor(250);
    const afterSmall = await page.locator(smallSelector).evaluateAll(lists => lists.map(list => list.scrollTop));
    assert(afterSmall.every((top, i) => top > beforeSmall[i]), 'small camera polling continues both lists');
    await page.locator(smallSelector).first().dispatchEvent('wheel');
    const manualTop = await page.locator(smallSelector).first().evaluate(list => list.scrollTop);
    await page.clock.runFor(500);
    assert.equal(await page.locator(smallSelector).first().evaluate(list => list.scrollTop), manualTop, 'manual scroll interrupts small bench animation');
    await page.evaluate(() => setSetting('statCycleAuto', 'off'));
    const stopped = await page.locator(smallSelector).evaluateAll(lists => lists.map(list => list.scrollTop));
    await page.clock.runFor(500);
    assert.deepEqual(await page.locator(smallSelector).evaluateAll(lists => lists.map(list => list.scrollTop)), stopped, 'auto off stops small bench animation');
    // 대시보드 뷰의 왼쪽 위 패널도 같은 설정으로 순환하고, 일시정지는 카메라 뷰와 따로 기억한다.
    const small = () => page.evaluate(() => _hthState.mode + (_hthState.mode === 'fixtures' ? teamFixturesSmallPage() : ''));
    const until = async step => {
      for (let i = 0; i < 60 && await small() !== step; i++) await page.clock.runFor(1000);
      assert.equal(await small(), step);
    };
    await page.evaluate(() => {
      window.teamFixtureCalls = 0;
      window.originalTeamFixtures = fetchTeamFixtures;
      fetchTeamFixtures = async () => { teamFixtureCalls++; return { matches: [] }; };
      hthSetMode('events'); setSetting('statCycleAuto', 'on');
      _lpStatCycle.paused = true; _lpAutoClear(); // 카메라 뷰의 순환이 하는 조회는 세지 않는다.
    });
    for (const step of ['hth', 'fixtures0', 'fixtures1', 'events', 'hth', 'fixtures0', 'fixtures1', 'events']) await until(step);
    assert.equal(await page.evaluate(() => teamFixtureCalls), 4, '되돌아온 최근/예정 경기는 다시 조회하지 않는다.');
    const pause = page.locator('.small-panel-pause-btn');
    await pause.click();
    await page.clock.runFor(8000);
    assert.equal(await small(), 'events');
    assert.deepEqual(await page.evaluate(() => [sessionStorage.getItem('obs.smallPanelCycle.paused.v1'), sessionStorage.getItem('obs.statCycle.paused.v1')]), ['1', null]);
    await pause.click();
    await until('hth');
    // 새 이벤트가 들어오면 이벤트 패널로 돌아온다. 같은 응답이 반복되면 순환을 이어 간다.
    const refresh = () => page.evaluate(async () => { await fetchAndApplyFixtureData(scrollFixture.matchInfo.fixtureId, { silent: true }); clearPolling(); });
    await refresh();
    assert.equal(await small(), 'hth');
    await page.evaluate(() => scrollFixture.events.push({ side: 'home', teamId: 1, type: 'Goal', detail: 'Normal Goal', elapsed: 89, playerId: 77, playerName: 'New Goal' }));
    await refresh();
    assert.equal(await small(), 'events');
    // 카메라 뷰와 같이 새 행을 먼저 보여 준 뒤 오래된 페이지부터 최신 페이지까지 읽는다.
    const smallPage = () => page.evaluate(() => [_lpPages.small_events.index, _lpPages.small_events.pages.length]);
    const [first, pageCount] = await smallPage();
    assert(first === 0 && pageCount > 1, String(pageCount));
    await page.clock.runFor(4000);
    assert.equal((await smallPage())[0], 0);
    for (let n = pageCount - 1; n >= 0; n--) {
      for (let i = 0; i < 20 && (await smallPage())[0] !== n; i++) await page.clock.runFor(500);
      assert.equal((await smallPage())[0], n);
      assert.equal(await small(), 'events');
    }
    // 페이지만 멈추면 지금 페이지를 보여 준 뒤 다음 패널로 넘어간다.
    await page.evaluate(() => hthSetMode('events'));
    await page.locator('.lp-events-s [data-events-panel] .lp-page-nav .st-pause').click();
    for (let i = 0; i < 10 && await small() === 'events'; i++) {
      assert.equal((await smallPage())[0], 0);
      await page.clock.runFor(500);
    }
    assert.equal(await small(), 'hth');
    await page.evaluate(() => { _lpPausedPages.clear(); hthSetMode('events'); });
    // 수정 메뉴가 열려 있거나 순위표를 보는 동안에는 넘기지 않는다.
    await page.evaluate(() => { const menu = document.createElement('div'); menu.className = 'ev-row-menu'; document.body.append(menu); });
    await page.clock.runFor(8000);
    assert.equal(await small(), 'events');
    await page.evaluate(() => { document.querySelector('.ev-row-menu').remove(); window.originalStandings = scoreaxisStandingsIsSmallMode; scoreaxisStandingsIsSmallMode = () => true; smallPanelCycle.sync(); });
    await page.clock.runFor(8000);
    assert.equal(await small(), 'events');
    assert.equal(await pause.isVisible(), false);
    await page.evaluate(() => { scoreaxisStandingsIsSmallMode = originalStandings; _lpStatCycle.paused = false; setSetting('statCycleAuto', 'off'); fetchTeamFixtures = originalTeamFixtures; });
    assert.equal(await pause.isVisible(), false);
    assert.equal(await page.locator('.small-panel-standings-btn').isVisible(), true);
    await page.evaluate(() => {
      const panel = document.querySelector('.layout-big .lp-stat'); panel.style.height = ''; panel.style.flex = '';
    });
    assert.deepEqual(errors, []);
    console.log('PASS: both camera HTH positions, HTH and both bench polling continuity, small bench manual interruption and auto off.');
    let fixtureId = 20261020;
    async function poll(status, elapsed, penalties = false) {
      await page.evaluate(async ({ status, elapsed, penalties }) => {
        Object.assign(window.spotlightFixture.matchInfo, { status, elapsed,
          homePenaltyScore: penalties ? 4 : null, awayPenaltyScore: penalties ? 3 : null });
        await fetchAndApplyFixtureData(window.spotlightFixture.matchInfo.fixtureId, { silent: true });
        clearPolling();
      }, { status, elapsed, penalties });
      await page.clock.runFor(50);
    }
    const notice = () => page.locator('.ev-spotlight:not([hidden])');
    let transparencyChecked = false;
    async function expectNotice(text) {
      // 구간 종료 알림은 이름만 보이고, 그 시점 점수(.ev-marker-score)는 이벤트 패널 목록에만 있다.
      const label = notice().locator('.ev-marker-label');
      assert.equal(((await label.count()) ? await label.innerText() : await notice().innerText()).trim(), text);
      if (await label.count()) {
        assert.equal(await notice().locator('.ev-marker-score').count(), 0, 'period notice hides the score');
        assert(await page.locator('[data-events-panel] .ev-period-marker .ev-marker-score').count() > 0, 'event list keeps the score');
      }
      if (!transparencyChecked) {
        for (const transparency of [0, 50, 100]) {
          await page.evaluate(value => setSetting('panelAlpha', value), transparency);
          const result = await notice().evaluate(host => ({ background: getComputedStyle(host).backgroundColor, textOpacity: getComputedStyle(host.querySelector('.ev-row')).opacity }));
          const rgba = result.background.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/);
          assert.equal(rgba ? Number(rgba[1]) : 1, (100 - transparency) / 100);
          assert.equal(result.textOpacity, '1');
        }
        await page.evaluate(() => setSetting('panelAlpha', 25));
        transparencyChecked = true;
      }
      await page.clock.runFor(5400);
      assert.equal(await notice().count(), 0);
    }
    for (const layout of ['main-big', 'main-small']) {
      async function start(status, elapsed) {
        await page.evaluate(async ({ fixture, id, status, elapsed, layout }) => {
          setSetting('statCycleAuto', 'off'); setSetting('eventSpotlight', 'board');
          window.spotlightFixture = structuredClone(fixture);
          Object.assign(window.spotlightFixture.matchInfo, { fixtureId: id, status, elapsed, homePenaltyScore: null, awayPenaltyScore: null });
          window.spotlightFixture.events = [];
          fetchFixture = async () => structuredClone(window.spotlightFixture);
          await fetchAndApplyFixtureData(id, { silent: true }); clearPolling(); activatePage(layout);
        }, { fixture: baseFixture, id: ++fixtureId, status, elapsed, layout });
        await page.clock.runFor(50);
        assert.equal(await notice().count(), 0, '첫 조회는 과거 구간을 알리지 않는다.');
      }
      await start('1H', 30);
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      const mixed = layout === 'main-small';
      for (const end of [3, 7, ...(mixed ? [10] : [])]) {
        await page.evaluate(({ end, mixed }) => {
          const events = window.spotlightFixture.events;
          // 기존 골의 선수 정보 보완과 별개 신규 이벤트가 한 응답에 함께 도착한다.
          if (end === 7) Object.assign(events[2], { playerId: 80003, playerName: '확정득점자' });
          while (events.length < end) {
            const minute = events.length + 1;
            const major = mixed && ({ 1: ['Goal', 'Own Goal'], 2: ['Card', 'Red Card'],
              4: ['Goal', 'Missed Penalty'], 5: ['Card', 'Second Yellow Card'] })[minute];
            events.push(minute === 3
              ? { type: 'Goal', detail: 'Normal Goal', side: 'home', elapsed: minute }
              : { type: major ? major[0] : 'Card', detail: major ? major[1] : 'Yellow Card',
                side: 'home', elapsed: minute, playerName: '선수' + minute });
          }
        }, { end, mixed });
        await poll('1H', 30);
      }
      await page.clock.fastForward(6500);
      await page.evaluate(() => { window.spotlightFixture.events[2].assistName = '확정도움'; });
      await poll('1H', 30);
      assert.equal(await notice().count(), 0);
      await page.evaluate(() => {
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await poll('1H', 30);
      for (const minute of (mixed ? [1, 2, 3, 4, 5, 8, 9, 10] : [3, 4, 5, 6, 7])) {
        const text = await notice().innerText();
        if (minute === 3) {
          assert(text.includes('확정득점자') && text.includes('확정도움'));
        } else assert(text.includes('선수' + minute));
        await page.clock.runFor(5350);
      }
      assert.equal(await notice().count(), 0);
      // 새 이벤트와 같은 응답에서 API가 기존 카드의 코멘트나 기존 골의 분을 고쳐도 다시 알리지 않는다.
      await page.evaluate(() => {
        const events = window.spotlightFixture.events;
        events[5].comments = 'Tripping';
        events[2].elapsed = 2;
        events.push({ type: 'Card', detail: 'Yellow Card', side: 'home', elapsed: 20, playerName: '선수새' });
      });
      await poll('1H', 30);
      assert((await notice().innerText()).includes('선수새'));
      await page.clock.runFor(5350);
      assert.equal(await notice().count(), 0, '코멘트나 분만 바뀐 기존 이벤트는 알리지 않는다.');
      await start('1H', 44);
      await poll('HT', 45); await expectNotice('하프타임');
      await poll('HT', 45); assert.equal(await notice().count(), 0, '같은 하프타임을 중복 알리지 않는다.');
      await poll('2H', 70); assert.equal(await notice().count(), 0);
      await poll('FT', 90); await expectNotice('풀타임');

      await start('2H', 89);
      await poll('BT', 90); await expectNotice('후반종료');
      await poll('PSO', 90, true);
      assert.equal(await notice().count(), 0, '직행 승부차기는 연장 종료 알림을 만들지 않는다.');
      assert.equal(await page.locator('.ev-period-marker').filter({ hasText: '연장' }).count(), 0);
      await poll('FT', 90, true); await expectNotice('풀타임');

      await start('2H', 89);
      await poll('ET1', 91); await expectNotice('후반종료');
      await poll('ET2', 106); await expectNotice('연장 전반 종료');
      await poll('PSO', 120, true); await expectNotice('연장 후반 종료');
      await poll('FT', 120, true); await expectNotice('풀타임');

      // 90분 고정 기록과 카라바오컵의 91분부터 증가하는 기록 모두 직행으로 처리합니다.
      for (const startMinute of [90, 91]) {
        await start('2H', 89);
        await poll('BT', 90); await expectNotice('후반종료');
        await page.evaluate(startMinute => {
          window.spotlightFixture.events = [
            { elapsed: 90, extra: 2, side: 'away', playerName: 'Card', type: 'Card', detail: 'Yellow Card' },
            { elapsed: startMinute, extra: null, side: 'home', playerName: 'Penalty', type: 'Goal', detail: 'Penalty', comments: 'Penalty Shootout' },
            { elapsed: startMinute + 9, extra: null, side: 'away', playerName: 'Last Penalty', type: 'Goal', detail: 'Penalty', comments: 'Penalty Shootout' }
          ];
        }, startMinute);
        await poll('PSO', 120, true);
        assert.equal(await page.locator('.ev-period-marker').filter({ hasText: '연장' }).count(), 0);
        assert(!(await notice().innerText()).includes('연장'));
        await page.evaluate(() => { setSetting('eventSpotlight', 'off'); setSetting('eventSpotlight', 'board'); });
        await poll('FT', 120, true); await expectNotice('풀타임');
        assert.equal(await page.locator('.ev-period-marker').filter({ hasText: '연장' }).count(), 0);
      }
    }
    // 앞의 검사가 가짜 시계를 5분 넘게 돌리면 일정 화면이 위젯을 다시 받으려고 새로고침되므로 시각을 되돌린다.
    await page.clock.setSystemTime(startedAt);
    // 크기 조절 견본은 설정창 위에 실제 배율로 보이며 경기 데이터와 신규 감지 상태를 바꾸지 않는다.
    await page.evaluate(() => { clearPolling(); setSetting('eventSpotlight', 'off'); openSettingsPopup(); });
    await page.getByRole('button', { name: '설정 검색', exact: true }).click();
    await page.getByRole('searchbox', { name: '설정 검색어' }).fill('신규 이벤트 표시 크기');
    const size = page.locator('#settingsBackdrop [data-settings-slider="eventSpotlightScale"]');
    const preview = page.locator('.ev-spotlight-preview.is-visible');
    const fixtureBefore = await page.evaluate(() => JSON.stringify(window._eventsLastData));
    for (const layout of ['main-big', 'main-small', 'schedule']) {
      await page.evaluate(layout => activatePage(layout), layout);
      await size.fill('125'); await size.fill('150');
      await page.clock.runFor(700);
      assert.equal(await preview.count(), 1, '연속 조절 후 견본은 하나만 표시한다.');
      await preview.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
      assert((await preview.innerText()).includes('미리보기 득점자'));
      const first = await preview.boundingBox();
      assert(first.width > 0 && first.height > 0, layout);
      const style = await preview.evaluate(el => ({ z: Number(getComputedStyle(el).zIndex), settingsZ: Number(getComputedStyle(document.getElementById('settingsBackdrop')).zIndex), pointer: getComputedStyle(el).pointerEvents }));
      assert(style.z > style.settingsZ, '열린 설정창보다 위에 표시한다.');
      assert.equal(style.pointer, 'none', '견본이 설정 조작을 막지 않는다.');
      await size.fill('200'); await page.clock.runFor(700);
      await preview.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
      const enlarged = await preview.boundingBox();
      assert(Math.abs(enlarged.width / first.width - 200 / 150) < .01, '실제 선택 배율대로 확대한다.');
      assert.equal(await page.evaluate(() => getSetting('eventSpotlight')), 'off', 'OFF 상태도 임시 견본만 표시한다.');
      assert.equal(await page.evaluate(() => JSON.stringify(window._eventsLastData)), fixtureBefore);
      await page.clock.runFor(5200);
      assert.equal(await preview.count(), 0, '견본은 자동으로 사라진다.');
    }
    await page.evaluate(() => {
      closeSettingsPopup(); activatePage('main-big'); setSetting('eventSpotlight', 'board');
      window.previewSource = document.createElement('div'); previewSource.innerHTML = '<div class="ev-list"></div>';
      evSpotlightAfterRender('after-preview', [previewSource]);
      evSpotlightPreview();
    });
    await page.clock.runFor(700);
    await page.evaluate(() => {
      previewSource.firstChild.append(evCreateRow({ type: 'Goal', detail: 'Normal Goal', side: 'home', playerName: '실제 신규 이벤트', elapsed: 89 }, { matchInfo: { status: '2H', elapsed: 89 } }, 'actual-after-preview'));
      evSpotlightMarkNewEvents(); evSpotlightAfterRender('after-preview', [previewSource]);
    });
    await page.clock.runFor(100);
    assert.equal(await preview.count(), 0, '실제 이벤트가 들어오면 견본을 치운다.');
    const actual = page.locator('.ev-spotlight:not(.ev-spotlight-preview).is-visible');
    assert((await actual.innerText()).includes('실제 신규 이벤트'));
    await actual.click();
    await page.clock.runFor(5400);
    const menu = page.getByRole('dialog', { name: '신규 이벤트 표시 크기', exact: true });
    await menu.getByRole('slider').fill('175');
    await page.clock.runFor(700);
    assert.equal(await preview.count(), 1, '팝업의 빠른 크기 메뉴에서도 견본을 표시한다.');
    await menu.getByRole('button', { name: '초기화', exact: true }).click();
    await page.clock.runFor(700);
    assert.equal(await page.evaluate(() => getSetting('eventSpotlightScale')), 125);
    assert.equal(await preview.count(), 1);
    await page.clock.runFor(5200);
    // 점수판 여러 개(Iter 12 D-3): 서브 점수판 경기의 새 골도 알리고 "홈 vs 원정" 줄을 붙인다.
    // 두 경기의 새 이벤트는 들어온 순서대로 하나씩 보여 준다.
    await page.evaluate(({ fixture }) => {
      activatePage('main-big'); setSetting('statCycleAuto', 'off'); setSetting('eventSpotlight', 'board');
      const make = id => { const d = structuredClone(fixture); Object.assign(d.matchInfo, { fixtureId: id, homeTeamName: `${id} 홈`, homeTeamNameShort: `${id} 홈`, awayTeamName: `${id} 원정`, awayTeamNameShort: `${id} 원정`, status: '2H', elapsed: 60, homePenaltyScore: null, awayPenaltyScore: null }); d.events = []; return d; };
      window.multiFixtures = { 'mb-1': make('mb-1'), 'mb-2': make('mb-2') };
      fetchFixture = async id => structuredClone(window.multiFixtures[String(id)]);
      window.multiGoal = (id, name, elapsed) => window.multiFixtures[id].events.push({ elapsed, side: 'home', teamId: window.multiFixtures[id].matchInfo.homeTeamId, playerId: 990000 + elapsed, playerName: name, type: 'Goal', detail: 'Normal Goal' });
      window.multiPoll = async (id, board) => { _pollGate = { board: null, at: 0 }; await fetchAndApplyFixtureData(id, { silent: true, board }); cancelPollingWake(board.poll); };
      window.multiSub = addBoard(createBoardRoot());
    }, { fixture: baseFixture });
    await page.evaluate(async () => { await multiPoll('mb-1', boards[0]); await multiPoll('mb-2', multiSub); });
    await page.clock.runFor(100);
    assert.equal(await notice().count(), 0, '서브 점수판 첫 조회도 과거 이벤트를 알리지 않는다.');
    await page.evaluate(async () => { multiGoal('mb-2', '서브경기득점자', 61); await multiPoll('mb-2', multiSub); });
    await page.clock.runFor(100);
    const subNotice = await notice().evaluate(host => ({ board: host.querySelector('.ev-spotlight-board')?.textContent || '', text: host.querySelector('.ev-row')?.innerText || '' }));
    const spot = await notice().evaluate(host => { const r = host.getBoundingClientRect(); return { center: (r.left + r.right) / 2 - innerWidth / 2, gap: r.top - Math.max(...stagedBoards().map(({ root }) => boardPartIn(root, 'board').getBoundingClientRect().bottom)) }; });
    assert(Math.abs(spot.center) < 2 && spot.gap > -20, `점수판이 여러 개면 알림은 화면 가운데, 점수판들 아래에 뜬다 ${JSON.stringify(spot)}`);
    assert.equal(subNotice.board, 'mb-2 홈 vs mb-2 원정', JSON.stringify(subNotice));
    assert(subNotice.text.includes('서브경기득점자'), JSON.stringify(subNotice));
    assert.equal(await page.evaluate(() => document.querySelector('.page.active [data-events-panel]').dataset.evFixtureId), 'mb-1', '패널은 선택된 점수판 경기를 유지한다.');
    await page.clock.runFor(5400);
    await page.evaluate(async () => {
      multiGoal('mb-1', '첫째경기득점자', 62); multiGoal('mb-2', '둘째경기득점자', 63);
      await multiPoll('mb-1', boards[0]); await multiPoll('mb-2', multiSub);
    });
    await page.clock.runFor(100);
    const order = [];
    for (let i = 0; i < 2; i++) {
      order.push(await notice().evaluate(host => `${host.querySelector('.ev-spotlight-board')?.textContent.slice(0, 4)}|${host.querySelector('.ev-row').innerText}`));
      await page.clock.runFor(5400);
    }
    assert(order[0].startsWith('mb-1') && order[0].includes('첫째경기득점자') && order[1].startsWith('mb-2') && order[1].includes('둘째경기득점자'), JSON.stringify(order));
    // 알림이 보이는 점수판의 경기를 바꾸면 기다리던 다른 점수판의 알림을 바로 이어서 보여 준다.
    await page.evaluate(async () => {
      multiGoal('mb-2', '바뀔경기득점자', 65); multiGoal('mb-1', '기다린득점자', 66);
      await multiPoll('mb-2', multiSub); await multiPoll('mb-1', boards[0]);
    });
    await page.clock.runFor(100);
    assert.match(await notice().locator('.ev-row').innerText(), /바뀔경기득점자/);
    await page.evaluate(async () => {
      multiFixtures['mb-3'] = structuredClone(multiFixtures['mb-2']);
      Object.assign(multiFixtures['mb-3'].matchInfo, { fixtureId: 'mb-3' });
      await multiPoll('mb-3', multiSub);
    });
    await page.clock.runFor(100);
    assert.match(await notice().locator('.ev-row').innerText(), /기다린득점자/);
    await page.clock.runFor(5400);
    assert.equal(await notice().count(), 0);
    await page.evaluate(() => multiPoll('mb-2', multiSub));
    // 점수판이 두 줄이면 첫 줄 띠와 둘째 줄 띠 사이 가운데 높이에 뜬다.
    await page.evaluate(async () => {
      window.multiExtra = [addBoard(createBoardRoot()), addBoard(createBoardRoot())];
      document.dispatchEvent(new CustomEvent('boards:change'));
    });
    await page.clock.runFor(1000);
    await page.evaluate(async () => { multiGoal('mb-2', '두줄득점자', 64); await multiPoll('mb-2', multiSub); });
    await page.clock.runFor(100);
    const between = await notice().evaluate(host => {
      host.getAnimations().forEach(animation => animation.finish()); // 나타나는 동안의 세로 이동을 끝낸다.
      const bands = stagedBoards().map(({ root }) => ({ row: root.dataset.boardRow, rect: root.querySelector('.scoreboard-main').getBoundingClientRect() }));
      const r = host.getBoundingClientRect(), upper = Math.max(...bands.filter(b => b.row === '0').map(b => b.rect.bottom)), lower = Math.min(...bands.filter(b => b.row === '1').map(b => b.rect.top));
      return { rows: bands.map(b => b.row).join(''), middle: (r.top + r.bottom - upper - lower) / 2, center: (r.left + r.right) / 2 - innerWidth / 2,
        scale: Number(host.style.getPropertyValue('--ev-spotlight-scale')) / (Number(getSetting('eventSpotlightScale')) / 100) };
    });
    assert.equal(between.rows, '0011', JSON.stringify(between));
    assert(Math.abs(between.middle) < 2 && Math.abs(between.center) < 2, `두 줄 사이 가운데에 뜬다 ${JSON.stringify(between)}`);
    assert.equal(between.scale, 1.25, '두 줄이어도 설정한 크기를 유지한다');
    await page.clock.runFor(5400);
    await page.evaluate(() => { for (const board of multiExtra) { boards.splice(boards.indexOf(board), 1); board.root.remove(); } });
    await page.evaluate(() => { boards.splice(boards.indexOf(multiSub), 1); multiSub.root.remove(); document.dispatchEvent(new CustomEvent('boards:change')); clearPolling(); });
    console.log('PASS: multiple boards alert sub-board events with a board line and show two fixtures in arrival order.');
    assert.deepEqual(errors, []);
    console.log('PASS: event lifecycle and size previews in both camera layouts, settings/schedule, quick menu, actual scale, cleanup and real-event priority.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });


