/**
 * [경기 시계: 실제 경과 시간 동기화와 편집]
 * 시작/정지/직접 입력/프리셋/추가시간 UI를 공통 시계 state에 연결한다.
 *
 * 처리 흐름:
 *  1. 시작 때 실제 시각을 기준점으로 기록하고, 갱신 때 지난 시간을 secPerTick 비율로 환산한다.
 *  2. 일시정지는 정지 직전까지의 경과를 먼저 반영하고 기준 시각을 초기화한다.
 *  3. 직접 입력/프리셋은 표시된 편집값을 초로 해석해 적용하고 해당 조작의 시작/정지 정책을 따른다.
 *  4. 편집기·프리셋·추가시간은 각 UI의 가시성/포커스/포인터 영역을 관리한다.
 *  5. 탭 숨김/종료 등 저장 시점에는 실행 상태와 기준 시각을 함께 보관한다.
 *
 * 인터벌은 화면 갱신 기회일 뿐 시간의 원천이 아니다. 백그라운드에서 호출이 늦어져도
 * 다음 동기화에서 실제 경과를 반영하므로 매 콜백마다 고정 초를 더하는 방식으로 바꾸면 안 된다.
 */
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [타이머] 200ms 인터벌에서 실제 경과 시간을 동기화하고 시계 텍스트를 갱신한다.
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  // [시간 자동 표시] 켜면 직접 돌리는 시계 대신 마지막 조회로 받은 경기 시간이나 상태를 시계 자리에 적는다(state.clockAuto, 점수판별).
  const CLOCK_AUTO_LABELS = {
    HT: 'HT', FT: 'FT', AET: 'FT', PEN: 'FT', BT: 'BT', PSO: 'PEN', P: 'PEN',
    INT: 'INT', SUSP: 'SUSP', PST: 'PST', CANC: 'CANC', ABD: 'ABD', AWD: 'AWD', WO: 'WO',
  };
  const CLOCK_AUTO_LIVE = new Set(['1H', '2H', 'ET', 'ET1', 'ET2', 'LIVE']);
  const CLOCK_AUTO_HELP = ['경기 데이터의 시간을 22\'처럼 분 단위로 보여 줍니다. 실제보다 조금 늦을 수 있습니다.',
    'HT 하프타임, FT 종료, BT 연장 휴식, PEN 승부차기', 'INT·SUSP 중단, PST 연기, CANC·ABD 취소, AWD·WO 몰수승',
    '시계를 직접 시작하거나 맞추면 꺼집니다.', SHIFT_ALL_BOARDS_HINT];

  /** 자동으로 적을 글. 꺼져 있거나 수동 모드, 경기 없음, 경기 시작 전이면 null이라 평소 시계를 보여 준다. */
  function clockAutoText() {
    const info = state.clockAuto && !state.manualMode ? _lastFixtureData?.matchInfo : null;
    if (!info) return null;
    const status = String(info.status || '').toUpperCase();
    return CLOCK_AUTO_LABELS[status] || (CLOCK_AUTO_LIVE.has(status) ? `${Number(info.elapsed) || 0}'` : null);
  }

  /** 지금 다루는 점수판의 시계 글자를 맞춘다. 시계 글자는 모두 이 함수로 바꾼다. */
  function refreshClockText() {
    const text = clockAutoText() ?? fmtClock(state.seconds);
    if (el.clock.textContent !== text) el.clock.textContent = text;
  }

  /** 시간 자동 표시를 끈다. 멈춰 있던 시계는 표시하던 분에서 이어지게 맞춰 00:00으로 돌아가지 않게 한다. */
  function leaveClockAuto() {
    if (!state.clockAuto) return;
    if (!state.running && clockAutoText()?.endsWith("'")) state.seconds = Number(_lastFixtureData.matchInfo.elapsed) * 60 || 0;
    state.clockAuto = false;
    syncClockAutoToggles();
  }

  function setClockAuto(on) {
    if (on) state.clockAuto = true;
    else leaveClockAuto();
    refreshClockText();
    syncClockAutoToggles();
    render();
    persist();
  }

  /** 시계 편집기와 점수 메뉴에 같이 쓰는 ON/OFF 줄. 마우스를 올리면 설명이 뜬다. */
  function createClockAutoToggle() {
    const row = document.createElement('div');
    row.className = 'board-sound-setting clock-auto-setting';
    row.innerHTML = `<span>시간 자동 표시</span><div class="sp-toggle-cluster"><span class="sp-toggle-side" data-side="off">OFF</span><label class="sp-switch sp-switch-mini"><input type="checkbox" aria-label="시간 자동 표시"><span class="sp-switch-slider"></span></label><span class="sp-toggle-side" data-side="on">ON</span></div><div class="clock-auto-help" role="tooltip"></div>`;
    row.querySelector('.clock-auto-help').append(...CLOCK_AUTO_HELP.map(text => Object.assign(document.createElement('p'), { textContent: text })));
    const input = row.querySelector('input');
    // 시계 편집기는 점수판 배율만큼 작아지므로 설명 글자는 화면에서 읽을 수 있는 크기로 되돌린다.
    row.addEventListener('pointerenter', () => {
      const scale = row.getBoundingClientRect().width / row.offsetWidth || 1;
      row.style.setProperty('--clock-help-size', `${12 / Math.min(1, scale)}px`);
    });
    input.setAttribute('aria-description', CLOCK_AUTO_HELP.join(' '));
    input.addEventListener('change', () => {
      const on = input.checked;
      // 켜면 입력 중이던 시간은 쓰지 않으므로 편집기를 닫는다.
      if (on && row.closest('.clock-editor')) closeClockSession?.();
      // 수동 모드에서는 이 스위치를 쓰지 않으므로 함께 바꾸지 않는다.
      const board = currentBoard();
      toggleTargets(board).filter(item => item === board || !item.state.manualMode).forEach(item => withBoard(item, () => setClockAuto(on)));
    });
    return row;
  }

  /** 모든 ON/OFF 줄을 그 점수판 값에 맞춘다. 점수 메뉴는 선택된 점수판을 따르고, 수동 모드에서는 숨긴다. */
  function syncClockAutoToggles() {
    document.querySelectorAll('.clock-auto-setting').forEach(row => {
      const { state } = boardOfNode(row) || selectedBoard();
      row.hidden = !!state.manualMode;
      row.querySelector('input').checked = !!state.clockAuto;
      row.querySelectorAll('[data-side]').forEach(label => label.classList.toggle('is-active', label.dataset.side === (state.clockAuto ? 'on' : 'off')));
    });
  }

  /**
   * running 중인 시계를 "현재 벽시계 시각"까지 한 번 당겨온다.
   * - background 탭에서도 Date.now() 기준 실제 경과 시간이 보존되도록 wall clock을 기준으로 계산
   * - tick 주기가 늦어져도 다음 sync에서 누락분을 한 번에 따라잡는다
   */
  function syncRunningClockToNow(nowWall = Date.now()) {
    if (!state.running) return;
    const lastWall = Number(state.lastRunningTickMs) || nowWall;
    const deltaSec = Math.max(0, nowWall - lastWall) / 1000;
    if (deltaSec > 0) state.seconds += deltaSec * state.secPerTick;
    refreshClockText();
    // 새로고침 시 끊김 없이 이어가기 위해 매 틱마다 wallclock 시각 기록.
    // (persist는 매 틱마다 안 함 — beforeunload + visibilitychange에서 한꺼번에 저장)
    state.lastRunningTickMs = nowWall;
  }

  /** 정지된 시계를 시작하고 실제 경과 시간 계산의 기준 시각을 기록한다. 이미 실행 중이면 유지한다. */
  function startClockTimer() {
    if (state.running) return;
    state.running = true;
    state.lastRunningTickMs = Date.now();
    refreshClockText();
    updateClockToggleButtons();
  }

  /** 정지 직전까지의 경과 시간을 반영한 뒤 실행 상태와 기준 시각을 초기화한다. */
  function pauseClockTimer() {
    if (state.running) syncRunningClockToNow();
    state.running = false;
    state.lastRunningTickMs = 0;
    refreshClockText();
    updateClockToggleButtons();
  }

  /** 현재 실행 상태에 따라 시계를 일시정지하거나 시작한다. */
  function toggleClockRunning() {
    leaveClockAuto();
    if (state.running) pauseClockTimer();
    else startClockTimer();
  }

  /**
   * 경기 시각을 음수가 아닌 초 단위 값으로 바꾼다. 기본은 정지하며 autoStart이면 실행을 요청한다.
   * 직접 맞춘 시각이 보이도록 시간 자동 표시를 끈다. 경기 응답으로 맞출 때는 keepAuto로 유지한다.
   */
  function setClockSeconds(nextSeconds, { autoStart = false, keepAuto = false } = {}) {
    if (!keepAuto) leaveClockAuto();
    if (state.running) syncRunningClockToNow();
    state.seconds = Math.max(0, Number(nextSeconds) || 0);
    if (autoStart) startClockTimer();
    else {
      state.running = false;
      state.lastRunningTickMs = 0;
      refreshClockText();
    }
    updateClockToggleButtons();
  }

  /** 마우스와 단축키 조작에 동일한 타이머 실행 상태를 표시한다. 버튼마다 그 점수판 시계의 상태를 보여 준다. */
  function updateClockToggleButtons() {
    boards.forEach(({ root, state }) => {
      const button = boardPartIn(root, 'clockToggle');
      if (!button) return;
      const label = state.running ? '타이머 일시정지' : '타이머 시작';
      if (button.getAttribute('aria-label') !== label) {
        button.textContent = state.running ? '⏸' : '▶';
        button.title = label;
        button.setAttribute('aria-label', label);
      }
    });
  }

  window.syncRunningClockToNow = syncRunningClockToNow;
  window.startClockTimer = startClockTimer;
  window.pauseClockTimer = pauseClockTimer;
  window.toggleClockRunning = toggleClockRunning;
  window.setClockSeconds = setClockSeconds;

  /** 실행 중인 모든 점수판 시계를 현재 시각까지 당겨온다(Iter 12 D-3). 인터벌은 하나만 둔다. */
  function syncAllRunningClocks() {
    const nowWall = Date.now();
    boards.forEach(board => { if (board.state.running) withBoard(board, () => syncRunningClockToNow(nowWall)); });
  }

  /** 200ms마다 호출되는 타이머 틱 — 실제 경과 시간(delta)을 계산해 seconds에 반영 */
  function tick(){
    syncAllRunningClocks();
    updateClockToggleButtons();
    stagedBoards().forEach(({ root }) => { if (clockHostOf(root)?.matches(':hover')) positionClockToggle(root); });
  }
  // 200ms 인터벌로 tick 호출 (1초당 5회 → secPerTick 배율로 속도 조절)
  let timer = setInterval(tick, 200);

  // 페이지 unload 직전(새로고침/탭 닫기) 또는 background 전환 시 최신 시각 한 번 더 기록 후 persist.
  // restore에서 이 값과 현재 Date.now() 차이만큼 state.seconds에 더해줘서 끊김 없이 이어감.
  /** 실행 중인 타이머를 현재 시각까지 동기화하고 저장해 페이지 이탈 후에도 경과 시간을 복원하게 한다. */
  function _saveTimerCheckpoint() {
    if (boards.some(board => board.state.running)) {
      syncAllRunningClocks();
      try { persist(); } catch {}
    }
  }
  window.addEventListener('beforeunload', _saveTimerCheckpoint);
  window.addEventListener('pagehide', _saveTimerCheckpoint);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') _saveTimerCheckpoint();
  });

  // 브라우저 탭이 background로 갔다가 visible 복귀 시 표시 시계를 즉시 현재 시각까지 당겨온다.
  // 이전 구현처럼 _lastTick을 null로 리셋하면 background 동안 누적돼야 할 delta가 통째로 사라질 수 있다.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick();
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [타이머 - 인라인 시간 편집기] 시계를 더블클릭하면 분/초를 직접 입력할 수 있는 인라인 편집 UI
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 편집기는 점수판마다 마크업이 있고 선택된 점수판에서만 연다. 아래 이름은 편집 중인 점수판의 요소를 가리킨다.
  let clockEl, clockEditor, ceMin, ceSec, ceConfirm, ceColon, cePresets;
  /** 분·초 편집기가 다룰 요소를 선택된 점수판 것으로 맞춘다. */
  function bindClockParts() {
    const { root } = selectedBoard();
    [clockEl, clockEditor, ceMin, ceSec, ceConfirm, ceColon, cePresets] =
      ['clock', 'clockEditor', 'ceMin', 'ceSec', 'ceConfirm', 'ceColon', 'cePresets'].map(part => boardPartIn(root, part));
  }
  bindClockParts();
  /** 열려 있는 시계 또는 추가시간 편집기를 저장하지 않고 닫는 함수. 닫혀 있으면 null이다. */
  let closeClockSession = null;
  // 다른 점수판을 선택하면 입력을 취소한다. 편집기를 둔 채 바꾸면 확인할 때 새로 선택한 점수판에 적용된다.
  document.addEventListener('board:will-select', () => closeClockSession?.());
  document.addEventListener('board:selected', bindClockParts);

  /** 분 입력칸 폭은 유지하고 입력한 숫자가 넘칠 때만 글자 크기를 줄인다. */
  function fitClockMinuteInput() {
    if (!clockEditor.classList.contains('active')) return;
    ceMin.style.fontSize = '';
    const style = getComputedStyle(ceMin);
    const context = document.createElement('canvas').getContext('2d');
    context.font = style.font;
    const textWidth = context.measureText(ceMin.value || '0').width;
    const available = ceMin.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 1;
    if (available > 0 && textWidth > available) {
      ceMin.style.fontSize = (Math.floor(parseFloat(style.fontSize) * available / textWidth * 10) / 10) + 'px';
    }
    ceMin.scrollLeft = 0;
  }

  /** 시계 시작/정지 버튼이 뜨는 시계 영역 */
  function clockHostOf(root) {
    return boardPartIn(root, 'clockToggle')?.parentElement.parentElement;
  }

  /** 호버 버튼을 추가시간 뒤가 아닌 실제 시계 숫자 바로 오른쪽에 붙인다. */
  function positionClockToggle(root = selectedBoard().root) {
    const host = clockHostOf(root);
    const clockEl = boardPartIn(root, 'clock');
    if (!host || !clockEl) return;
    const clockRect = clockEl.getBoundingClientRect();
    const scale = clockRect.width / clockEl.offsetWidth;
    const textRange = document.createRange();
    textRange.selectNodeContents(clockEl);
    const textRight = (textRange.getBoundingClientRect().right - clockRect.left) / scale;
    const extra = boardPartIn(root, 'extra');
    // 숨긴 추가시간도 클릭해서 다시 켤 수 있도록 자리가 보이는 테마가 있으므로, 화면에 자리가 있으면 피해서 배치한다.
    const hasExtra = extra && extra.getBoundingClientRect().width > 0 && getComputedStyle(extra).visibility !== 'hidden';
    let gapEnd = clockEl.offsetWidth * 2 - textRight;
    if (hasExtra) {
      textRange.selectNodeContents(extra);
      const previousShift = parseFloat(host.style.getPropertyValue('--clock-extra-shift')) || 0;
      gapEnd = (textRange.getBoundingClientRect().left - clockRect.left) / scale - previousShift;
    }
    const size = Math.min(24, Math.max(18, (gapEnd - textRight - 6) / 2));
    const width = size * 2 + 2;
    const shift = hasExtra ? Math.max(0, width + 4 - (gapEnd - textRight)) : 0;
    const center = Math.max(textRight + 2 + width / 2, Math.min(clockEl.offsetWidth, gapEnd + shift - 2 - width / 2));
    host.style.setProperty('--clock-control-size', size + 'px');
    host.style.setProperty('--clock-extra-shift', shift + 'px');
    host.style.setProperty('--clock-toggle-left', (clockEl.offsetLeft + center) + 'px');
    host.style.setProperty('--clock-toggle-top', (clockEl.offsetTop + clockEl.offsetHeight / 2) + 'px');
  }

  /** 편집기에 표시된 분·초를 실제 적용할 시간으로 읽는다. */
  function clockEditorSeconds() {
    const mm = Math.max(0, parseInt(ceMin.value, 10) || 0);
    const ss = Math.min(59, Math.max(0, parseInt(ceSec.value, 10) || 0));
    return mm * 60 + ss;
  }

  // 시계 영역에 마우스를 올렸을 때 뜨는 시작/정지 버튼. 점수판마다 붙인다.
  onBoardRoot(root => {
    const clockHost = clockHostOf(root);
    clockHost?.addEventListener('mouseenter', () => positionClockToggle(root));
    // 추가시간에 마우스를 올리면 버튼을 숨겨 더블클릭 수정과 겹치지 않게 한다. 시계 숫자로 돌아오거나
    // 시계 영역을 벗어날 때까지 유지해, 버튼이 사라지며 추가시간이 움직여도 숨김/표시가 반복되지 않는다.
    if (clockHost) {
      boardPartIn(root, 'extra')?.addEventListener('pointerenter', () => clockHost.classList.add('clock-controls-suppressed'));
      boardPartIn(root, 'clock')?.addEventListener('pointerenter', () => clockHost.classList.remove('clock-controls-suppressed'));
      clockHost.addEventListener('pointerleave', () => clockHost.classList.remove('clock-controls-suppressed'));
    }
    root.querySelectorAll('.clock-hover-controls button').forEach(button => {
      button.addEventListener('focus', () => {
        positionClockToggle(root);
        clockHost?.classList.toggle('clock-controls-focus', button.matches(':focus-visible'));
      });
      button.addEventListener('blur', () => clockHost?.classList.remove('clock-controls-focus'));
      button.addEventListener('keydown', event => {
        // 버튼의 기본 키보드 클릭을 편집 확정이나 전역 단축키로 중복 처리하지 않는다.
        if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
      });
      // 선택되지 않은 점수판의 버튼도 선택을 바꾸지 않고 그 점수판 시계에 적용한다.
      button.addEventListener('click', event => {
        const board = boardOfNode(button);
        withBoard(board, () => {
          if (button.dataset.fsmPart === 'clockStop') {
            leaveClockAuto();
            pauseClockTimer();
            const checkpoint = [6300, 5400, 2700, 0].find(seconds => seconds <= state.seconds);
            setClockSeconds(checkpoint);
          } else toggleClockRunning();
          render();
          persist();
        });
        // 마우스로 누른 다른 점수판 버튼에 초점이 남으면 다음 Space가 선택된 점수판 대신 그 버튼을 누른다.
        if (event.detail && board !== selectedBoard()) button.blur();
      });
    });
  });
  updateClockToggleButtons();

  // ── 시간 프리셋 드롭다운 (":" hover 시 표시) ──
  // 콜론에서 드롭다운으로 마우스를 옮기는 동안 시각적 공백(스코어박스 하단 패딩)을
  // 지나가므로, 즉시 닫지 않고 250ms 유예 후 닫음. 둘 중 하나에 다시 들어오면 취소.
  // 추가로 콜론<->프리셋 사이 공백을 이동하는 동안에는 mousemove로 "안전 영역"(둘의
  // bounding rect를 합친 사각형 + 여백) 안에 있는지 계속 확인해 hide 타이머를 취소한다.
  // (하프 화면 캠 작은 페이지 등에서 두 요소 사이 간격이 커 250ms 안에 못 넘어가면
  // 버튼에 도달하기 전에 패널이 닫혀버리는 문제 대응)
  let _cePresetHideTimer = null;
  let _ceSafeZoneMoveHandler = null;

  /** 콜론과 프리셋 사이를 마우스로 이동할 때 드롭다운을 유지할 화면 영역을 구한다. 요소가 없으면 null. */
  function ceGetSafeZoneRect() {
    if (!ceColon || !cePresets) return null;
    const a = ceColon.getBoundingClientRect();
    const b = cePresets.getBoundingClientRect();
    const pad = 12;
    return {
      left: Math.min(a.left, b.left) - pad,
      right: Math.max(a.right, b.right) + pad,
      top: a.top - pad,
      bottom: b.bottom + pad,
    };
  }

  /** 안전 영역 안에서는 닫기 예약을 취소하고 밖에서는 예약하도록 마우스 이동 리스너를 한 번 등록한다. */
  function ceStartSafeZoneTracking() {
    if (_ceSafeZoneMoveHandler) return;
    _ceSafeZoneMoveHandler = (e) => {
      const rect = ceGetSafeZoneRect();
      if (!rect) return;
      const inside = e.clientX >= rect.left && e.clientX <= rect.right
        && e.clientY >= rect.top && e.clientY <= rect.bottom;
      if (inside) clearTimeout(_cePresetHideTimer);
      else ceScheduleHidePresets();
    };
    document.addEventListener('mousemove', _ceSafeZoneMoveHandler);
  }

  /** 프리셋 안전 영역의 마우스 이동 리스너를 해제한다. */
  function ceStopSafeZoneTracking() {
    if (!_ceSafeZoneMoveHandler) return;
    document.removeEventListener('mousemove', _ceSafeZoneMoveHandler);
    _ceSafeZoneMoveHandler = null;
  }

  /** 닫기 예약을 취소하고 프리셋 드롭다운과 마우스 안전 영역 추적을 활성화한다. */
  function ceShowPresets() {
    if (!cePresets) return;
    clearTimeout(_cePresetHideTimer);
    _cePresetHideTimer = null;
    // 고정된 예시 키 대신 사용자가 지정한 실제 타이머 단축키를 표시한다.
    const hint = cePresets.querySelector('.ce-presets-hint');
    if (hint && typeof shortcutActions !== 'undefined') {
      hint.replaceChildren(...[
        [['clockToggle'], '시작·정지'], [['clock0', 'clock45'], '0분 / 45분 초기화'],
        [['clock90', 'clock105'], '90분 / 105분 초기화'],
        [['extra'], '추가시간 표시·숨기기'],
        [['extraMinus', 'extraPlus'], '추가시간 −1분 / +1분']
      ].map(([ids, label]) => {
        const row = document.createElement('span');
        const keys = document.createElement('span'); keys.className = 'ce-shortcut-keys';
        ids.forEach((id, index) => {
          const action = shortcutActions.find(action => action[0] === id);
          const key = document.createElement('kbd');
          key.textContent = shortcutLabel(shortcutBinding(action)).replace(/ \+ /g, '+');
          key.title = action[2];
          if (index) keys.append(' / ');
          keys.append(key);
        });
        row.append(label, keys); return row;
      }));
    }
    cePresets.querySelectorAll('.ce-preset-btn').forEach(button => {
      button.setAttribute('aria-pressed', String(Number(ceMin.value) === Number(button.dataset.min) && Number(ceSec.value) === 0));
    });
    syncClockAutoToggles();
    cePresets.classList.add('open');
    ceStartSafeZoneTracking();
  }
  /** 중복 예약 없이 250ms 뒤에 프리셋을 닫고 안전 영역 추적을 해제한다. */
  function ceScheduleHidePresets() {
    // 이미 예약된 타이머가 있으면 새로 잡지 않는다 — 세이프존 밖에서 마우스가 계속
    // 움직이면 mousemove마다 이 함수가 불려서, 매번 250ms로 리셋되면 타이머가 영영
    // 발동을 못 해 드롭다운이 안 닫히는 버그가 있었다.
    if (_cePresetHideTimer) return;
    _cePresetHideTimer = setTimeout(() => {
      _cePresetHideTimer = null;
      cePresets?.classList.remove('open');
      ceStopSafeZoneTracking();
    }, 250);
  }
  /** 대기 중인 닫기 예약을 취소하고 프리셋과 안전 영역 추적을 즉시 닫는다. */
  function ceHidePresetsNow() {
    clearTimeout(_cePresetHideTimer);
    _cePresetHideTimer = null;
    cePresets?.classList.remove('open');
    ceStopSafeZoneTracking();
  }
  onBoardRoot(root => ['ceColon', 'cePresets'].forEach(part => {
    boardPartIn(root, part)?.addEventListener('mouseenter', ceShowPresets);
    boardPartIn(root, part)?.addEventListener('mouseleave', ceScheduleHidePresets);
  }));

  /**
   * 시계 숫자의 숨김 상태를 색상 전환 없이 바로 바꾼다. FSM 테마 전환용 color 전환(.9s)이 그대로 적용되면
   * 배경이 투명한 편집기(가상 요소로 시계 도형을 그리는 테마) 아래에서 원래 숫자가 서서히 사라졌다 나타난다.
   * @param {boolean} editing 편집 중이면 true
   */
  function setClockEditingInstantly(editing) {
    clockEl.style.transition = 'none';
    clockEl.classList.toggle('is-editing', editing);
    void clockEl.offsetWidth;
    clockEl.style.transition = '';
  }

  /**
   * 시계 더블클릭 시 인라인 편집기를 열고, 확인/취소/외부클릭을 처리하는 편집 세션을 시작.
   * 편집 중에도 실행 상태를 유지하며, 확인 후 입력된 시각으로 재개됨.
   */
  function openClockEditor() {
    bindClockParts();
    if (clockEditor.classList.contains('active')) return;
    // 1. 실행 상태를 유지한 채 현재 시간 분/초 분해
    syncRunningClockToNow();

    // 자동 표시 중이고 시계가 멈춰 있으면 보이던 분부터 고친다.
    const autoMinute = !state.running && clockAutoText()?.endsWith("'") ? parseInt(clockAutoText(), 10) : null;
    const totalSec = autoMinute == null ? Math.floor(state.seconds) : autoMinute * 60;
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    ceMin.value = m;
    ceSec.value = s;

    // 2. 시계 텍스트 숨기고 편집 UI 표시
    if (clockEl.closest('.fsm-board')) {
      const style = getComputedStyle(clockEl);
      // 편집기 폭이 커져도 원래 시계의 콜론 위치를 기준으로 확장한다.
      const clockRect = clockEl.getBoundingClientRect();
      const scale = clockRect.width / clockEl.offsetWidth;
      const text = clockEl.firstChild;
      const colonIndex = text?.textContent.indexOf(':') ?? -1;
      let colonCenter = clockEl.offsetWidth / 2;
      if (text?.nodeType === Node.TEXT_NODE && colonIndex >= 0) {
        const range = document.createRange();
        range.setStart(text, colonIndex);
        range.setEnd(text, colonIndex + 1);
        const rect = range.getBoundingClientRect();
        colonCenter = (rect.left + rect.width / 2 - clockRect.left) / scale;
      }
      clockEditor.style.setProperty('--clock-editor-anchor', (clockEl.offsetLeft + colonCenter) + 'px');
      clockEditor.style.setProperty('--clock-editor-top', (clockEl.offsetTop + clockEl.offsetHeight / 2) + 'px');
      clockEditor.style.setProperty('--fsm-clock-background', style.background);
      // 가상 요소의 배경을 프리셋 메뉴에도 전달한다.
      const shapeStyle = getComputedStyle(clockEl, '::before');
      const usesShapeBackground = style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.backgroundImage === 'none'
        && shapeStyle.content !== 'none' && shapeStyle.content !== 'normal';
      clockEditor.style.setProperty('--fsm-clock-menu-background', usesShapeBackground ? shapeStyle.background : style.background);
      clockEditor.style.setProperty('--fsm-clock-color', style.color);
      clockEditor.style.setProperty('--fsm-clock-width', clockEl.offsetWidth + 'px');
      clockEditor.style.setProperty('--fsm-clock-height', clockEl.offsetHeight + 'px');
      clockEditor.style.setProperty('--fsm-clock-font-size', style.fontSize);
      if (clockEl.closest('[data-fsm-theme="eliteserien"]')) {
        // 편집 전후 숫자 폭과 기준선을 같게 유지한다.
        ceMin.value = String(m).padStart(2, '0');
        ceSec.value = String(s).padStart(2, '0');
        const context = document.createElement('canvas').getContext('2d');
        context.font = style.font;
        clockEditor.style.setProperty('--clock-minute-width', context.measureText(ceMin.value).width + 'px');
        clockEditor.style.setProperty('--clock-second-width', context.measureText(ceSec.value).width + 'px');
        clockEditor.style.setProperty('--clock-colon-width', context.measureText(':').width + 'px');
        clockEditor.style.setProperty('--clock-padding-top', style.paddingTop);
        clockEditor.style.setProperty('--clock-padding-bottom', style.paddingBottom);
      }
      setClockEditingInstantly(true);
    } else {
      clockEl.style.display = 'none';
    }
    clockEditor.classList.add('active');
    fitClockMinuteInput();
    if (clockEl.closest('.fsm-board')) {
      const editorRect = clockEditor.getBoundingClientRect();
      const colonRect = ceColon.getBoundingClientRect();
      const scale = editorRect.width / clockEditor.offsetWidth;
      clockEditor.style.setProperty('--clock-editor-colon-offset', ((colonRect.left + colonRect.width / 2 - editorRect.left) / scale) + 'px');
    }
    ceMin.focus();
    ceMin.select();

    // 3. 확인(Enter/버튼) 시 시간 적용 후 편집기 닫기
    /** 입력한 분·초를 허용 범위로 보정해 시계를 시작하고 편집 UI·리스너 정리 후 상태를 저장한다. */
    function applyTime() {
      // 편집 확정 시 항상 재생 시작. (이전엔 wasRunning 복원이라 00:00 정지 상태에서
      // 편집 후 체크 눌러도 멈춰있었음 — '시간을 정했으니 돌리자'가 자연스러움)
      setClockSeconds(clockEditorSeconds(), { autoStart: true });
      closeClockEditor();
      cleanup();
      render();
      persist();
    }

    /** 편집기와 프리셋을 숨기고 시계 텍스트를 다시 표시한다. 이벤트 정리는 cleanup이 담당한다. */
    function closeClockEditor() {
      clockEditor.classList.remove('active');
      // 숨긴 입력칸에 포커스가 남으면 다음 화면 갱신 전까지 전역 단축키가 무시된다.
      if (clockEditor.contains(document.activeElement)) document.activeElement.blur();
      clockEl.style.display = '';
      setClockEditingInstantly(false);
      ceHidePresetsNow();
    }

    // 체크 버튼 클릭 — applyTime + cleanup 묶어 호출.
    // (이전엔 cleanup 누락으로 keydown/mousedown 리스너가 다음 편집 세션에 중복 등록되어,
    // state.running=false 상태(스페이스 안 눌러 멈춰있을 때)에서 체크 버튼이 정상 동작 안 함)
    ceConfirm.onclick = () => { applyTime(); cleanup(); };

    // 프리셋(00:00/45:00/90:00/105:00) 클릭 — 입력값을 프리셋으로 채운 뒤
    // 수동 입력 + 체크 버튼과 완전히 동일한 경로(applyTime)로 적용 + 자동 재생
    if (cePresets) cePresets.onclick = (e) => {
      const btn = e.target.closest('.ce-preset-btn');
      if (!btn) return;
      ceMin.value = Math.max(0, parseInt(btn.dataset.min, 10) || 0);
      ceSec.value = 0;
      applyTime();
    };

    // 4. Enter로 확인, Escape로 취소 (편집 세션 키보드 이벤트)
    /** Enter는 입력을 확정하고, Escape는 실제 시간과 실행 상태를 유지하며 입력만 취소한다. */
    function onKeyDown(e) {
      if (e.key === 'Enter') { e.preventDefault(); applyTime(); cleanup(); }
      if (e.key === 'Escape') {
        closeClockEditor();
        cleanup();
      }
    }

    // 5. 편집기 외부 클릭 시 취소
    /** 편집기와 시계 밖을 클릭하면 실제 시간과 실행 상태를 유지하며 입력만 취소한다. */
    function onOutsideClick(e) {
      if (!clockEditor.contains(e.target) && e.target !== clockEl) {
        closeClockEditor();
        cleanup();
      }
    }

    /** 편집 세션의 키보드 리스너를 제거하고 현재 클릭 처리가 끝난 뒤 외부 클릭 리스너를 해제한다. */
    function cleanup() {
      closeClockSession = null;
      document.removeEventListener('keydown', onKeyDown);
      setTimeout(() => document.removeEventListener('mousedown', onOutsideClick), 0);
    }

    closeClockSession = () => { closeClockEditor(); cleanup(); };
    document.addEventListener('keydown', onKeyDown);
    setTimeout(() => document.addEventListener('mousedown', onOutsideClick), 0);
  }

  /** 편집 중인 분을 1분 올리거나 내린다. 0분 아래로는 내려가지 않는다. */
  function stepClockMinute(delta) {
    ceMin.value = Math.max(0, (parseInt(ceMin.value)||0) + delta);
  }
  /** 편집 중인 초를 1초 올리거나 내린다. 59초를 넘으면 분을 올리고, 00:00 아래로는 내려가지 않는다(분이 남아 있으면 빌려 씀). */
  function stepClockSecond(delta) {
    let s = (parseInt(ceSec.value)||0) + delta;
    const m = parseInt(ceMin.value)||0;
    if (s > 59) { s = 0; ceMin.value = m + 1; }
    else if (s < 0) { if (m > 0) { s = 59; ceMin.value = m - 1; } else { s = 0; } }
    ceSec.value = s;
  }

  // [이벤트 등록] 점수판마다 분/초 위아래 버튼, 마우스 휠, 시계·추가시간 편집 진입을 붙인다.
  onBoardRoot(root => {
    const part = name => boardPartIn(root, name);
    part('cePresets')?.querySelector('.ce-presets-title').before(createClockAutoToggle());
    [['ceMinUp', stepClockMinute, 1], ['ceMinDown', stepClockMinute, -1], ['ceSecUp', stepClockSecond, 1], ['ceSecDown', stepClockSecond, -1]]
      .forEach(([name, step, delta]) => part(name)?.addEventListener('click', () => step(delta)));
    // 마우스 휠로도 분/초 조정 가능 (passive:false로 스크롤 기본 동작 방지)
    [['ceMin', stepClockMinute], ['ceSec', stepClockSecond]].forEach(([name, step]) =>
      part(name)?.addEventListener('wheel', e => { e.preventDefault(); step(e.deltaY < 0 ? 1 : -1); }, { passive: false }));
    part('ceMin')?.addEventListener('input', fitClockMinuteInput);
    // 위 버튼·휠 처리로 값이 바뀐 뒤 편집기까지 올라온 이벤트에서 글자 크기를 맞춘다.
    part('clockEditor')?.addEventListener('click', event => {
      if (event.target.closest('.ce-arrow')) fitClockMinuteInput();
    });
    part('clockEditor')?.addEventListener('wheel', fitClockMinuteInput, { passive: true });

    part('clock')?.addEventListener('dblclick', openClockEditor);
    part('clock')?.setAttribute('title', '더블클릭하여 경기 시간 수정');
    part('extra')?.setAttribute('title', '더블클릭하여 추가시간 수정');
    part('extra')?.addEventListener('dblclick', openExtraEditor);
    part('extra')?.addEventListener('click', openExtraEditor);
  });

  // 추가시간 편집은 시계를 정지하지 않고 기존 수동 추가시간 적용 경로를 사용한다.
  /**
   * 추가시간 배지 위에 분 입력 편집기를 연다(이미 열려 있으면 무시).
   * ✓/Enter는 적용, Esc나 바깥 클릭은 닫기. 배지 색상을 그대로 따라 그린다.
   */
  function openExtraEditor(event) {
    if (document.getElementById('extraEditor')) return;
    // 숨긴 배지는 한 번 눌러 1분으로 켜고, 표시 중인 배지는 더블클릭할 때만 편집한다.
    const extraEl = event.currentTarget;
    const board = boardOfNode(extraEl);
    if (event.type === 'click') {
      if (board.state.extraShown && board.state.extra > 0) return;
      withBoard(board, () => setManualExtra(1));
    }
    // 숨김 해제 직후에도 전환 중인 투명색 대신 최종 테마 색상을 읽는다.
    extraEl.classList.add('has-extra-editor');
    const editor = document.createElement('div');
    editor.id = 'extraEditor';
    editor.className = 'extra-editor';
    const style = getComputedStyle(extraEl);
    editor.style.background = style.backgroundColor;
    editor.style.color = style.color;
    editor.style.left = `${extraEl.offsetLeft + extraEl.offsetWidth / 2}px`;
    editor.style.top = `${extraEl.offsetTop + extraEl.offsetHeight / 2}px`;
    const input = document.createElement('input');
    input.type = 'number'; input.min = '0'; input.step = '1';
    input.value = board.state.extra;
    input.setAttribute('aria-label', '추가시간 (분)');
    const confirm = document.createElement('button');
    confirm.type = 'button'; confirm.textContent = '✓'; confirm.title = '추가시간 적용';
    editor.append('+', input, confirm);
    extraEl.parentElement.append(editor);
    extraEl.classList.add('is-editing-extra');
    /** 편집기를 제거하고 배지 상태와 전역 리스너를 원래대로 되돌린다. */
    function close() {
      closeClockSession = null;
      editor.remove();
      extraEl.classList.remove('is-editing-extra');
      extraEl.classList.remove('has-extra-editor');
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', keydown);
      document.removeEventListener('boards:change', onBoardChange);
    }
    function apply() {
      runForBoard(board, () => setManualExtra(Math.max(0, Math.floor(Number(input.value) || 0))));
      close();
    }
    function onBoardChange(event) { if (event.detail?.removed === board) close(); }
    function outside(event) { if (!editor.contains(event.target)) close(); }
    function keydown(event) {
      if (event.key === 'Enter') { event.preventDefault(); apply(); }
      else if (event.key === 'Escape') { event.preventDefault(); close(); }
    }
    confirm.addEventListener('click', apply);
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', keydown);
    document.addEventListener('boards:change', onBoardChange);
    closeClockSession = close;
    input.focus(); input.select();
  }


