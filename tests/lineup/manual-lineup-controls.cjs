const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../..');

(async () => {
  const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 950 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname !== 'localhost') return route.abort();
      const file = path.join(root, decodeURIComponent(url.pathname === '/' ? '/overlay_dashboard.html' : url.pathname));
      if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ body: fs.readFileSync(file), contentType: ({ '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' })[path.extname(file)] || 'application/octet-stream' });
    });
    await page.goto('http://localhost/');
    await page.evaluate(() => {
      const fixture = { matchInfo: { fixtureId: 'manual-controls-test', homeTeamId: 1, awayTeamId: 2, homeTeamName: '홈', awayTeamName: '대한민국' }, homeLineup: { startXi: [], substitutes: [] }, awayLineup: { startXi: [], substitutes: [] }, events: [], playerStats: [], homeInjuries: [], awayInjuries: [] };
      const names = ['김민정', '김혜리', '고유진', '노진영', '장슬기', '최유리', '정민영', '윤수정', '지소연', '현슬기', '김민지'];
      updateManualEntry('manual-controls-test', 'away', side => {
        side.lineup = { formation: '4-2-3-1', startXi: names.map((name, i) => ({ name, number: i + 1, _manual: true, grid: buildManualGridValues('4-2-3-1')[i] })) };
        return side;
      });
      applyLineupPanels(fixture);
      openManualPanel('lineup', 'away');
    });
    const field = (name, index) => page.locator(`[name="lineup-${name}-${index}"]`);
    const assertCardAlignment = async () => {
      const cards = await page.locator('.dp-manual-card-swatch > .football-icon').evaluateAll(icons => icons.map(icon => {
        const row = icon.closest('.dp-manual-row');
        const image = icon.getBoundingClientRect();
        const input = row.querySelector('.dp-input-mini').getBoundingClientRect();
        return Math.abs(image.y + image.height / 2 - input.y - input.height / 2);
      }));
      assert.equal(cards.length, 22);
      cards.forEach(delta => assert(delta < .5, `Manual card vertical offset: ${delta}px`));
    };
    await assertCardAlignment();
    for (const [name, label] of [['yellow', '경고(옐로카드)'], ['red', '퇴장(레드카드)']]) {
      assert.equal(await field(name, 1).getAttribute('aria-label'), label);
      assert.equal(await field(name, 1).locator('..').locator('.dp-manual-card-swatch').getAttribute('aria-hidden'), 'true');
    }
    const toggle = page.locator('#manualPanelGridToggle');
    assert(await toggle.isVisible());
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    await field('name', 1).fill('같은 이름');
    await field('name', 2).fill('같은 이름');
    await field('number', 1).fill('21');
    await field('goals', 1).fill('2');
    await field('owngoals', 1).fill('1');
    await field('assists', 1).fill('3');
    await field('yellow', 1).check();
    await field('red', 1).check();
    await assertCardAlignment();
    fs.mkdirSync(path.join(root, 'screenshots/event-icons/review'), { recursive: true });
    await page.locator('#manualPanelBackdrop .dp-manual-modal').screenshot({ path: path.join(root, 'screenshots/event-icons/review/manual-card-alignment.png') });
    await field('captain', 2).check();
    await field('captain', 1).check();
    assert.equal(await page.locator('[name^="lineup-captain-"]:checked').count(), 1);
    assert.equal(await field('captain', 2).isChecked(), false);
    // 스탯만 있고 이름이 없는 선수를 포함해 미완성 행도 표시 전환 후 유지되어야 합니다.
    await field('name', 10).fill('');
    await field('number', 10).fill('99');
    await field('goals', 10).fill('4');
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#manualLineupFullForm').isVisible(), false);
    assert.equal(await page.locator('#manualGridList .dp-roster-captain').count(), 1);
    await page.locator('.dp-grid-row[data-slot-index="1"]').dragTo(page.locator('.dp-grid-row[data-slot-index="8"]'));
    // 미니 피치: 목록과 같은 높이, 바둑알 끌기·누르기·행에서 바둑알로 끌기·터치 핸들 끌기가 같은 자리 교환을 쓴다.
    const slotIds = () => page.evaluate(() => [...lineupPanelState.gridState.slotPlayerIds]);
    const swapped = (before, a, b) => { const next = [...before]; [next[a], next[b]] = [next[b], next[a]]; return next; };
    const pitchWrap = page.locator('#manualGridPitchWrap');
    assert(await pitchWrap.isVisible(), 'mini pitch is shown next to the slot list');
    assert(await page.locator('#manualPanelPitchToggleRow').isVisible());
    const pitchFit = await page.evaluate(() => ({ pitch: document.querySelector('.dp-grid-pitch').getBoundingClientRect().height, list: document.getElementById('manualGridList').getBoundingClientRect().height }));
    assert(Math.abs(pitchFit.pitch - pitchFit.list) < 1, `pitch height matches list: ${pitchFit.pitch} vs ${pitchFit.list}`);
    assert.equal(await page.locator('.dp-grid-token').count(), 11);
    let before = await slotIds();
    await page.locator('.dp-grid-token[data-slot-index="2"]').dragTo(page.locator('.dp-grid-token[data-slot-index="3"]'));
    assert.deepEqual(await slotIds(), swapped(before, 2, 3), 'token drag swaps slots');
    before = await slotIds();
    await page.locator('.dp-grid-row[data-slot-index="4"] .dp-grid-handle').dragTo(page.locator('.dp-grid-token[data-slot-index="5"]'));
    assert.deepEqual(await slotIds(), swapped(before, 4, 5), 'row dropped on a token swaps slots');
    before = await slotIds();
    await page.locator('.dp-grid-token[data-slot-index="6"]').click();
    await page.locator('.dp-grid-token[data-slot-index="7"]').click();
    assert.deepEqual(await slotIds(), swapped(before, 6, 7), 'tap-select swaps slots');
    const touchDrag = (from, to) => page.evaluate(({ from, to }) => {
      const center = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
      const source = document.querySelector(from);
      const [x0, y0] = center(source);
      const [x1, y1] = center(document.querySelector(to));
      const fire = (type, x, y) => source.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y }));
      fire('pointerdown', x0, y0); fire('pointermove', x1, y1); fire('pointerup', x1, y1);
    }, { from, to });
    before = await slotIds();
    await touchDrag('.dp-grid-row[data-slot-index="0"] .dp-grid-name', '.dp-grid-row[data-slot-index="9"]');
    assert.deepEqual(await slotIds(), before, 'touch outside the handle keeps list scrolling instead of dragging');
    await touchDrag('.dp-grid-row[data-slot-index="0"] .dp-grid-handle', '.dp-grid-row[data-slot-index="9"]');
    assert.deepEqual(await slotIds(), swapped(before, 0, 9), 'touch drag from the handle swaps slots');
    await page.locator('#manualPanelPitchToggleRow .sp-switch').click();
    assert.equal(await pitchWrap.isVisible(), false, 'toggle hides the mini pitch');
    assert.equal(await page.evaluate(() => localStorage.getItem('obs.lineup.manualMiniPitch.v1')), 'off');
    await page.locator('#manualPanelPitchToggleRow .sp-switch').click();
    assert(await pitchWrap.isVisible());
    await page.locator('#manualGridFormation').selectOption('4-4-2');
    const movedIndex = await page.evaluate(() => lineupPanelState.gridState.slotPlayerIds.indexOf('manual-row-1'));
    const partialIndex = await page.evaluate(() => lineupPanelState.gridState.slotPlayerIds.indexOf('manual-row-10'));
    await toggle.click();
    assert.equal(await field('name', movedIndex).inputValue(), '같은 이름');
    assert.equal(await field('number', movedIndex).inputValue(), '21');
    assert.equal(await field('goals', movedIndex).inputValue(), '2');
    assert.equal(await field('owngoals', movedIndex).inputValue(), '1');
    assert.equal(await field('assists', movedIndex).inputValue(), '3');
    for (const flag of ['yellow', 'red', 'captain']) assert(await field(flag, movedIndex).isChecked());
    assert.equal(await field('number', partialIndex).inputValue(), '99');
    assert.equal(await field('goals', partialIndex).inputValue(), '4');
    assert.equal(await page.locator('#manualLineupFormation').inputValue(), '4-4-2');
    // 이동 화면이 활성화된 상태에서 저장하면 API 그리드 덮어쓰기 대신 전체 라인업을 저장해야 합니다.
    await toggle.click();
    await page.locator(`.dp-grid-row[data-slot-index="${movedIndex}"]`).dragTo(page.locator('.dp-grid-row[data-slot-index="5"]'));
    await page.locator('#manualPanelSave').click();
    const saved = await page.evaluate(() => getManualEntry('manual-controls-test').away.lineup);
    assert.equal(saved.formation, '4-4-2');
    assert(!saved.gridByPlayerId);
    const captain = saved.startXi.find(p => p.manualCaptain);
    assert(captain && captain.name === '같은 이름' && captain.number === '21');
    assert.equal(captain.manualGoals, 2);
    assert.equal(captain.manualOwnGoals, 1);
    assert.equal(captain.manualAssists, 3);
    assert(captain.manualYellow && captain.manualRed);
    const badge = await page.evaluate(() => {
      const players = buildEffectiveFixtureData(lineupPanelState.lastFixture).awayLineup.startXi;
      return players.map(p => buildLineupNameLabelHtml(p, p.name, 'dp-lineup-name')).join('');
    });
    assert.equal((badge.match(/dp-lineup-captain-badge/g) || []).length, 1);
    await page.evaluate(() => openManualPanel('lineup', 'away'));
    assert(await field('captain', 5).isChecked(), JSON.stringify(await page.evaluate(() => ({ saved: getManualEntry('manual-controls-test').away.lineup, rows: [...document.querySelectorAll('[name^="lineup-captain-"]')].map(el => ({ name: el.name, checked: el.checked })), grids: buildManualGridValues('4-4-2') }))));
    assert.equal(await field('number', 5).inputValue(), '21');
    fs.mkdirSync(path.join(root, 'screenshots'), { recursive: true });
    await page.locator('.dp-manual-modal').first().screenshot({ path: path.join(root, 'screenshots/manual-lineup-captain.png') });
    await toggle.click();
    await page.locator('.dp-manual-modal').first().screenshot({ path: path.join(root, 'screenshots/manual-lineup-move.png') });
    await page.locator('.dp-grid-row[data-slot-index="5"]').dragTo(page.locator('.dp-grid-row[data-slot-index="1"]'));
    await page.locator('#manualPanelCancel').click();
    assert.deepEqual(await page.evaluate(() => getManualEntry('manual-controls-test').away.lineup), saved);
    // 주장 선택을 해제할 수 있어야 하며 다시 열어도 해제 상태가 유지되어야 합니다.
    await page.evaluate(() => openManualPanel('lineup', 'away'));
    await field('captain', 5).uncheck();
    await page.locator('#manualPanelSave').click();
    assert.equal(await page.evaluate(() => getManualEntry('manual-controls-test').away.lineup.startXi.some(p => p.manualCaptain)), false);
    // 다른 폼과 기존 API 그리드 편집기에는 전체 라인업 전환 버튼을 표시하지 않습니다.
    await page.evaluate(() => openManualPanel('bench', 'away'));
    assert.equal(await toggle.isVisible(), false);
    await page.locator('#manualPanelCancel').click();
    await page.evaluate(() => {
      const fixture = structuredClone(lineupPanelState.lastFixture);
      fixture.awayLineup = { formation: '4-4-2', startXi: Array.from({ length: 11 }, (_, i) => ({ playerId: 100 + i, name: `API ${i}`, number: i + 1, grid: buildManualGridValues('4-4-2')[i] })), substitutes: [] };
      applyLineupPanels(fixture);
      openManualPanel('lineup', 'away');
    });
    assert.equal(await toggle.isVisible(), false);
    assert(await page.locator('#manualGridList').isVisible());
    await page.locator('.dp-grid-row[data-slot-index="1"]').dragTo(page.locator('.dp-grid-row[data-slot-index="2"]'));
    await page.locator('#manualPanelSave').click();
    assert(await page.evaluate(() => !!getManualEntry('manual-controls-test').away.lineup.gridByPlayerId));
    // API 선발이 부족하면 빈 슬롯을 보충하고 이후 실제 명단으로 교체한다.
    await page.evaluate(() => {
      const fixture = structuredClone(lineupPanelState.lastFixture);
      fixture.matchInfo.fixtureId = 'missing-starter-test';
      fixture.awayLineup.startXi.pop();
      fixture.events = [];
      applyLineupPanels(fixture);
      openManualPanel('lineup', 'away');
    });
    await page.locator('.dp-grid-slot-edit').click();
    const slotInput = name => page.locator(`.dp-grid-slot-input[data-field="${name}"]`);
    await slotInput('name').fill('Missing Player');
    await slotInput('number').fill('99');
    await slotInput('playerId').fill('9999');
    await page.evaluate(() => {
      window.fetchPlayerSearch = async () => ({ players: [{ id: 9999, name: 'Missing Player', fullName: 'Missing Player', nationality: 'Test', age: 30, photoUrl: 'resources/imgs/manual-player.png' }], page: 1, totalPages: 1 });
    });
    await page.locator('.dp-grid-slot-search').click();
    await page.locator('.ps-result').click();
    await page.locator('.dp-grid-slot-apply[data-photo="replace"]').waitFor();
    assert((await page.locator('.ps-side-panel').innerText()).includes('30세'));
    await page.locator('.dp-manual-modal').first().screenshot({ path: path.join(root, 'screenshots/manual-missing-slot-search.png') });
    await page.locator('.dp-grid-slot-apply[data-photo="replace"]').click();
    const alignment = await page.evaluate(() => {
      const row = document.querySelector('.has-slot-input');
      return { number: row.querySelector('[data-field="number"]').getBoundingClientRect().x, normal: document.querySelector('.dp-grid-num').getBoundingClientRect().x };
    });
    assert(Math.abs(alignment.number - alignment.normal) < 1);
    await page.locator('.dp-manual-modal').first().screenshot({ path: path.join(root, 'screenshots/manual-missing-slot.png') });
    await page.locator('#manualPanelSave').click();
    assert.equal(await page.evaluate(() => buildEffectiveFixtureData(lineupPanelState.lastFixture).awayLineup.startXi.find(p => p._manualSlot).playerId), 9999);
    await page.evaluate(() => openManualPanel('lineup', 'away'));
    assert.equal(await slotInput('name').inputValue(), 'Missing Player');
    assert.equal(await slotInput('playerId').inputValue(), '9999');
    await slotInput('playerId').fill('');
    await page.locator('#manualPanelSave').click();
    const linked = await page.evaluate(() => {
      const fixture = structuredClone(lineupPanelState.lastFixture);
      fixture.events = [{ side: 'away', playerId: 9999, playerOrigName: 'M. Player', playerName: 'Missing Player', type: 'Goal' }];
      return buildEffectiveFixtureData(fixture).awayLineup.startXi.find(p => p._manualSlot);
    });
    assert.equal(linked.playerId, 9999);
    await page.evaluate(() => openManualPanel('lineup', 'away'));
    await slotInput('name').fill('Cancelled');
    await page.locator('#manualPanelCancel').click();
    assert.equal(await page.evaluate(() => getManualEntry('missing-starter-test').away.lineup.manualSlots[0].name), 'Missing Player');
    const complete = await page.evaluate(() => {
      const fixture = structuredClone(lineupPanelState.lastFixture);
      fixture.awayLineup.startXi.push({ playerId: 8888, name: 'API replacement', grid: buildManualGridValues('4-4-2')[10] });
      return buildEffectiveFixtureData(fixture).awayLineup.startXi;
    });
    assert.equal(complete.length, 11);
    assert.equal(complete.find(p => p.name === 'API replacement').playerId, 8888);
    assert(!complete.some(p => p._manualSlot));
    // 빈자리를 중간으로 옮겨도 피치·전술판이 저장한 grid를 그대로 유지한다.
    await page.evaluate(() => openManualPanel('lineup', 'away'));
    const source = await page.evaluate(() => lineupPanelState.gridState.slotPlayerIds.findIndex(key => !!lineupPanelState.gridState.players[key]?._manualSlot));
    await slotInput('name').fill('');
    // 입력칸이 펼쳐진 행은 가운데가 입력칸이라 핸들로 끈다(입력칸 안 끌기는 텍스트 선택으로 남긴다).
    await page.locator(`.dp-grid-row[data-slot-index="${source}"] .dp-grid-handle`).dragTo(page.locator('.dp-grid-row[data-slot-index="7"]'));
    await page.locator('#manualPanelSave').click();
    const placement = await page.evaluate(() => {
      const lineup = buildEffectiveFixtureData(lineupPanelState.lastFixture).awayLineup;
      const grids = buildManualGridValues(lineup.formation);
      return { matches: getFormationAssignments(lineup).every(({ slot, player }) => grids[slot.originalIndex] === player.grid), empty: buildTacticsPlayers(lineup)[7] };
    });
    assert(placement.matches);
    assert.equal(placement.empty, null);
    // 1601876처럼 양 팀 모두 지난 선발·벤치만 있고 포메이션이 없는 경기에서 시작한다.
    const previous = await page.evaluate(() => {
      activatePage('main-small');
      const team = (fixtureId, count) => {
        const players = Array.from({ length: 11 + count }, (_, i) => ({
          playerId: fixtureId + i, name: 'Player ' + i, number: i + 1, photoUrl: '/photo-' + i,
        }));
        return { formation: null, startXi: players.slice(0, 11), substitutes: players.slice(11),
          previousFixture: { fixtureId, includesSubstitutes: true, events: [], playerStats: [] } };
      };
      return { matchInfo: { fixtureId: 1601876, homeTeamName: 'Home', awayTeamName: 'Away', status: 'HT' },
        homeLineup: team(1601954, 12), awayLineup: team(1601955, 7), events: [], playerStats: [] };
    });
    const load = data => page.evaluate(data => { applyLineupPanels(data); applyTacticsTimeline(data); }, data);
    await load(previous);
    const sourceBadge = page.locator('.layout-small [data-lineup-source="home"]').first();
    const modal = page.locator('#tacticsNamesBackdrop');
    const activePanel = modal.locator('[data-tn-side-panel]:not([hidden])');
    const draftName = activePanel.locator('[name="tn-name-home-0"]');
    const toggleSource = async () => {
      await sourceBadge.click({ timeout: 3000 });
      assert.equal(await page.locator('dialog[open]').count(), 0);
    };
    await toggleSource();
    await modal.locator('#tacticsNamesCancel').click();
    assert.match(await sourceBadge.innerText(), /지난 경기/);
    await toggleSource();
    assert.equal(await activePanel.locator('[data-roster="bench"] .tn-player').count(), 12);
    const editorHeight = () => modal.locator('.dp-manual-modal').evaluate(el => el.getBoundingClientRect().height);
    const height = await editorHeight();
    // 오늘은 벤치가 없고 지난 경기는 12명인 경우에도 두 명단에서 같은 높이를 사용한다.
    await modal.getByRole('button', { name: '빈 명단' }).click();
    assert.equal(await activePanel.locator('[data-roster="bench"] .tn-player').count(), 0);
    assert.equal(await editorHeight(), height);
    await modal.locator('[data-source="previous"]').click();
    assert.equal(await activePanel.locator('[data-roster="bench"] .tn-player').count(), 12);
    assert.equal(await editorHeight(), height);
    await modal.locator('[data-source="current"]').click();
    await modal.getByRole('button', { name: '지난 경기에서 불러오기' }).click();
    // 어두운 유니폼의 번호색을 바꿔도 평상시 포지션 라벨과 탭은 같은 색을 유지한다.
    const accents = await page.evaluate(() => ['#ffffff', '#ec80ad'].map(Text => {
      syncPositionLabelColors('home', { Bg: '#342c77', Text });
      const panel = lineupPanelState.currentEditor.panel;
      return [getComputedStyle(panel.querySelector('.dp-slot-label')).backgroundColor,
        getComputedStyle(panel.querySelector('[data-page="start"]')).borderBottomColor];
    }));
    assert.deepEqual(accents[0], accents[1]);
    await draftName.fill('New Starter');
    await draftName.press('Enter');
    assert(await activePanel.locator('[name="tn-name-home-1"]').evaluate(el => el === document.activeElement));
    await modal.locator('[data-source="previous"]').click();
    assert.equal(await editorHeight(), height);
    assert.equal(await draftName.inputValue(), 'Player 0');
    await draftName.fill('Previous Starter');
    await modal.locator('[data-source="current"]').click();
    assert.equal(await editorHeight(), height);
    assert.equal(await draftName.inputValue(), 'New Starter');
    await load(previous);
    assert.equal(await draftName.inputValue(), 'New Starter');
    await activePanel.locator('[data-page="bench"]').click();
    const ranks = activePanel.locator('.tn-bench-rank');
    const benchFields = () => activePanel.locator('[data-roster="bench"] .tn-player').evaluateAll(rows =>
      rows.map(row => [...row.querySelectorAll('input')].map(input => input.value)));
    const initialBench = await benchFields();
    const reordered = initialBench.slice();
    [reordered[1], reordered[8]] = [reordered[8], reordered[1]];
    const from = await ranks.nth(8).boundingBox();
    const to = await ranks.nth(1).boundingBox();
    await page.mouse.move(from.x + 10, from.y + 10);
    await page.mouse.down();
    await page.mouse.move(to.x + 10, to.y + 10, { steps: 8 });
    assert(Math.abs((await ranks.nth(8).boundingBox()).y - to.y) < 2);
    await page.mouse.up();
    assert.deepEqual(await benchFields(), reordered);
    await ranks.nth(1).click();
    await ranks.nth(8).click();
    assert.deepEqual(await benchFields(), initialBench);
    await ranks.nth(8).dragTo(ranks.nth(1));
    await activePanel.locator('[data-page="swap"]').click();
    const swapRow = (column, i) => activePanel.locator(`[data-column="${column}"] [data-index="${i}"]`);
    for (const column of ['start', 'bench']) {
      const names = activePanel.locator(`[data-column="${column}"] .tn-swap-name`);
      const before = await names.allTextContents();
      await swapRow(column, 2).dragTo(swapRow(column, 3));
      assert.equal(await names.nth(2).textContent(), before[3]);
      assert.equal(await names.nth(3).textContent(), before[2]);
    }
    assert.equal(await activePanel.locator('.tn-pitch [data-slot-index="2"]').textContent(), '4');
    await activePanel.locator('[data-column="start"] [data-index="1"]').press('Enter');
    await activePanel.locator('[data-column="bench"] [data-index="0"]').press('Enter');
    await modal.locator('#tacticsNamesSave').click();
    const readTeam = () => page.evaluate(() => {
      const { homeLineup: team, awayLineup } = lineupPanelState.lastEffectiveData;
      return [team.previousFixture?.fixtureId, team.startXi[0].name, team.startXi[1].playerId,
        team.startXi[1].photoUrl, team.substitutes[0].playerId, awayLineup.previousFixture.fixtureId,
        ttBuildFixtureAtTime(0).homeLineup.startXi[1].playerId, team.startXi[2].playerId, team.substitutes[2].playerId,
        team.substitutes[1].playerId, team.substitutes[8].playerId];
    });
    const today = [undefined, 'New Starter', 1601965, '/photo-11', 1601955, 1601955, 1601965, 1601957, 1601968, 1601973, 1601966];
    assert.deepEqual(await readTeam(), today);
    assert.match(await page.locator('#tactics-home-label').textContent(), /오늘 경기/);
    await toggleSource();
    assert.equal(await modal.isVisible(), false);
    assert.equal((await readTeam())[0], 1601954);
    assert.equal((await readTeam())[1], 'Previous Starter');
    await page.locator('.layout-small [data-manual="lineup"][data-side="home"]').first().click({ timeout: 3000 });
    assert.equal(await draftName.inputValue(), 'Previous Starter');
    await modal.locator('[data-source="current"]').click();
    assert.equal(await draftName.inputValue(), 'New Starter');
    await modal.locator('#tacticsNamesCancel').click();
    assert.match(await page.locator('#tactics-home-label').textContent(), /지난 경기/);
    await toggleSource();
    assert.equal(await modal.isVisible(), false);
    await page.reload();
    await page.evaluate(() => activatePage('main-small'));
    await load(previous);
    assert.deepEqual(await readTeam(), today);
    const openBench = async source => {
      await page.locator('.layout-small [data-manual="lineup"][data-side="home"]').first().click({ timeout: 3000 });
      await modal.locator(`[data-source="${source}"]`).click();
      await activePanel.locator('[data-page="bench"]').click();
    };
    for (const source of ['previous', 'current']) {
      await openBench(source);
      const before = await benchFields();
      await activePanel.locator('.tn-remove').nth(4).click();
      await activePanel.locator('.tn-restore').click();
      await page.keyboard.press('Escape');
      assert(await modal.isVisible());
      const restore = await activePanel.locator('.tn-restore').boundingBox();
      const swap = await activePanel.locator('[data-page="swap"]').boundingBox();
      assert(restore.x >= swap.x + swap.width && Math.abs(restore.y + restore.height / 2 - swap.y - swap.height / 2) < 2);
      await modal.locator('#tacticsNamesSave').click();
      await load(previous);
      await openBench(source);
      assert.deepEqual(await benchFields(), before.filter((_, i) => i !== 4));
      await activePanel.locator('.tn-restore').selectOption('0');
      assert.deepEqual(await benchFields(), before);
      await modal.locator('#tacticsNamesSave').click();
    }
    assert.deepEqual(await readTeam(), today);
    await page.locator('.layout-small .dp-lineup-node.is-home[data-player-id="0"]').first().click({ timeout: 3000 });
    assert(await page.locator('#pirIdInput').isVisible());
    assert(await page.locator('#pmBtnCaptain').isVisible());
    await page.locator('#pmBtnCaptain').click();
    assert.equal(await page.locator('#pmBtnCaptain').getAttribute('aria-pressed'), 'true');
    await page.evaluate(() => pirHideAll());
    const live = { ...previous, events: [
      { side: 'home', type: 'Goal', detail: 'Normal Goal', elapsed: 3, playerId: 999, playerName: 'New Starter',
        assistId: 1601965, assistName: 'Player 11' },
      { side: 'home', type: 'Card', detail: 'Yellow Card', elapsed: 6, playerId: 999, playerName: 'New Starter' },
    ] };
    await load(live);
    const nodes = page.locator('.layout-small .dp-lineup-node.is-home');
    assert.equal(await nodes.filter({ has: page.locator('.dp-node-goal') }).locator('.dp-card.is-yellow').count(), 1);
    assert.equal(await nodes.locator('.dp-node-assist').count(), 1);
    await toggleSource();
    assert.equal(await nodes.locator('.dp-node-goal,.dp-node-assist,.dp-card').count(), 0);
    await toggleSource();
    assert.equal(await nodes.locator('.dp-node-goal').count(), 1);
    await load({ ...live, events: [...live.events, { ...live.events[1], playerId: 998 }] });
    assert.equal(await nodes.locator('.dp-node-goal,.dp-card').count(), 0);
    await page.locator('#benchPanel').getByRole('button', { name: '홈 입력', exact: true }).click({ timeout: 3000 });
    assert(await activePanel.locator('[data-roster="bench"]').isVisible());
    await modal.locator('#tacticsNamesCancel').click();
    const officialSub = previous.homeLineup.substitutes[0];
    await load({ ...previous, homeLineup: { ...previous.homeLineup, substitutes: [officialSub],
      previousFixture: { ...previous.homeLineup.previousFixture, includesSubstitutes: false } } });
    assert.deepEqual(await page.evaluate(() => {
      const team = lineupPanelState.lastEffectiveData.homeLineup;
      return [team.startXi.some(p => p.playerId === team.substitutes[0].playerId), team.substitutes.length];
    }), [false, 1]);
    await load(previous);
    await page.locator('.layout-small [data-manual="lineup"][data-side="home"]').first().click({ timeout: 3000 });
    await draftName.fill('Saved draft');
    await load({ ...previous, homeLineup: { ...previous.homeLineup, previousFixture: null } });
    await modal.locator('#tacticsNamesSave').click();
    assert.equal((await readTeam())[1], 'Player 0');
    assert.equal(await page.evaluate(() => getManualSideData('1601876', 'home').currentLineup.startXi[0].name), 'Saved draft');
    assert.equal(await sourceBadge.count(), 0);
    await load({ ...previous, matchInfo: { ...previous.matchInfo, fixtureId: 1601877 }, homeLineup: null });
    await page.locator('.layout-small [data-manual="lineup"][data-side="home"]').first().click({ timeout: 3000 });
    assert(await activePanel.locator('.tn-pitch .dp-grid-pitch').isVisible());
    await draftName.fill('Manual');
    await activePanel.locator('[data-page="bench"]').click();
    await activePanel.locator('.tn-add').click();
    await activePanel.locator('[name="tn-bench-name-home-0"]').fill('Sub');
    await modal.locator('#tacticsNamesSave').click();
    assert.deepEqual(await page.evaluate(() => {
      const team = lineupPanelState.lastEffectiveData.homeLineup;
      return [team.startXi[0].name, team.substitutes[0].name];
    }), ['Manual', 'Sub']);
    await page.evaluate(() => setSetting('subReflect', 'on'));
    await load({ ...previous, matchInfo: { ...previous.matchInfo, fixtureId: 1601877 }, homeLineup: null,
      events: [{ side: 'home', type: 'subst', elapsed: 7, playerName: 'Manual', playerId: 123,
        assistName: 'Sub', assistId: 456, assistPhotoUrl: '/incoming.png' }] });
    assert.deepEqual(await page.evaluate(() => {
      const sub = lineupPanelState.beforeSubstitutions.homeLineup.substitutes[0];
      return [sub.playerId, sub.photoUrl];
    }), [456, '/incoming.png']);
    assert.equal(await page.evaluate(() => lineupPanelState.lastEffectiveData.homeLineup.startXi[0].playerId), 456);
    await load({ ...previous, matchInfo: { ...previous.matchInfo, fixtureId: 1601877 }, homeLineup: null });
    await nodes.first().click({ timeout: 3000 });
    await page.locator('#pirIdInput').fill('321');
    await page.locator('#pirSave').click();
    assert.equal(await page.evaluate(() => lineupPanelState.lastEffectiveData.homeLineup.startXi[0].playerId), 321);
    assert.deepEqual(errors, []);
    console.log('PASS: manual lineup, pitch swaps, stats, current/previous rosters, event links, polling, official lineups and reload.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
