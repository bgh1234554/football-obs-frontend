const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { openPage, serveApp, settle } = require('../helpers');

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await openPage(browser, { dpr: 1, platform: 'Win32', viewport: { width: 1280, height: 720 } });
    const active = () => page.locator('.page.active').getAttribute('id');
    assert.equal(await active(), 'page-schedule', '첫 접속은 일정 확인');
    // Details 칸을 좁혀도 안내 문구가 줄어들 뿐 경기 불러오기 버튼들은 한 줄을 지킨다.
    assert.deepEqual(await page.evaluate(() => {
      const tools = document.querySelector('#page-schedule .panel-fixture-tools');
      const panel = tools.closest('.panel');
      tools.querySelector('[data-fixture-inline-wrap]').style.display = '';
      tools.querySelector('[data-selected-fixture-id]').textContent = '1557529';
      const wrapped = [665, 640, 560, 480].filter(width => {
        panel.style.width = `${width}px`;
        const items = [...tools.children].map(el => el.getBoundingClientRect());
        return items.some(rect => rect.top >= items[0].bottom || rect.bottom <= items[0].top);
      });
      panel.style.width = '';
      tools.querySelector('[data-fixture-inline-wrap]').style.display = 'none';
      return wrapped;
    }), [], '일정 확인 Details 버튼 줄바꿈');
    for (const name of ['main-big', 'main-small']) {
      await page.evaluate(name => activatePage(name), name);
      assert.equal(await active(), `page-${name}`, '빈 상태에서도 직접 메인 메뉴 선택 가능');
      await page.evaluate(() => document.getElementById('main-clear-btn').click());
      assert.equal(await active(), 'page-schedule', '경기를 비우면 일정 확인');
    }
    await page.evaluate(() => activatePage('main-big'));
    await page.reload();
    await settle(page);
    assert.equal(await active(), 'page-schedule', '복원할 경기 없는 새로고침');
    await page.evaluate(() => { sessionStorage.setItem('cached_fixture_data', '{broken'); activatePage('main-big'); });
    await page.reload();
    await settle(page);
    assert.equal(await active(), 'page-schedule', '손상된 경기 캐시');
    await page.evaluate(() => activatePage('theme'));
    await page.reload();
    await settle(page);
    assert.equal(await active(), 'page-theme', '직접 진입한 설정 페이지 유지');
    await page.evaluate(() => { state.manualMode = true; persist(); activatePage('main-big'); });
    await page.reload();
    await settle(page);
    assert.equal(await active(), 'page-main-big', '수동 모드는 메인 화면 유지');

    // 업데이트 안내 창: 접속마다 7일간, 같은 탭 새로고침과 '다시 보지 않기' 뒤에는 나오지 않는다.
    const visit = async (context, { reload = null, obs = false } = {}) => {
      const tab = reload || await context.newPage();
      if (!reload) {
        await tab.addInitScript(obs => {
          Object.defineProperty(navigator, 'webdriver', { value: false });
          if (obs) window.obsstudio = {};
        }, obs);
        await tab.route('**/*', route => serveApp(route));
      }
      await (reload ? tab.reload() : tab.goto('http://localhost/'));
      await settle(tab);
      return tab;
    };
    const shown = tab => tab.locator('#updateNotice').count();
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    assert.equal(await shown(await visit(context, { obs: true })), 0, 'OBS 브라우저 소스에는 표시 안 함');
    const first = await visit(context);
    assert.equal(await shown(first), 1, '업데이트 후 첫 접속');
    const running = await first.evaluate(() => state.running);
    await first.locator('#updateNotice h2').click();
    await first.keyboard.press('r');
    await first.keyboard.press('Digit3');
    assert.deepEqual(await first.evaluate(() => [state.running, document.querySelector('.page.active').id]),
      [running, 'page-schedule'], '안내 창이 열린 동안 단축키 차단');
    // 최신 버전부터 열리고, 클릭과 방향키로 최근 다섯 버전을 오간다.
    const noticeTabs = first.locator('#updateNotice [role=tab]');
    const versions = await noticeTabs.allTextContents();
    assert.equal(versions.length, 5, '최근 다섯 버전');
    const openVersion = async () => {
      const selected = await first.locator('#updateNotice [aria-selected=true]').allTextContents();
      assert.equal(await first.locator('#updateNotice h2').innerText(), `베타 ${selected} 업데이트`);
      assert(await first.locator('#updateNotice li').count() > 0);
      return selected.join();
    };
    assert.equal(await openVersion(), versions[0], '최신 버전이 기본');
    await noticeTabs.nth(2).click();
    assert.equal(await openVersion(), versions[2]);
    await first.keyboard.press('ArrowLeft');
    assert.equal(await openVersion(), versions[1]);
    await first.keyboard.press('End');
    assert.equal(await openVersion(), versions[4]);
    await first.keyboard.press('Escape');
    await first.waitForFunction(() => !document.getElementById('updateNotice'));
    await visit(context, { reload: first });
    assert.equal(await shown(first), 0, '같은 탭 새로고침');
    const second = await visit(context);
    assert.equal(await shown(second), 1, '체크하지 않으면 다음 접속에 다시 표시');
    const setRecord = change => second.evaluate(change => {
      const key = 'obs.updateNotice.v1';
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), ...change }));
    }, change);
    await setRecord({ firstSeen: Date.now() - 8 * 86400000 });
    assert.equal(await shown(await visit(context)), 0, '처음 본 뒤 7일이 지나면 표시 안 함');
    await setRecord({ version: 'old', done: true });
    const updated = await visit(context);
    assert.equal(await shown(updated), 1, '이전 버전을 껐어도 새 버전은 표시');
    await updated.locator('#updateNotice input').check();
    await updated.locator('.update-notice-ok').click();
    await updated.waitForFunction(() => !document.getElementById('updateNotice'));
    const dismissed = await visit(context);
    assert.equal(await shown(dismissed), 0, '다시 보지 않기');
    // 다시 보지 않기를 골라도 메뉴의 버튼으로 다시 열 수 있고, 닫은 뒤 단축키를 가로채지 않는다.
    await dismissed.locator('#tabsBar').click();
    await dismissed.locator('#updateNoticeBtn').click();
    assert.equal(await dismissed.locator('#updateNotice[open] li').count() > 0, true);
    assert.equal(await dismissed.locator('#updateNotice input').count(), 0);
    await dismissed.keyboard.press('Escape');
    await dismissed.waitForFunction(() => !document.getElementById('updateNotice'));
    const before = await dismissed.evaluate(() => state.running);
    await dismissed.keyboard.press('Space');
    assert.deepEqual(await dismissed.evaluate(() => [state.running, !!document.getElementById('updateNotice')]), [!before, false]);
    console.log('PASS update notice, empty startup, cleared fixture, reload, invalid cache, explicit page, manual mode');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
