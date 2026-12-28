const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { openPage } = require('../helpers');

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await openPage(browser, { viewport: { width: 1280, height: 1000 }, dpr: 1, platform: 'Win32' });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.evaluate(() => { clearPolling(); openSettingsPopup(); applySettingsTab('general'); });
    await page.getByRole('button', { name: '설정 검색', exact: true }).click();
    const search = page.getByRole('searchbox', { name: '설정 검색어' });
    const modal = page.locator('.sp-modal');
    const stableBounds = await modal.boundingBox();
    const assertStable = async () => {
      const bounds = await modal.boundingBox();
      assert(Math.abs(bounds.height - stableBounds.height) < 1, '검색 결과와 무관하게 창 높이 유지');
      assert(Math.abs(bounds.y - stableBounds.y) < 1, '검색 중 창 위치 유지');
    };
    const rowVisible = category => page.locator(`#settingsBackdrop [data-settings-slider="${category}"]`).isVisible();
    await search.fill('폰트');
    await assertStable();
    assert(await rowVisible('lineupNameSize'));
    assert(await rowVisible('eventNameSize'));
    assert(await rowVisible('eventSpotlightScale'));
    assert.equal(await page.locator('#settingsBackdrop [data-settings-cat="boardFlashSound"]').locator('..').isVisible(), false);
    await search.fill('사이즈');
    await assertStable();
    assert(await rowVisible('lineupTokenScale'));
    assert(await rowVisible('eventSpotlightScale'));
    const slider = page.locator('#settingsBackdrop [data-settings-slider="eventSpotlightScale"]');
    await slider.fill('150');
    assert.equal(await page.evaluate(() => getSetting('eventSpotlightScale')), 150, '검색 결과에서도 기존 설정 경로로 저장');
    await search.fill('알림음');
    await assertStable();
    assert(await page.getByRole('combobox', { name: '알림음 세트' }).isVisible());
    assert(await page.locator('#settingsBackdrop [data-settings-cat="boardFlashSound"]').locator('..').isVisible());
    // OBS 상호작용 창은 한/영 전환이 안 되므로 한글 자판으로 친 영문도 두벌식 한글로 찾는다.
    assert.deepEqual(await page.evaluate(() => ['dkffladma', 'dhkswjs', 'ekfrdl', 'ekfrl', 'Qkfrks', 'obs', 'r1'].map(settingsQwertyToHangul)),
      ['알림음', '완전', '닭이', '달기', '빨간', 'ㅐㅠㄴ', 'ㄱ1']);
    await search.fill('dkffladma');
    assert(await page.getByRole('combobox', { name: '알림음 세트' }).isVisible(), '영문 자판 입력도 한글 설정 검색');
    await search.fill('VHSXM');
    assert(await rowVisible('lineupNameSize'), 'Caps Lock 입력과 동의어(폰트)도 적용');
    await search.fill('없는설정검색어');
    await assertStable();
    assert.equal(await page.locator('#settingsSearchStatus').textContent(), '검색 결과가 없습니다.');
    await search.press('Escape');
    await assertStable();
    assert.equal(await search.inputValue(), '');
    assert(await page.locator('[data-sp-tab-section="general"]').isVisible());
    assert.equal(await page.locator('[data-sp-tab-section="lineup"]').isVisible(), false);
    await search.fill('폰트');
    await page.locator('[data-sp-tab="lineup"]').click();
    assert.equal(await search.inputValue(), '');
    assert(await page.locator('[data-sp-tab-section="lineup"]').isVisible());
    await search.fill('사이즈');
    for (const viewport of [{ width: 1280, height: 1000 }, { width: 600, height: 860 }]) {
      await page.setViewportSize(viewport);
      for (const mode of ['dark', 'light']) {
        await page.evaluate(mode => setSetting('uiMode', mode), mode);
        await search.fill('');
        const original = await modal.boundingBox();
        for (const query of ['폰트', '알림음', '없는설정검색어', '']) {
          await search.fill(query);
          const current = await modal.boundingBox();
          assert(Math.abs(current.height - original.height) < 1, `${mode} ${viewport.width}: 검색 중 높이 유지`);
          assert(current.y >= 0 && current.y + current.height <= viewport.height + 1, '화면 안에 설정 창 유지');
        }
        await search.fill('알림음');
        const field = await search.boundingBox(), clear = await page.locator('#settingsSearchClear').boundingBox();
        assert(field.x + field.width <= clear.x, '좁은 화면에서도 검색창과 지우기 버튼이 겹치지 않음');
      }
    }
    // 사용 안내 검색: 다른 메뉴의 본문도 찾고, 고르면 그 메뉴를 열어 이동한다. 검색어 처리는 설정 검색과 같다.
    // 안내서 변환 라이브러리는 외부에서 받으므로 같은 구조의 본문을 직접 넣는다.
    await page.evaluate(() => {
      closeSettingsPopup(); activatePage('about');
      document.getElementById('about-rendered').innerHTML = `<section><h2>시작</h2><p>경기 ID를 입력합니다.</p></section>
        <section hidden><h2>점수판</h2><p>빈 점수판을 추가합니다.</p><ul><li>지운 <b>점수</b>판은 되돌리기로 복원</li></ul><h3>알림음</h3><p>소리를 켭니다.</p></section>`;
      const panels = [...document.querySelectorAll('#about-rendered section')].map((panel, i) => ({ panel, label: ['시작하기', '점수판'][i] }));
      window.aboutMoves = [];
      initAboutSearch(panels, (panel, element) => { panels.forEach(item => { item.panel.hidden = item.panel !== panel; }); aboutMoves.push(element.textContent); });
    });
    const about = page.getByRole('combobox', { name: '사용 안내 검색어' });
    const rows = () => page.locator('#aboutSearchList [role="option"]').evaluateAll(list => list.map(row => row.querySelector('.about-search-title').textContent));
    await about.fill('dkffladma');
    assert.deepEqual(await rows(), ['알림음'], '영문 자판 입력');
    await about.fill('되돌리기 점수판');
    assert.deepEqual(await rows(), ['점수판'], '태그로 나뉜 글자와 여러 단어');
    await about.press('Enter');
    assert.deepEqual(await page.evaluate(() => [aboutMoves.at(-1), document.querySelectorAll('#about-rendered section')[1].hidden, document.getElementById('aboutSearchResults').hidden]),
      ['지운 점수판은 되돌리기로 복원', false, true]);
    await about.fill('없는-안내');
    assert.equal(await page.locator('.about-search-status').textContent(), '검색 결과가 없습니다.');
    await about.press('Escape'); await about.press('Escape');
    assert.equal(await about.inputValue(), '');
    // 안내서 표시 블록: 접힌 설명과 다른 방법 탭의 내용으로 이동하면 펼치고, 조작 키가 타이머 단축키로 넘어가지 않는다.
    await page.evaluate(() => {
      const root = document.getElementById('about-rendered');
      root.innerHTML = `<section><details><summary>자세히</summary><p id="folded">접힌 내용</p></details>
        <div class="guide-tabs" data-label="방법"><section class="guide-tab" data-title="첫째"><p>하나</p></section>
        <section class="guide-tab" data-title="둘째"><p id="tabbed">둘</p></section></div>
        <img src="/guide/images/scorer-menu.png" alt="득점자 메뉴"></section>`;
      aboutBlocks.enhance(root);
    });
    assert.deepEqual(await page.locator('#folded, #tabbed').evaluateAll(list => list.map(el => { aboutBlocks.reveal(el); return el.checkVisibility(); })), [true, true]);
    assert.equal(await page.getByRole('tab', { name: '둘째' }).getAttribute('aria-selected'), 'true');
    await page.getByRole('tab', { name: '둘째' }).press('ArrowRight');
    assert.equal(await page.getByRole('tab', { name: '첫째' }).getAttribute('aria-selected'), 'true', '화살표 키로 탭 이동');
    const running = await page.evaluate(() => state.running);
    await page.locator('#about-rendered summary').press('Space');
    assert.equal(await page.locator('#about-rendered details').evaluate(el => el.open), false);
    await page.locator('#about-rendered img').press('Space');
    const viewer = page.getByRole('dialog', { name: '득점자 메뉴' });
    await viewer.waitFor();
    await page.keyboard.press('Space');
    await viewer.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => state.running), running);
    assert.deepEqual(errors, []);
    console.log('settings-search: passed');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
