/**
 * 오늘 경기 명단과 지난 경기 자료를 분리한다. 편집 중에는 전술판의 입력 행과 미니 피치만
 * 공유하고, 저장할 때만 해당 경기와 팀의 명단을 교체한다.
 */
function openRosterFromPanel(kind, side) {
  const raw = lineupPanelState.lastFixture?.[side + 'Lineup'];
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

function openCurrentRoster(side, page = 'start', source = 'current') {
  const fixtureId = getActiveFixtureId();
  const raw = lineupPanelState.lastFixture[side + 'Lineup'];
  const saved = getManualSideData(fixtureId, side)?.currentLineup;
  const previous = raw?.previousFixture;
  const backdrop = showTacticsNamesBackdrop();
  const editor = lineupPanelState.currentEditor = {
    side, fixtureId, backdrop, source, previousId: previous?.fixtureId, separate: !!(previous || saved),
  };
  backdrop.classList.add('is-draft');
  backdrop.querySelector('#tacticsNamesReset').hidden = true;
  const actions = document.createElement('div');
  actions.className = 'tn-draft-actions';
  backdrop.querySelector('.tn-tabs').after(actions);
  const addAction = (label, run) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dp-manual-secondary';
    button.textContent = label;
    button.onclick = () => {
      if (editor.dirty && !confirm('저장하지 않은 입력 내용을 지우고 계속할까요?')) return;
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
    for (const [kind, label] of [['lineup', '선발 기록·주장'], ['bench', '벤치·감독 상세']]) {
      addAction(label, () => {
        closeTacticsNamesPanel();
        openManualPanel(kind, side);
      });
    }
  }
  renderCurrentRoster(saved ? 'saved' : previous ? 'previous' : 'manual', page);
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
  panel.querySelectorAll('.tn-swap-layout').forEach(bindTacticsSwap);
  bindTacticsNamesPitch(panel.querySelector('.tn-start-layout'));
  showTacticsRosterPage(panel, panel.querySelector('.tn-roster-tabs') ? page : 'start');
}

function syncCurrentEditor() {
  const editor = lineupPanelState.currentEditor;
  if (!editor) return;
  const raw = lineupPanelState.lastFixture[editor.side + 'Lineup'];
  const official = raw?.startXi?.length && !raw.previousFixture && !raw._inferredFromPlayerStats;
  const available = !!raw?.previousFixture && editor.previousId === raw.previousFixture.fixtureId;
  if (!available) editor.source = 'current';
  const previous = editor.source === 'previous';
  editor.panel.hidden = previous;
  if (editor.previousPanel) editor.previousPanel.hidden = !previous;
  editor.backdrop.querySelectorAll('.tn-source-toggle button').forEach(button => {
    button.disabled = button.dataset.source === 'previous' && !available;
    button.setAttribute('aria-pressed', String(button.dataset.source === editor.source));
  });
  editor.backdrop.querySelector('#tacticsNamesTitle').textContent =
    getTeamName(lineupPanelState.lastFixture, editor.side) + (previous ? ' · 지난 경기 명단' : ' · 오늘 경기 명단');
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
  panel.addEventListener('input', () => { editor.dirty = true; });
}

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

function stageCurrentRoster(editor, store) {
  const { side, fixtureId, panel, players, backdrop, separate } = editor;
  if (getActiveFixtureId() !== fixtureId) return;
  const roster = readRosterFields(panel, players);
  const { formation, startXi } = roster;
  const substitutes = panel.querySelector('[data-roster="bench"]') ? roster.substitutes
    : store[fixtureId]?.[side]?.currentLineup?.substitutes || [];
  const meta = backdrop.querySelector('.dp-manual-meta');
  const raw = lineupPanelState.lastFixture[side + 'Lineup'];
  if (raw?.previousFixture && !raw.previousFixture.includesSubstitutes && raw.substitutes?.some(sub =>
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

function saveCurrentRoster() {
  const editor = lineupPanelState.currentEditor;
  const { side, fixtureId, previousPanel } = editor;
  const store = readManualStore();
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
  if (!writeManualStore(store)) {
    editor.backdrop.querySelector('.dp-manual-meta').textContent = '저장하지 못했습니다. 브라우저 저장 공간을 확인한 뒤 다시 시도하세요.';
    return;
  }
  if (validPrevious && previousPanel.pendingSwaps) tacticsBenchState.changes.push(...previousPanel.pendingSwaps);
  closeTacticsNamesPanel();
  rerenderLineupPanels();
}
