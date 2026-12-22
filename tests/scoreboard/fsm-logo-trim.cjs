const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { openPage, settle } = require('../tactics/helpers');

(async () => {
  const browser = await chromium.launch();
  const screenshotDir = mkdtempSync(path.join(tmpdir(), "fsm-logo-trim-"));
  try {
    const page = await openPage(browser, { dpr: 1, platform: 'Win32', uaPlatform: 'Windows', viewport: { width: 1920, height: 1080 } });
    for (const existingManual of ['', 'custom-home']) {
      const transition = await page.evaluate(existingManual => {
        state.manualMode = false;
        state.homeLogo = 'current-home'; state.awayLogo = 'current-away';
        state.homeLogoManual = existingManual; state.awayLogoManual = '';
        const originalConfirm = window.confirm;
        window.confirm = () => true;
        try { el.manualModeToggle.checked = true; toggleManualMode(); }
        finally { window.confirm = originalConfirm; }
        const saved = JSON.parse(localStorage.getItem(SKEY));
        return { logos: [state.homeLogo, state.awayLogo], manual: [saved.homeLogoManual, saved.awayLogoManual] };
      }, existingManual);
      const expected = [existingManual || 'current-home', 'current-away'];
      assert.deepEqual(transition.logos, expected, 'manual transition preserves current logos and explicit manual choices');
      assert.deepEqual(transition.manual, [existingManual, ''], 'inherited logos remain separate from explicit manual choices');
      await page.reload(); await settle(page);
      assert.deepEqual(await page.evaluate(() => [state.homeLogo, state.awayLogo]), expected, 'manual display logos survive reload');
      const nextLogos = await page.evaluate(() => {
        const originalConfirm = window.confirm;
        window.confirm = () => true;
        try {
          el.manualModeToggle.checked = false; toggleManualMode();
          const next = { matchInfo: { fixtureId: 456, homeTeamLogo: 'next-home', awayTeamLogo: 'next-away' }, events: [] };
          applyFixtureToState(next, { resetRunning: false });
          el.manualModeToggle.checked = true; toggleManualMode();
          return [state.homeLogo, state.awayLogo];
        } finally { window.confirm = originalConfirm; }
      });
      assert.deepEqual(nextLogos, [existingManual || 'next-home', 'next-away'], 'next fixture inherits its own logos while preserving explicit choices');
    }
    // 빈 슬롯에서도 양쪽 로고를 교체하고, 자동 갱신과 경기 전환의 범위를 확인합니다.
    for (const manual of [true, false]) {
      await page.evaluate(manual => {
        state.manualMode = manual;
        state.homeLogo = state.awayLogo = '';
        state.homeLogoUpload = state.awayLogoUpload = '';
        _lastFixtureData = { matchInfo: { fixtureId: 123, homeTeamLogo: '', awayTeamLogo: '' }, events: [] };
        render();
      }, manual);
      for (const [side, slot] of [['home', 'left'], ['away', 'right']]) {
        let chooserCount = 0;
        const onChooser = () => chooserCount++;
        page.on('filechooser', onChooser);
        await page.locator(`#team-logo-${slot}`).click();
        assert.equal(await page.locator('#scoreboardLogoMenu').isVisible(), true);
        assert.equal(chooserCount, 0, 'logo click opens only the menu');
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#scoreboardLogoMenu').count(), 0);
        await page.locator(`#team-logo-${slot}`).focus();
        await page.keyboard.press('Enter');
        const chooser = page.waitForEvent('filechooser');
        await page.locator('[data-logo-action="upload"]').click();
        await (await chooser).setFiles({ name: `${side}.svg`, mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="35" fill="red"/></svg>') });
        page.off('filechooser', onChooser);
        await page.waitForFunction(side => state[side + 'Logo'].startsWith('data:image/'), side);
        assert.equal(await page.evaluate(side => document.getElementById(side + 'Logo').getAttribute('src') === state[side + 'Logo'], side), true);
        assert.equal(await page.evaluate(side => {
          const saved = JSON.parse(localStorage.getItem(SKEY));
          return state.manualMode ? saved[side + 'LogoManual'] === state[side + 'Logo'] : saved[side + 'LogoUpload'].url === state[side + 'Logo'];
        }, side), true);
      }
      // 링크 입력: 불러오지 못한 링크는 메뉴에 안내만 하고, 불러온 링크는 업로드와 같은 범위로 저장한다.
      await page.locator('#team-logo-left').click();
      await page.locator('[data-logo-action="link"]').click();
      const linkInput = page.getByRole('textbox', { name: '로고 이미지 링크' });
      assert.equal(await linkInput.evaluate(node => node === document.activeElement), true, 'link input receives focus');
      const beforeLink = await page.evaluate(() => state.homeLogo);
      await linkInput.fill('data:image/png;base64,AAAA');
      await linkInput.press('Enter');
      await page.waitForFunction(() => document.querySelector('#scoreboardLogoMenu .logo-url-status')?.textContent.includes('불러오지 못했습니다'));
      assert.equal(await page.evaluate(() => state.homeLogo), beforeLink, 'failed link keeps the current logo');
      const linkUrl = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="blue"/></svg>');
      await linkInput.fill(linkUrl);
      await page.locator('#scoreboardLogoMenu .logo-url-form button').click();
      await page.waitForFunction(url => state.homeLogo === url, linkUrl);
      assert.equal(await page.locator('#scoreboardLogoMenu').count(), 0, 'applied link closes the menu');
      assert.equal(await page.evaluate(url => {
        const saved = JSON.parse(localStorage.getItem(SKEY));
        return state.manualMode ? saved.homeLogoManual === url : saved.homeLogoUpload.url === url;
      }, linkUrl), true, 'link logo persists in the same scope as uploads');
      if (!manual) {
        assert.equal(await page.evaluate(() => {
          reapplyFixtureLogos();
          return ['home', 'away'].every(side => state[side + 'Logo'] === state[side + 'LogoUpload'].url);
        }), true, 'same-fixture refresh preserves uploads');
        await page.locator('#team-logo-left').click();
        await page.locator('[data-logo-action="restore"]').click();
        assert.equal(await page.evaluate(() => state.homeLogo), '', 'restore only the clicked side');
        assert(await page.evaluate(() => state.awayLogo.startsWith('data:image/')));
        assert.equal(await page.evaluate(() => {
          const next = { matchInfo: { fixtureId: 124, homeTeamLogo: 'next-home', awayTeamLogo: 'next-away' }, events: [] };
          applyFixtureToState(next, { resetRunning: false });
          return state.homeLogo === 'next-home' && state.awayLogo === 'next-away';
        }), true, 'another fixture uses its own logos');
      }
      console.log('PASS scoreboard logo upload, link, persistence and scope:', manual ? 'manual' : 'automatic');
    }
    const fixture = require('../fixtures/1637598-lineup.json');
    await page.evaluate(async data => {
      state.manualMode = false;
      Object.assign(data.matchInfo, { homeTeamLogo: 'flag.svg', homeTeamFaUrl: 'association.svg', awayTeamFaUrl: null });
      fetchFixture = async () => data;
      await fetchAndApplyFixtureData(data.matchInfo.fixtureId, { silent: true });
      clearPolling();
      setSetting('teamLogo', 'logo');
    }, fixture);
    await page.locator('#team-logo-right').click();
    assert.equal(await page.locator('.logo-format-row').isVisible(), false);
    await page.keyboard.press('Escape');
    await page.locator('#team-logo-left').click();
    const format = page.locator('.logo-format-row');
    assert.equal(await format.isVisible(), true);
    await format.locator('label').click();
    assert.deepEqual(await page.evaluate(() => [getSetting('teamLogo'), state.homeLogo, document.querySelector('[data-settings-cat="teamLogo"]').checked]), ['fa', 'association.svg', true]);
    await page.evaluate(() => setSetting('teamLogo', 'logo'));
    assert.equal(await format.locator('input').isChecked(), false);
    assert.equal(await page.evaluate(() => state.homeLogo), 'flag.svg');
    await page.keyboard.press('Escape');
    console.log('PASS fixture logo format availability and settings synchronization');
    if (process.argv.includes('--controls-only')) return;
    await page.evaluate(() => { state.manualMode = false; state.homeLogoUpload = state.awayLogoUpload = ''; });
    await page.evaluate(() => {
      // 공유 테마 변수명이나 calc() 표현식을 추측하지 않고 실제 CSS의 가로·세로 한계를 잰다.
      window.logoTrimTestFrame = img => {
        const original = img.getAttribute('style');
        try {
          img.style.setProperty('--logo-fit-width', '1');
          img.style.setProperty('--logo-fit-height', '1');
          // 반대 축의 제한을 풀어 각 축에 허용된 최대 크기를 구한다.
          img.style.setProperty('--logo-fit-aspect', '1000000');
          const width = parseFloat(getComputedStyle(img).width);
          img.style.setProperty('--logo-fit-aspect', '0.000001');
          const height = parseFloat(getComputedStyle(img).height);
          return [width, height];
        } finally {
          if (original === null) img.removeAttribute('style');
          else img.setAttribute('style', original);
        }
      };
      const logo = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect x="40" y="15" width="80" height="40" fill="blue"/></svg>');
      state.homeLogo = logo; state.awayLogo = logo;
      state.homeLogoScale = 1; state.awayLogoScale = 1;
      state.homeLogoX = state.homeLogoY = state.awayLogoX = state.awayLogoY = 0;
      render();
    });
    await page.waitForFunction(() => document.getElementById('homeLogo').classList.contains('logo-trimmed'));
    // 비동기 테마 전환 완료만으로 보정이 복구돼야 한다. render()를 추가 호출하면
    // UNL 장식에서 팀 로고로 돌아올 때 빠진 보정을 테스트가 대신 적용하게 된다.
    // 먼저 정상 CNL 상태의 양쪽 크기를 얻고, UNL에서 바로 나오거나 기본 테마를
    // 거쳐 나온 결과를 같은 기준과 비교한다. 기준값을 CSS의 고정 크기로 적지 않아
    // 디자인이 바뀌어도 전환 전후에 동일하게 복원돼야 한다는 관계를 검증한다.
    await page.evaluate(() => applyTheme('cnl', null));
    await page.waitForFunction(() => !pendingThemeLink);
    await settle(page);
    const cnlLogoSizes = await page.locator('.fsm-board .team-logo img').evaluateAll(images => images.map(img => ({
      width: parseFloat(getComputedStyle(img).width), height: parseFloat(getComputedStyle(img).height)
    })));
    for (const sequence of [['unl', 'cnl'], ['unl', 'default', 'cnl'], ['default', 'cnl'], ['cnl', 'unl', 'cnl']]) {
      for (const theme of sequence) {
        await page.evaluate(theme => applyTheme(theme, null), theme);
        await page.waitForFunction(() => !pendingThemeLink);
        await settle(page);
      }
      const restored = await page.locator('.fsm-board .team-logo img').evaluateAll(images => images.map(img => ({
        trimmed: img.classList.contains('logo-trimmed'),
        width: parseFloat(getComputedStyle(img).width), height: parseFloat(getComputedStyle(img).height)
      })));
      restored.forEach((logo, i) => {
        assert(logo.trimmed, `${sequence.join(' -> ')}: logo ${i} trim is restored without a data refresh`);
        for (const axis of ['width', 'height']) assert(Math.abs(logo[axis] - cnlLogoSizes[i][axis]) < .1,
          `${sequence.join(' -> ')}: logo ${i} ${axis} matches a clean CNL render`);
      });
    }
    console.log('PASS default/UNL/CNL transition sequences restore both logos without an extra render');
    for (const theme of await page.evaluate(() => Object.keys(FSM_THEMES).filter(t => t !== 'unl'))) { // 네이션스리그는 로고 이미지를 숨기는 디자인
      await page.evaluate(() => applyTheme('unl', null));
      await page.waitForFunction(() => !pendingThemeLink);
      await settle(page);
      await page.evaluate(theme => applyTheme(theme, null), theme);
      await page.waitForFunction(() => !pendingThemeLink);
      await settle(page);
      const metrics = await page.evaluate(() => ['homeLogo', 'awayLogo'].map(id => {
        const img = document.getElementById(id), image = img.getBoundingClientRect(), box = img.parentElement;
        const rect = box.getBoundingClientRect(), style = getComputedStyle(box);
        const scale = document.querySelector('.scoreboard-main').getBoundingClientRect().width / document.querySelector('.scoreboard-main').offsetWidth;
        const offsetX = _currentTheme === 'unl' ? 0 : (parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth)) * scale / 2;
        const offsetY = _currentTheme === 'unl' ? 0 : (parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth)) * scale / 2;
        const [frameWidth, frameHeight] = window.logoTrimTestFrame(img);
        return {
          x: image.x + image.width * .4 - (rect.x + rect.width / 2 + offsetX),
          y: image.y + image.height * .35 - (rect.y + rect.height / 2 + offsetY),
          width: image.width * .4, expected: Math.min(frameWidth / 82, frameHeight / 42) * scale * 80,
          boxTransform: style.transform, imageTransform: getComputedStyle(img).transform,
        };
      }));
      for (const value of metrics) {
        assert(Math.abs(value.x) < 1 && Math.abs(value.y) < 1, JSON.stringify({ theme, value }));
        assert(Math.abs(value.width - value.expected) < 1, JSON.stringify({ theme, value }));
        if (theme === 'unl') {
          assert(value.boxTransform.startsWith('matrix(0.707'), value.boxTransform);
          assert(value.imageTransform.startsWith('matrix(0.707107, -0.707107'), value.imageTransform);
        }
      }
      console.log('PASS trim fit and center', theme);
    }
    // UNL에서 새 경기를 불러온 경우에도 CNL로 나오면 미분석 로고의 보정을 시작한다.
    // 앞선 전환은 이미 분석된 URL의 복원을 검사했다. 이 경우는 다른 두 URL을 UNL에
    // 머무는 동안 설정해, 목적 테마가 처음 분석을 시작해야 하는 경로까지 구분해 검사한다.
    await page.evaluate(() => applyTheme('unl', null));
    await page.waitForFunction(() => !pendingThemeLink);
    await settle(page);
    await page.evaluate(() => {
      state.homeLogo = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><circle cx="80" cy="60" r="30" fill="purple"/></svg>');
      state.awayLogo = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="160"><circle cx="60" cy="80" r="35" fill="orange"/></svg>');
      render();
    });
    await page.evaluate(() => applyTheme('cnl', null));
    await page.waitForFunction(() => !pendingThemeLink);
    await page.waitForFunction(() => ['home', 'away'].every(side => {
      const img = document.getElementById(`${side}Logo`);
      return img.getAttribute('src') === state[`${side}Logo`] && img.classList.contains('logo-trimmed');
    }));
    console.log('PASS UNL -> CNL starts cold logo analysis without an extra render');
    // 장식으로 바뀌는 테마에는 이전 엠블럼의 내부 채움과 여백 보정이 남지 않아야 한다.
    await page.evaluate(() => {
      const ring = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><path fill="black" fill-rule="evenodd" d="M10 10h60v60H10zM20 20v40h40V20z"/></svg>');
      state.homeLogo = state.awayLogo = ring;
      render();
    });
    await page.waitForFunction(() => ['homeLogo', 'awayLogo'].every(id => document.getElementById(id).classList.contains('logo-filled')));
    await page.evaluate(() => { applyTheme('unl', null); });
    await page.waitForFunction(() => !pendingThemeLink);
    await page.evaluate(() => { render(); fsmBoardRender(); });
    await settle(page);
    for (const id of ['homeLogo', 'awayLogo']) {
      const decoration = await page.locator('#' + id).evaluate(img => ({
        filled: img.classList.contains('logo-filled'), trimmed: img.classList.contains('logo-trimmed'),
        background: img.style.backgroundImage,
      }));
      assert.deepEqual(decoration, { filled: false, trimmed: false, background: '' });
    }
    await page.locator('.scoreboard-main').screenshot({ path: path.join(screenshotDir, 'fsm-unl-logo-trim.png') });
    // 내부 흰색 채우기는 로고 칸 뒤 배경이 밝은 무채색인 테마에서는 깔지 않고(흰 마스크가 화면을 바꾸지 않음),
    // 유색·어두운·투명 배경 테마에서만 깐다. 같은 로고라도 패널 등 옵션 없이 그린 요소는 계속 채운다.
    const fillCounts = { filled: 0, plain: 0 };
    let lightTheme = null;
    for (const theme of await page.evaluate(() => Object.keys(FSM_THEMES).filter(t => t !== 'unl'))) {
      await page.evaluate(theme => applyTheme(theme, null), theme);
      await page.waitForFunction(() => !pendingThemeLink);
      await settle(page);
      await page.evaluate(() => { render(); fsmBoardRender(); });
      // 배경색 전환이 끝난 뒤의 실제 색으로 기대값을 정한다(판정 자체는 전환 도착값을 미리 읽는다).
      await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))));
      await settle(page);
      const results = await page.evaluate(() => ['homeLogo', 'awayLogo'].map(id => {
        const img = document.getElementById(id);
        let light = false;
        for (let node = img.parentElement; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          if (style.backgroundImage !== 'none') break;
          const [r, g, b, a = 1] = (style.backgroundColor.match(/[\d.]+/g) || []).map(Number);
          if (style.backgroundColor !== 'transparent' && a > 0) {
            light = a >= .95 && Math.min(r, g, b) >= 225 && Math.max(r, g, b) - Math.min(r, g, b) <= 24;
            break;
          }
          if (node.classList.contains('board')) break;
        }
        return { light, filled: img.classList.contains('logo-filled'), trimmed: img.classList.contains('logo-trimmed') };
      }));
      for (const result of results) {
        assert(result.trimmed, `${theme}: trim stays applied regardless of fill`);
        assert.equal(result.filled, !result.light, `${theme}: fill only on non-light logo backgrounds ${JSON.stringify(result)}`);
        fillCounts[result.filled ? 'filled' : 'plain'] += 1;
      }
      if (!lightTheme && results.every(result => result.light)) lightTheme = theme;
    }
    assert(fillCounts.plain > 0 && fillCounts.filled > 0, `both light and non-light logo backgrounds exist ${JSON.stringify(fillCounts)}`);
    await page.evaluate(theme => applyTheme(theme, null), lightTheme);
    await page.waitForFunction(() => !pendingThemeLink);
    await settle(page);
    // 같은 로고를 점수판과 일반 패널에서 동시에 사용한다. 채우기 여부를 URL로만 저장하면
    // 한쪽의 설정이 다른 쪽으로 전파되므로 두 요소의 클래스를 한 번에 확인한다.
    const panelFilled = await page.evaluate(async () => {
      const img = document.createElement('img');
      LogoTrim.render(img, state.homeLogo);
      for (let i = 0; i < 100 && !img.classList.contains('logo-filled'); i++) await new Promise(resolve => setTimeout(resolve, 50));
      return { panel: img.classList.contains('logo-filled'), board: document.getElementById('homeLogo').classList.contains('logo-filled') };
    });
    assert.deepEqual(panelFilled, { panel: true, board: false }, 'panel logos keep the fill while the light scoreboard skips it');
    console.log('PASS logo fill follows the logo background', JSON.stringify(fillCounts));
    await page.evaluate(() => applyTheme('default', null));
    await page.waitForFunction(() => !pendingThemeLink);
    await page.evaluate(() => {
      state.homeLogo = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="blue"/></svg>');
      render();
    });
    await page.waitForFunction(() => !document.getElementById('homeLogo').classList.contains('logo-trimmed'));
    assert.equal(await page.locator('#homeLogo').evaluate(img => img.style.getPropertyValue('--logo-trim-width-factor')), '');
    console.log('PASS stale trim cleared on logo replacement');
    for (const [width, height] of [[200, 100], [150, 100], [100, 100], [100, 200]]) {
      await page.evaluate(([width, height]) => {
        const logo = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="blue"/></svg>`);
        state.homeLogo = logo; state.awayLogo = logo; render();
      }, [width, height]);
      await page.waitForFunction(ratio => Math.abs(parseFloat(document.getElementById('homeLogo').style.getPropertyValue('--logo-fit-aspect')) - ratio) < .001, width / height);
      for (const theme of await page.evaluate(() => Object.keys(FSM_THEMES).filter(t => t !== 'unl'))) { // 네이션스리그는 로고 이미지를 숨기는 디자인
        await page.evaluate(theme => applyTheme(theme, null), theme);
        await page.waitForFunction(() => !pendingThemeLink);
        await page.evaluate(() => { render(); fsmBoardRender(); });
        await settle(page);
        const sizes = await page.evaluate(() => ['homeLogo', 'awayLogo'].map(id => {
          const img = document.getElementById(id), s = getComputedStyle(img);
          const [boxWidth, boxHeight] = window.logoTrimTestFrame(img);
          return { width: parseFloat(s.width), height: parseFloat(s.height), boxWidth, boxHeight };
        }));
        for (const size of sizes) {
          const factor = Math.min(size.boxWidth / width, size.boxHeight / height);
          assert(Math.abs(size.width - width * factor) < .1 && Math.abs(size.height - height * factor) < .1, JSON.stringify({ theme, width, height, size }));
        }
      }
      console.log('PASS full-bleed logo fit across all themes', width, height);
    }
    // 로고 픽셀 분석은 Web Worker(logo-trim-worker.js)에서 한다(2026-10-17, 처음 보는 로고마다 메인 스레드가
    // 약 100ms 멈춰 테마 전환이 끊기던 문제). PNG는 Worker가 직접 받아 디코딩하고, SVG는 메인 스레드가 그린
    // 비트맵을 넘긴다. 두 경우 모두 메인 스레드 경로와 같은 경계·채우기 마스크가 나와야 하고 실패 경고가 없어야 한다.
    const workerWarnings = [];
    page.on('console', message => { if (message.text().includes('Worker 분석 실패')) workerWarnings.push(message.text()); });
    const ring = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 120; c.height = 80;
      const g = c.getContext('2d'); g.fillStyle = '#c00'; g.fillRect(20, 10, 80, 60); g.clearRect(35, 22, 50, 36);
      return c.toDataURL('image/png');
    });
    const svgRing = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><path fill-rule="evenodd" fill="#c00" d="M20 10h80v60H20zM35 22v36h50V22z"/></svg>');
    for (const logo of [ring, svgRing]) {
      const result = await page.evaluate(async logo => {
        LogoTrim.clearCache();
        const img = document.createElement('img');
        await new Promise(resolve => { LogoTrim.render(img, logo, ready => { if (ready) resolve(); }); setTimeout(resolve, 8000); });
        await new Promise(resolve => setTimeout(resolve, 50));
        const pixels = async src => {
          const bitmap = await createImageBitmap(await (await fetch(src)).blob());
          const c = new OffscreenCanvas(bitmap.width, bitmap.height), g = c.getContext('2d');
          g.drawImage(bitmap, 0, 0);
          return Array.from(g.getImageData(0, 0, bitmap.width, bitmap.height).data);
        };
        const fill = img.style.backgroundImage.match(/url\("(.*)"\)/)?.[1];
        // 메인 스레드 경로와 같은 순서(그리기 -> 경계 -> 채우기 마스크)로 기대값을 만든다.
        const source = new Image(); source.src = logo; await source.decode();
        const svg = logo.startsWith('data:image/svg');
        const scale = svg ? Math.max(1, 1024 / Math.max(source.naturalWidth, source.naturalHeight)) : 1;
        const width = Math.ceil(source.naturalWidth * scale), height = Math.ceil(source.naturalHeight * scale);
        const draw = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(source, 0, 0, w, h); return g.getImageData(0, 0, w, h); };
        const bounds = LogoTrimAnalysis.findBounds(draw(width, height));
        const geometry = LogoTrimAnalysis.fillGeometry(bounds);
        const mask = LogoTrimAnalysis.buildFillMask(draw(geometry.width, geometry.height), geometry.minArea);
        return { bounds: LogoTrim.getCachedBounds(logo), expectedBounds: bounds,
          fillPixels: fill ? await pixels(fill) : null, expectedFill: mask ? Array.from(mask.data) : null };
      }, logo);
      assert.deepEqual(result.bounds, result.expectedBounds, 'worker bounds match main-thread analysis');
      assert(result.expectedFill, 'ring logo has an enclosed fill area');
      assert.deepEqual(result.fillPixels, result.expectedFill, 'worker fill mask matches main-thread analysis');
    }
    assert(page.workers().some(worker => worker.url().endsWith('/js/core/logo-trim-worker.js')), 'logo analysis runs in a Web Worker');
    assert.deepEqual(workerWarnings, [], 'worker analysis did not fall back to the main thread');
    console.log('PASS worker logo analysis matches main-thread result (png, svg)');

    // 저장된 경계는 있지만 이번 세션에 채우기 마스크가 없는 로고의 분석이 실패하면,
    // 경계는 유지하고 1분 동안 다시 분석하지 않아야 한다(실패할 때마다 곧바로 재분석 반복 금지).
    const missingLogo = 'http://localhost/missing-fill-logo.png';
    let missingRequests = 0;
    page.on('request', request => { if (request.url() === missingLogo) missingRequests += 1; });
    const retryState = await page.evaluate(async url => {
      LogoTrim.clearCache();
      const bounds = { left: 10, top: 10, right: 90, bottom: 90, width: 100, height: 100 };
      localStorage.setItem('football-obs:logo-trim:v5:' + url, JSON.stringify({ bounds, hasFill: true, expiresAt: Date.now() + 86400000 }));
      const img = document.createElement('img');
      document.body.append(img);
      LogoTrim.render(img, url, null, { fill: true });
      await new Promise(resolve => setTimeout(resolve, 1500));
      const result = { trimmed: img.classList.contains('logo-trimmed'), bounds: LogoTrim.getCachedBounds(url) };
      LogoTrim.reset?.(img);
      img.remove();
      return result;
    }, missingLogo);
    // 분석 한 번에 표시용 img·Worker fetch·대체 경로 요청이 몇 개 생긴다. 재시도 대기가 없으면 1.5초에 수백 번 요청한다.
    assert(missingRequests >= 1 && missingRequests <= 8, `failed mask analysis waits before retrying (requests: ${missingRequests})`);
    assert(retryState.trimmed && retryState.bounds, 'saved bounds stay applied while the mask retry waits');
    console.log('PASS failed mask analysis keeps saved bounds and waits before retrying');

    // 모든 출발/도착 조합을 실제 비동기 CSS 교체 경로로 순회한다. 가상 시계는
    // 프레임 대기만 단축하며, 테마 전환 후 render()를 대신 호출하지 않는다.
    // 가로형과 세로형 로고를 나누고 양쪽 확대 배율과 이동 좌표도 다르게 지정한다.
    // 기본 배율의 정사각형 하나만 쓰면 종횡비 처리나 사용자 보정의 누락을 놓칠 수 있다.
    await page.evaluate(() => applyTheme('default', null));
    await page.waitForFunction(() => !pendingThemeLink);
    await settle(page);
    await page.evaluate(() => {
      state.homeLogo = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect x="40" y="15" width="80" height="40" fill="blue"/></svg>');
      state.awayLogo = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="200"><rect x="15" y="40" width="40" height="80" fill="red"/></svg>');
      state.homeLogoScale = 1.25; state.awayLogoScale = 1.6;
      state.homeLogoX = 3; state.awayLogoX = -4;
      state.homeLogoY = -2; state.awayLogoY = 5;
      render();
    });
    await page.waitForFunction(() => ['homeLogo', 'awayLogo'].every(id => document.getElementById(id).classList.contains('logo-trimmed')));
    await page.clock.install();
    /**
     * CSS 로딩, 교체 대기, 교체 직후 rAF까지 실제 제품 코드가 실행되도록 기다린다.
     * 가상 시간만 한 번에 크게 넘기면 CSS 응답보다 먼저 프레임이 끝날 수 있으므로
     * 100ms씩 진행하며 pendingThemeLink가 해제됐는지 검사한다. 마지막 50ms는 링크
     * 교체 후 예약된 로고 복원과 배치 측정에 사용하며 render()로 대신 처리하지 않는다.
     * @param {string} theme 적용할 등록 테마 키.
     * @returns {Promise<void>}
     */
    const switchTheme = async theme => {
      await page.evaluate(theme => applyTheme(theme, null), theme);
      for (let retry = 0; retry < 10; retry++) {
        await page.clock.runFor(100);
        if (!await page.evaluate(() => !!pendingThemeLink)) break;
      }
      assert.equal(await page.evaluate(() => !!pendingThemeLink), false, `${theme}: stylesheet swap completed`);
      await page.clock.runFor(50);
    };
    // 점수판 전체의 이동에 따라 화면 절대 좌표는 달라질 수 있다. 로고 표시 칸 중심에
    // 대한 상대 중심을 비교해야 그 이동을 로고 정렬 오류로 오인하지 않는다.
    const logoGeometry = () => page.locator('.fsm-board .team-logo img').evaluateAll(images => images.map(img => {
      const rect = img.getBoundingClientRect(), box = img.closest('.team-logo').getBoundingClientRect();
      return { src: img.getAttribute('src'), trimmed: img.classList.contains('logo-trimmed'),
        width: rect.width, height: rect.height,
        centerX: rect.x + rect.width / 2 - box.x - box.width / 2,
        centerY: rect.y + rect.height / 2 - box.y - box.height / 2 };
    }));
    const allThemes = await page.evaluate(() => Object.keys(FSM_THEMES));
    // 테마별 정상 상태를 먼저 안정화해 저장한다. 전환 행렬에서는 도착 테마의 기준과
    // 비교하므로 서로 다른 점수판이 의도적으로 쓰는 크기나 회전은 오류로 취급하지 않는다.
    const references = new Map();
    for (const theme of allThemes) {
      await switchTheme(theme);
      await page.evaluate(() => document.fonts.ready);
      await page.clock.runFor(50);
      references.set(theme, await logoGeometry());
    }
    // 테마를 정점, 출발 테마에서 도착 테마로 바꾸는 조합을 방향 간선으로 본다.
    // 각 정점의 미사용 도착 목록에서 간선을 하나씩 소비하고, 더 갈 곳이 없을 때 경로를
    // 확정한 뒤 뒤집으면 모든 순서쌍을 한 번씩 지나는 오일러 순회가 된다. 매 검사마다
    // 출발점으로 별도 복귀하는 전환을 줄이면서 A→B와 B→A를 빠짐없이 검사할 수 있다.
    // 같은 테마로 다시 선택하는 조합도 포함하므로 전체 검사 수는 등록 테마 수의 제곱이다.
    const remaining = allThemes.map(() => allThemes.map((_, index) => index));
    const stack = [0], circuit = [];
    while (stack.length) {
      const from = stack[stack.length - 1];
      if (remaining[from].length) stack.push(remaining[from].pop());
      else circuit.push(stack.pop());
    }
    circuit.reverse();
    await switchTheme(allThemes[circuit[0]]);
    for (let index = 1; index < circuit.length; index++) {
      const source = allThemes[circuit[index - 1]], target = allThemes[circuit[index]];
      await switchTheme(target);
      const actual = await logoGeometry(), expected = references.get(target);
      actual.forEach((logo, side) => {
        assert.equal(logo.src, expected[side].src, `${source} -> ${target}: logo ${side} source`);
        assert.equal(logo.trimmed, expected[side].trimmed, `${source} -> ${target}: logo ${side} trim`);
        for (const metric of ['width', 'height', 'centerX', 'centerY']) {
          assert(Math.abs(logo[metric] - expected[side][metric]) < 1,
            `${source} -> ${target}: logo ${side} ${metric}: ${logo[metric]} vs ${expected[side][metric]}`);
        }
      });
      if (index % allThemes.length === 0) console.log(`PASS logo transition pairs ${index}/${allThemes.length ** 2}`);
    }
    assert.equal(circuit.length - 1, allThemes.length ** 2);
    console.log(`PASS all ${allThemes.length ** 2} logo transition pairs (${allThemes.length} themes), both teams, manual scale and position`);
  } finally { await browser.close(); rmSync(screenshotDir, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
