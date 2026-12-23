/**
 * [경기별 명단 편집과 홈·원정 전환]
 * 공식 선발이 없을 때 지난 경기에서 선수를 가져와 오늘 명단을 작성한다. 공식 명단을 받은
 * 팀에는 기존 포메이션 편집기를 연결한다. 한 경기라도 홈과 원정의 발표 시각은 다를 수 있다.
 *
 * 처리 순서
 *  1. openRosterFromPanel이 팀별 수신 상태를 보고 명단 전체 또는 포메이션 편집기로 보낸다.
 *  2. prepareRosterTeams가 두 팀의 폼을 준비한다. 팀 안에서는 오늘과 지난 경기의 입력 행을 분리한다.
 *  3. 선수를 옮겨도 입력 행의 키로 원본 사진과 ID를 찾는다. 이름을 바꾸면 새 수동 선수로 취급한다.
 *  4. saveRosterTeams가 수정한 팀을 모두 검증한 뒤 한 번에 저장하고 화면을 다시 그린다.
 *
 * side는 홈·원정, source는 현재 보는 경기, mode는 오늘 입력칸을 채운 경로다.
 * 예를 들어 지난 경기에서 불러오면 mode는 previous이지만 편집 대상인 source는 current이다.
 */

/**
 * 피치의 포메이션 편집과 교체 명단의 입력 버튼이 공유하는 진입점이다.
 * @param {'lineup'|'bench'|'injury'} kind 처음 열 영역. 공식 벤치는 감독과 선수 상세 편집을 유지한다.
 * @param {'home'|'away'} side 버튼을 누른 팀. 탭을 바꿔도 상대 팀의 원본은 따로 둔다.
 */
function openRosterFromPanel(kind, side) {
  const raw = lineupPanelState.lastFixture?.[side + 'Lineup'];
  // 경기 ID 없이 방송할 때는 저장할 경기가 없으므로, 전술판 선수 이름 입력(선발/벤치 탭)으로 연다.
  // 같이보기의 수동 명단(v.rosterData)이 이 입력을 읽는다.
  if (!lineupPanelState.lastFixture && (kind === 'lineup' || kind === 'bench')) {
    return openTacticsNamesPanel(side,kind === 'bench' ? 'bench' : 'start');
  }
  if ((kind !== 'lineup' && kind !== 'bench') || !getActiveFixtureId()) return openManualPanel(kind, side);
  const team = lineupPanelState.beforeSubstitutions?.[side + 'Lineup'];
  if (kind === 'bench' && (team?._officialBench || (team?.previousFixture && !canEditPreviousBench(team)))) {
    return openManualPanel(kind, side);
  }
  const page = kind === 'bench' ? 'bench' : 'start';
  if (team?.previousFixture) return openCurrentRoster(side, page, 'previous');
  if (team?._currentLineup || (!raw?.startXi?.length && !raw?.substitutes?.length)) return openCurrentRoster(side, page);
  openManualPanel(kind, side);
}

// 배지는 명단 전환만 담당한다. 오늘 명단이 아직 없을 때만 편집창을 열고 저장 전까지 지난 경기를 유지한다.
document.addEventListener('click', event => {
  const side = event.target.closest('[data-lineup-source]')?.dataset.lineupSource;
  if (!side || !lineupPanelState.lastFixture?.[side + 'Lineup']?.previousFixture) return;
  const id = getActiveFixtureId();
  if (!getManualSideData(id, side)?.currentLineup) return openCurrentRoster(side);
  const source = lineupPanelState.beforeSubstitutions[side + 'Lineup']?._currentLineup ? 'previous' : 'current';
  if (!updateManualEntry(id, side, data => ({ ...data, lineupSource: source }))) {
    return alert('명단 선택을 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.');
  }
  rerenderLineupPanels();
});

// 지난 경기의 기록, 주장 표시, 임시 교체 키는 복사하지 않는다.
function copyRosterPlayer(player) {
  const { playerId, name, nameKo, nameKoLong, origName, number, photoUrl, pos, grid, _manual } = player;
  return { playerId, name, nameKo, nameKoLong, origName, number, photoUrl, pos, grid, _manual };
}

/**
 * 전술판 탭의 팀 색상과 이름을 재사용하고, 현재 편집 중인 명단에 맞춰 출처를 표시한다.
 * @param {HTMLElement} backdrop 활성 편집창. 공식 포메이션 창에는 탭이 없어 처음에 한 번 복사한다.
 * @param {object} editor 활성 팀의 편집 상태. other에는 아직 저장하지 않은 반대편 팀의 상태가 있다.
 */
function setupRosterTeams(backdrop, editor) {
  let tabs = backdrop.querySelector('.tn-tabs');
  if (!tabs) {
    tabs = document.querySelector('#tacticsNamesBackdrop .tn-tabs').cloneNode(true);
    backdrop.querySelector('.dp-manual-header').after(tabs);
  }
  tabs.dataset.rosterTeams = '';
  syncTacticsNamesTabs(backdrop, ['home', 'away']);
  for (const tab of tabs.children) {
    const active = tab.dataset.side === editor.side;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-pressed', String(active));
    const draft = active ? editor : editor.other;
    if (draft?.panel || !lineupPanelState.lastFixture[tab.dataset.side + 'Lineup']?.startXi?.length) {
      const label = tab.querySelector('small') || document.createElement('small');
      label.textContent = draft?.source === 'previous' ? '지난 경기' : '오늘 경기';
      tab.append(label);
    }
  }
}

/**
 * 상세 편집기에서 팀을 떠나기 전 변경 여부를 비교할 값을 만든다.
 * 드래그는 input 이벤트를 만들지 않고, 선수 검색 결과도 일반 입력칸에 전부 나타나지 않는다.
 * 그래서 입력값과 체크 상태에 그리드 배치와 벤치 선수 객체를 더한다.
 * @returns {string} 처음 연 상태와 비교하는 문자열. 저장용 명단에는 포함하지 않는다.
 */
function manualRosterValues() {
  const fields = document.querySelectorAll('#manualPanelContent input, #manualPanelContent select');
  return JSON.stringify([Array.from(fields, input => [input.value, input.checked]),
    extractGridOverrideFromState(), lineupPanelState.manualModal?.benchState?.players]);
}

// 처음 열 때만 두 팀의 실제 폼을 측정한다. 전술판의 탭별 최대 높이에 상대 팀의
// 편집창 높이도 포함해 공식 명단과 수동 명단이 섞여 있어도 창이 움직이지 않게 한다.
let switchingRosterTeam = false;
/**
 * 반대 팀을 한 번 열어 두 팀의 높이를 구한 다음 최초 팀으로 돌아온다.
 * 같은 호출 안에서 마치므로 브라우저는 두 팀의 높이가 반영된 최종 화면만 그린다.
 * 상대 팀을 여는 과정에서도 이 함수가 호출되므로 중첩된 준비는 건너뛴다.
 */
function prepareRosterTeams(editor) {
  if (switchingRosterTeam) return;
  editor.initialTeam = true;
  switchRosterTeam(editor.side === 'home' ? 'away' : 'home');
  switchRosterTeam(editor.side);
}

/**
 * 홈·원정 전환에 사용하는 공통 진입점이다. 편집 중 경기가 바뀌었다면 이전 입력을 옮기지 않는다.
 * @param {'home'|'away'} side 전환할 팀. 이미 선택한 탭을 다시 눌러도 폼을 재생성하지 않는다.
 */
function switchRosterTeam(side) {
  const active = lineupPanelState.currentEditor || lineupPanelState.manualModal;
  if (!active || active.side === side || active.fixtureId !== getActiveFixtureId()) return;
  switchingRosterTeam = true;
  try {
    mountRosterTeam(active, side);
  } finally {
    switchingRosterTeam = false;
  }
}

/**
 * 나가는 팀의 입력 노드를 보관하고 들어오는 팀에 맞는 폼을 연결한다.
 * 오늘·지난 경기 창은 두 패널과 상단 버튼을, 상세 편집기는 공통 본문 아래의 노드와 gridState를 보관한다.
 * HTML 문자열로 다시 만들면 아직 확정하지 않은 값과 노드에 연결한 드래그 핸들러가 사라진다.
 * @param {object} active 방금까지 열려 있던 팀의 편집 상태
 * @param {'home'|'away'} side 새로 표시할 팀
 */
function mountRosterTeam(active, side) {
  let other = active.other;
  const raw = lineupPanelState.lastFixture[side + 'Lineup'];
  // 다른 팀을 편집하는 사이 공식 선발이 도착하면 손대지 않은 임시 폼만 교체한다.
  // 이미 입력한 값이 있으면 작성본을 보관할 수 있도록 기존 폼을 유지한다.
  if (other?.panel && !rosterTeamChanged(other) && raw?.startXi?.length
      && !raw.previousFixture && !raw._inferredFromPlayerStats) other = null;
  // 참조 방향을 다음 팀 → 이전 팀으로 바꾼다. 각 팀에서 상대 폼을 하나만 보관한다.
  delete active.other;
  if (active.panel) {
    active.actions = active.backdrop.querySelector('.tn-draft-actions');
    active.actions.remove();
    closeTacticsNamesPanel();
  } else {
    active.dirty = active.initialValues !== manualRosterValues();
    active.grid = lineupPanelState.gridState;
    const content = document.getElementById('manualPanelContent');
    active.nodes = Array.from(content.childNodes);
    content.replaceChildren();
    closeManualPanel();
  }
  if (other?.panel) openCurrentRoster(side, null, null, other);
  else if (other) openManualPanel(other.kind, side, other);
  else if (active.kind === 'bench' || (active.kind === 'lineup' && !active.grid && !raw?.previousFixture)) openManualPanel(active.kind, side);
  else if (active.source === 'current' && lineupPanelState.lastFixture[side + 'Lineup']?.previousFixture) {
    openCurrentRoster(side, active.page);
  } else openRosterFromPanel(active.page === 'bench' ? 'bench' : 'lineup', side);
  const next = lineupPanelState.currentEditor || lineupPanelState.manualModal;
  next.other = active;
  const backdrop = next.backdrop || document.getElementById('manualPanelBackdrop');
  setupRosterTeams(backdrop, next);
  if (next.height && active.height) {
    const modal = backdrop.querySelector('.dp-manual-modal');
    modal.style.setProperty(next.panel ? '--tn-modal-height' : 'height', Math.max(next.height, active.height) + 'px');
    if (!next.panel) syncManualGridPitch();
  } else fitRosterTeam(next);
}

/**
 * 전술판 폼은 숨긴 탭까지 겹쳐 측정하고, 상세 폼은 미니 피치 표시를 결정한 뒤 높이를 잰다.
 * 이전 고정 높이를 먼저 해제해야 큰 팀의 높이가 작은 팀의 측정값으로 남지 않는다.
 * viewport보다 큰 명단은 모달의 max-height와 본문 스크롤로 처리한다.
 */
function fitRosterTeam(editor) {
  if (editor.panel) return fitTacticsNamesPanel(editor.backdrop);
  const modal = document.querySelector('#manualPanelBackdrop .dp-manual-modal');
  syncManualGridPitch();
  modal.style.height = '';
  editor.height = modal.offsetHeight + 1;
  modal.style.height = Math.max(editor.height, editor.other?.height || 0) + 'px';
}

/**
 * 오늘 경기 입력창을 열거나 다른 팀을 편집하던 중 보관한 창을 복구한다.
 * @param {'home'|'away'} side 명단 소유 팀
 * @param {'start'|'bench'|null} page 처음 보여 줄 탭. 복구할 때는 기존 탭을 그대로 사용한다.
 * @param {'current'|'previous'|null} source 최초 표시할 경기. 지난 경기가 없으면 오늘만 표시한다.
 * @param {object|null} resume 이전에 분리한 편집 상태. 복구할 때는 새 폼과 이벤트를 만들지 않는다.
 */
function openCurrentRoster(side, page = 'start', source = 'current', resume = null) {
  const fixtureId = getActiveFixtureId();
  const raw = lineupPanelState.lastFixture[side + 'Lineup'];
  const saved = getManualSideData(fixtureId, side)?.currentLineup;
  const previous = raw?.previousFixture;
  const backdrop = showTacticsNamesBackdrop();
  // separate가 참이면 지난 경기와 구분되는 오늘 선발 11명을 별도로 저장한다.
  // 두 명단이 모두 없는 경기에서는 일부 선수만 입력한 기존 수동 명단도 허용한다.
  const editor = lineupPanelState.currentEditor = resume || {
    side, fixtureId, backdrop, source, page, previousId: previous?.fixtureId, separate: !!(previous || saved),
  };
  backdrop.classList.add('is-draft');
  backdrop.querySelector('#tacticsNamesReset').hidden = true;
  if (resume) {
    backdrop.querySelector('.tn-tabs').after(editor.actions);
    const content = backdrop.querySelector('#tacticsNamesContent');
    content.append(editor.panel);
    if (editor.previousPanel) content.append(editor.previousPanel);
    syncCurrentEditor();
    return;
  }
  const actions = document.createElement('div');
  actions.className = 'tn-draft-actions';
  backdrop.querySelector('.tn-tabs').after(actions);
  // leaves: 이 창을 닫고 상세 편집기로 가는 버튼. 감독 칸은 창과 함께 사라지므로 감독만 고쳐도 확인한다.
  // (불러오기/빈 명단은 감독 칸을 그대로 두고 선수 행만 다시 만든다.)
  const addAction = (label, run, leaves = false) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dp-manual-secondary';
    button.textContent = label;
    button.onclick = () => {
      const coachChanged = leaves && editor.coach && editor.coach.value !== editor.coach.defaultValue;
      const discard = editor.dirty || coachChanged || (!editor.separate && editor.other && rosterTeamChanged(editor.other));
      if (discard && !confirm('저장하지 않은 입력 내용을 지우고 계속할까요?')) return;
      run();
    };
    actions.append(button);
    return button;
  };
  if (previous) editor.importButton = addAction('지난 경기에서 불러오기', () => renderCurrentRoster('previous'));
  editor.blankButton = addAction('빈 명단', () => renderCurrentRoster('blank'));
  if (previous) {
    const toggle = document.createElement('div');
    toggle.className = 'tn-source-toggle';
    toggle.setAttribute('role', 'group');
    toggle.setAttribute('aria-label', '편집할 명단');
    toggle.innerHTML = '<button type="button" data-source="previous">지난 경기</button><button type="button" data-source="current">오늘 경기</button>';
    toggle.onclick = event => {
      const next = event.target.dataset.source;
      if (!next || next === editor.source) return;
      editor.source = next;
      syncCurrentEditor();
    };
    actions.append(toggle);
    mountPreviousRoster(editor, page);
  }
  if (!editor.separate) {
    for (const [kind, label] of [['lineup', '선발 기록/주장'], ['bench', '벤치 상세']]) {
      addAction(label, () => {
        closeTacticsNamesPanel();
        openManualPanel(kind, side);
      }, true);
    }
  }
  // 지난 경기와 오늘 경기 탭 사이에서 감독 입력은 공유하고 홈과 원정은 따로 유지한다.
  actions.insertAdjacentHTML('beforeend',coachField(side));
  editor.coach = actions.querySelector('.dp-manual-coach-input');
  renderCurrentRoster(saved ? 'saved' : previous ? 'previous' : 'manual', page);
  editor.initialSource = editor.source;
  setupRosterTeams(backdrop, editor);
  prepareRosterTeams(editor);
}

// 두 명단의 입력 행을 따로 두고 높이를 함께 측정한다. 전환할 때는 표시할 패널만 바꾼다.
function mountPreviousRoster(editor, page) {
  const { side, backdrop } = editor;
  const lineup = buildEffectiveFixtureData(lineupPanelState.lastFixture, { previousSide: side })[side + 'Lineup'];
  const panel = document.createElement('div');
  panel.dataset.tnSidePanel = side;
  panel.originalLineup = lineup;
  panel.innerHTML = buildPreviousNamesForm(side, lineup, {
    formation: lineup.formation, players: buildTacticsPlayers(lineup), bench: lineup.substitutes,
  });
  backdrop.querySelector('#tacticsNamesContent').append(panel);
  editor.previousPanel = panel;
  panel.addEventListener('input', () => { editor.previousDirty = true; });
  panel.querySelectorAll('.tn-swap-layout').forEach(bindTacticsSwap);
  bindTacticsNamesPitch(panel.querySelector('.tn-start-layout'));
  showTacticsRosterPage(panel, panel.querySelector('.tn-roster-tabs') ? page : 'start');
}

/**
 * 폴링과 경기 탭 전환 뒤 원본이 여전히 유효한지 확인하고 안내 문구와 편집 범위를 갱신한다.
 * 공식 벤치만 먼저 도착하면 선발은 계속 입력할 수 있다. 공식 선발까지 도착하면 작성본을
 * 보관해도 공식 명단이 표시된다. 입력 행을 새로 만들지 않아 작성 중인 값은 그대로 남는다.
 */
function syncCurrentEditor() {
  const editor = lineupPanelState.currentEditor;
  if (!editor) return;
  const raw = lineupPanelState.lastFixture[editor.side + 'Lineup'];
  const official = raw?.startXi?.length && !raw.previousFixture && !raw._inferredFromPlayerStats;
  const available = !!raw?.previousFixture && editor.previousId === raw.previousFixture.fixtureId;
  if (!available) editor.source = 'current';
  const previous = editor.source === 'previous';
  const label = editor.backdrop.querySelector('.tn-tab.active small');
  if (label) label.textContent = previous ? '지난 경기' : '오늘 경기';
  editor.panel.hidden = previous;
  if (editor.previousPanel) editor.previousPanel.hidden = !previous;
  editor.backdrop.querySelectorAll('.tn-source-toggle button').forEach(button => {
    button.disabled = button.dataset.source === 'previous' && !available;
    button.setAttribute('aria-pressed', String(button.dataset.source === editor.source));
  });
  editor.backdrop.querySelector('#tacticsNamesTitle').textContent =
    getTeamName(lineupPanelState.lastFixture, editor.side) + (previous ? ' 지난 경기 명단' : ' 오늘 경기 명단');
  if (editor.importButton) editor.importButton.disabled = previous || !available;
  editor.blankButton.disabled = previous;
  const meta = editor.backdrop.querySelector('.dp-manual-meta');
  editor.backdrop.querySelector('#tacticsNamesSave').textContent = official ? '작성본 보관' : '저장 및 적용';
  const benchLocked = !official && !!raw?.substitutes?.length && !raw.previousFixture?.includesSubstitutes;
  for (const panel of [editor.panel, editor.previousPanel]) {
    const tabs = panel?.querySelector('.tn-roster-tabs');
    if (!tabs) continue;
    tabs.hidden = benchLocked;
    if (benchLocked) showTacticsRosterPage(panel, 'start');
  }
  if (official) meta.textContent = '공식 선발이 도착했습니다. 작성한 명단은 보관만 합니다.';
  else if (benchLocked) {
    meta.textContent = '공식 벤치가 도착해 선발만 적용합니다.';
  } else meta.textContent = '두 명단을 오가며 편집할 수 있습니다. 저장하면 선택한 명단이 표시됩니다.';
  if (!editor.previousPanel && !official && !benchLocked) meta.textContent = '선발과 벤치를 편집하고 교체 탭에서 두 선수를 맞바꿀 수 있습니다.';
}

/**
 * 오늘 명단의 입력 행만 다시 만든다. 지난 경기 탭에서 수정한 값은 불러오기에 다시 쓸 수 있다.
 * @param {'saved'|'manual'|'previous'|'blank'} mode 저장한 오늘 명단, 부분 입력, 지난 경기 복사, 빈 명단 중 하나
 * @param {string} page 폼을 새로 만든 직후 열 탭
 */
function renderCurrentRoster(mode, page = 'start') {
  const editor = lineupPanelState.currentEditor;
  const { side, backdrop } = editor;
  const content = backdrop.querySelector('#tacticsNamesContent');
  editor.panel?.remove();
  content.insertAdjacentHTML('afterbegin', `<div data-tn-side-panel="${side}"></div>`);
  fillCurrentRoster(editor, content.firstElementChild, mode);
  const panel = editor.panel;
  syncPositionLabelColors(side);
  panel.querySelectorAll('.tn-swap-layout').forEach(bindTacticsSwap);
  bindTacticsNamesPitch(panel.querySelector('.tn-start-layout'));
  showTacticsRosterPage(panel, panel.querySelector('.tn-roster-tabs') ? page : 'start');
  syncCurrentEditor();
  fitTacticsNamesPanel(backdrop);
}

// 단일 팀 입력창과 전술판 홈·원정 탭이 같은 원본 선수 정보와 입력 형식을 사용한다.
function fillCurrentRoster(editor, panel, mode) {
  const { side, fixtureId } = editor;
  const key = side + 'Lineup';
  const raw = lineupPanelState.lastFixture[key];
  let source;
  if (mode === 'previous') {
    // 지난 경기 탭에서 방금 수정한 배치와 이름까지 복사하되 기록은 넘기지 않는다.
    const previous = editor.previousPanel;
    const original = previous.originalLineup;
    const roster = [...original.startXi, ...original.substitutes];
    source = readRosterFields(previous, new Map(roster.map(player => [tacticsBenchPlayerKey(player), player])));
  } else if (mode === 'saved') source = getManualSideData(fixtureId, side)?.currentLineup;
  else if (mode === 'manual') {
    // 표시 단계에서 이벤트로 임시 연결된 ID나 합성한 후보를 수동 입력값으로 굳히지 않는다.
    const stored = getManualSideData(fixtureId, side);
    source = { ...stored?.lineup, substitutes: stored?.bench || [], removed: stored?.removedBench };
  }
  editor.removed = source?.removed || [];
  const formation = hasValidFormation(source) ? source.formation : DETAIL_DEFAULT_FORMATION;
  const starters = [];
  const officialBench = !raw?.previousFixture?.includesSubstitutes && !!raw?.substitutes?.length;
  const reserved = new Set(officialBench ? raw.substitutes.map(p => Number(p.playerId)).filter(Boolean) : []);
  editor.players = new Map();
  // 이름이나 등번호가 같은 선수가 있어도 행 고유 키로 원본 ID와 사진을 찾아간다.
  function row(player) {
    const key = String(editor.players.size);
    editor.players.set(key, mode === 'previous' ? copyRosterPlayer(player) : player);
    return { _benchKey: key, name: getPrefillName(player), number: player.number };
  }
  for (const { slot, player } of getFormationAssignments({ ...source, formation })) {
    if (!reserved.has(Number(player.playerId))) starters[slot.originalIndex] = row(player);
  }
  const bench = officialBench ? [] : (source?.substitutes || []).map(row);
  panel.innerHTML = tacticsRosterPages(side, getFormationSlotLabels(formation),
    starters, bench, !officialBench, tacticsNamesFormationField(side, formation));
  panel.currentEditor = editor;
  editor.panel = panel;
  editor.dirty = false;
  editor.replaced = !!editor.initialSource;
  panel.addEventListener('input', () => { editor.dirty = true; });
}

/**
 * 행의 현재 위치로 포지션과 그리드 좌표를 구하고 행의 키로 선수 정보를 복원한다.
 * 등번호만 고치면 같은 선수로 유지한다. 이름까지 바꾼 경우 이전 선수의 이벤트가 붙지 않게 ID를 비운다.
 * @param {HTMLElement} panel 한 팀의 한 경기에 해당하는 선발·벤치 입력 영역
 * @param {Map} players 행 키에 대응하는 원본 선수. 순서가 바뀌어도 키는 선수와 함께 이동한다.
 * @returns {{formation:string, startXi:object[], substitutes:object[]}} 이름이 입력된 선수만 모은 명단
 */
function readRosterFields(panel, players) {
  const formation = panel.namesGrid.formation;
  const grids = buildManualGridValues(formation);
  const labels = getFormationSlotLabels(formation);
  function readRows(role) {
    return Array.from(panel.querySelectorAll(`[data-roster="${role}"] .tn-player`), (row, i) => {
      const [number, name] = row.querySelectorAll('input');
      const value = name.value.trim();
      if (!value) return null;
      const original = players.get(row.dataset.key);
      // 바뀐 이름에 기존 선수의 사진과 이벤트를 잘못 연결하지 않는다.
      const player = original && value === name.defaultValue.trim() ? { ...original }
        : { name: value, nameKoLong: value, playerId: null, _manual: true };
      player.number = number.value.trim();
      player.grid = role === 'start' ? grids[i] : null;
      if (role === 'start') player.pos = inferBasePos(labels[i]);
      return player;
    }).filter(Boolean);
  }
  return { formation, startXi: readRows('start'), substitutes: readRows('bench') };
}

/**
 * 저장 직전의 공식 벤치와 대조해 한 선수가 선발과 벤치에 중복되지 않도록 확인한다.
 * @param {object} editor 검증할 팀의 폼과 원본 선수 정보
 * @param {object} store 두 팀이 공유하는 저장 전 사본. 이 함수에서는 localStorage에 쓰지 않는다.
 * @returns {true|undefined} 검증을 마치면 true, 보완할 입력이 있거나 경기 ID가 바뀌면 undefined를 반환한다.
 */
function stageCurrentRoster(editor, store) {
  const { side, fixtureId, panel, players, backdrop, separate } = editor;
  if (getActiveFixtureId() !== fixtureId) return;
  const roster = readRosterFields(panel, players);
  const { formation, startXi } = roster;
  const substitutes = panel.querySelector('[data-roster="bench"]') ? roster.substitutes
    : store[fixtureId]?.[side]?.currentLineup?.substitutes || [];
  const meta = backdrop.querySelector('.dp-manual-meta');
  const raw = lineupPanelState.lastFixture[side + 'Lineup'];
  // 공식 벤치 판정은 fillCurrentRoster()와 같다. 편집 중 폴링으로 공식 벤치가 들어오면 previousFixture가 없을 수 있으므로
  // previousFixture 유무와 상관없이 최신 공식 벤치와 대조한다. 단 공식 선발까지 온 경우에는 저장한 명단이 표시되지 않으므로
  // (lineup-data.js showCurrent) 검사하지 않는다.
  const draftShown = !!raw?.previousFixture || !raw?.startXi?.length;
  if (draftShown && !raw?.previousFixture?.includesSubstitutes && raw?.substitutes?.some(sub =>
    Number(sub.playerId) > 0 && startXi.some(player => Number(player.playerId) === Number(sub.playerId)))) {
    meta.textContent = '공식 벤치에 있는 선수가 선발에 포함되어 있습니다. 해당 선발을 변경하세요.';
    return;
  }
  if (separate && startXi.length !== 11) {
    meta.textContent = `선발 ${startXi.length}/11명 · 빈 자리에 선수 이름을 입력하세요.`;
    showTacticsRosterPage(panel, 'start');
    return;
  }
  updateManualSideInStore(store, fixtureId, side, data => {
    if (separate) {
      data.currentLineup = { formation, startXi, substitutes, captainKey: data.currentLineup?.captainKey,
        removed: panel.removed || editor.removed };
      data.lineupSource = 'current';
    } else {
      data.lineup = { formation, startXi };
      data.bench = substitutes;
      data.removedBench = panel.removed;
      data.benchApiBaseline = '';
    }
    return data;
  });
  return true;
}

/**
 * 높이 측정을 위해 열어 본 팀과 사용자가 실제로 편집한 팀을 구분한다.
 * 글자 입력 외에 빈 명단 선택, 선발 배치, 벤치 순번, 선발과 벤치 사이의 교체도 변경에 포함한다.
 */
function rosterTeamChanged(editor) {
  if (!editor.panel) return editor === lineupPanelState.manualModal
    ? editor.initialValues !== manualRosterValues() : editor.dirty;
  const previous = editor.previousPanel;
  return editor.coach?.value !== editor.coach?.defaultValue || editor.dirty || editor.replaced || editor.source !== editor.initialSource || editor.previousDirty
    || previous?.benchReordered || previous?.namesGrid?.changed || previous?.pendingSwaps?.length;
}

// 한 팀의 입력 검증이 실패하면 해당 탭에 남긴다. 두 팀 모두 통과한 뒤 저장과 교체를 반영한다.
function saveRosterTeams() {
  const active = lineupPanelState.currentEditor || lineupPanelState.manualModal;
  if (!active || active.fixtureId !== getActiveFixtureId()) return;
  const store = readManualStore();
  const swaps = [];
  const teams = [active, active.other].filter(Boolean);
  // 지난 경기에서 자동으로 채운 11명을 그대로 적용할 수도 있다. 아무 수정 없이 저장하면
  // 처음 요청한 팀만 적용해 높이 측정용으로 잠시 연 상대 팀에 수동값이 생기지 않게 한다.
  const changed = teams.filter(rosterTeamChanged);
  for (const team of changed.length ? changed : teams.filter(team => team.initialTeam)) {
    if (team !== active) switchRosterTeam(team.side);
    if (team.panel ? !stageRosterTeam(team, store, swaps) : !stageManualPanel(store)) return;
  }
  if (!writeManualStore(store)) {
    document.querySelector('.dp-manual-backdrop.open .dp-manual-meta').textContent = '저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.';
    return;
  }
  if (swaps.length) tacticsBenchState.changes.push(...swaps);
  if (lineupPanelState.currentEditor) closeTacticsNamesPanel();
  else closeManualPanel();
  rerenderLineupPanels();
}

/**
 * 한 팀에서 오늘 명단과 지난 경기 편집분을 각각 검증한 뒤 최종 표시할 출처를 정한다.
 * @param {object[]} swaps 저장 성공 뒤 전술판에 반영할 교체 목록. 다른 팀 검증이 실패하면 함께 버린다.
 * @returns {true|undefined} 저장할 준비가 되면 true를 반환하고 실패하면 해당 탭에 오류를 표시한다.
 */
function stageRosterTeam(editor, store, swaps) {
  const { side, fixtureId, previousPanel } = editor;
  const previous = editor.source === 'previous';
  if ((!previous || editor.dirty) && !stageCurrentRoster(editor, store)) {
    const meta = editor.backdrop.querySelector('.dp-manual-meta');
    const error = meta.textContent;
    editor.source = 'current';
    syncCurrentEditor();
    meta.textContent = error;
    return;
  }
  const raw = lineupPanelState.lastFixture[side + 'Lineup'];
  const validPrevious = previousPanel && raw?.previousFixture?.fixtureId === editor.previousId;
  if (validPrevious) stagePreviousRoster(store, side, previousPanel);
  if (previous && store[fixtureId]?.[side]?.currentLineup) {
    store[fixtureId][side].lineupSource = 'previous';
  }
  updateManualSideInStore(store, fixtureId, side, data => {
    stageCoachField(data, side, editor.coach);
    return data;
  });
  if (validPrevious && previousPanel.pendingSwaps) swaps.push(...previousPanel.pendingSwaps);
  return true;
}
