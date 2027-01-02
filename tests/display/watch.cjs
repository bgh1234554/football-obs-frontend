const { chromium } = require('playwright');
const { openPage, settle, pageDelay } = require('../helpers');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch();
  try {
    const p = await openPage(browser, { platform:'Win32', dpr:1, viewport:{width:1920,height:1080} });
    const errors = [];
    p.on('pageerror', error => errors.push(error.message));
    p.setDefaultTimeout(3000);
    const key = s => p.keyboard.press(s);
    const click = selector => p.locator(selector).first().click();
    const box = selector => p.locator(selector).boundingBox();
    const set = (k,v) => p.evaluate(([k,v]) => setSetting(k,v), [k,v]);
    const get = k => p.evaluate(k => getSetting(k), k);
    await key('0');
    await settle(p);
    assert.equal(new URL(p.url()).hash, '#/watch');
    const video = await box('#wt-video');
    assert.equal(video.width * 9, video.height * 16);
    assert.equal(video.width / 1920, .8);
    // 영상 자리 안내는 메뉴와 함께 숨고, 확인을 누르면 새로고침해도 다시 나오지 않는다.
    const hint = p.locator('#wt-video-hint');
    assert(await hint.isVisible());
    await key('h');
    assert(!await hint.isVisible());
    await key('h');
    await hint.getByRole('button').click();
    assert(!await hint.isVisible());
    await p.reload();
    await settle(p);
    assert(!await hint.isVisible());
    const checkSquare = async () => {
      const panel = await box('#wt-right');
      assert(Math.abs(panel.width - (p.viewportSize().height - panel.height)) < 1);
    };
    await checkSquare();
    for (const height of [949,954,980,1200]) {
      await p.setViewportSize({width:1919,height});
      await settle(p);
      await checkSquare();
    }
    await p.setViewportSize({width:1920,height:980});
    await settle(p);
    assert.deepEqual(await box('#wt-video'), video);
    await checkSquare();
    await set('watchUp',0);
    await p.reload();
    await settle(p);
    assert.equal((await box('#wt-right')).height,video.height);
    await p.locator('[data-wt-drag=Up]').dblclick();
    await settle(p);
    assert.equal(await get('watchUp'),'auto');
    await checkSquare();
    assert((await box('#tabsBar')).y >= video.height);
    // 영상 자리 왼쪽 위에도 메뉴 버튼이 하나 더 있고, H로 함께 숨는다.
    const topMenu = await box('#watchTopMenu');
    assert(topMenu && topMenu.x < video.width/2 && topMenu.y+topMenu.height <= video.height/4);
    await key('h');
    assert.equal(await box('#wt-gear'), null);
    assert.equal(await box('#watchTopMenu'), null);
    await key('h');
    await p.mouse.move(video.width,video.height-18);
    await p.mouse.down();
    await p.mouse.move(video.width-80,video.height-63);
    await p.mouse.up();
    assert((await box('#wt-video')).width < video.width);
    await p.reload();
    await settle(p);
    assert((await box('#wt-video')).width < video.width);
    await set('watchSize',80);
    await p.setViewportSize({width:1920,height:1080});
    await settle(p);
    const refreshed=[];
    await p.route('**/fixtures/987654321',async route=>{
      refreshed.push(route.request().headers()['x-force-refresh']);
      await route.fulfill({json:{}});
    });
    await p.evaluate(()=>{activeFixtureId='987654321';state.manualMode=false;});
    await click('#wt-refresh');
    await settle(p);
    assert.deepEqual(refreshed,['true']);
    assert(await p.locator('#wt-refresh').isDisabled());
    await p.evaluate(()=>{activeFixtureId=null;clearPolling();});
    const support = await box('#wt-support');
    const gear=await box('#wt-gear');
    assert(support.x>=gear.x+gear.width && Math.abs(support.y-gear.y)<1);
    await click('#wt-gear');
    await p.locator('#wt-drawer .wt-head > button:last-child').click({trial:true});
    const done=await box('.wt-head > button:last-child');
    assert(Math.abs(gear.x+gear.width/2-done.x-done.width/2)<1);
    assert(Math.abs(gear.y+gear.height/2-done.y-done.height/2)<1);
    assert.equal(await p.locator('.wt-head [data-watch-group="0"]').count(),0);
    // 암묵적인 기준 요소를 찾지 못해도 목록은 버튼 바로 옆에 열리고 영상 영역을 가리지 않는다.
    await click('.wt-head [data-watch-group="2"]');
    const countSelect = p.locator('#wt-drawer select[data-watch-key=watchEventCount]');
    const noAnchor = await p.addStyleTag({content:'#wt-drawer select::picker(select) {position-anchor:--missing}'});
    let keepOpen = false;
    for (const [width, height, move, value] of [[1915,1075],[1280,720,'Home','3'],[1280,640,'End','12']]) {
      await p.setViewportSize({width,height});
      await settle(p);
      // 첫 번째 목록은 닫지 않고 창 크기를 바꿔 열린 목록도 입력칸을 따라가는지 확인한다.
      if (!keepOpen) await countSelect.click();
      await settle(p);
      assert(await countSelect.evaluate(el => {
        const picker = getComputedStyle(el,'::picker(select)');
        const top = parseFloat(picker.top);
        const gap = el.selectedOptions[0].getBoundingClientRect().left - el.getBoundingClientRect().right;
        return el.matches(':open') && top >= document.querySelector('#wt-video').getBoundingClientRect().bottom - 1
          && gap >= 0 && gap < el.getBoundingClientRect().width
          && top + parseFloat(picker.height) <= innerHeight + 1;
      }), '선택 목록은 하단 패널 안에서 입력칸 오른쪽에 열린다.');
      keepOpen = !move;
      if (keepOpen) continue;
      await key(move);
      await key('Enter');
      assert.equal(await get('watchEventCount'),value);
    }
    await noAnchor.evaluate(el => el.remove());
    await set('watchEventCount','5');
    await p.setViewportSize({width:1920,height:1080});
    await settle(p);
    await click('.wt-head [data-watch-group="6"]');
    await click('#wt-drawer [data-watch-key=teamName] [data-choice=short]');
    assert.equal(await get('teamName'),'short');
    assert.equal(await p.locator('[data-sp-tab-section=watch] [data-watch-key=teamName]').count(),0);
    await click('.wt-head > button:first-of-type');
    await click('.wt-reset');
    await click('.wt-reset-confirm button:last-child');
    assert.equal(await get('teamName'),'short');
    await set('teamName','long');
    await click('#wt-drawer .wt-head [data-watch-group="1"]');
    await click('#wt-drawer [data-choice=bottom]');
    assert.equal(await p.inputValue('.sp-section [data-watch-key=watchLocation]'),'bottom');
    assert(await p.locator('.sp-section [data-watch-key=watchPitch]').isDisabled());
    assert(await p.locator('#wt-drawer [data-watch-key=watchPitch] button').first().isDisabled());
    assert(await p.locator('#wt-drawer [data-watch-key=watchMarks] button').first().isEnabled());
    await key('Escape');
    await p.evaluate(() => { openSettingsPopup(); applySettingsTab('watch'); });
    await p.selectOption('.sp-section [data-watch-key=watchLocation]','both');
    await p.evaluate(() => closeSettingsPopup());
    await click('#wt-gear');
    await click('#wt-drawer .wt-head [data-watch-group="1"]');
    assert.equal(await p.locator('#wt-drawer [data-watch-key=watchLocation] [aria-pressed=true]').getAttribute('data-choice'),'both');
    await key('Escape');
    await set('watchLocation','right');
    await p.evaluate(() => {
      const team = base => ({ formation:'4-3-3', coach:{name:'감독명'},startXi:buildManualGridValues('4-3-3').map((grid,i)=>({grid,playerId:base+i,name:'선수'+i,number:i+1})),substitutes:[{name:'벤치',playerId:base+50,number:20}] });
      const data = {matchInfo:{fixtureId:12345,homeTeamName:'서울',awayTeamName:'부산',homeTeamId:1,awayTeamId:2},homeLineup:team(100),awayLineup:team(200),events:[],playerStats:[],homeInjuries:[],awayInjuries:[],teamStats:[{side:'home',shotsOnGoal:4},{side:'away',shotsOnGoal:2}]};
      applyLineupPanels(data);
      applyStatsPanel(data);
      applyEventsPanel(data);
    });
    await settle(p);
    assert.equal(await p.locator('#wt-right .dp-item').count(),22);
    // API에 감독이 없는 팀은 오른쪽 목록의 감독 이름을 더블클릭해 경기 정보 감독 칸과 같은 수동 입력을 쓴다.
    await p.evaluate(() => {
      window.watchCoachData = structuredClone(lineupPanelState.lastFixture);
      const data = structuredClone(window.watchCoachData);
      data.matchInfo.fixtureId = 54321;
      data.awayLineup.coach = null;
      applyLineupPanels(data);
    });
    await settle(p);
    assert.deepEqual(await p.locator('#wt-right .wt-coach-name').evaluateAll(els=>els.map(el=>el.dataset.apiMissing||'')),['','true']);
    await p.locator('#wt-right .wt-coach-name.wt-coach-editable').dblclick();
    await p.locator('#wt-right .wt-coach-name input').fill('원정 감독명');
    await p.locator('#wt-right .wt-coach-name input').press('Enter');
    await settle(p);
    assert.equal(await p.locator('#wt-right .wt-coach-name').nth(1).textContent(),'원정 감독명');
    // 글자만 줄인 이름도 기준선이 원래 크기 이름과 같은 비율 자리에 있어야 한다(글꼴 높이 반올림으로 위로 뜨지 않게).
    await p.evaluate(() => {
      const data = structuredClone(window.watchCoachData);
      data.awayLineup.startXi[1].name = '로마노 플로리아니 무솔리니 롱';
      applyLineupPanels(data);
    });
    await settle(p);
    const baseline = await p.locator('#wt-right .wt-list .dp-item-name').evaluateAll(names=>{
      const offset=el=>{
        const mark=document.createElement('span');mark.style.cssText='display:inline-block;width:0;height:0';el.prepend(mark);
        // top으로 내린 이름표 상자 대신 행 칸(부모)의 가운데를 기준으로 잰다.
        const box=el.parentElement.getBoundingClientRect(),y=mark.getBoundingClientRect().top-(box.top+box.bottom)/2;mark.remove();
        return y/parseFloat(getComputedStyle(el).fontSize);
      };
      const tight=names.find(el=>el.matches('.wt-name-tight')&&!el.style.transform), plain=names.find(el=>!el.matches('.wt-name-tight,.wt-name-moving,.wt-name-two'));
      return tight && plain ? Math.abs(offset(tight)-offset(plain))*parseFloat(getComputedStyle(tight).fontSize) : null;
    });
    assert(baseline!==null && baseline<.3,String(baseline));
    // 축소된 한글의 윗부분이 줄 상자 밖으로 나와도 선수 행 안에서 온전히 보여야 한다.
    assert(await p.locator('#wt-right .wt-list .dp-item-name.wt-name-tight').first().evaluate(label => {
      // Range 상자는 글꼴마다 다른 위아래 여백까지 포함하므로 기준선에서 실제 글자 획의 위아래 끝을 잰다.
      const mark = document.createElement('span');
      mark.style.cssText = 'display:inline-block;width:0;height:0';
      label.prepend(mark);
      const baseline = mark.getBoundingClientRect().bottom;
      mark.remove();
      const context = document.createElement('canvas').getContext('2d');
      context.font = getComputedStyle(label).font;
      const ink = context.measureText(label.textContent);
      const bounds = { top: baseline - ink.actualBoundingBoxAscent, bottom: baseline + ink.actualBoundingBoxDescent };
      for (let el = label; el; el = el.parentElement) {
        const box = el.getBoundingClientRect();
        if (getComputedStyle(el).overflowY !== 'visible' && (bounds.top < box.top || bounds.bottom > box.bottom)) return false;
        if (el.matches('.dp-item')) break;
      }
      return true;
    }));
    await p.evaluate(() => { clearManualEntryFields(54321, {coachName:true}); applyLineupPanels(window.watchCoachData); });
    await settle(p);
    const formationButton = p.locator('#wt-right [data-formation-edit]').first();
    await key('h');
    assert.equal(await box('#wt-gear'),null);
    assert(await box('#wt-choose'));
    assert(await box('#wt-standings'));
    assert(await formationButton.isVisible());
    await set('lineupShowFormationButton','off');
    assert(await formationButton.isHidden());
    await key('h');
    assert(await formationButton.isHidden());
    await set('lineupShowFormationButton','on');
    assert(await formationButton.isVisible());
    // 양 팀 피치의 글꼴 비교는 기존처럼 캠을 위로 확장하지 않은 상태에서 진행한다.
    await set('watchUp',0);
    await set('watchSize',71.7);
    await settle(p);
    assert.equal(await p.locator('#wt-right .dp-lineup-node').count(),22);
    assert.equal(await p.locator('#wt-right .dp-lineup-vertical-pitch').count(),1);
    const pitchSize = async () => { await settle(p); return p.locator('#wt-right').evaluate(el => parseFloat(getComputedStyle(el).getPropertyValue('--lp-name-base-size'))); };
    const wideFont = await pitchSize();
    await set('watchSize',75);
    assert(await pitchSize() < wideFont);
    const cameraFont = await get('lineupNameSize');
    await click('#wt-gear');
    await click('#wt-drawer .wt-head [data-watch-group="3"]');
    const range = p.locator('#wt-drawer [data-watch-key=watchPitchFont]');
    await range.fill('15');
    await set('watchSize',71.7);
    assert.equal(await pitchSize(),15);
    assert.equal(await get('lineupNameSize'),cameraFont);
    await range.press('Home');
    assert.equal(await get('watchPitchFont'),'auto');
    assert.equal(await pitchSize(),wideFont);
    await key('Escape');
    await set('watchPitchTeams','single');
    await settle(p);
    assert.equal(await p.locator('#wt-right .dp-lineup-node').count(),11);
    await set('watchPitchTeams','both');
    await set('watchSize',80);
    const right = await box('#wt-right');
    // 같이보기 팀 이름 편집 창의 팀컬러 행은 HEX <-> RGB 전환 때 창 크기와 행 배치가 그대로여야 한다(오른쪽/하단 공통).
    const colorRowsStable = async editor => {
      const layout = () => editor.evaluate(root=>({
        size:[root.closest('.pm-popup').offsetWidth,root.closest('.pm-popup').offsetHeight],
        rows:[...root.querySelectorAll('.team-color-dialog-row')].map(row=>[row.offsetHeight,row.scrollWidth<=row.clientWidth+1,
          ...[...row.querySelectorAll('.theme-color-editor')].map(el=>el.scrollWidth<=el.clientWidth+1 && el.offsetHeight<=33)])
      }));
      const before = await layout();
      const toggles = editor.locator('.sp-color-format-btn');
      for (let i=0; i<await toggles.count(); i++) await toggles.nth(i).click();
      assert.equal(await editor.locator('.sp-color-rgb:not([hidden])').count(),2);
      assert.deepEqual(await layout(),before);
      assert(before.rows.every(row=>row.slice(1).every(Boolean)),JSON.stringify(before));
      for (let i=0; i<await toggles.count(); i++) await toggles.nth(i).click();
    };
    for (const target of ['.dp-side-name','.wt-team:last-child .dp-item:nth-child(11) .dp-item-name']) {
      await click('#wt-right '+target);
      const popup = p.locator('#pmContainer .pm-popup');
      await popup.waitFor({state:'visible'});
      const bounds = await popup.boundingBox();
      assert(bounds.x >= right.x && bounds.x+bounds.width <= right.x+right.width);
      assert(bounds.y >= right.y && bounds.y+bounds.height <= right.y+right.height);
      // 팀 라벨은 이름 편집 아래에 팀컬러 편집(팔레트/HEX/RGB)을 함께 열고, 입력값이 점수판 색상에 반영된다.
      if (target === '.dp-side-name') {
        const editor = popup.locator('.wt-team-color-edit');
        assert.equal(await editor.locator('input[type=color]').count(),2);
        await colorRowsStable(editor);
        const before = await p.evaluate(()=>({...state.colors}));
        const side = await p.locator('#wt-right .dp-side-name').first().evaluate(el=>el.closest('[data-lineup-side]')?.dataset.lineupSide || 'home');
        const hex = editor.locator('input.sp-color-code').first();
        await hex.fill('#123456');
        await hex.press('Enter');
        assert.equal(await p.evaluate(s=>state.colors[s+'Bg'],side),'#123456');
        await editor.locator('.sp-color-format-btn').first().click();
        const red = editor.locator('.sp-color-rgb input').first();
        await red.fill('255');
        await red.press('Tab');
        assert.equal(await p.evaluate(s=>state.colors[s+'Bg'],side),'#ff3456');
        await p.evaluate(c=>{ Object.assign(state.colors,c); state.teamColorOverride=false; window.applyTeamColors?.(); render(); },before);
      }
      await key('Escape');
    }
    const hamburger = await box('#tabsBar');
    await click('#tabsBar');
    assert.equal(await p.locator('#sidebarNav .tab').first().getAttribute('data-page'),'watch');
    assert((await box('#sidebarNav')).y>=video.height-1);
    await p.locator('#sidebarClose').click({trial:true});
    assert.equal(await box('#settingsGearBtn'),null);
    const close = await box('#sidebarClose');
    assert(Math.abs(close.x-hamburger.x)<1 && Math.abs(close.y-hamburger.y)<1);
    await p.mouse.click(hamburger.x+15,hamburger.y+15);
    assert.equal(await p.locator('#sidebarNav').getAttribute('aria-hidden'),'true');
    // 왼쪽 위 버튼으로 열면 일반 화면처럼 영상 자리 왼쪽 위에서 나오는 세로 메뉴다(아래쪽 버튼의 하단 가로 메뉴와 구분).
    await click('#watchTopMenu');
    assert.equal(await p.locator('#sidebarNav').getAttribute('aria-hidden'),'false');
    await settle(p);
    const sideMenu = await box('#sidebarNav');
    assert(sideMenu.x < 1 && sideMenu.y < 1 && sideMenu.width < video.width/2, JSON.stringify(sideMenu));
    await key('Escape');
    assert.equal(await p.locator('#sidebarNav').getAttribute('aria-hidden'),'true');
    for (const field of ['.dp-grid-slot-label','.dp-grid-photo','.dp-item-num','.dp-item-name']) {
      assert.equal(await p.locator('#wt-right .dp-item '+field).count(),22);
    }
    await click('#wt-right [data-formation-edit]');
    assert((await box('#manualPanelBackdrop')).x >= video.width-1);
    await click('#manualPanelCancel');
    await set('watchLocation','both');
    await set('watchUp',13);
    await settle(p);
    assert.equal(await p.locator('#wt-right .dp-item').count(),22);
    assert(await p.locator('#wt-right .dp-item').evaluateAll(rows=>rows.every(row=>row.scrollHeight<=row.clientHeight+1)));
    await set('watchUp',20);
    await set('watchSeconds',2.5);
    const selector=p.locator('#wt-choose');
    const initialPanel=await selector.innerText();
    await selector.click();
    assert.notEqual(await selector.innerText(),initialPanel);
    await p.mouse.move(10,10);
    await selector.hover();
    await p.waitForSelector('.wt-options',{timeout:2000});
    await p.keyboard.press('Escape');
    const choose = async id => {
      await selector.press('ArrowDown');
      const menu = await box('.wt-options');
      assert(menu.y >= (await box('#wt-video')).height-1);
      assert(menu.width < (await box('#wt-bottom')).width);
      assert(await p.locator('#wt-drawer').evaluate(el => getComputedStyle(el).backgroundColor.startsWith('rgb(')));
      await click('.wt-options [data-panel="'+id+'"]');
    };
    const selected = () => p.locator('#wt-content').getAttribute('data-mode');
    // 하단 선발은 교체 명단처럼 홈/원정 패널이 따로 있고, 패널을 고정하면 그 팀만 계속 보인다.
    for (const side of ['away','home']) {
      await choose('lineup_'+side);
      assert.equal(await selected(),'lineup_'+side);
      assert.deepEqual(await p.locator('#wt-content [data-lineup-side]').evaluateAll(els=>els.map(el=>el.dataset.lineupSide)),[side]);
    }
    await click('.wt-panel-pause');
    await p.mouse.move(10,10);
    await pageDelay(p, 3500);
    assert.equal(await selected(),'lineup_home');
    assert.equal(await p.locator('#wt-content .dp-item').count(),11);
    assert.equal(await p.locator('#wt-content .dp-item .dp-grid-slot-label').count(),11);
    assert.equal(await p.locator('#wt-content .wt-coach .dp-grid-slot-label').count(),1);
    // 포지션 배지는 평소 흐린 강조색이고 가리킨 선수 행에서만 팀 컬러 배경이 된다.
    const slot=p.locator('#wt-content .wt-list .dp-item .dp-grid-slot-label').first();
    const restBg=await slot.evaluate(el=>getComputedStyle(el).backgroundColor);
    await slot.hover();
    const hoverBg=await slot.evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el.closest('.wt-team')).getPropertyValue('--position-team').trim()]);
    assert(hoverBg[0]!==restBg && hoverBg[1],JSON.stringify([restBg,hoverBg]));
    await p.mouse.move(5,5);
    // 하단 명단의 경고/퇴장 이름도 오른쪽 목록과 같은 상태 색을 쓴다(하단 기본 글자색 규칙이 덮지 않는다).
    assert(await p.evaluate(()=>['is-yellow','is-red'].every(cls=>{
      const color=root=>{const name=document.querySelector(root+' .dp-item-name');name.classList.add(cls);const c=getComputedStyle(name).color;name.classList.remove(cls);return c;};
      return !document.querySelector('#wt-right .dp-item-name') || color('#wt-content')===color('#wt-right');
    })));
    // 패널 일시정지와 페이지 일시정지는 따로 동작한다. 패널만 고정하면 최근/예정 경기는 계속 넘어가고, 둘 다 멈추면 보던 페이지가 유지된다.
    await choose('fixtures');
    await p.mouse.move(10,10);
    await p.waitForFunction(()=>document.querySelector('.wt-pages.wt-solo span')?.textContent==='예정 경기',null,{timeout:3500});
    await click('.wt-page-pause');
    assert.equal(await p.locator('.wt-page-pause').getAttribute('aria-pressed'),'true');
    const pinned = await p.locator('.wt-pages.wt-solo span').innerText();
    await pageDelay(p, 3500);
    assert.equal(await p.locator('.wt-pages.wt-solo span').innerText(),pinned);
    assert.equal(await selected(),'fixtures');
    await click('.wt-page-pause');
    await click('.wt-panel-pause');
    await choose('lineup_home');
    await p.setViewportSize({width:1920,height:980});
    await settle(p);
    await click('#wt-content [data-formation-edit]');
    assert((await box('#manualPanelBackdrop')).y >= (await box('#wt-video')).height-1);
    await click('#manualPanelCancel');
    await click('#tabsBar');
    await click('#open-fixture-overlay');
    assert.equal(await p.locator('#sidebarNav').getAttribute('aria-hidden'),'true');
    assert(await p.locator('#fixture-overlay').evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth));
    await click('#close-fixture-overlay');
    const actions = await box('#wt-actions');
    const firstRow = await box('#wt-content .dp-item:first-child');
    assert(firstRow.x+firstRow.width <= actions.x);
    await p.setViewportSize({width:1920,height:1080});
    await settle(p);
    assert.equal(await p.locator('#wt-right .dp-item').count(),11);
    assert.equal((await box('#wt-right .wt-swap')).height,(await box('#wt-right [data-formation-edit]')).height);
    // 닫기 버튼을 누른 마우스가 패널 선택 버튼 위에 머물면 선택 목록이 열려 순환이 멈춘다.
    await p.mouse.move(10,10);
    await p.waitForSelector('#wt-right [data-lineup-side=away]',{timeout:4700});
    await set('watchAuto','off');
    await choose('stats');
    await set('watchLocation','bottom');
    assert.equal(await selected(),'stats');
    await set('watchLocation','right');
    await set('watchShow_stats','off');
    await set('watchAuto','on');
    assert.notEqual(await selected(),'stats');
    // 일정 확인: 같은 일정 화면을 같이보기 위에 겹쳐 띄우고 뷰는 그대로 둔다. 점수판 OFF면 영상 자리에 띄운다.
    const sameBox = async (a, b) => {
      const [x, y] = [await box(a), await box(b)];
      for (const k of ['x','y','width','height']) assert(Math.abs(x[k]-y[k]) < 1, `${a} ${k}: ${x[k]} vs ${y[k]}`);
    };
    // 위쪽 조작 버튼 줄은 오른쪽 조작 칸 밖으로 삐져나와 패널 내용을 가리지 않는다.
    assert((await box('#wt-actions')).x >= (await box('.wt-strip')).x);
    await click('#wt-schedule');
    await settle(p);
    await sameBox('#page-schedule','#wt-video');
    assert.equal(await p.evaluate(() => document.querySelector('.page.active').id),'page-watch');
    // 4칸으로 겹쳐 띄우면 일정 탭처럼 칼럼 경계를 끌어 폭을 바꿀 수 있고, 줄인 배율과 상관없이 경계가 포인터를 따라간다.
    assert.equal(await p.evaluate(() => document.body.classList.contains('wt-schedule-narrow')), false);
    const schedHandle = p.locator('#page-schedule .sched-col-resize[data-idx="1"]');
    const gamesBox = () => box('#page-schedule .widgetGrid > .panel:nth-of-type(2)');
    const [handleBefore, gamesBefore] = [await schedHandle.boundingBox(), await gamesBox()];
    await p.mouse.move(handleBefore.x+handleBefore.width/2, handleBefore.y+handleBefore.height/2);
    await p.mouse.down();
    await p.mouse.move(handleBefore.x+handleBefore.width/2+60, handleBefore.y+handleBefore.height/2, {steps:5});
    await p.mouse.up();
    const [handleAfter, gamesAfter] = [await schedHandle.boundingBox(), await gamesBox()];
    assert(Math.abs(gamesAfter.width-gamesBefore.width-60) < 3, `${gamesBefore.width} -> ${gamesAfter.width}`);
    assert(Math.abs(handleAfter.x-handleBefore.x-60) < 3, `${handleBefore.x} -> ${handleAfter.x}`);
    await p.evaluate(() => { localStorage.removeItem('obs.scheduleGrid.colRatios.v1'); applyStoredScheduleGridWidths(); });
    await key('Escape');
    assert.equal(await box('#page-schedule'), null);
    await set('watchBoard','on');
    await settle(p);
    // 점수판 ON(영상 자리에 캠)인 OBS 브라우저 소스는 캠을 피해 오른쪽 패널에 띄우고, 좁으면 한 칸씩 탭으로 보여 준다.
    await p.evaluate(() => { window.obsstudio = {}; });
    await click('#wt-schedule');
    await settle(p);
    await sameBox('#page-schedule','#wt-right');
    const shownPanels = () => p.$$eval('#page-schedule .widgetGrid > .panel', list => list.map(el => el.getClientRects().length > 0));
    assert.deepEqual(await shownPanels(), [false,true,false,false]);
    // 열면 경기 탭이 선택된 상태다.
    assert.equal(await p.locator('.wt-schedule-tabs button[aria-pressed=true]').textContent(), '경기');
    // 경기를 고르면(Details 칸에 위젯이 들어오면) 상세 칸으로 넘어가고, 탭으로 다른 칸을 고를 수 있다.
    await p.evaluate(() => document.getElementById('game-content').append(document.createElement('api-sports-widget')));
    await settle(p);
    assert.deepEqual(await shownPanels(), [false,false,true,false]);
    await click('.wt-schedule-tabs button:nth-child(4)');
    assert.deepEqual(await shownPanels(), [false,false,false,true]);
    await click('#wt-schedule');
    assert.equal(await p.locator('.wt-schedule-tabs').count(), 0);
    await p.evaluate(() => { delete window.obsstudio; });
    assert.equal(await box('#page-schedule'), null);
    // 영상 자리 배경은 점수판과 관계없이 기본으로 전체 배경을 깔고, 투명도·끄기만 따로 따른다.
    const videoBg = () => p.locator('#wt-video').evaluate(el => {
      const style = getComputedStyle(el);
      return [style.backgroundImage !== 'none' || style.backgroundColor !== 'rgba(0, 0, 0, 0)', Number(style.opacity)];
    });
    assert.deepEqual(await videoBg(), [true, 1]);
    // 같이보기 점수판 크기(기본 85%)는 공통 배율에 곱하지 않고 그대로 점수판 배율이 된다.
    assert.equal(await p.evaluate(() => document.getElementById('boardStageInner').style.zoom), '0.85');
    await set('watchBoardScale', 120);
    assert.equal(await p.evaluate(() => document.getElementById('boardStageInner').style.zoom), '1.2');
    await set('watchBoardScale', 85);
    await set('watchVideoAlpha', 40);
    assert.deepEqual(await videoBg(), [true, .6]);
    await set('watchVideoAlpha', 0);
    // 이미지·배경 색은 다른 화면의 배경 설정을 그대로 따른다.
    await set('bgPreset', 'off');
    await set('bgColor', '#336699');
    assert.equal(await p.locator('#wt-video').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(51, 102, 153)');
    await set('bgColor', '#111827');
    // 빠른 설정의 배경 항목은 배경 탭과 같은 설정을 바꾸고, 같은 배경 선택 창을 연다.
    await click('#wt-gear');
    await click('.wt-head [data-watch-group="5"]');
    // 팀 컬러 배경은 배경 탭과 같이 이미지가 없을 때 적용된다.
    await click('#wt-drawer [data-watch-key=bgTeamDirection] [data-choice=horizontal]');
    assert.equal(await p.evaluate(() => getSetting('bgTeamDirection')), 'horizontal');
    assert.match(await p.locator('#wt-video').evaluate(el => getComputedStyle(el).backgroundImage), /linear-gradient/);
    await click('#wt-drawer [data-watch-key=bgTeamDirection] [data-choice=off]');
    await click('#wt-drawer [data-watch-key=bgPreset] button:not(.sp-bg-preset-clear)');
    await click('#backgroundPicker [data-bg-choice="emerald"]');
    await click('#backgroundPickerApply');
    assert.equal(await p.evaluate(() => getSetting('bgPreset')), 'emerald');
    assert.equal(await p.locator('#wt-drawer [data-watch-key=bgPreset] .sp-bg-preset-name').textContent(),
      await p.locator('#settingsBgPresetName').textContent());
    await set('bgPreset', 'stadium');
    await key('Escape');
    await click('#wt-gear');
    await click('.wt-head [data-watch-group="4"]');
    const alertPosition=p.locator('#wt-drawer [data-watch-key=watchAlert] button').first();
    assert.equal(await p.locator('[data-watch-key=watchSource], [data-watch-key=watchCamBoard]').count(),0);
    await click('#wt-drawer [data-watch-key=watchBoard] [data-choice=off]');
    assert(await alertPosition.isDisabled());
    await click('#wt-drawer [data-watch-key=watchBoard] [data-choice=on]');
    assert(await alertPosition.isEnabled());
    await key('Escape');
    const goal = () => p.evaluate(() => {
      const data = window._eventsLastData;
      data.events.push({type:'Goal',detail:'Normal Goal',side:'home',teamId:1,playerName:'득점',playerId:101,elapsed:20+data.events.length});
      evSpotlightMarkNewEvents();
      applyEventsPanel(data);
      window.watchFixtureUpdated(true);
    });
    await goal();
    await p.waitForSelector('.ev-spotlight.is-visible');
    await settle(p);
    const board = await box('#boardStageWrap');
    assert((await box('.ev-spotlight')).y >= board.y+board.height-1);
    await set('watchBoard','off');
    await settle(p);
    assert.equal(await box('#boardStageWrap'),null);
    assert.equal((await videoBg())[0], true, '점수판을 꺼도 영상 자리 배경은 유지한다');
    await set('watchVideoBg', 'off');
    assert.equal((await videoBg())[0], false, '영상 자리 배경을 끄면 비워 둔다');
    await set('watchVideoBg', 'on');
    assert.equal(await box('.ev-spotlight'),null);
    // 점수판을 끄면 하단 패널의 팀 로고가 점수판 로고 칸과 같은 로고 교체 메뉴를 연다.
    const awayLogo = await p.evaluate(()=>{const old=state.awayLogo;state.awayLogo='/resources/imgs/manual-player.png';return old;});
    await choose('bench_away');
    await click('#wt-content .wt-team-logo[data-side=away]');
    assert.equal(await p.locator('#scoreboardLogoMenu').getAttribute('data-logo-side'),'away');
    assert(await box('#scoreboardLogoMenu'));
    // 키보드 사용자도 로고에 포커스를 두고 Enter로 같은 메뉴를 연다.
    await p.evaluate(()=>pmHideAll());
    await p.focus('#wt-content .wt-team-logo[data-side=away]');
    await p.keyboard.press('Enter');
    assert.equal(await p.locator('#scoreboardLogoMenu').getAttribute('data-logo-side'),'away');
    await p.evaluate(old=>{pmHideAll();state.awayLogo=old;},awayLogo);
    await choose('events');
    assert.equal(await p.locator('#wt-content .wt-player').first().getAttribute('data-number'),'2');
    // 선수 ID가 0인 이벤트도 이름이 그 팀 명단에서 한 명만 가리키면 등번호를 붙이고, 모호하면 붙이지 않는다.
    const zeroIdNumbers = await p.evaluate(async ()=>{
      const data = window._eventsLastData;
      const frames = () => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      const read = async name => {
        data.events.push({type:'Card',detail:'Yellow Card',side:'home',teamId:1,playerId:0,playerName:name,elapsed:1});
        applyEventsPanel(data);
        await frames();
        const tag = [...document.querySelectorAll('#wt-content .ev-text-name')].find(el=>el.textContent===name)?.querySelector('.wt-player');
        data.events.pop();
        return tag?.dataset.number ?? null;
      };
      const unique = await read('선수3');
      const roster = lineupPanelState.lastEffectiveData.homeLineup.startXi;
      const saved = roster[4].name;
      roster[4].name = '선수3';
      const ambiguous = await read('선수3');
      roster[4].name = saved;
      applyEventsPanel(data);
      await frames();
      return {unique,ambiguous};
    });
    assert.deepEqual(zeroIdNumbers,{unique:'4',ambiguous:null});
    // 자책골 득점자는 득점이 인정된 팀(side)의 상대 팀 선수라 상대 팀 명단에서 등번호를 찾는다.
    const ownGoalNumber = await p.evaluate(async ()=>{
      const data = window._eventsLastData;
      const player = lineupPanelState.lastEffectiveData.awayLineup.startXi[5];
      const saved = player.number;
      player.number = 77;
      data.events.push({type:'Goal',detail:'Own Goal',side:'home',teamId:1,playerId:player.playerId,playerName:player.name,elapsed:2});
      applyEventsPanel(data);
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      const tag = [...document.querySelectorAll('#wt-content .ev-text-name')].find(el=>el.textContent===player.name)?.querySelector('.wt-player');
      data.events.pop();
      player.number = saved;
      applyEventsPanel(data);
      return tag?.dataset.number ?? null;
    });
    assert.equal(ownGoalNumber,'77');
    await pageDelay(p, 1900);
    // 이벤트 종류 색 막대는 행 왼쪽 끝을 행 높이만큼 채운다.
    const bar = await p.locator('#wt-content>.ev-row').first().evaluate(row => {
      const a = row.querySelector('.ev-bar').getBoundingClientRect(), b = row.getBoundingClientRect();
      return {left:a.left-b.left, height:a.height/b.height};
    });
    assert(bar.left < 1 && bar.height > .9);
    await goal();
    await pageDelay(p, 2800);
    assert.equal(await p.locator('#wt-content').getAttribute('data-mode'),'events');
    // 새 이벤트 표시 중에는 카메라 뷰와 같은 글로우가 새 행에만 유지된다.
    assert.equal(await p.locator('#wt-content .ev-row-new').count(),1);
    assert.equal(await p.locator('#wt-content .ev-row.wt-latest').getAttribute('class').then(c=>/ev-row-new/.test(c)),true);
    await set('watchAuto','off');
    // 한 페이지에 두 건만 있으면 10초 중 4초를 사용한다. 신규 이벤트 우선 표시가 끝난 일반 순환을 검사한다.
    await set('watchSeconds',10);
    assert.equal(await p.locator('#wt-content .ev-row').count(),2);
    await set('watchAuto','on');
    const started=Date.now();
    await p.waitForFunction(()=>document.querySelector('#wt-content').dataset.mode!=='events',null,{timeout:6500});
    assert(Date.now()-started>=3500);
    await set('watchAuto','off');
    await set('watchSeconds',2.5);
    await p.evaluate(()=>{
      const data=window._eventsLastData;
      for(let i=0;i<9;i++) data.events.push({...data.events[0],elapsed:50+i,_hideSig:'goal-'+i,
        assistId:102,assistName:'도미니크 소보슬러이 테스트'});
      applyEventsPanel(data);
    });
    await settle(p);
    await choose('events');
    await p.locator('#wt-content .is-editable').first().click();
    // 하단 이벤트 행에서 연 메뉴는 하단 패널 안에만 뜬다(영상 위로 올라가지 않음).
    assert((await box('.ev-row-menu')).y>=(await box('#wt-bottom')).y-1);
    await p.locator('.ev-row-menu-btn').filter({hasText:'정보 수정'}).click();
    const editBox=await box('.ev-edit-modal');
    const editPanel=await box('#wt-right');
    assert(editBox.x>=editPanel.x-1 && editBox.x+editBox.width<=editPanel.x+editPanel.width+1);
    assert(editBox.y+editBox.height<=editPanel.y+editPanel.height+1);
    await click('.ev-subst-picker-close');
    // 묶음 교체 수정은 오른쪽 명단 폭에 칸이 다 안 들어가면 교체 선택 줄 + 한 칸만 보여 주고 가로로 넘치지 않는다.
    // 창의 ResizeObserver는 창을 닫거나 새 창으로 바꾸면 해제돼야 한다(묶음 창 관찰만 센다).
    await p.evaluate(()=>{
      const Original=window.__wtResizeObserver=window.ResizeObserver;
      window.__wtClusterObservers=new Set();
      window.ResizeObserver=class extends Original{
        observe(target,...rest){ if (target.matches?.('.ev-subst-cluster-modal')) window.__wtClusterObservers.add(this); return super.observe(target,...rest); }
        disconnect(){ window.__wtClusterObservers.delete(this); return super.disconnect(); }
      };
      const sub=(n,sig)=>({type:'subst',detail:'Substitution '+n,side:'home',teamId:1,elapsed:88,playerId:0,playerName:'아웃 '+n,assistId:0,assistName:'인 '+n,_hideSig:sig});
      const cluster=[sub(4,'sub-4'),sub(5,'sub-5')];
      evOpenSubstClusterEditor(cluster,cluster[0],'player',window._eventsLastData);
      evOpenSubstClusterEditor(cluster,cluster[0],'player',window._eventsLastData);
      window.ResizeObserver=Original;
    });
    assert.equal(await p.evaluate(()=>window.__wtClusterObservers.size),1,'replacing the editor disconnects the previous observer');
    const cluster=p.locator('.ev-subst-cluster-modal');
    const clusterBox=await box('.ev-subst-cluster-modal');
    assert(clusterBox.x>=editPanel.x-1 && clusterBox.x+clusterBox.width<=editPanel.x+editPanel.width+1);
    const clusterState=()=>cluster.evaluate(el=>({
      stacked:el.classList.contains('is-stacked'),
      switches:el.querySelectorAll('.ev-subst-cluster-switch-btn').length,
      visible:[...el.querySelectorAll('.ev-subst-cluster-col')].filter(col=>col.offsetWidth).map(col=>col.querySelector('.ev-subst-cluster-head').textContent),
      fits:[el,el.querySelector('.ev-subst-cluster-cols')].every(node=>node.scrollWidth<=node.clientWidth+1),
    }));
    assert.deepEqual(await clusterState(),{stacked:true,switches:2,visible:["88' 교체 4"],fits:true});
    await cluster.locator('.ev-subst-cluster-switch-btn').nth(1).click();
    assert.deepEqual((await clusterState()).visible,["88' 교체 5"]);
    await cluster.locator('.ev-subst-picker-close').click();
    assert.equal(await p.evaluate(()=>window.__wtClusterObservers.size),0,'closing the editor disconnects its observer');
    // 선택지가 적은 구간 설정 창은 명단 높이 전체로 늘리지 않는다.
    await p.evaluate(()=>evPeriodOpen({...window._eventsLastData.events.find(e=>e.type==='Goal'),elapsed:45,extra:null,_hideSig:'period-45'}));
    await p.locator('.ev-period-modal').waitFor({state:'visible'});
    const period=await box('.ev-period-modal');
    assert(period.x>=editPanel.x-1 && period.height<editPanel.height*.8);
    await p.locator('.ev-period-modal .ev-subst-picker-close').click();
    // 배경 이미지 선택 창은 영상·캠(방송 화면)을 덮거나 어둡게 하지 않고 오른쪽 명단 자리에 뜬다.
    // (설정 창 안에서 여는 창이라 설정을 먼저 연다.)
    await p.evaluate(()=>{ openSettingsPopup(); openBackgroundPicker(); });
    const picker=await box('#backgroundPicker');
    assert(picker.x>=editPanel.x-1 && picker.x+picker.width<=editPanel.x+editPanel.width+1 && picker.y+picker.height<=editPanel.y+editPanel.height+1);
    assert.equal(await p.locator('#backgroundPicker').evaluate(el=>getComputedStyle(el,'::backdrop').backgroundColor),'rgba(0, 0, 0, 0)');
    await p.evaluate(()=>{ document.getElementById('backgroundPicker').close(); closeSettingsPopup(); });
    // 숨긴 이벤트가 있으면 오른쪽 조작 열에 관리 버튼이 생기고, 관리 창은 오른쪽 명단 자리에 뜬다. 모두 복원하면 버튼이 사라진다.
    assert.equal(await p.locator('.wt-strip .wt-hidden-events').count(),0);
    // (테스트 데이터는 실제 경기 응답 경로를 거치지 않으므로 경기 ID를 채우고, 숨김/복원 후 다시 그리기를 이 데이터로 대신한다.)
    assert.equal(await p.evaluate(()=>{
      const data=window.__wtHideData=window._eventsLastData;
      data.matchInfo.fixtureId ||= 990001;
      window.__wtReapply=window.fixtureReapplyEventHide;
      window.fixtureReapplyEventHide=()=>applyEventsPanel(data);
      evHideEvent(data.events.find(e=>e._hideSig));
      return Object.keys(evHideGetItems(evHideCurrentFixtureId())).length;
    }),1);
    await settle(p);
    const hiddenBtn=p.locator('.wt-strip .wt-hidden-events');
    assert.match(await hiddenBtn.innerText(),/^숨긴 이벤트\s*1$/);
    await hiddenBtn.click();
    const manager=await box('.ev-hide-mgr-modal');
    assert(manager.x>=editPanel.x-1 && manager.x+manager.width<=editPanel.x+editPanel.width+1);
    await p.locator('.ev-hide-mgr-modal').getByRole('button',{name:'모두 복원'}).click();
    await settle(p);
    assert.equal(await p.locator('.wt-strip .wt-hidden-events').count(),0);
    await p.evaluate(()=>{ window.fixtureReapplyEventHide=window.__wtReapply; });
    const minutes=()=>p.locator('#wt-content .ev-time').allTextContents();
    const before=await minutes();
    assert.equal(before.length,5);
    // 표시 개수를 바꿔도 최신 순서를 유지하고 페이지 안에 모든 행이 들어가야 한다.
    for (const limit of [3,4,5,6,8,10,12]) {
      await set('watchEventCount',String(limit));
      const grid = await p.locator('#wt-content').evaluate(el=>({
        columns:getComputedStyle(el).gridTemplateColumns.split(' ').length,
        fits:el.scrollHeight<=el.clientHeight+1 && el.scrollWidth<=el.clientWidth+1
      }));
      assert.equal(grid.columns,limit===12?3:limit>=6?2:1);
      assert(grid.fits);
      assert.equal((await minutes()).length,Math.min(11,limit));
      if (grid.columns>1) {
        const rows=await p.locator('#wt-content .ev-row').evaluateAll(nodes=>nodes.map(node=>{
          const {left,top}=node.getBoundingClientRect();
          return {left,top};
        }));
        for (let i=1;i<rows.length;i++) {
          const prev=rows[i-1], next=rows[i];
          if (i%(limit/grid.columns)===0) assert(next.left>prev.left && next.top===rows[0].top);
          else assert(next.left===prev.left && next.top>prev.top);
        }
        assert(await p.locator('#wt-content .ev-text-assist').evaluateAll(lines=>lines.length>0 && lines.every(line=>{
          const tag=line.querySelector('.wt-player');
          return tag && tag.scrollWidth<=tag.clientWidth+1 && line.scrollWidth<=line.clientWidth+1
            && tag.getBoundingClientRect().right<=line.getBoundingClientRect().right+1;
        })), '여러 열에서도 도움 선수의 등번호와 이름이 잘리지 않는다.');
      }
    }
    await set('watchEventCount','5');
    assert.deepEqual(before.map(t=>parseInt(t,10)),[58,57,56,55,54]);
    assert(await p.locator('#wt-content .ev-row').evaluateAll(rows=>rows.every((row,i)=>
      (!i || rows[i-1].getBoundingClientRect().bottom<=row.getBoundingClientRect().top) &&
      row.scrollHeight<=row.clientHeight+1)));
    await click('.wt-pages button[aria-label^="다음"]');
    assert((await minutes()).every(time=>!before.includes(time)));
    assert(await p.locator('#wt-content').evaluate(el=>el.scrollHeight<=el.clientHeight+1));
    await choose('stats');
    await goal();
    assert.equal(await p.locator('#wt-content').getAttribute('data-mode'),'stats');
    await choose('bench_home');
    await p.evaluate(() => {
      const data = structuredClone(lineupPanelState.lastFixture);
      data.homeLineup.substitutes[0].name = '변경된 선수';
      applyLineupPanels(data);
    });
    assert.match(await p.innerText('#wt-content'),/변경된 선수/);
    // 하단 패널 팀 이름에서 연 편집 창도 팀컬러 HEX <-> RGB 전환 때 크기와 배치가 그대로여야 한다.
    const viewport = p.viewportSize();
    for (const width of [1920,1280]) {
      await p.setViewportSize({width,height:viewport.height});
      await settle(p);
      await click('#wt-content .bc-cycle-title [data-team-nickname-side]');
      const bottomEditor = p.locator('#pmContainer>#teamNickPopup .wt-team-color-edit');
      await bottomEditor.waitFor({state:'visible'});
      // 팀컬러 편집이 붙은 창도 하단 안에만 있다.
      const editorPop=await box('#teamNickPopup'), editorBottom=await box('#wt-bottom');
      assert(editorPop.y>=editorBottom.y-1 && editorPop.y+editorPop.height<=editorBottom.y+editorBottom.height+1,JSON.stringify([editorPop,editorBottom]));
      await colorRowsStable(bottomEditor);
      await key('Escape');
    }
    await p.setViewportSize(viewport);
    await settle(p);
    await p.route('**/players/search**',route=>route.fulfill({json:{players:[{id:999,name:'Luke Thomas',number:41}],page:1,totalPages:1}}));
    await p.evaluate(()=>{
      const data=structuredClone(lineupPanelState.lastFixture);
      data.homeLineup.substitutes.push({playerId:0,name:'L. Thomas',number:41,pos:'D'});
      applyLineupPanels(data);
    });
    await click('#wt-content [data-player-id="0"]');
    await click('#pirCancel');
    assert.equal(await p.locator('#pirPopup').count(),0);
    await p.setViewportSize({width:1920,height:954});
    await settle(p);
    await p.locator('#wt-right .dp-item-name').first().click();
    await click('#pmBtnIdLink');
    await click('#pmIdFetch');
    await click('#pmPopup .ps-result');
    assert((await box('#pmPopup')).y >= (await box('#wt-bottom')).y-1);
    assert(await p.locator('#pmPopup').evaluate(el=>el.scrollHeight<=el.clientHeight+1));
    await click('#pmIdCancel');
    await click('#wt-gear');
    await click('.wt-all');
    const firstSetting=await box('[data-sp-tab-section=watch] [data-watch-key=watchSize]');
    assert(firstSetting.y+firstSetting.height<=p.viewportSize().height+1);
    const searchButton=await box('#settingsSearchToggle');
    await click('#settingsSearchToggle');
    await p.fill('#settingsSearchInput','이름');
    const input=await box('#settingsSearchInput');
    assert(input.x>=searchButton.x && input.x+input.width<=searchButton.x+searchButton.width);
    assert(Math.abs(input.y+input.height/2-searchButton.y-searchButton.height/2)<2);
    await click('#settingsSearchToggle');
    await click('[data-sp-tab=general]');
    assert(await p.locator('#settingsBackdrop .sp-body').evaluate(body=>{
      const section=body.querySelector('[data-sp-tab-section=general]');
      const last=[...section.children].filter(el=>el.offsetHeight).at(-1);
      return body.scrollHeight-body.scrollTop+body.getBoundingClientRect().top-last.getBoundingClientRect().bottom<16;
    }));
    await click('#settingsCloseBtn');
    await click('#wt-content [data-player-id="0"]');
    await p.fill('#pirIdInput','Thomas');
    await click('#pirFetch');
    await p.waitForSelector('#pirPopup .ps-result');
    assert(await p.locator('#pirPopup').evaluate(el=>el.scrollHeight<=el.clientHeight+1));
    await click('#pirPopup .ps-result');
    await click('#pirSave');
    await p.waitForSelector('#wt-content [data-player-id="999"]');
    // 창 모드에서 세 줄로 담을 수 있는 아홉 명이 스크롤을 만들지 않아야 한다.
    await p.evaluate(()=>{
      const data=structuredClone(lineupPanelState.lastFixture);
      data.homeLineup.substitutes.push(...Array.from({length:7},(_,i)=>({name:'후보'+i,number:60+i,playerId:600+i})));
      applyLineupPanels(data);
    });
    await settle(p);
    assert.equal(await p.locator('#wt-content .bc-body .dp-item').count(),9);
    assert(await p.locator('#wt-content .bc-body').evaluate(el=>el.scrollHeight<=el.clientHeight && el.scrollWidth<=el.clientWidth));
    await p.evaluate(()=>{
      const data = structuredClone(lineupPanelState.lastFixture);
      data.matchInfo.leagueId=39;
      data.matchInfo.homeTeamLogo='data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="32" height="32"/%3E';
      data.homeInjuries=Array.from({length:12},(_,i)=>({name:'부상 선수'+i,playerId:800+i,reason:'Injury'}));
      applyLineupPanels(data);
      applyEventsPanel(data);
      window.watchFixtureUpdated(false);
    });
    await settle(p);
    await choose('injuries');
    assert.equal(await p.locator('#wt-content [data-injury-side=home] .dp-side-header .wt-team-logo').count(),1);
    const previousTeam = await p.locator('#wt-right .wt-team').getAttribute('data-lineup-side');
    await click('#wt-standings');
    assert.equal(await selected(),'injuries');
    assert(await p.locator('#wt-right iframe').count());
    await click('#wt-standings');
    assert.equal(await p.locator('#wt-right .dp-item').count(),11);
    assert.equal(await p.locator('#wt-right .wt-team').getAttribute('data-lineup-side'),previousTeam);
    await set('watchAuto','on');
    await p.waitForFunction(()=>document.querySelector('#wt-content .ic-list')?.scrollTop>0);
    await set('watchAuto','off');
    await click('#wt-gear');
    await click('.wt-head [data-watch-group="2"]');
    // 높이가 2줄뿐인 하단에서는 패널 스위치 묶음이 두 번째 페이지에 있다.
    if (!await p.locator('#wt-drawer .wt-cycle').isVisible()) {
      assert(await p.locator('#wt-drawer [data-watch-key=watchEventCount]').isVisible());
      await click('#wt-drawer .wt-pager button:last-child');
    }
    const statsSwitch = '[data-watch-key=watchShow_stats]';
    await click('#wt-drawer .wt-cycle label');
    assert(await p.locator('.sp-section '+statsSwitch).isChecked());
    await key('Escape');
    await p.evaluate(()=>{
      const data = structuredClone(lineupPanelState.lastFixture);
      Object.assign(data.matchInfo,{awayTeamName:'크리스탈 팰리스',leagueName:'EFL 리그 원',leagueRound:'Regular Season - 20',venueName:'힐즈버러 스타디움',venueCity:'Sheffield',kickoffAt:'2026-12-19T12:30:00Z',refereeName:'주심'});
      const matches = Array.from({length:7},(_,i)=>({fixtureId:300+i,status:'FT',homeTeamLogo:'/resources/imgs/manual-player.png',awayTeamLogo:'/resources/imgs/manual-player.png',homeTeamId:1,awayTeamId:2,
        homeTeamName:'리즈 유나이티드',awayTeamName:i ? '맨체스터 유나이티드' : '브라이턴 앤 호브 앨비언',awayTeamNameShort:i?'맨유':'브라이턴',homeScore:2,awayScore:i,date:'2025-02-12T10:00:00Z',leagueName:'EFL 리그 원'}));
      fetchTeamFixtures=async()=>({matches});
      applyLineupPanels(data);
      applyEventsPanel(data);
      const history=Array.from({length:14},(_,i)=>({...matches[0],fixtureId:500+i,date:'2014-02-12T10:00:00Z',
        homeTeamId:i%2?2:1,awayTeamId:i%2?1:2,awayScore:i===1?2:0}));
      applyHthPanel({matches:history},data);
    });
    await settle(p);
    await choose('match_info');
    assert.equal(await p.locator('#wt-content .mi-row').count(),7);
    // 감독 칸은 "홈 감독" 대신 팀 로고와 "{팀 이름} 감독"을 보여 주고, 글자는 말줄임 없이 칸 안에 들어간다.
    const coach=await p.locator('#wt-content .mi-row[data-mi-coach=home]').evaluate(row=>({
      logo:!!row.querySelector('.wt-team-logo[data-side=home]'), label:row.querySelector('.mi-label').textContent,
      fits:[...row.querySelectorAll('.mi-label,.mi-value')].every(el=>el.scrollWidth<=el.clientWidth+1)}));
    assert(coach.logo && coach.fits && /감독$/.test(coach.label) && coach.label!=='홈 감독',JSON.stringify(coach));
    // 경기 데이터에 리그 로고가 있으면 대회 칸에도 감독 칸과 같은 자리(왼쪽)에 로고를 넣는다.
    if (await p.evaluate(()=>!!(lineupPanelState.lastEffectiveData?.matchInfo?.leagueLogoUrl))) {
      assert(await p.locator('#wt-content .mi-row.wt-mi-league > .wt-league-logo:first-child').count(),'대회 칸 리그 로고');
    }
    await choose('hth');
    await p.waitForSelector('#wt-content .hth-row');
    assert.equal(await p.locator('#wt-content .hth-row:visible').count(),5);
    // 두 팀 이름 길이가 달라도 홈/원정 로고는 카드 양쪽 끝에서 같은 거리에 있어야 한다.
    const hthLogoGap=row=>{
      const card=row.getBoundingClientRect();
      const home=row.querySelector('.hth-team-home .hth-logo-box').getBoundingClientRect();
      const away=row.querySelector('.hth-team-away .hth-logo-box').getBoundingClientRect();
      return Math.abs((home.left-card.left)-(card.right-away.right));
    };
    assert(await p.locator('#wt-content .hth-row:visible').evaluateAll((rows,fn)=>rows.every(row=>new Function('return '+fn)()(row)<2),hthLogoGap.toString()));
    // 로고를 이름 위에 두는 배치에서는 이름 줄 수가 팀·카드마다 달라도 모든 로고가 같은 높이에 있어야 한다.
    if (!await p.locator('#page-watch.wt-low').count()) {
      const logoTops=await p.locator('#wt-content .hth-row:visible .hth-logo-box').evaluateAll(boxes=>boxes.map(box=>box.getBoundingClientRect().top));
      assert(Math.max(...logoTops)-Math.min(...logoTops)<1,JSON.stringify(logoTops));
    }
    // 상대전적 페이지 버튼으로 넘겨도 페이지 번호 옆의 페이지 일시정지 버튼이 사라지지 않는다(자동 전환 켜짐일 때만 표시).
    await set('watchAuto','on');
    assert.equal(await p.locator('.wt-pages .wt-page-pause').count(),1);
    await click('.wt-pages button[aria-label^="다음"]');
    assert.equal(await p.locator('.wt-pages .wt-page-pause').count(),1);
    await set('watchAuto','off');
    assert.match(await p.innerText('.wt-pages'),/2\s*\/\s*3/);
    assert.match(await p.innerText('.wt-record'),/12경기\s*6승 1무 5패/);
    // 카드 설명의 줄 수가 달라도 승리 표시 줄은 같은 높이에 있어야 한다.
    assert(await p.locator('#wt-content .hth-row:visible .hth-bar').evaluateAll(bars=>{
      const tops=bars.map(bar=>bar.getBoundingClientRect().top);
      return tops.length>1 && Math.max(...tops)-Math.min(...tops)<1;
    }));
    await click('.wt-record button');
    assert.match(await p.innerText('.wt-record'),/14경기\s*7승 1무 6패/);
    assert.equal(await p.locator('#wt-content .hth-row').count(),14);
    await choose('fixtures');
    await p.waitForSelector('#wt-content .tf-card');
    const checkOpponents=async()=>{
      await p.waitForFunction(()=>document.querySelectorAll('#wt-content .tf-card .tf-logo img').length===10 &&
        [...document.querySelectorAll('#wt-content .tf-card .tf-logo img')].every(img=>
          img.naturalWidth>0 && img.parentElement.clientHeight>0 && img.getBoundingClientRect().height>0));
    };
    await p.waitForSelector('#wt-content .tf-team .wt-team-logo');
    await checkOpponents();
    const originalViewport=p.viewportSize();
    // 낮은 창에서도 상대팀명을 두 줄로 담을 수 있으면 풀네임을 유지한다.
    await set('teamName','long');
    await p.setViewportSize({width:1919,height:943});
    await settle(p);
    assert(await p.locator('#wt-content .tf-body').evaluate(el=>el.scrollHeight<=el.clientHeight));
    const choice=await box('#wt-choose');
    const gearBox=await box('#wt-gear');
    assert(choice.y>=gearBox.y+gearBox.height && choice.y+choice.height<=p.viewportSize().height);
    const opponent=p.locator('#wt-content .tf-opponent').filter({hasText:'브라이턴 앤 호브 앨비언'}).first();
    assert(await opponent.evaluate(el=>{
      const card=el.closest('.tf-card');
      return el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight+1 &&
        card.offsetHeight<=card.closest('.tf-team').clientHeight+1;
    }));
    // 오른쪽 줄의 이전/다음 버튼으로도 최근/예정 경기를 넘긴다.
    await click('.wt-period-nav button[aria-label="다음 기간"]');
    assert.equal(await p.locator('.wt-period [aria-pressed=true]').innerText(),'예정 경기');
    assert.equal(await p.locator('.wt-period-nav span').innerText(),'예정 경기');
    await click('.wt-period-nav button[aria-label="이전 기간"]');
    assert.equal(await p.locator('.wt-period [aria-pressed=true]').innerText(),'최근 경기');
    await click('.wt-period button:last-child');
    assert.equal(await p.locator('.wt-period [aria-pressed=true]').innerText(),'예정 경기');
    await p.waitForSelector('#wt-content .tf-body[data-period=next] .tf-card');
    await p.waitForSelector('#wt-content .tf-body[data-period=next] .wt-team-logo');
    // 예정 경기는 날짜를 시간보다 앞(왼쪽)에, 같은 줄에 붙여 표시한다.
    assert(await p.locator('#wt-content .tf-body[data-period=next] .tf-card').evaluateAll(cards=>cards.length && cards.every(card=>{
      const date=card.querySelector('.tf-date').getBoundingClientRect(), time=card.querySelector('.tf-score').getBoundingClientRect();
      const venue=card.querySelector('.wt-venue');
      const venueBox=venue && getComputedStyle(venue).display!=='none' ? venue.getBoundingClientRect() : null;
      // 홈/원정이 보이면 시간과 같은 높이(같은 기준선·크기)에 있어야 한다.
      return date.right<=time.left+1 && Math.abs(date.bottom-time.bottom)<4 &&
        (!venueBox || Math.abs(venueBox.top-time.top)<1 && Math.abs(venueBox.bottom-time.bottom)<1);
    })));
    // 하단 패널의 팀 이름에서 연 팀 닉네임 창은 영상 쪽으로 나가지 않고 하단 안에 머물며, 하단 전체가 아니라 일부만 덮는다.
    await p.locator('#wt-content .tf-body[data-period=next] .tf-opponent').first().click();
    const nickPop=await box('#teamNickPopup'), bottomBox=await box('#wt-bottom');
    assert(nickPop.y>=bottomBox.y-1 && nickPop.y+nickPop.height<=bottomBox.y+bottomBox.height+1,JSON.stringify([nickPop,bottomBox]));
    assert(nickPop.width<=bottomBox.width/2,JSON.stringify([nickPop,bottomBox]));
    assert(await p.evaluate(()=>{
      const cards=[...document.querySelectorAll('#wt-content .tf-body[data-period=next] .tf-card')].map(card=>card.getBoundingClientRect());
      const last=cards[cards.length-1];
      return !document.getElementById('pmContainer').contains(document.elementFromPoint(last.x+last.width/2,last.y+last.height/2));
    }));
    await key('Escape');
    assert.equal(await p.locator('#teamNickPopup').count(),0);
    await checkOpponents();
    for (const height of [1080,954]) {
      await p.setViewportSize({width:1920,height});
      await settle(p);
      const names=p.locator('#wt-content .tf-opponent,#wt-content .tf-team .dp-side-name');
      assert.equal(await names.count(),12);
      assert(await names.evaluateAll(nodes=>nodes.every(node=>node.scrollWidth<=node.clientWidth+1 && node.scrollHeight<=node.clientHeight+1)));
    }
    await set('watchPitch','list');
    await set('watchLocation','both');
    await set('teamName','long');
    await p.setViewportSize({width:1919,height:943});
    await settle(p);
    if (await p.locator('#wt-right [data-lineup-side=home] .wt-swap').count()) await click('#wt-right .wt-swap');
    const label=p.locator('#wt-right [data-lineup-side=away] .dp-side-name');
    assert.match(await label.innerText(),/크리스탈 팰리스/);
    assert(await label.evaluate(el=>el.scrollWidth<=el.clientWidth));
    // 긴 패널 이름은 선택 표시가 붙어도 버튼 안에 남아야 한다.
    await selector.press('ArrowDown');
    assert.equal(await p.locator('.wt-options [data-panel=injuries]').innerText(),'미출전 선수 명단');
    assert(await p.locator('.wt-options button').evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight)));
    await key('Escape');
    await set('watchLeft',12);
    await set('watchOtherFont',32);
    await p.evaluate(()=>{
      const data=structuredClone(lineupPanelState.lastFixture);
      const name='알렉산데르 아놀드 살리바 윌리엄';
      for (const [i,team] of [data.homeLineup,data.awayLineup].entries()) {
        team.substitutes=Array.from({length:15},(_,n)=>({name:n?'후보'+n:name,number:60+n,playerId:600+i*100+n,pos:'D'}));
        team.startXi[1].name=name;
      }
      data.events=[{type:'Goal',detail:'Normal Goal',side:'home',teamId:1,playerId:101,playerName:name,assistId:600,assistName:name,elapsed:20},
        {type:'Goal',detail:'Normal Goal',side:'home',teamId:1,playerId:101,playerName:name,assistId:600,assistName:name,elapsed:30}];
      applyLineupPanels(data);
      applyEventsPanel(data);
    });
    await p.setViewportSize({width:1920,height:980});
    await settle(p);
    const benchLayout={};
    for (const panel of ['bench_home','bench_away','lineup_home','lineup_away']) {
      await choose(panel);
      await settle(p);
      const lists=p.locator('#wt-content,.wt-strip,#wt-content .bc-body,#wt-content .dp-side-header');
      assert(await lists.evaluateAll(nodes=>nodes.every(el=>el.scrollHeight<=el.clientHeight+1 && el.scrollWidth<=el.clientWidth+1)),panel);
      if (panel.startsWith('bench_')) benchLayout[panel]=await p.locator('#wt-content').evaluate(el=>({
        rows:el.style.getPropertyValue('--bench-rows'),font:el.style.fontSize,col:el.querySelector('.bc-body').style.getPropertyValue('--wt-bench-col'),
        probe:!!el.querySelector('.wt-bench-probe'),floor:14*WatchView.box.scale}));
      // 홈/원정 교체 명단은 표시가 더 많은 팀 기준으로 같은 줄 수·칸 폭·글자 크기를 쓴다(글자가 14px 아래로 내려가는 경우 제외).
      if (panel==='bench_away') {
        const {bench_home:home,bench_away:away}=benchLayout;
        assert(!home.probe && !away.probe);
        if (parseFloat(home.font)>=home.floor-.01) assert.deepEqual({...away,probe:0},{...home,probe:0});
      }
      if (panel!=='bench_away') assert(await p.locator('#wt-content :is(.wt-name-track,.wt-name-two)').count(),panel);
      // 여러 득점/도움은 평소 아이콘을 반복하고, 그대로는 이름이 넘치는 행만 아이콘 하나 + 횟수 배지로 줄인다.
      // 반복 아이콘이 남은 행은 이름이 원래 크기 그대로 들어가야 하고, 횟수는 어느 쪽이든 실제 기록과 같아야 한다.
      assert(await p.locator('#wt-content .dp-item-content').evaluateAll(rows=>rows.every(row=>{
        const name=row.querySelector('.dp-item-name');
        const repeated=['.dp-event-goal:not(.dp-event-own-goal)','.dp-event-assist'].some(sel=>row.querySelectorAll(':scope > '+sel).length>1);
        return !name || !repeated || (!name.matches('.wt-name-tight,.wt-name-moving,.wt-name-two') && name.scrollWidth<=name.clientWidth+1);
      })),panel+' repeated marks only when the name fits');
      const markCount=async (id,sel)=>p.locator('#wt-content .dp-item[data-player-id="'+id+'"]').first().evaluate((row,sel)=>
        [...row.querySelectorAll(sel)].reduce((n,icon)=>n+(Number(icon.querySelector('.wt-mark-count')?.textContent)||1),0),sel);
      if (panel==='lineup_home') assert.equal(await markCount(101,'.dp-event-goal'),2);
      if (panel==='bench_home') {
        assert.equal(await markCount(600,'.dp-event-assist'),2);
        // 표시(교체 시각/카드/아이콘/평점/포지션)가 많은 행도 이름 칸이 0으로 눌리지 않고 최소 폭을 남긴다.
        // (짧은 이름은 제 폭만 쓰므로, 잘리는 이름만 검사한다.)
        assert(await p.locator('#wt-content .bc-body .dp-item-name').evaluateAll(names=>names.every(el=>
          (el.scrollWidth<=el.clientWidth+1 && !el.querySelector('.wt-name-track')) ||
          el.getBoundingClientRect().width >= parseFloat(getComputedStyle(el.closest('.bc-body')).fontSize)*3.5)));
      }
      // 이름은 말줄임으로 자르지 않는다. 축소·단축명·두 줄로도 넘치는 이름만 왕복한다.
      assert(await p.locator('#page-watch .dp-item-name').evaluateAll(names=>names.every(el=>
        el.scrollWidth<=el.clientWidth+1 || el.querySelector('.wt-name-track'))),panel);
      // 두 줄 이름은 두 줄 이하로 행 안에 들어가고, 원래 글자의 50% 아래로 줄지 않는다.
      assert(await p.locator('#page-watch .dp-item-name.wt-name-two').evaluateAll(names=>names.every(el=>{
        const row=el.closest('.dp-item').getBoundingClientRect(), box=el.getBoundingClientRect();
        const line=parseFloat(getComputedStyle(el).lineHeight);
        const base=parseFloat(getComputedStyle(el.parentElement).fontSize);
        const size=parseFloat(getComputedStyle(el).fontSize);
        return el.scrollHeight<=line*2+1 && box.top>=row.top-1 && box.bottom<=row.bottom+1 && size>=base*.5-.2;
      })),panel);
    }
    // 지난 경기 버튼이 교체 명단의 독립 열을 차지하거나, 선발 팀명을 밀어내면 안 된다.
    await p.evaluate(()=>{
      const data=structuredClone(lineupPanelState.lastFixture);
      for (const side of ['home','away']) {
        data[side+'Lineup'].previousFixture={fixtureId:side==='home'?71:72,includesSubstitutes:true,events:[],playerStats:[]};
      }
      applyLineupPanels(data);
    });
    for (const height of [953,1080]) {
      await p.setViewportSize({width:1920,height});
      await settle(p);
      for (const panel of ['bench_home','bench_away','lineup_home','lineup_away']) {
        await choose(panel);
        await settle(p);
        const source=p.locator('#wt-content :is(.bc-cycle-title,.dp-side-header) [data-lineup-source]').first();
        assert(await source.isVisible(),panel);
        assert(await p.locator('#wt-content .bc-body,#wt-content .dp-side-header,#wt-right .dp-side-name').evaluateAll(nodes=>
          nodes.every(el=>el.scrollHeight<=el.clientHeight+1 && el.scrollWidth<=el.clientWidth+1)),panel);
      }
    }
    await p.setViewportSize({width:1920,height:953});
    await settle(p);
    await choose('bench_home');
    await click('.wt-strip [data-manual=bench]');
    assert((await box('#tacticsNamesBackdrop')).x >= (await box('#wt-video')).width-1);
    await click('#tacticsNamesCancel');
    await p.locator('#wt-right [data-lineup-source]').first().click();
    assert.equal(await p.locator('#tacticsNamesBackdrop .tn-pitch:visible').count(),0);
    await p.locator('#tacticsNamesBackdrop .tn-coach input').fill('새 감독');
    await click('#tacticsNamesSave');
    assert(await p.locator('#wt-right .wt-coach').allTextContents().then(names=>names.some(name=>name.includes('새 감독'))));
    // 선수 정보가 추가된 뒤에도 창 높이에 따라 프로필만 다시 맞춘다.
    await p.evaluate(()=>{
      pmShowMatchStats(100,{name:'후안 리켈메 앙굴로',number:50},{minutes:1});
      pmRenderSeasonProfile({name:'후안 리켈메 앙굴로',nationality:'에콰도르',age:18,height:183,weight:70,birth:{date:'2005-06-11',place:'Bakhchisaray',country:'우크라이나'}},50);
    });
    const photos=[];
    for (const height of [949,1020,1080,949]) {
      await p.setViewportSize({width:1920,height});
      await settle(p);
      // 소수점 높이의 반올림이 글꼴마다 달라 1px까지는 넘침으로 보지 않는다.
      assert(await p.locator('#pmSznProfile').evaluate(el=>el.scrollHeight<=el.clientHeight+1),String(height));
      photos.push((await box('#pmSznProfile .pm-avatar-lg')).height);
    }
    assert(photos[2]>photos[0] && photos[0]===photos[3]);
    // 항목 이름은 조금 넘칠 때만 글씨를 줄여 한 줄로 두고, 줄인 이름도 칸 안에 다 보인다.
    await p.evaluate(()=>pmShowMatchStats(100,{name:'후안 리켈메 앙굴로',number:50},{minutes:90,tacklesTotal:2,tacklesInterceptions:2,passesTotal:22,passesSuccessful:20}));
    await settle(p);
    assert(await p.locator('#pmBackdrop .pm-st-label').evaluateAll(labels=>labels.length && labels.every(label=>!label.classList.contains('pm-st-oneline') || label.scrollWidth<=label.clientWidth+1)));
    // 시즌 스탯은 표 대신 대회 탭 + 그룹 카드로 그리고, 카드는 하단 높이 안에 다 들어간다. 탭을 누르면 그 대회 기록으로 바뀐다.
    await p.evaluate(async()=>{
      const original=window.fetchPlayerStats;
      window.fetchPlayerStats=async()=>({player:{name:'시즌 선수'},statistics:{'2025':[
        {league:{name:'리그'},team:{name:'소속팀'},games:{appearences:20,minutes:1600,rating:'7.01'},goals:{total:7}},
        {league:{name:'컵'},team:{name:'팀'},games:{appearences:2,minutes:180},goals:{total:1}}]}});
      try { await pmShowSeasonStats(100,{name:'시즌 선수',number:8}); } finally { window.fetchPlayerStats=original; }
    });
    await settle(p);
    assert.equal(await p.locator('#pmBackdrop .pm-szn-tab').count(),2);
    assert.equal(await p.locator('#pmBackdrop .pm-szn-table').count(),0);
    assert.equal(await p.locator('#pmBackdrop .pm-szn-card').count(),9);
    assert(await p.locator('#pmModalBody').evaluate(el=>el.scrollHeight<=el.clientHeight+1));
    const goals=()=>p.locator('#pmBackdrop .pm-szn-card').nth(2).locator('dd').first().textContent();
    assert.equal(await goals(),'7');
    await click('#pmBackdrop .pm-szn-tab[data-comp="1"]');
    assert.equal(await goals(),'1');
    assert.equal(await p.locator('#pmBackdrop .pm-szn-tab[aria-pressed=true]').getAttribute('data-comp'),'1');
    // 소속팀은 마우스를 올리지 않아도 고른 탭에 보인다.
    await click('#pmBackdrop .pm-szn-tab[data-comp="0"]');
    assert.match(await p.locator('#pmBackdrop .pm-szn-tab[aria-pressed=true]').innerText(),/소속팀/);
    // 대회가 많아 탭 줄이 넘치면 고르지 않은 탭은 로고만 남기고, 고른 탭은 이름까지 탭 줄 안에 다 보인다.
    await p.evaluate(async()=>{
      const original=window.fetchPlayerStats;
      window.fetchPlayerStats=async()=>({player:{name:'시즌 선수'},statistics:{'2025':Array.from({length:30},(_,i)=>({league:{name:'아주 긴 대회 이름 '+i},team:{name:'아주 긴 소속팀 이름'},games:{appearences:i}}))}});
      try { await pmShowSeasonStats(100,{name:'시즌 선수',number:8}); } finally { window.fetchPlayerStats=original; }
    });
    await settle(p);
    await click('#pmBackdrop .pm-szn-tab[data-comp="29"]');
    assert.equal(await p.locator('#pmBackdrop .pm-szn-tabs.is-compact').count(),1);
    assert(await p.locator('#pmBackdrop .pm-szn-tabs').evaluate(tabs=>{
      const bar=tabs.getBoundingClientRect(), active=tabs.querySelector('[aria-pressed=true]').getBoundingClientRect();
      return active.left>=bar.left-1 && active.right<=bar.right+1;
    }));
    // 하단 자리에 붙은 스탯 모달은 영상·오른쪽 패널·빈 배경을 눌러도 닫히지 않고, Esc나 닫기 버튼으로만 닫힌다.
    await p.locator('#wt-video').click({position:{x:200,y:200}});
    const rightBox=await box('#wt-right');
    await p.mouse.click(rightBox.x+rightBox.width/2,rightBox.y+rightBox.height-4);
    await p.locator('#pmBackdrop').dispatchEvent('click');
    assert.equal(await p.locator('#pmContainer #pmBackdrop').count(),1);
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('#pmContainer').evaluate(el=>el.children.length),0);
    await p.evaluate(()=>pmShowMatchStats(100,{name:'후안 리켈메 앙굴로',number:50},{minutes:1}));
    await click('#pmModalClose');
    await set('watchLeft',0);
    await set('watchOtherFont',22);
    await p.setViewportSize(originalViewport);
    await settle(p);
    await choose('stats');
    await p.evaluate(() => {
      fetchFixture = async id => ({matchInfo:{fixtureId:id,status:'FT',elapsed:90,homeTeamName:'서울',awayTeamName:'부산'},events:[],playerStats:[],teamStats:[{side:'home',shotsOnGoal:7}]});
      setFixtureId('81234');
      document.getElementById('panel-fixture-load-btn').click();
    });
    await settle(p);
    assert(await p.locator('#page-watch').isVisible());
    assert.equal(await selected(),'stats');
    await key('1');
    await settle(p);
    assert(await p.locator('#page-main-big').isVisible());
    assert.deepEqual(errors, []);
    const notes=()=>p.evaluate(()=>['board','homeNoteSide','awayNoteSide'].map(id=>{
      const r=document.getElementById(id).getBoundingClientRect();
      return [r.x,r.width];
    }));
    await p.evaluate(()=>{
      state.noteEnabled=true;
      state.notes={home:"12' Home scorer",away:"65' Away scorer"};
      render();
      fsmBoardRender();
    });
    await settle(p);
    const original=await notes();
    await key('0');
    await settle(p);
    await p.evaluate(()=>{render();fsmBoardRender();});
    await key('1');
    await settle(p);
    assert.deepEqual(await notes(),original);
    // 점수판은 같은 크기여도 바깥 영역만 달라지면 양쪽 득점자가 다시 붙어야 한다.
    await set('watchBoard','on');
    for (const shortcut of ['0','1','0']) {
      await key(shortcut);
      await settle(p);
      const [[x,width],[home,homeWidth],[away]]=await notes();
      assert(homeWidth>0 && Math.abs(x-home-homeWidth)<10 && Math.abs(away-x-width)<10);
    }
    // 점수판이 여러 개면 나머지 경기를 하단에서 함께 보여 준다. 점수 목록은 점수판을 선택하고, 타구장 소식의 목록은 볼 이벤트만 바꾼다.
    await p.setViewportSize({width:1920,height:1080});
    await p.evaluate(() => {
      const goal=(id,elapsed)=>({elapsed,extra:null,side:'home',teamId:id,playerId:id+elapsed,playerName:'득점자'+elapsed,type:'Goal',detail:'Normal Goal',comments:null});
      window.multiEvents={701:[goal(701,10)],702:[goal(702,20)],703:[]};
      fetchFixture = async id => ({matchInfo:{fixtureId:Number(id),status:'2H',elapsed:60,homeTeamId:Number(id),awayTeamId:1,homeTeamName:'홈'+id,awayTeamName:'원정'+id,homeScore:multiEvents[id].length,awayScore:0},events:[...multiEvents[id]],playerStats:[],teamStats:[]});
      setSetting('watchAuto','on');
    });
    for (const [i,id] of ['701','702','703'].entries()) {
      await p.evaluate(([id,newBoard]) => { triggerFixtureLoad(id,{newBoard}); },[id,!!i]);
      await p.waitForFunction(([id,count]) => boards.length===count && selectedBoard().poll.cacheId===id && !_mainShowBtnBusy,[id,i+1]);
    }
    await p.evaluate(() => selectBoard(0));
    await settle(p);
    const others=()=>p.evaluate(()=>({
      overlap:(()=>{const list=document.querySelector('.wt-scores:not([hidden])');return !!list && [...list.parentElement.children].some(el=>el!==list && el.offsetHeight && el.getBoundingClientRect().bottom>list.getBoundingClientRect().top+1);})(),
      selected:selectedBoard().id,
      scores:[...document.querySelectorAll('.wt-scores:not([hidden]) .wt-match-row')].map(row=>row.dataset.board),
      viewing:document.querySelector('.wt-other-card:not([hidden]) .wt-match-row[aria-current]')?.dataset.board || '',
      events:document.querySelector('#wt-content[data-other]') ? [...document.querySelectorAll('#wt-content .ev-row')].filter(row=>row.textContent.includes('득점자')).length : 0,
      clipped:[...document.querySelectorAll('.wt-match-name')].filter(name=>name.scrollWidth>name.clientWidth).length
    }));
    assert.deepEqual(await others(),{selected:1,scores:['1','2','3'],viewing:'',events:0,clipped:0,overlap:false});
    const panelBefore=await selected();
    await click('.wt-scores [data-board="2"]');
    await settle(p);
    assert.deepEqual([(await others()).selected,await selected()],[2,panelBefore],'점수 목록을 누르면 보던 패널 그대로 그 점수판을 선택한다');
    await click('.wt-scores [data-board="1"]');
    await settle(p);
    await choose('others');
    await click('.wt-other-card [data-board="3"]');
    await click('.wt-other-card [data-board="2"]');
    await settle(p);
    assert.deepEqual(await others(),{selected:1,scores:['1','2','3'],viewing:'2',events:1,clipped:0,overlap:false},'타구장 소식의 목록은 볼 이벤트만 바꾸고, 오른쪽 점수 목록은 그대로 남는다');
    // 풀네임을 고정한 긴 팀 이름: 왼쪽 칸은 로고 자리를 그대로 두고 아래로 두 줄까지, 경기 목록은 단축명으로 표시한다.
    const logoTops=()=>p.locator('.wt-other-card .wt-other-logo').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().top));
    const shortNameTops=await logoTops();
    const originalNames=await p.evaluate(()=>{
      const {state,poll}=boards[1],info=poll.data.matchInfo,saved={home:state.homeName,away:state.awayName,info};
      const names={homeTeamName:'맨체스터 유나이티드',homeTeamNameShort:'맨유',awayTeamName:'브라이튼 앤 호브 알비온',awayTeamNameShort:'브라이튼'};
      poll.data={...poll.data,matchInfo:{...info,...names}};
      state.homeName=names.homeTeamName; state.awayName=names.awayTeamName; state.boardLongNames={teamName:true};
      watchOtherUpdated(boards[1],false);
      return saved;
    });
    await settle(p);
    assert.deepEqual(await logoTops(),shortNameTops);
    const longNames=await p.evaluate(()=>{
      const text=node=>{const range=document.createRange();range.selectNodeContents(node);return range.getBoundingClientRect();};
      const [home,away]=[...document.querySelectorAll('.wt-other-card .wt-other-name')].map(text);
      const score=text(document.querySelector('.wt-other-score')),list=document.querySelector('.wt-other-list').getBoundingClientRect();
      return {
        lines:[...document.querySelectorAll('.wt-other-card .wt-other-name')].map(node=>Math.round(text(node).height/parseFloat(getComputedStyle(node).lineHeight))),
        split:[...document.querySelectorAll('.wt-other-card .wt-other-name')].some(node=>[...node.textContent.matchAll(/\S+/g)].some(({0:word,index})=>{const range=document.createRange();range.setStart(node.firstChild,index);range.setEnd(node.firstChild,index+word.length);return range.getClientRects().length>1;})),
        apart:home.right<=score.left+1 && score.right<=away.left+1 && Math.max(home.bottom,away.bottom)<=list.top+1,
        rows:[...document.querySelectorAll('#wt-bottom .wt-match-row[data-board="2"]')].map(row=>[...row.querySelectorAll('.wt-match-name')].map(name=>name.textContent))
      };
    });
    assert.deepEqual(longNames,{lines:[2,2],split:false,apart:true,rows:[['맨유','브라이튼'],['맨유','브라이튼']]});
    assert.equal((await others()).clipped,0);
    // 글자를 줄여도 두 줄에 들어가지 않는 이름은 단축명으로 바꾼다.
    await p.evaluate(()=>{
      const {state,poll}=boards[1],name='크릴리야 소베토프 사마라';
      poll.data={...poll.data,matchInfo:{...poll.data.matchInfo,homeTeamName:name,homeTeamNameShort:'크릴리야'}};
      state.homeName=name;
      watchOtherUpdated(boards[1],false);
    });
    await settle(p);
    assert.equal(await p.locator('.wt-other-card .wt-other-name').first().textContent(),'크릴리야');
    await p.evaluate(({home,away,info})=>{
      const {state,poll}=boards[1];
      poll.data={...poll.data,matchInfo:info};
      state.homeName=home; state.awayName=away; state.boardLongNames=null;
      watchOtherUpdated(boards[1],false);
    },originalNames);
    await settle(p);
    // 타구장 소식에서 숨긴 이벤트는 그 경기에만 적용된다.
    await p.locator('#wt-content .ev-row').filter({hasText:'득점자'}).click();
    await p.locator('.ev-row-menu button',{hasText:'숨기기'}).click();
    await settle(p);
    assert.deepEqual(await p.evaluate(()=>boards.map(board=>board.state.homeScore)),[1,0,0]);
    assert.equal((await others()).events,0);
    // 이벤트를 모두 숨겨 목록이 비어도 되돌리는 버튼은 남는다.
    const allHidden=await p.evaluate(()=>{
      const board=boards[1],data=board.poll.data;
      const before=!!document.querySelector('.wt-strip .wt-hidden-events');
      board.poll.data={...data,events:[],matchInfo:{...data.matchInfo,status:'1H'}};
      watchOtherUpdated(board,false);
      return [before,data];
    });
    await settle(p);
    assert.deepEqual([allHidden[0],await p.locator('#wt-content.wt-no-events').count(),await p.locator('.wt-strip .wt-hidden-events').count()],[true,1,1]);
    await p.evaluate(data=>{boards[1].poll.data=data;watchOtherUpdated(boards[1],false);},allHidden[1]);
    // 다른 경기에 새 이벤트가 들어오면 보던 패널 대신 그 경기를 잠시 보여 준다.
    await p.evaluate(()=>{selectBoard(1);selectBoard(0);multiEvents[703].push({...multiEvents[701][0],elapsed:61,playerId:9});});
    await settle(p);
    while((await others()).viewing) await click('#wt-choose');
    await p.evaluate(()=>document.querySelector('.board-row-refresh[data-board-id="3"]').click());
    await p.waitForFunction(()=>document.querySelector('.wt-other-card:not([hidden]) .wt-match-row[aria-current]')?.dataset.board==='3');
    assert.deepEqual([(await others()).selected,(await others()).events],[1,1]);
    // 마우스를 패널 버튼 위에 둔 채로도 목록이 저절로 열려 표시를 끊지 않는다.
    // 골이면 골 애니메이션이 끝난 뒤부터 이벤트를 보여 주는 시간을 센다.
    // 자동 전환 대상에서 빼도 새 이벤트가 나온 경기는 잠시 보여 주고 원래 패널로 돌아간다.
    await set('watchShow_others','off');
    await p.waitForFunction(()=>document.querySelector('.wt-other-card').hidden,null,{timeout:13000});
    await p.evaluate(()=>{multiEvents[703].push({...multiEvents[701][0],elapsed:62,playerId:10});boards[2].poll.refreshUntil=0;syncForceRefreshButtons();document.querySelector('.board-row-refresh[data-board-id="3"]').click();});
    await p.waitForFunction(()=>document.querySelector('.wt-other-card:not([hidden]) .wt-match-row[aria-current]')?.dataset.board==='3');
    await p.waitForFunction(()=>document.querySelector('.wt-other-card').hidden,null,{timeout:13000});
    await set('watchShow_others','on');
    // 끄면 점수 목록이 사라지고, 하단 메뉴에는 점수판이 한 줄로 놓인다.
    await set('watchAuto','off');
    await p.evaluate(()=>{while(!document.querySelector('.wt-other-card').hidden)document.querySelector('#wt-choose').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));});
    await set('watchOthers','off');
    assert.deepEqual((await others()).scores,[]);
    await set('watchOthers','on');
    await click('#tabsBar');
    await p.waitForFunction(()=>!document.querySelector('#sidebarNav').getAnimations().length);
    const cards=await p.evaluate(()=>[...document.querySelectorAll('.board-row')].map(row=>{const r=row.getBoundingClientRect();return [r.x,r.y,r.bottom];}));
    assert(cards.length===3 && cards.every((card,i)=>card[1]===cards[0][1] && card[2]<=1080 && (!i || card[0]>cards[i-1][0])),JSON.stringify(cards));
    await click('#sidebarClose');
    // 경계를 끄는 동안과 놓은 뒤 모두 점수판이 영상 자리 안에 있다.
    const inside=()=>p.evaluate(()=>{const wrap=boardStageWrap.getBoundingClientRect();return boards.every(({root})=>{const r=boardPartIn(root,'board').getBoundingClientRect();return r.width>0 && r.left>=wrap.left-1 && r.right<=wrap.right+1;});});
    const area=await box('#wt-video');
    await p.mouse.move(area.width,area.height-18);
    await p.mouse.down();
    await p.mouse.move(area.width-240,area.height-150,{steps:4});
    await settle(p);
    assert(await inside());
    await p.mouse.up();
    await settle(p);
    assert(await inside());
    assert.equal(await p.evaluate(()=>window.fsmScaleDrag),null);
    // 카메라 뷰와 대시보드 뷰의 타구장 소식. 카메라 뷰의 자동 전환에는 켰을 때만 들어간다.
    const news=root=>p.evaluate(root=>{
      const panel=document.querySelector(root+' [data-other-matches-panel]');
      return [selectedBoard().id,panel.offsetWidth>0,panel.querySelector('.om-events')?.dataset.eventBoard,panel.querySelectorAll('.om-events .ev-row').length>0];
    },root);
    await p.evaluate(()=>{setSetting('statCycleAuto','on');activatePage('main-big');});
    await settle(p);
    assert.deepEqual(await p.evaluate(()=>[SETTINGS_DEFAULTS.watchShow_others,_lpAutoCycleModes().includes('others')]),['on',true]);
    const chooseOthers=async()=>{
      // 직전 클릭이 취소한 메뉴 타이머는 버튼을 벗어났다가 다시 들어와야 시작한다.
      await p.mouse.move(0,0);
      await p.locator('.layout-big .lp-stat-cycle-btn:visible').first().hover();
      await p.locator('.lp-stat-mode-choices').getByRole('button',{name:'타구장 소식'}).click();
      await settle(p);
    };
    const toggleOthers=async()=>{
      await chooseOthers();
      await click('.lp-stat [data-other-matches-panel] .ev-title');
      await p.locator('.panel-font-popover [data-settings-cat="statCycleModeOthers"]').locator('..').click();
    };
    await toggleOthers();
    const notice=await p.locator('.board-toast.is-visible').textContent();
    assert.match(notice,/순환할 패널 → 타구장 소식/);
    assert.match(notice,/패널 전환 버튼에 마우스 올리기 → 타구장 소식 → 제목 메뉴 → 패널 순환에 포함/);
    await p.locator('.board-toast-undo').click();
    assert(await p.evaluate(()=>_lpAutoCycleModes().includes('others')));
    await toggleOthers();
    await toggleOthers();
    assert(await p.evaluate(()=>_lpAutoCycleModes().includes('others')));
    assert.equal(await p.locator('.board-toast.is-visible').count(),0);
    await toggleOthers();
    assert.deepEqual(await p.evaluate(()=>[lpStatAvailableModes().includes('others'),_lpAutoCycleModes().includes('others'), getSetting('watchShow_others')]),[true,false,'on']);
    const modes=await p.evaluate(()=>_lpAutoCycleModes());
    for(let i=0;i<modes.length;i++){
      await p.locator('.layout-big .lp-stat-cycle-btn:visible').first().click();
      assert.notEqual(await p.evaluate(()=>_lpStatCycle.mode),'others');
    }
    await chooseOthers();
    await click('.lp-stat .om-list [data-board="3"]');
    await settle(p);
    assert.deepEqual(await news('.lp-stat'),[1,true,'3',true]);
    // 방금까지 패널 위에서 마우스를 움직였다면 누르려던 줄이 바뀌지 않게 전환을 미룬다.
    await p.evaluate(()=>lpStatAutoAdvance());
    assert.equal(await p.evaluate(()=>_lpStatCycle.mode),'others');
    await p.evaluate(()=>{_lpPointerMovedAt=0;lpStatAutoAdvance();});
    assert(await p.evaluate(()=>_lpAutoCycleModes().includes(_lpStatCycle.mode)),'직접 고른 뒤에는 자동 전환 대상 패널로 넘어간다');
    // 동일한 이벤트를 좁은 패널에서 줄였다가 폭을 돌려놓아도 작은 글자가 남지 않아야 한다.
    const fit=await p.evaluate(()=>{
      const panel=document.querySelector('.lp-stat [data-other-matches-panel]');
      const original=panel.style.cssText;
      const board=boards[1];
      const mode=_lpStatCycle.mode;
      const data=board.poll.data;
      board.poll.data={...data,events:[{side:'home',type:'subst',elapsed:88,playerId:21,assistId:22,playerName:'유리 틸레망스',assistName:'조슈아 지르크지'}]};
      _lpStatCycle.manual=_lpStatCycle.mode='others';
      OtherMatches.restart();
      lpStatUpdateVisibility();
      try {
        return [380,170,380].map(width=>{
          panel.style.cssText+=';width:'+width+'px!important;max-width:none!important;min-width:0!important;flex:none';
          OtherMatches.render();
          return parseFloat(getComputedStyle(panel.querySelector('.ev-text-line')).fontSize);
        });
      } finally {
        board.poll.data=data;
        panel.style.cssText=original;
        _lpStatCycle.manual=null;
        _lpStatCycle.mode=mode;
        lpStatUpdateVisibility();
      }
    });
    assert(fit[0]>fit[1]&&fit[0]===fit[2],JSON.stringify(fit));
    await set('statCycleModeOthers','on');
    assert.equal(await p.evaluate(()=>_lpAutoCycleModes().includes('others')),true);
    await p.evaluate(()=>activatePage('main-small'));
    await settle(p);
    await p.locator('.lp-events-s [data-small-panel-mode="others"]:visible').click();
    await click('.lp-events-s .om-list [data-board="3"]');
    await settle(p);
    assert.deepEqual(await news('.lp-events-s'),[1,true,'3',true]);
    // 숨어 있는 카메라 뷰의 자동 전환은 대시보드 뷰에서 보는 경기를 바꾸지 않는다. 앞뒤에 넘어갈 경기를 하나씩 둔다.
    await p.evaluate(()=>{
      const watched=boards[2].poll,copy=id=>{const data=structuredClone(watched.data);data.matchInfo.fixtureId=id;return data;};
      boards[1].poll.data=copy(702);
      const last=addBoard(createBoardRoot());
      last.state.fixtureLinked=true;
      last.poll.cacheId='704';
      last.poll.data=copy(704);
      OtherMatches.render();
      const original=stPageIntervalMs;
      stPageIntervalMs=()=>1;
      _lpStatCycle.mode='others'; _lpPointerMovedAt=0; _lpSchedulePage('others',1);
      stPageIntervalMs=original;
    });
    await pageDelay(p,100);
    await p.evaluate(()=>{ _lpAutoClear(); OtherMatches.render(); });
    assert.equal((await news('.lp-events-s'))[2],'3');
    assert.equal(await p.evaluate(()=>boards.filter(board=>OtherMatches.playing().includes(board)).length),3);
    // 앞 번호를 지워 번호가 당겨져도 보던 경기가 그대로 보인다.
    const watched=await p.evaluate(()=>{ const id=boards[2].poll.cacheId; removeBoard(boards[1]); return id; });
    await settle(p);
    assert.equal(await p.evaluate(()=>boards.find(board=>String(board.id)===document.querySelector('.lp-events-s .om-events').dataset.eventBoard).poll.cacheId),watched);
    // 다른 경기가 없어지면 버튼과 패널도 사라진다.
    await p.evaluate(()=>{while(boards.length>1)removeBoard(boards.at(-1));});
    await settle(p);
    assert.equal((await news('.lp-events-s'))[1],false);
    assert.equal(await p.locator('[data-small-panel-mode="others"]:visible').count(),0);
    await key('0');
    await settle(p);
    assert.deepEqual(errors,[]);
    // openPage가 주입한 애니메이션 비활성화 스타일을 새 문서에서 제거하고 실제 CSS로 검사한다.
    await p.reload();
    await settle(p);
    const sidebar=p.locator('#sidebarNav');
    const sliding=()=>sidebar.evaluate(nav=>nav.getAnimations().some(a=>a.transitionProperty==='transform'));
    for (const shortcut of ['1','0','1','0']) {
      await key(shortcut);
      await settle(p);
      assert.equal(await sliding(),false,'뷰 전환 중 닫힌 메뉴가 화면을 가로지르면 안 된다');
    }
    await click('#tabsBar');
    assert(await sliding(),'햄버거 버튼으로 열 때는 슬라이드 전환을 유지한다');
    assert.deepEqual(errors,[]);
    // 양 팀 명단이 모두 넘치면 홈팀, 중간 대기, 원정팀 순으로 진행하고 15초 안에 다음 패널로 넘어간다.
    const lists = await openPage(browser,{platform:'Win32',dpr:1,viewport:{width:1920,height:1080}});
    await lists.keyboard.press('0');
    await lists.evaluate(() => setSetting('watchAuto','off'));
    await lists.clock.install();
    await lists.evaluate(() => {
      const players = base => Array.from({length:12},(_,i)=>({name:'선수 '+i,playerId:base+i,reason:'Injury'}));
      const data = {matchInfo:{fixtureId:12345,homeTeamName:'서울',awayTeamName:'부산',homeTeamId:1,awayTeamId:2},
        homeInjuries:players(100),awayInjuries:players(200),events:[],teamStats:[]};
      applyLineupPanels(data);
      applyEventsPanel(data);
      window.watchFixtureUpdated(false);
    });
    await lists.clock.runFor(200);
    await lists.locator('#wt-choose').press('ArrowDown');
    await lists.click('.wt-options [data-panel="injuries"]');
    await lists.clock.runFor(200);
    await lists.clock.pauseAt(await lists.evaluate(()=>new Date(Date.now()+1000)));
    await lists.evaluate(()=>setSetting('watchAuto','on'));
    const positions = async ms => {
      await lists.clock.runFor(ms);
      return lists.locator('#wt-content .ic-list').evaluateAll(nodes=>nodes.map(el=>
        el.scrollTop===0 ? 'start' : el.scrollTop>=el.scrollHeight-el.clientHeight-1 ? 'end' : 'moving'));
    };
    assert.deepEqual(await positions(4000),['moving','start']);
    assert.deepEqual(await positions(3000),['end','start']);
    assert.deepEqual(await positions(3000),['end','moving']);
    assert.deepEqual(await positions(4000),['end','end']);
    await lists.clock.runFor(1000);
    assert.notEqual(await lists.locator('#wt-content').getAttribute('data-mode'),'injuries');
    await lists.close();
    console.log('PASS: watch view');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
