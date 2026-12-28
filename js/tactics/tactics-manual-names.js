/**
 * [전술판 수동 명단: 즉시 적용 필드와 저장 필드 분리]
 * 경기 미연동 시 팀과 선수를 편집하고, 지난 경기 명단은 팀별로 선발과 벤치를 편집한다.
 * 경기 연동 후에는 lineup-current.js에서도 이 파일의 입력 행과 미니 피치를 사용한다.
 * 전술판은 팀별로 현재 표시 중인 명단을, 라인업 창은 한 팀의 두 경기 명단을 각각 편집한다.
 *
 * 처리 순서:
 *  1. 현재 수동 명단과 포메이션을 읽어 홈/원정 편집 폼을 만든다.
 *  2. 포메이션 변경은 공통 슬롯 매핑으로 기존 입력을 옮겨 선수별 입력이 임의로 뒤바뀌지 않게 한다.
 *  3. 팀 이름/색상은 테마 입력과 같은 state/입력기에 즉시 반영한다.
 *  4. 지난 경기에서 바꾼 선수는 현재 경기와 원본 경기 ID를 함께 확인해 수동 저장소에 반영한다.
 *
 * 닫기가 모든 필드의 취소를 뜻하지는 않는다. 팀 표시의 즉시 적용과 선수 폼 저장은 다른 경로이며,
 * 실제 경기 명단이 연결되면 lineup-render.js의 동기화가 수동 선수 명단을 대체한다.
 */
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [전술판 - 선수 이름 수동 입력] 경기 ID가 연동되지 않은 상태에서 홈/원정 탭으로 나눠
// 팀 이름·배경색·글자색(테마 탭과 실시간 연동) + 포지션별 선수 이름을 직접 입력.
// 포지션별 이름/번호는 "저장" 버튼을 눌러야 전술판에 반영되지만, 팀 이름/색상은 테마 탭의
// 색상 피커처럼 입력 즉시 commit된다(state.colors, window.colorMap 실제 input까지 동기화).
// 경기 ID가 로딩되면(applyLineupPanels) 포지션 이름은 즉시 사라지고, 이후 경기 ID를 지워도
// 복원되지 않는다(별도 저장소 없이 tacticsState.lineup에만 존재).
// lineup-manual-store.js/lineup-data.js(getFormationSlotLabels, dpEscape, getInputValue,
// DETAIL_DEFAULT_FORMATION), lineup-manual-modal.js(buildFormationOptionsHtml),
// theme.js(normalizeHex, window.colorMap)에 의존하지만 전부 클릭/입력 시점에만 호출되므로
// <script> 로드 순서는 무관하다.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** tacticsState.lineup의 해당 side가 이 모달로 저장된 수동 데이터인지. */
function tacticsIsManualLineupSide(side) {
  return !!tacticsState.lineup?.[side]?._manual;
}

/** side의 팀 컬러 기본값 — tacticsRenderTokens()의 fallback 색과 동일하게 맞춤. */
function tacticsTeamColorDefault(side, part) {
  if (part === 'Text') return '#ffffff';
  return side === 'home' ? '#3B82F6' : '#EF4444';
}

/** 모달 한 사이드 탭의 본문 HTML — 팀 이름/색상 + 포메이션 select + 슬롯별 번호/이름 입력 11행. */
function buildTacticsNamesSideFormHtml(side) {
  const toolbarFmSel = document.getElementById(side === 'home' ? 'tactics-home-fm' : 'tactics-away-fm');
  const currentSideLineup = tacticsState.lineup?.[side];
  const isManual = tacticsIsManualLineupSide(side);
  const previous = lineupPanelState.lastEffectiveData?.[side + 'Lineup'];
  if (previous?.previousFixture) return buildPreviousNamesForm(side, previous);
  if (lineupPanelState.lastFixture) return '';
  const formation = (isManual && currentSideLineup?.formation) || (toolbarFmSel?.value !== 'auto' && toolbarFmSel?.value) || currentSideLineup?.formation || DETAIL_DEFAULT_FORMATION;
  const labels = getFormationSlotLabels(formation);
  const players = isManual ? (currentSideLineup.players || []) : [];
  const teamName = state[`${side}Name`] || (side === 'home' ? 'HOME' : 'AWAY');
  const bgColor = state.colors[`${side}Bg`] || tacticsTeamColorDefault(side, 'Bg');
  const textColor = state.colors[`${side}Text`] || tacticsTeamColorDefault(side, 'Text');

  const settings = `<div class="dp-manual-help">팀 이름과 색상은 즉시 반영됩니다. 선수 이름을 비우면 포지션이 표시됩니다.</div>
    <div class="dp-form-stack">
      <div class="tn-team-row">
        <label class="tn-name-group">
          <span class="tn-swatch-label">팀명</span>
          <input class="dp-input tn-teamname-input" value="${dpEscape(teamName)}" placeholder="${side === 'home' ? 'HOME' : 'AWAY'}" />
        </label>
        <label class="tn-swatch-group" title="배경색">
          <span class="tn-swatch-label">배경</span>
          <span class="tn-swatch" style="background:${dpEscape(bgColor)};">
            <input type="color" class="tn-color-bg" value="${dpEscape(bgColor)}" />
          </span>
        </label>
        <label class="tn-swatch-group" title="글자색">
          <span class="tn-swatch-label">글자</span>
          <span class="tn-swatch" style="background:${dpEscape(textColor)};">
            <input type="color" class="tn-color-text" value="${dpEscape(textColor)}" />
          </span>
        </label>
      </div>
      ${tacticsNamesFormationField(side, formation)}
    </div>`;
  return tacticsRosterPages(side, labels, players, isManual ? currentSideLineup.bench || [] : [], true, settings);
}

/** 팀 이름 입력 — 입력 즉시(키 입력마다) state에 반영하고 점수판을 다시 그린다. 테마 탭 수동모드 인풋도 동기화. */
function tacticsCommitTeamName(side, name) {
  state[`${side}Name`] = name;
  document.querySelector(`.tn-tab[data-side="${side}"] strong`).textContent = name || side.toUpperCase();
  const mirror = document.getElementById(side === 'home' ? 'manualHomeName' : 'manualAwayName');
  if (mirror) mirror.value = name;
  if (typeof render === 'function') render();
  if (typeof persist === 'function') persist();
}

/**
 * 팀 배경/글자색 변경 commit — state.colors + 테마 탭의 실제 색상 피커(window.colorMap)까지
 * 그대로 동기화해서, 이 모달에서 바꾼 색이 테마 탭에도 같이 반영되도록 한다.
 * 전술판 바둑알은 CSS 변수가 아니라 state.colors를 직접 읽어 그리므로 tacticsRenderTokens()로 즉시 재렌더.
 */
function tacticsCommitTeamColor(side, part, value) {
  const key = `${side}${part}`; // homeBg | homeText | awayBg | awayText
  const normalized = (typeof normalizeHex === 'function' && normalizeHex(value)) || value;
  if (!normalized) return;
  state.colors[key] = normalized;

  const entry = (window.colorMap || []).find(([, mappedKey]) => mappedKey === key);
  if (entry) {
    const [colorInputId, , cssVar] = entry;
    if (typeof setCSS === 'function') setCSS(cssVar, normalized);
    const colorInput = document.getElementById(colorInputId);
    if (colorInput) colorInput.value = normalized;
    const hexInput = document.getElementById(colorInputId + 'Hex');
    if (hexInput) hexInput.value = normalized;
  }

  state.teamColorOverride = true;
  state.teamColorOverrideFixtureId = (typeof getLastFixtureId === 'function') ? getLastFixtureId() : null;
  saveFixtureTeamColors();

  if (typeof persist === 'function') persist();
  if (typeof render === 'function') render();
  document.dispatchEvent(new CustomEvent('theme:colors-changed', { detail: { key } }));
  // 경기 ID가 없는 상태라 lineup-render.js의 theme:colors-changed 리스너가 early-return하므로 직접 재렌더.
  if (typeof tacticsRenderTokens === 'function') tacticsRenderTokens();
}

/** 모달 본문 전체 렌더 — 홈/원정 패널을 둘 다 DOM에 마운트해두고 탭은 표시 여부만 토글한다. */
function renderTacticsNamesPanel() {
  const content = document.getElementById('tacticsNamesContent');
  if (!content) return;
  content.innerHTML = `
    <div data-tn-side-panel="home">${buildTacticsNamesSideFormHtml('home')}</div>
    <div data-tn-side-panel="away" style="display:none;">${buildTacticsNamesSideFormHtml('away')}</div>
  `;
  content.querySelectorAll('[data-tn-side-panel]').forEach(bindTacticsNamesSide);
}

/**
 * 한 팀의 명단 출처에 맞춰 폼과 이벤트를 연결한다.
 * 폴링으로 한쪽만 발표됐을 때도 이 함수를 다시 사용한다. 상대 팀의 입력 행을 교체하지 않아
 * 아직 저장하지 않은 선수 이름과 드래그 순서가 남는다.
 */
function bindTacticsNamesSide(panel) {
  const side = panel.dataset.tnSidePanel;
  if (lineupPanelState.lastEffectiveData?.[side + 'Lineup']?._currentLineup) {
    fillCurrentRoster({ side, fixtureId: getActiveFixtureId(), separate: true,
      backdrop: panel.closest('#tacticsNamesBackdrop') }, panel, 'saved');
  }
  panel.insertAdjacentHTML('afterbegin', coachField(side));
  panel.querySelectorAll('.tn-swap-layout').forEach(bindTacticsSwap);
  panel.querySelectorAll('.tn-start-layout').forEach(bindTacticsNamesPitch);
}

/** 탭 전환 — 버튼 활성 표시 + 해당 side 패널만 보이게. */
function setTacticsNamesTab(side) {
  document.querySelectorAll('.tn-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.side === side);
    btn.setAttribute('aria-pressed', String(btn.dataset.side === side));
  });
  document.querySelector('#tacticsNamesBackdrop .dp-manual-body').scrollTop = 0;
  document.querySelectorAll('[data-tn-side-panel]').forEach(panel => {
    panel.style.display = panel.dataset.tnSidePanel === side ? '' : 'none';
  });
}

/**
 * 편집 중인 명단과 새로 받은 명단을 팀별로 비교한다. 같은 경기라도 두 팀의 발표 시각은 다르다.
 * 예를 들어 원정 선발만 발표되면 원정의 임시 교체 기록은 버리되 홈 입력란은 그대로 둔다.
 * 입력 중인 값은 아직 저장소에 없으므로 양쪽을 다시 만들면 홈에서 작성한 내용까지 잃는다.
 *
 * 비교할 때는 지난 선발의 경기 ID와 벤치 편집 가능 여부를 함께 본다. 지난 선발이 그대로여도
 * 이번 경기의 벤치만 먼저 도착하면 지난 벤치를 편집하던 화면을 바꿔야 한다.
 * 다른 경기를 열었거나 편집할 팀이 하나도 남지 않았을 때만 창 전체를 닫는다.
 *
 * 새 입력란은 전술판 갱신 후의 자료로 만들어야 하므로 여기서는 변경된 팀을 기억한 함수를
 * 반환한다. 호출자는 마지막 경기와 표시용 명단을 갱신한 뒤 이 함수를 실행한다.
 */
function tacticsSyncPreviousSource(next) {
  const current = lineupPanelState.lastFixture;
  const changedFixture = getFixtureIdFromData(current) !== getFixtureIdFromData(next);
  const changed = [];
  for (const side of ['home', 'away']) {
    const key = side + 'Lineup';
    if (!changedFixture && current?.[key]?.previousFixture?.fixtureId === next?.[key]?.previousFixture?.fixtureId
        && canEditPreviousBench(current?.[key]) === canEditPreviousBench(next?.[key])) continue;
    changed.push(side);
    if (typeof tacticsBenchState !== 'undefined' && current?.[key]?.previousFixture) {
      tacticsBenchState.changes = tacticsBenchState.changes.filter(change => change.side !== side);
    }
  }
  if (lineupPanelState.manualModal?.other && changedFixture) closeManualPanel();
  if (lineupPanelState.currentEditor) {
    if (changedFixture) closeTacticsNamesPanel();
    else return syncCurrentEditor;
    return;
  }
  if (!changed.length || !isTacticsNamesPanelOpen()) return;
  if (changedFixture || !next) {
    closeTacticsNamesPanel();
    return;
  }
  // 이전 패널의 바깥 속성만 복사한다. 새로 만든 자식 요소에는 기존 드래그·키보드
  // 이벤트가 이어지지 않으므로 해당 팀의 교체 목록과 미니 피치에 다시 연결한다.
  return () => {
    const backdrop = document.getElementById('tacticsNamesBackdrop');
    if (!isTacticsNamesPanelOpen()) return;
    const active = backdrop.querySelector('.tn-tab.active')?.dataset.side;
    for (const side of changed) {
      const panel = backdrop.querySelector(`[data-tn-side-panel="${side}"]`);
      const fresh = panel.cloneNode(false);
      fresh.innerHTML = buildTacticsNamesSideFormHtml(side);
      panel.replaceWith(fresh);
      bindTacticsNamesSide(fresh);
    }
    const sides = tacticsEditableSides();
    if (!sides.length) return closeTacticsNamesPanel();
    syncTacticsNamesTabs(backdrop, sides);
    if (!sides.includes(active)) setTacticsNamesTab(sides[0]);
    fitTacticsNamesPanel(backdrop);
  };
}

function tacticsEditableSides() {
  const fixture = lineupPanelState.lastFixture;
  return ['home', 'away'].filter(side => {
    const team = lineupPanelState.lastEffectiveData?.[side + 'Lineup'];
    return !fixture || team?.previousFixture || team?._currentLineup;
  });
}

function tacticsSyncManualNamesButtonState() {
  const btn = document.getElementById('btn-tactics-manual-names');
  if (!btn) return;
  btn.disabled = !tacticsEditableSides().length;
  btn.title = btn.disabled ? '공식 라인업이 연동된 팀은 수정할 수 없습니다.'
    : lineupPanelState.lastFixture ? '선발과 벤치 명단을 편집합니다.'
    : '경기 ID가 없을 때 포지션별로 선수 이름을 직접 입력합니다.';
}

const TACTICS_VISIBLE_BENCH_ROWS = 12;

// 두 팀의 탭 중 최대 높이를 사용하되 벤치는 화면에 표시할 행까지만 측정한다.
function fitTacticsNamesPanel(backdrop, keepHeight = false) {
  const modal = backdrop.querySelector('.dp-manual-modal');
  const form = backdrop.querySelector('#tacticsNamesForm');
  form.style.setProperty('--tn-bench-limit', TACTICS_VISIBLE_BENCH_ROWS);
  form.querySelectorAll('.tn-swap-layout').forEach(layout => renderTacticsSwap(layout.closest('[data-tn-side-panel]')));
  modal.classList.add('tn-measure');
  const height = modal.offsetHeight;
  const bodyHeight = form.offsetHeight;
  modal.classList.remove('tn-measure');
  // 전술판은 두 팀을 같은 격자에 겹쳐 한 번에 잰다. 경기별 편집기는 비활성 팀이
  // 문서에서 분리되어 있으므로 그 팀이 연결돼 있을 때 측정한 높이와 비교한다.
  const editor = lineupPanelState.currentEditor;
  if (editor && !keepHeight) editor.height = height + 1;
  if (!keepHeight) modal.style.setProperty('--tn-modal-height', Math.max(height + 1, editor?.other?.height || 0) + 'px');
  form.style.setProperty('--tn-natural-height', bodyHeight + 'px');
}

/**
 * 편집창 위쪽의 홈/원정 팀 탭을 현재 경기 기준으로 다시 그린다.
 *
 * 처리 순서:
 *   1) 편집할 수 없는 팀의 탭은 비활성화한다.
 *   2) 팀 컬러를 탭 색 막대에 반영하고 팀 로고, 홈/원정 표시, 팀 이름을 넣는다.
 *   3) 선발 명단이 있으면 그 출처(오늘 경기/지난 경기/공식 명단)를 덧붙인다.
 *
 * 참고:
 *   - 로고(.tn-tab-logo)는 같이보기 하단 편집창에서만 보인다(css/watch.css). 다른 화면은 기존처럼 숨긴다.
 *   - 로고 주소가 없으면(수동 모드 등) 로고 없이 이름만 넣는다.
 *
 * @param {HTMLElement} backdrop 탭이 들어 있는 편집창.
 * @param {Array<'home'|'away'>} sides 편집할 수 있는 팀.
 */
function syncTacticsNamesTabs(backdrop, sides) {
  backdrop.querySelectorAll('.tn-tab').forEach(tab => {
    const side = tab.dataset.side;
    tab.disabled = !sides.includes(side);
    const team = lineupPanelState.lastFixture ? getTeamName(lineupPanelState.lastFixture, side) : state[side + 'Name'];
    syncPositionLabelColors(side);
    const logo = state[side + 'Logo'] ? `<img class="tn-tab-logo" src="${dpEscape(state[side + 'Logo'])}" alt="">` : '';
    tab.innerHTML = `${logo}<span>${side === 'home' ? '홈' : '원정'}</span><strong>${dpEscape(team || side.toUpperCase())}</strong>`;
    const roster = lineupPanelState.lastEffectiveData?.[side + 'Lineup'];
    if (roster?.startXi?.length) {
      const label = roster._currentLineup ? '오늘 경기' : roster.previousFixture ? '지난 경기' : '공식 명단';
      tab.insertAdjacentHTML('beforeend', `<small>${label}</small>`);
    }
  });
}

/**
 * 전술판과 오늘 명단이 공유하는 모달을 현재 전체화면 범위 안에 연다.
 * @returns {HTMLElement|undefined} 탭과 본문을 채울 배경 요소. 해당 화면에 모달이 없으면 undefined를 반환한다.
 */
function showTacticsNamesBackdrop() {
  const backdrop = document.getElementById('tacticsNamesBackdrop');
  if (!backdrop) return;
  // 전술판 전체화면 중이면 모달을 전체화면 요소(.tactics-viewport) 안으로 옮긴다 — body에 있으면
  // 전체화면 요소 바깥이라 화면에 안 보이고, 전체화면을 풀어야만 나타나던 버그(태블릿에서 발견).
  // 전체화면이 아니면 원래 자리(body)로 되돌린다.
  const fsEl = document.fullscreenElement;
  const host = fsEl ? (fsEl.querySelector('.tactics-viewport') || fsEl) : document.body;
  if (backdrop.parentElement !== host) host.appendChild(backdrop);
  backdrop.classList.add('open');
  backdrop.setAttribute('aria-hidden', 'false');
  return backdrop;
}

/**
 * 전술판의 선수 입력 버튼에서 연다. 공식 명단으로 확정된 팀은 전술판 이름 덮어쓰기를 허용하지 않는다.
 * @param {'home'|'away'} [preferredSide] 처음 열 팀. 편집할 수 없으면 허용된 첫 팀을 연다.
 * @param {'start'|'bench'} [page] 벤치에서 진입하면 해당 팀의 후보 목록을 바로 표시한다.
 */
function openTacticsNamesPanel(preferredSide, page = 'start') {
  const sides = tacticsEditableSides();
  if (!sides.length) return;
  const backdrop = showTacticsNamesBackdrop();
  backdrop.querySelector('.dp-manual-meta').textContent = lineupPanelState.lastFixture
    ? '각 팀에 표시 중인 명단을 편집합니다. 공식 명단이 발표되면 자동으로 전환됩니다.'
    : '경기 ID가 연동되면 입력한 이름은 사라집니다.';
  renderTacticsNamesPanel();
  // 같이보기에서 연 경우 전술판이 아니라 방송 명단을 고치는 창이므로 제목을 바꾼다.
  if (document.body.classList.contains('watch-active')) backdrop.querySelector('#tacticsNamesTitle').textContent = '명단 편집';
  syncTacticsNamesTabs(backdrop, sides);
  setTacticsNamesTab(sides.includes(preferredSide) ? preferredSide : sides[0]);
  if (page === 'bench') showTacticsRosterPage(backdrop.querySelector(`[data-tn-side-panel="${preferredSide}"]`), page);
  fitTacticsNamesPanel(backdrop);
}

/** 모달 닫기. 포지션별 선수 이름/번호는 저장(저장 버튼) 전이면 버려지지만,
 * 팀 이름/배경색/글자색은 입력 즉시 commit되므로 모달을 그냥 닫아도 유지된다. */
function closeTacticsNamesPanel() {
  const backdrop = document.getElementById('tacticsNamesBackdrop');
  if (!backdrop) return;
  if (!switchingRosterTeam) rosterInputDirty = false;
  if (lineupPanelState.currentEditor) {
    lineupPanelState.currentEditor = null;
    backdrop.classList.remove('is-draft');
    delete backdrop.querySelector('.tn-tabs').dataset.rosterTeams;
    backdrop.querySelector('.tn-draft-actions')?.remove();
    backdrop.querySelector('#tacticsNamesTitle').textContent = '전술판 명단 편집';
    backdrop.querySelector('#tacticsNamesSave').textContent = '저장';
    backdrop.querySelector('#tacticsNamesReset').hidden = false;
  }
  backdrop.classList.remove('open');
  backdrop.setAttribute('aria-hidden', 'true');
  document.getElementById('tacticsNamesContent')?.replaceChildren();
}

function isTacticsNamesPanelOpen() {
  const backdrop = document.getElementById('tacticsNamesBackdrop');
  return !!(backdrop && backdrop.classList.contains('open'));
}

/**
 * 비워둔 번호칸의 기본값(슬롯 인덱스+1)을 채운다. 그 기본값을 다른 칸에서 이미 명시적으로
 * 쓰고 있으면 충돌을 피해 미사용 번호 중 가장 작은 값으로 대체한다.
 */
function resolveTacticsNumberDefaults(rawNumbers) {
  const claimedNumbers = new Set();
  return rawNumbers.map((entered, index) => {
    if (entered) {
      const explicit = Number(entered);
      if (!Number.isFinite(explicit) || explicit < 0) return null;
      if (!claimedNumbers.has(explicit)) {
        claimedNumbers.add(explicit);
        return explicit;
      }
      // 같은 번호가 중복 입력된 경우 미사용 번호로 대체
      let candidate = 1;
      while (claimedNumbers.has(candidate)) candidate += 1;
      claimedNumbers.add(candidate);
      return candidate;
    }
    let candidate = index + 1;
    while (claimedNumbers.has(candidate)) candidate += 1;
    claimedNumbers.add(candidate);
    return candidate;
  });
}

/** 폼의 한 side 입력값 → TACTICS_MOCK_LINEUP과 같은 shape의 players 배열. */
function extractTacticsNamesSideFromForm(form, side, formation) {
  const labels = getFormationSlotLabels(formation);
  const rawNumbers = labels.map((_, index) => getInputValue(form.elements[`tn-number-${side}-${index}`]?.value));
  const resolvedNumbers = resolveTacticsNumberDefaults(rawNumbers);

  return labels.map((label, index) => {
    const name = getInputValue(form.elements[`tn-name-${side}-${index}`]?.value);
    return {
      _benchKey: 'start:' + index,
      name, nameKo: name || label,
      number: resolvedNumbers[index],
      pos: label,
      _isReal: !!name,
      _manual: true,
      _enteredName: name,
      _enteredNumber: rawNumbers[index],
    };
  });
}

// 두 페이지를 함께 유지해 탭을 이동해도 저장 전 입력과 선수별 원본 키를 보존한다.
function tacticsRosterRow(side, bench, index, label, player) {
  const prefix = bench ? 'tn-bench' : 'tn';
  const name = player?._enteredName ?? player?.nameKo ?? player?.name ?? '';
  const number = player?._enteredNumber ?? player?.number ?? '';
  return `<div class="dp-manual-row tn-player" data-key="${dpEscape(player?._benchKey || '')}">
    ${bench
      ? `<button type="button" class="dp-slot-label tn-bench-rank" aria-pressed="false" title="순번을 끌거나 두 순번을 눌러 맞바꾸세요." aria-label="벤치 ${index + 1}번 순서 변경">${index + 1}</button>`
      : `<div class="dp-slot-label" data-slot-index="${index}">${dpEscape(label)}</div>`}
    <input class="dp-input" name="${prefix}-number-${side}-${index}" value="${dpEscape(number)}" placeholder="번호" aria-label="${dpEscape(label)} 번호" />
    <input class="dp-input" name="${prefix}-name-${side}-${index}" value="${dpEscape(name)}" placeholder="선수 이름" aria-label="${dpEscape(label)} 선수 이름" />
    ${bench ? '<button type="button" class="tn-remove" title="벤치에서 삭제" aria-label="벤치에서 삭제">×</button>' : ''}
  </div>`;
}

// 명단 입력 중에는 저장 전 입력값으로 피치를 그린다. 선발 행을 옮길 때 원본 키도 함께 이동한다.
function renderTacticsNamesPitch(panel) {
  const grid = panel.namesGrid;
  const rows = [...panel.querySelectorAll('[data-roster="start"] .tn-player')];
  const names = rows.map(row => row.querySelectorAll('input')[1].value.trim());
  const numbers = rows.map(row => row.querySelector('input').value.trim());
  const resolved = lineupPanelState.lastFixture ? numbers : resolveTacticsNumberDefaults(numbers);
  grid.players = names.map((name, i) => ({ name, number: resolved[i] ?? '' }));
  grid.slotPlayerIds = rows.map((_, i) => i);
  panel.querySelector('.tn-pitch').innerHTML = buildManualGridPitchHtml(grid);
}

function arrangeTacticsStarters(panel, rows, formation) {
  if (panel.currentEditor) panel.currentEditor.dirty = true;
  const grid = panel.namesGrid;
  grid.formation = formation;
  grid.changed = true;
  delete grid.selectedSlot;
  const labels = getFormationSlotLabels(formation);
  const list = panel.querySelector('[data-roster="start"] .dp-manual-grid');
  rows.forEach((row, i) => {
    row.dataset.slotIndex = i;
    const label = row.querySelector('.dp-slot-label');
    label.dataset.slotIndex = i;
    label.textContent = labels[i];
    row.querySelectorAll('input').forEach((input, column) => {
      input.name = input.name.replace(/-\d+$/, '-' + i);
      input.setAttribute('aria-label', labels[i] + (column ? ' 선수 이름' : ' 번호'));
    });
    list.append(row);
  });
  renderTacticsNamesPitch(panel);
}

function bindTacticsNamesPitch(layout) {
  const panel = layout.closest('[data-tn-side-panel]');
  const side = panel.dataset.tnSidePanel;
  const select = panel.querySelector('.tn-formation-select');
  const grid = panel.namesGrid = { side, formation: select.value, fullFormRows: true };
  const rows = () => [...layout.querySelectorAll('.tn-player')];
  // 벤치에서 선수를 올린 자리도 기존 선발의 배치 키를 유지해 임시 교체가 중복 적용되지 않게 한다.
  const original = panel.originalLineup || lineupPanelState.lastEffectiveData?.[side + 'Lineup'];
  const starters = original?.previousFixture ? buildTacticsPlayers(original) : [];
  rows().forEach((row, i) => {
    row.dataset.slotIndex = i;
    row.dataset.origin = starters[i]?._benchKey || '';
  });
  select.addEventListener('change', () => {
    const moved = remapLineupFormationSlots(grid.formation, select.value, rows());
    arrangeTacticsStarters(panel, moved, select.value);
  });
  layout.addEventListener('input', () => renderTacticsNamesPitch(panel));
  bindRosterPitch(layout, () => grid, (from, to) => {
    if (from === to) return;
    const moved = rows();
    [moved[from], moved[to]] = [moved[to], moved[from]];
    arrangeTacticsStarters(panel, moved, grid.formation);
  });
  renderTacticsNamesPitch(panel);
}

function tacticsNamesFormationField(side, formation) {
  return `<label class="dp-field tn-fm-field"><span class="dp-field-label">포메이션</span>
    <select class="dp-select tn-formation-select" data-side="${side}">${buildFormationOptionsHtml(formation)}</select>
  </label>`;
}

function tacticsRosterPages(side, labels, players, bench, editable = true, settings = '') {
  const starters = labels.map((label, i) => tacticsRosterRow(side, false, i, label, players[i])).join('');
  const columns = label => `<div class="tn-head"><span>${label}</span><span>등번호</span><span>선수 이름</span></div>`;
  const startPage = `<div data-roster="start">${settings}
    <div class="tn-start-layout">
      <div class="tn-starters">${columns('포지션')}<div class="dp-manual-grid">${starters}</div></div>
      <div class="tn-pitch"></div>
    </div></div>`;
  if (!editable) return startPage;
  return `<div class="tn-roster-tabs">
      <button type="button" data-page="start" aria-pressed="true">선발</button>
      <button type="button" data-page="bench" aria-pressed="false">벤치</button>
      <button type="button" data-page="swap" aria-pressed="false">⇄&nbsp; 교체</button>
      <select class="dp-manual-secondary tn-restore" data-obs-select-width="content" aria-label="삭제 선수 복원" hidden></select>
    </div>
    ${startPage}
    <div data-roster="bench" hidden>
      ${columns('순번')}
      <div class="dp-manual-grid">${bench.map((player, i) => tacticsRosterRow(side, true, i, i + 1, player)).join('')}</div>
      <button type="button" class="dp-manual-secondary tn-add">+ 벤치 선수 추가</button>
    </div>
    <div data-roster="swap" hidden>
      <div class="dp-manual-help">같은 명단 안에서도, 선발과 벤치 사이에서도 두 선수를 맞바꿀 수 있습니다. 터치는 ⠿을 끌고, 키보드는 두 선수를 Enter로 선택하세요.</div>
      <div class="tn-swap-layout">
        <strong>선발</strong><strong>벤치</strong>
        <div data-column="start"></div><div data-column="bench"></div>
      </div>
    </div>`;
}

function showTacticsRosterPage(panel, page) {
  panel.querySelectorAll('[data-page]').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.page === page)));
  panel.querySelectorAll('[data-roster]').forEach(list => { list.hidden = list.dataset.roster !== page; });
  if (page === 'swap') renderTacticsSwap(panel);
}

// 입력 중인 값으로 두 열을 그린다. 벤치의 빈 입력칸은 교체 대상에서 제외한다.
function renderTacticsSwap(panel) {
  const layout = panel.querySelector('.tn-swap-layout');
  for (const column of layout.querySelectorAll('[data-column]')) {
    const role = column.dataset.column;
    const rows = panel.querySelectorAll(`[data-roster="${role}"] .tn-player`);
    const top = column.scrollTop;
    column.innerHTML = Array.from(rows, (row, index) => {
      const [number, name] = row.querySelectorAll('input');
      const pos = role === 'start' ? row.querySelector('.dp-slot-label').textContent : '';
      if (!pos && !name.value.trim()) return '';
      return `<div class="dp-grid-row" data-index="${index}" role="button" tabindex="0" aria-pressed="false">
        <span class="dp-grid-handle" aria-hidden="true">⠿</span>
        ${pos ? `<span class="dp-grid-slot-label">${dpEscape(pos)}</span>` : ''}
        <span class="tn-shirt">${dpEscape(number.value || '–')}</span>
        <span class="tn-swap-name" title="${dpEscape(name.value)}">${dpEscape(name.value || '빈 자리')}</span>
      </div>`;
    }).join('') || '<div class="dp-manual-help">벤치 탭에서 선수를 추가하세요.</div>';
    column.scrollTop = top;
  }
}

/**
 * 삭제한 선수의 원본 키, 입력 당시 정보와 순번을 보관한다. 지난 경기의 원본 응답은 다음 폴링에도
 * 다시 오므로 행만 없애면 선수가 되살아난다. 저장할 때 삭제 목록도 전달해 합성 단계에서 제외한다.
 * @param {HTMLElement} panel 팀과 경기 출처가 같은 편집 영역. 복원 목록을 다른 탭과 공유하지 않는다.
 * @param {HTMLElement} list 순번을 다시 매길 벤치 입력 행의 부모 요소
 */
function bindBenchRemoval(panel, list) {
  const side = panel.dataset.tnSidePanel;
  const saved = getManualSideData(getActiveFixtureId(), side);
  const editor = panel.currentEditor;
  const previous = panel.originalLineup || lineupPanelState.beforeSubstitutions?.[side + 'Lineup'];
  let removed = [];
  if (editor) removed = editor.removed || [];
  else if (previous?.previousFixture && previous.previousFixture.fixtureId === saved?.previousNames?.fixtureId) {
    removed = saved.previousNames.removed || [];
  }
  panel.removed = removed.slice();
  const restore = panel.querySelector('.tn-restore');
  function refresh() {
    restore.hidden = !panel.removed.length;
    const label = new Option(`삭제 선수 복원 (${panel.removed.length})`, '', true, true);
    label.hidden = true;
    restore.replaceChildren(label);
    panel.removed.forEach(({ player }, index) => {
      restore.add(new Option([player.number, getPrefillName(player)].filter(Boolean).join(' '), String(index)));
    });
    Array.from(list.children).forEach((row, index) => {
      const rank = row.querySelector('.tn-bench-rank');
      rank.textContent = index + 1;
      rank.setAttribute('aria-label', `벤치 ${index + 1}번 순서 변경`);
      row.querySelectorAll('input').forEach((input, column) => {
        input.name = input.name.replace(/-\d+$/, '-' + index);
        input.setAttribute('aria-label', (index + 1) + (column ? ' 선수 이름' : ' 번호'));
      });
    });
  }
  function changed() {
    if (editor) editor.dirty = true;
    panel.benchReordered = true;
    refresh();
    fitTacticsNamesPanel(panel.closest('#tacticsNamesBackdrop'), true);
  }
  list.addEventListener('click', event => {
    const row = event.target.closest('.tn-remove')?.closest('.tn-player');
    if (!row) return;
    const [number, name] = row.querySelectorAll('input');
    const key = row.dataset.key;
    const original = editor?.players.get(key) || previous?.substitutes?.find(p => tacticsBenchPlayerKey(p) === key);
    const value = name.value.trim();
    const player = value === name.defaultValue.trim() && original ? copyRosterPlayer(original)
      : { name: value, playerId: null, _manual: true };
    player.number = number.value.trim();
    if (value || original) panel.removed.push({
      key, player, index: Array.from(list.children).indexOf(row), originalName: name.defaultValue,
    });
    row.remove();
    changed();
  });
  restore.addEventListener('change', () => {
    if (!restore.value) return;
    const [item] = panel.removed.splice(Number(restore.value), 1);
    // 오늘 명단은 다시 열 때 행마다 새 키를 부여한다. 예전 키를 재사용하면 다른 선수와 충돌한다.
    // 지난 경기에서는 같은 선수를 원본 응답에서 다시 찾아야 하므로 삭제 전 키를 복원한다.
    const key = editor ? newTacticsBenchKey() : item.key;
    if (editor) editor.players.set(key, item.player);
    const ref = list.children[item.index];
    const html = tacticsRosterRow(side, true, item.index, item.index + 1,
      { _benchKey: key, number: item.player.number, name: getPrefillName(item.player) });
    if (ref) ref.insertAdjacentHTML('beforebegin', html);
    else list.insertAdjacentHTML('beforeend', html);
    const row = ref ? ref.previousElementSibling : list.lastElementChild;
    row.dataset.origin = key;
    if (!editor && previous?.previousFixture) {
      const [number, name] = row.querySelectorAll('input');
      const value = name.value;
      name.defaultValue = key.startsWith('added:') ? '' : item.originalName;
      name.value = value;
      const shirt = number.value;
      number.defaultValue = '';
      number.value = shirt;
    }
    changed();
    showTacticsRosterPage(panel, 'bench');
    row.scrollIntoView({ block: 'nearest' });
  });
  refresh();
}

/**
 * 순번 버튼 두 개를 선택하거나 첫 버튼을 두 번째 행까지 끌어 두 선수만 맞바꾼다.
 * 포인터 캡처 중에는 이동 이벤트의 target이 처음 누른 버튼에 고정된다. 실제 목적지는
 * elementFromPoint로 찾고, 포인터를 놓기 전에 취소되면 강조와 이동 효과만 해제한다.
 */
function bindBenchRanks(panel) {
  const list = panel.querySelector('[data-roster="bench"] .dp-manual-grid');
  bindBenchRemoval(panel, list);
  let drag, selected;
  function select(button) {
    selected?.setAttribute('aria-pressed', 'false');
    selected = button;
    selected?.setAttribute('aria-pressed', 'true');
  }
  function swap(first, second) {
    select(null);
    swapTacticsRosterRows(panel, first.closest('.tn-player'), second.closest('.tn-player'));
    second.focus({ preventScroll: true });
  }
  list.addEventListener('click', event => {
    const button = event.target.closest('.tn-bench-rank');
    if (!button) return;
    if (selected?.isConnected && selected !== button) swap(selected, button);
    else select(selected ? null : button);
  });
  list.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !selected) return;
    event.preventDefault();
    event.stopPropagation();
    select(null);
  });
  list.addEventListener('pointerdown', event => {
    const button = event.target.closest('.tn-bench-rank');
    if (!button || event.button !== 0 || drag) return;
    drag = { button, row: button.closest('.tn-player'), id: event.pointerId, x: event.clientX, y: event.clientY };
    button.setPointerCapture(event.pointerId);
  });
  list.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id || (!drag.moved && Math.abs(event.clientY - drag.y) < 4)) return;
    drag.moved = true;
    moveRosterDragRow(drag.row, event.clientX - drag.x, event.clientY - drag.y);
    select(drag.button);
    drag.target?.classList.remove('is-drop-target');
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest('.tn-player');
    drag.target = row && list.contains(row) && !row.contains(drag.button) ? row : null;
    drag.target?.classList.add('is-drop-target');
  });
  function finish(event) {
    if (event.pointerId !== drag?.id) return;
    const { button, target, moved, row } = drag;
    row.classList.remove('is-dragging');
    row.style.translate = '';
    drag = null;
    if (!moved) return;
    target?.classList.remove('is-drop-target');
    select(null);
    if (event.type !== 'pointerup') return;
    // 포인터 캡처로 드래그 직후 원래 버튼에 전달되는 클릭은 새 선택으로 처리하지 않는다.
    const ignore = e => e.stopImmediatePropagation();
    button.addEventListener('click', ignore, { once: true });
    setTimeout(() => button.removeEventListener('click', ignore), 0);
    if (target) swap(button, target.querySelector('.tn-bench-rank'));
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) list.addEventListener(type, finish);
}

/**
 * 교체 탭의 행은 입력 탭에 있는 선수의 미리보기다. 행의 열과 인덱스로 실제 입력란을 찾아
 * 선발과 벤치를 맞바꾼 뒤 미니 피치와 미리보기를 그린다. 마우스와 키보드가 이 경로를 공유한다.
 * 화면의 두 행만 바꾸면 저장할 때 입력란에서 교체 전 명단을 다시 읽게 된다.
 */
function bindTacticsSwap(layout) {
  let drag;
  const panel = layout.closest('[data-tn-side-panel]');
  bindBenchRanks(panel);
  // 전술판 임시 교체로 선발이 벤치에 있어도 벤치의 원래 자리 키로 순서를 저장한다.
  const original = panel.originalLineup || lineupPanelState.lastEffectiveData?.[panel.dataset.tnSidePanel + 'Lineup'];
  panel.querySelectorAll('[data-roster="bench"] .tn-player').forEach((row, i) => {
    row.dataset.origin = original?.substitutes?.[i]?._previousKey || row.dataset.key;
  });
  const swap = (row, target) => {
    const field = item => panel.querySelectorAll(`[data-roster="${item.parentElement.dataset.column}"] .tn-player`)[item.dataset.index];
    const [starter, sub] = row.parentElement.dataset.column === 'start' ? [row, target] : [target, row];
    swapTacticsRosterRows(panel, field(starter), field(sub));
    renderTacticsNamesPitch(panel);
    renderTacticsSwap(panel);
  };
  layout.addEventListener('keydown', e => {
    const row = e.target.closest('.dp-grid-row');
    if (!row || drag || !['Enter', ' ', 'Escape'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    // 열에 관계없이 두 번째 선수를 고르면 맞바꾼다. 같은 행이나 Esc는 선택만 푼다.
    // 키를 누르고 있을 때 새로 그린 행까지 연달아 선택하지 않도록 위에서 반복 입력을 거른다.
    const selected = layout.querySelector('[aria-pressed="true"]');
    selected?.setAttribute('aria-pressed', 'false');
    if (e.key === 'Escape' || selected === row) return;
    if (!selected) {
      row.setAttribute('aria-pressed', 'true');
      return;
    }
    // 교체 후 행은 새 DOM으로 바뀐다. 두 번째로 고른 위치를 기억해 그 자리로 초점을 돌리고,
    // 빈칸이 되어 행이 사라졌다면 같은 열에서 아직 선택 가능한 첫 행을 찾는다.
    const column = row.parentElement;
    const index = row.dataset.index;
    swap(selected, row);
    (column.querySelector(`[data-index="${index}"]`) || column.querySelector('.dp-grid-row'))?.focus();
  });
  const targetAt = e => {
    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest('.dp-grid-row');
    return row && layout.contains(row) && row !== drag.row ? row : null;
  };
  layout.addEventListener('pointerdown', e => {
    const row = e.target.closest('.dp-grid-row');
    if (!row || drag || e.button !== 0 || (e.pointerType !== 'mouse' && !e.target.closest('.dp-grid-handle'))) return;
    e.preventDefault();
    layout.setPointerCapture(e.pointerId);
    const r = row.getBoundingClientRect();
    drag = { row, id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
  });
  layout.addEventListener('pointermove', e => {
    if (drag?.id !== e.pointerId) return;
    const rect = layout.getBoundingClientRect();
    const scale = rect.width / layout.offsetWidth;
    if (!drag.ghost) {
      const ghost = drag.ghost = drag.row.cloneNode(true);
      ghost.classList.add('tn-ghost', 'is-dragging');
      ghost.style.width = drag.row.offsetWidth + 'px';
      layout.append(ghost);
      drag.row.classList.add('tn-origin');
    }
    drag.ghost.style.left = (e.clientX - rect.left - drag.dx) / scale + 'px';
    drag.ghost.style.top = (e.clientY - rect.top - drag.dy) / scale + 'px';
    const target = targetAt(e);
    drag.target?.classList.remove('is-drop-target');
    target?.classList.add('is-drop-target');
    drag.target = target;
  });
  const finish = e => {
    if (drag?.id !== e.pointerId) return;
    const target = e.type === 'pointerup' && targetAt(e);
    const { row, ghost } = drag;
    drag.target?.classList.remove('is-drop-target');
    drag = null;
    ghost?.remove();
    row.classList.remove('tn-origin');
    if (!target) return;
    swap(row, target);
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) layout.addEventListener(type, finish);
}

// 직접 추가한 후보는 이름이나 등번호가 바뀌어도 같은 선수로 구분한다.
function newTacticsBenchKey() {
  return 'added:' + crypto.getRandomValues(new Uint32Array(3)).join('-');
}

/**
 * 두 입력 행의 값과 기본값을 함께 바꾼다. 기본값은 이름이 바뀌었는지 판단하는 기준이다.
 * key는 현재 선수를 따라가고 origin은 지난 경기의 배치 순서를 기록한다. 선발과 후보 사이의
 * 이동은 교체 기록으로 따로 재생하므로 같은 열에서 옮길 때만 origin도 맞바꾼다.
 * @param {HTMLElement} panel 두 행이 속한 팀의 폼
 * @param {HTMLElement} first 첫 행. 서로 다른 열이면 선발 행이다.
 * @param {HTMLElement} second 두 번째 행. 서로 다른 열이면 벤치 행이다.
 */
function swapTacticsRosterRows(panel, first, second) {
  if (panel.currentEditor) panel.currentEditor.dirty = true;
  if (first.parentElement === second.parentElement) {
    const a = first.dataset.origin ?? first.dataset.key;
    const b = second.dataset.origin ?? second.dataset.key;
    first.dataset.origin = b;
    second.dataset.origin = a;
    if (first.closest('[data-roster="start"]')) {
      panel.namesGrid.changed = true;
      delete panel.namesGrid.selectedSlot;
    } else panel.benchReordered = true;
  } else if (lineupPanelState.lastFixture && !panel.currentEditor) {
    if (!first.dataset.key || !second.dataset.key) return;
    (panel.pendingSwaps ??= []).push({ side: panel.dataset.tnSidePanel, incoming: second.dataset.key, outgoing: first.dataset.key, at: 0, previous: true });
  }
  [first.dataset.key, second.dataset.key] = [second.dataset.key, first.dataset.key];
  const inputs = second.querySelectorAll('input');
  first.querySelectorAll('input').forEach((input, i) => {
    const other = inputs[i];
    [input.value, other.value] = [other.value, input.value];
    [input.defaultValue, other.defaultValue] = [other.defaultValue, input.defaultValue];
  });
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  const panel = button?.closest('[data-tn-side-panel]');
  if (!panel) return;
  if (button.dataset.page) showTacticsRosterPage(panel, button.dataset.page);
  if (button.matches('.tn-add')) {
    const grid = panel.querySelector('[data-roster="bench"] .dp-manual-grid');
    const i = grid.children.length;
    const key = newTacticsBenchKey();
    (panel.addedKeys ??= []).push(key);
    grid.insertAdjacentHTML('beforeend', tacticsRosterRow(panel.dataset.tnSidePanel, true, i, i + 1, { _benchKey: key }));
    grid.lastElementChild.dataset.origin = key;
    if (i < TACTICS_VISIBLE_BENCH_ROWS && grid.scrollHeight > grid.clientHeight) {
      fitTacticsNamesPanel(panel.closest('#tacticsNamesBackdrop'), i < 11);
    }
    grid.lastElementChild.querySelector('input').focus({ preventScroll: true });
    grid.scrollTop = grid.scrollHeight;
  }
});

// 전술판에서 교체한 결과를 기준으로 열고, 원본 키로 이름과 번호를 저장한다.
function buildPreviousNamesForm(side, lineup, team = tacticsState.lineup[side]) {
  const editable = canEditPreviousBench(lineup);
  const bench = (team.bench || []).map(player => ({
    _benchKey: tacticsBenchPlayerKey(player), nameKo: pickName(player, 'lineup') || player.name, number: player.number,
  }));
  const help = editable ? '' : '<div class="dp-manual-help">이번 경기 공식 교체 명단은 수정할 수 없습니다.</div>';
  return `${help}
    ${tacticsRosterPages(side, getFormationSlotLabels(team.formation), team.players, bench, editable, tacticsNamesFormationField(side, team.formation))}`;
}

// 전술판의 팀 탭과 라인업 편집창의 지난 경기 탭에서 같은 기준으로 변경분을 모은다.
/**
 * 지난 경기 API 자료와 다른 이름·등번호·배치·벤치 순서·삭제 목록만 저장 사본에 합친다.
 * @param {object} store 양쪽 팀 검증을 마친 뒤 한 번에 기록할 저장소 사본
 * @param {'home'|'away'} side 현재 경기에서의 팀 구분
 * @param {HTMLElement} panel 지난 경기 폼. 현재 경기의 수동 선발 입력과 분리해 읽는다.
 * @param {boolean} reset 지난 경기용 배치와 수정 기록을 지워 원본을 다시 사용할지 결정한다.
 */
function stagePreviousRoster(store, side, panel, reset = false) {
  const fixtureId = getActiveFixtureId();
  const lineup = lineupPanelState.lastFixture[side + 'Lineup'];
  updateManualSideInStore(store, fixtureId, side, data => {
    // 바깥 fixtureId는 보고 있는 경기이고 안쪽 fixtureId는 지난 선발을 제공한 경기다.
    // 일정 보정으로 직전 경기가 달라졌다면 같은 행에 다른 선수가 있을 수 있어 이전 수정값을 버린다.
    const changes = new Map((data.previousNames?.fixtureId === lineup.previousFixture.fixtureId
      ? data.previousNames.changes : []).map(change => [change.key, change]));
    // 선발로 이동한 후보를 먼저 읽더라도 원래 추가한 순서로 벤치를 복원한 뒤 교체를 적용한다.
    for (const key of panel.addedKeys || []) changes.set(key, null);
    for (const row of panel.querySelectorAll('.tn-player')) {
      const [number, name] = row.querySelectorAll('input');
      if (number.value === number.defaultValue && name.value === name.defaultValue) continue;
      const key = row.dataset.key;
      if (!key) continue;
      if (key.startsWith('added:') && !name.value.trim()) {
        changes.delete(key);
        continue;
      }
      const editedName = name.value === name.defaultValue ? changes.get(key)?.name : name.value.trim();
      changes.set(key, { key, name: editedName, number: number.value.trim() });
    }
    const saved = [...changes.values()].filter(Boolean);
    const grid = panel.namesGrid;
    if (reset && data.lineup?.previousFixtureId) delete data.lineup;
    if (!reset && grid.changed) {
      const positions = buildManualGridValues(grid.formation);
      const gridByPlayerId = {};
      panel.querySelectorAll('[data-roster="start"] .tn-player').forEach((row, i) => {
        if (row.dataset.origin) gridByPlayerId[row.dataset.origin] = positions[i];
      });
      data.lineup = { ...data.lineup, formation: grid.formation, gridByPlayerId, previousFixtureId: lineup.previousFixture.fixtureId };
    }
    const previousId = lineup.previousFixture.fixtureId;
    const benchOrder = panel.benchReordered
      ? Array.from(panel.querySelectorAll('[data-roster="bench"] .tn-player'), row => row.dataset.origin)
        .filter(key => key && (!key.startsWith('added:') || changes.get(key)))
      : data.previousNames?.fixtureId === previousId ? data.previousNames.benchOrder : undefined;
    const removed = panel.removed ?? (data.previousNames?.fixtureId === previousId ? data.previousNames.removed : null) ?? [];
    if (reset || (!saved.length && !benchOrder?.length && !removed.length)) delete data.previousNames;
    else data.previousNames = { fixtureId: previousId, changes: saved, benchOrder, removed };
    return data;
  });
}

/**
 * 홈과 원정은 하나의 저장 키를 공유한다. 팀별로 저장하면 홈을 쓴 뒤 원정에서 용량 초과가
 * 발생했을 때 사용자에게는 한 번의 저장이지만 다음에 열면 홈만 바뀐 상태가 된다.
 *
 * 1. 두 팀의 이름과 배치 변경을 같은 메모리 객체에 모은다. 이 단계에서는 전술판을 건드리지 않는다.
 * 2. 완성된 객체를 한 번에 저장한다. 실패하면 입력란과 대기 중인 교체를 남겨 다시 시도하게 한다.
 * 3. 성공한 뒤에만 임시 교체를 전술판에 적용한다. 먼저 적용하면 재시도 시 같은 교체가 두 번 쌓인다.
 * 초기화도 저장한 변경을 지우는 작업이므로 같은 순서를 따른다.
 */
function savePreviousNames(reset = false) {
  const fixture = lineupPanelState.lastFixture;
  const fixtureId = getFixtureIdFromData(fixture);
  if (!fixtureId) return;
  const sides = tacticsEditableSides();
  const store = readManualStore();
  for (const side of sides) {
    const panel = document.querySelector('[data-tn-side-panel="' + side + '"]');
    // 이 창에도 감독 칸(coachField)이 있으므로 초기화하면 감독 수동값도 함께 지운다.
    updateManualSideInStore(store, fixtureId, side, data => {
      if (reset) { delete data.coachName; delete data.coachApiBaseline; }
      else stageCoachField(data, side, panel.querySelector('.dp-manual-coach-input'));
      return data;
    });
    if (panel.currentEditor) {
      if (reset) {
        updateManualSideInStore(store, fixtureId, side, data => {
          delete data.currentLineup;
          delete data.lineupSource;
          return data;
        });
      } else if (panel.currentEditor.dirty && !stageCurrentRoster(panel.currentEditor, store)) {
        setTacticsNamesTab(side);
        return;
      }
      continue;
    }
    stagePreviousRoster(store, side, panel, reset);
  }
  if (!writeManualStore(store)) {
    document.querySelector('#tacticsNamesBackdrop .dp-manual-meta').textContent = '명단을 저장하지 못했습니다. 브라우저 저장 공간을 확인한 뒤 다시 시도하세요.';
    return;
  }
  for (const side of sides) {
    const panel = document.querySelector(`[data-tn-side-panel="${side}"]`);
    if (reset || panel.namesGrid.changed) document.getElementById('tactics-' + side + '-fm').value = 'auto';
    if (reset) tacticsBenchState.changes = tacticsBenchState.changes.filter(change => change.side !== side);
    else if (panel.pendingSwaps) tacticsBenchState.changes.push(...panel.pendingSwaps);
  }
  closeTacticsNamesPanel();
  rerenderLineupPanels();
}

function extractManualBench(form, side) {
  return Array.from(form.querySelectorAll(`[data-tn-side-panel="${side}"] [data-roster="bench"] .tn-player`), (row, index) => {
    const [number, name] = row.querySelectorAll('input');
    const value = name.value.trim();
    return value ? { name: value, nameKo: value, number: number.value.trim(), _enteredName: value,
      _enteredNumber: number.value.trim(), _manual: true, _isReal: true, _benchKey: 'sub:' + index } : null;
  }).filter(Boolean);
}

/** 저장 — 홈/원정 폼 입력값으로 새 lineup 객체를 만들어 전술판에 바로 적용한다. */
function saveTacticsNamesPanel() {
  if (lineupPanelState.currentEditor) return saveRosterTeams();
  if (lineupPanelState.lastFixture) return savePreviousNames();
  const form = document.getElementById('tacticsNamesForm');
  if (!form) return;

  const homeFormation = getInputValue(form.querySelector('[data-tn-side-panel="home"] .tn-formation-select')?.value) || DETAIL_DEFAULT_FORMATION;
  const awayFormation = getInputValue(form.querySelector('[data-tn-side-panel="away"] .tn-formation-select')?.value) || DETAIL_DEFAULT_FORMATION;

  // 팀 이름/색상은 입력 즉시(tacticsCommitTeamName/tacticsCommitTeamColor) 이미 state에 반영돼 있으므로 그대로 읽는다.
  const lineup = {
    home: {
      teamName: state.homeName || '홈팀',
      formation: homeFormation,
      bench: extractManualBench(form, 'home'),
      players: extractTacticsNamesSideFromForm(form, 'home', homeFormation),
      _manual: true,
    },
    away: {
      teamName: state.awayName || '어웨이팀',
      formation: awayFormation,
      bench: extractManualBench(form, 'away'),
      players: extractTacticsNamesSideFromForm(form, 'away', awayFormation),
      _manual: true,
    },
  };

  for (const side of ['home', 'away']) {
    const panel = form.querySelector(`[data-tn-side-panel="${side}"]`);
    lineup[side].coach = {name:normalizeCoachName(panel.querySelector('.dp-manual-coach-input').value)};
    if (panel.namesGrid.changed) document.getElementById('tactics-' + side + '-fm').value = 'auto';
  }
  tacticsApplyLineup(lineup, { preservePositions: true });
  closeTacticsNamesPanel();
  // 같이보기는 전술판 명단을 읽어 그리므로 저장 직후 다시 그린다. 새 이벤트가 아니므로 false.
  window.watchFixtureUpdated?.(false);
}

/** 모달 "초기화" — 전술판을 포지션 약어 기본 상태로 되돌리고 모달을 닫는다. */
function resetTacticsNamesPanel() {
  if (lineupPanelState.lastFixture) return savePreviousNames(true);
  tacticsApplyLineup(TACTICS_MOCK_LINEUP);
  closeTacticsNamesPanel();
}

document.addEventListener('click', event => {
  const tab = event.target.closest('.tn-tab');
  if (tab && !tab.disabled) {
    if (tab.closest('.tn-tabs[data-roster-teams]')) return switchRosterTeam(tab.dataset.side);
    setTacticsNamesTab(tab.dataset.side);
    return;
  }
  if (event.target.id === 'tacticsNamesClose' || event.target.id === 'tacticsNamesCancel') {
    dismissRosterInput(closeTacticsNamesPanel);
    return;
  }
  if (event.target.id === 'tacticsNamesSave') {
    saveTacticsNamesPanel();
    return;
  }
  if (event.target.id === 'tacticsNamesReset') {
    resetTacticsNamesPanel();
    return;
  }
  const backdrop = document.getElementById('tacticsNamesBackdrop');
  if (backdrop && event.target === backdrop) dismissRosterInput(closeTacticsNamesPanel);
});

/**
 * #tacticsNamesForm — Enter 키로 같은 열의 다음 행 입력칸으로 포커스 이동.
 * lineup-manual-modal.js의 #manualPanelForm과 동일한 관례(input name = "{prefix}-{index}",
 * 이 파일에서는 "tn-number-{side}-{index}"/"tn-name-{side}-{index}")를 그대로 따른다.
 */
document.addEventListener('keydown', event => {
  if (event.key !== 'Enter') return;
  // 한글 등 IME 조합 확정용 Enter까지 다음 칸 이동으로 가로채지 않도록 건너뛴다.
  if (event.isComposing || event.keyCode === 229) return;
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const form = target.closest('#tacticsNamesForm');
  if (!form) return;

  event.preventDefault();
  const name = target.getAttribute('name') || '';
  const match = name.match(/^(.*-)(\d+)$/);
  if (!match) return;
  // 지난 경기와 오늘 경기에는 이름이 같은 입력칸이 있으므로 현재 명단 안에서만 이동한다.
  const nextName = match[1] + (Number(match[2]) + 1);
  const nextField = target.closest('[data-tn-side-panel]')?.querySelector(`[name="${CSS.escape(nextName)}"]`);
  if (!nextField) return;
  nextField.focus();
  if (typeof nextField.select === 'function') nextField.select();
});

// 팀 이름 입력 — 키 입력마다 즉시 점수판에 반영(기존 수동모드 이름 입력과 동일한 UX).
// 색상 피커는 드래그 중 스와치 미리보기만(가벼움) — 실제 commit은 'change'에서.
document.addEventListener('input', event => {
  const nameInput = event.target.closest('.tn-teamname-input');
  if (nameInput) {
    const side = nameInput.closest('[data-tn-side-panel]')?.dataset.tnSidePanel;
    if (side) tacticsCommitTeamName(side, nameInput.value);
    return;
  }
  const colorInput = event.target.closest('.tn-color-bg, .tn-color-text');
  if (colorInput) {
    const swatch = colorInput.closest('.tn-swatch');
    if (swatch) swatch.style.background = colorInput.value;
    const side = colorInput.closest('[data-tn-side-panel]')?.dataset.tnSidePanel;
    if (side) syncPositionLabelColors(side, { [colorInput.classList.contains('tn-color-bg') ? 'Bg' : 'Text']: colorInput.value });
  }
});

document.addEventListener('change', event => {
  // 팀 배경/글자색 변경 — 테마 탭 색상 피커와 동일하게 선택 즉시 commit.
  const colorInput = event.target.closest('.tn-color-bg, .tn-color-text');
  if (colorInput) {
    const side = colorInput.closest('[data-tn-side-panel]')?.dataset.tnSidePanel;
    if (side) tacticsCommitTeamColor(side, colorInput.classList.contains('tn-color-bg') ? 'Bg' : 'Text', colorInput.value);
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && isTacticsNamesPanelOpen()) {
    event.preventDefault();
    dismissRosterInput(closeTacticsNamesPanel);
  }
});

document.addEventListener('DOMContentLoaded', tacticsSyncManualNamesButtonState);
