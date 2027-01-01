  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [API / 경기 ID 연동] API-Sports 위젯에서 경기 ID를 추출하고 스코어보드에 반영
/**
 * [경기 연결: 선택·조회·상태 반영·폴링 조정]
 * 일정 위젯의 선택 경기와 실제 표시 중인 경기를 구분하고 경기 데이터를 점수판/패널에 배포한다.
 * API 통신은 api.js, 다음 조회 시점 계산은 fixture-poll-policy.js에 맡긴다.
 *
 * 처리 순서:
 *  1. 선택 ID를 정규화하고 수동 모드/실제 조회 대상을 확인한 뒤 요청 순번을 발급한다.
 *  2. 이전 폴링 예약을 정리하고 조회한다. 더 최신 요청이 있거나 수동 모드로 바뀐 응답은 버린다.
 *  3. 누락값 정리와 이벤트 숨김/수정을 적용한 뒤 현재 경기 상태·점수·팀 표시를 갱신한다.
 *  4. 라인업·이벤트·스탯·전술 타임라인 등 소비처를 같은 경기 데이터로 갱신하고 캐시를 남긴다.
 *  5. 경기 상태별 계획으로 다음 조회를 예약한다. 수동 새로고침은 실제 표시 경기를 대상으로 한다.
 *
 * currentFixtureId는 위젯에서 구경 중인 선택, activeFixtureId는 실제 적용한 경기이다.
 * 이벤트 수동 수정의 재적용은 보관한 원본에서 다시 합성하며 API 재조회나 사용 중인 타이머 초기화를 요구하지 않는다.
 */
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const selectedEls = Array.from(document.querySelectorAll('[data-selected-fixture-id]'));
  const fixtureInlineWraps = Array.from(document.querySelectorAll('[data-fixture-inline-wrap]'));
  const copyToast = $('copy-toast');
  const gameTarget = document.querySelector('#game-content');
  let currentFixtureId = null;
  let fixtureSelectionVersion = 0;
  // 실제로 스코어보드에 로딩/적용된 fixture ID. currentFixtureId는 위젯에서 "구경만" 해도
  // 바뀌지만(바로 불러오기 버튼의 대상), 이건 fetchAndApplyFixtureData가 실제로 데이터를
  // 적용했을 때만 갱신 — forceRefreshCurrentFixture처럼 "지금 화면에 떠 있는 경기"를 다시
  // 조회해야 하는 기능은 반드시 이 값을 써야 한다. currentFixtureId를 썼을 때는, 이미 A 경기를
  // 불러온 상태에서 일정 위젯으로 B 경기를 구경만 해도 "새로고침" 버튼이 B를 재조회해버리는
  // 버그가 있었다. (activeFixtureId — 아래 FIXTURE_POLL_GLOBALS, 점수판별)
  // 조회를 시작한 시각과 결과를 함께 표시해 버튼 클릭 직후에도 요청 여부를 확인할 수 있게 한다. (lastFixturePoll — 점수판별)

  // [12 D-3] 경기 조회 상태는 점수판마다 따로 둔다(board.poll, board-registry.js createBoardPoll).
  // 아래 이름은 예전 모듈 변수 이름 그대로 두고, 지금 다루는 점수판(withBoard 안이면 그 점수판, 아니면
  // 선택된 점수판)의 board.poll 값을 읽고 쓰게 한다. 전역 state가 선택된 점수판을 가리키는 것과 같은 방식이라
  // 이 이름을 쓰던 코드와 테스트를 고치지 않는다. 나중에 실행되는 코드(타이머, await 뒤)는 그때의 선택을 보므로
  // 점수판을 미리 잡아 두고 runForBoard로 감싸거나 board.poll을 직접 쓴다.
  const FIXTURE_POLL_GLOBALS = {
    activeFixtureId: 'activeId', lastFixturePoll: 'last',
    _lastFetchId: 'fetchId', _fetchSeq: 'seq', _lastFixtureData: 'data', _flashSnapshot: 'flash',
    _pollTimer: 'timer', _pollWake: 'wake', _pollDueAt: 'dueAt', _pollWakeToken: 'wakeToken',
    _ftFirstDetectedAt: 'ftFirstDetectedAt', _intFirstDetectedAt: 'intFirstDetectedAt',
    _intAlertShown: 'intAlertShown', _abdAlertShown: 'abdAlertShown',
  };
  Object.entries(FIXTURE_POLL_GLOBALS).forEach(([name, key]) => {
    Object.defineProperty(window, name, {
      configurable: true,
      get(){ return currentBoard().poll[key]; },
      set(value){ currentBoard().poll[key] = value; },
    });
  });

  /** 사이드바 "마지막 조회" 카드. 선택된 점수판의 조회 기록을 보여 준다. */
  function renderLastFixturePoll() {
    const el = $('fixture-last-polled');
    if (!el) return;
    // 일정 미리보기의 선택 ID와 실제 조회 경기 ID는 다를 수 있다. 선택이 바뀌어도 조회 기록은 숨기지 않는다.
    const poll = selectedBoard().poll.last;
    const date = poll ? new Date(poll.at) : null;
    $('fixture-poll-date').textContent = date ? date.toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' }) : '아직 조회하지 않음';
    $('fixture-poll-clock').textContent = date ? date.toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '--:--:--';
    const status = $('fixture-poll-status');
    status.textContent = poll?.status || '대기';
    status.dataset.status = poll ? ({ '조회 중': 'loading', '성공': 'ok', '실패': 'error' }[poll.status] || 'idle') : 'idle';
    el.title = poll ? `경기 ${poll.fixtureId} · 마지막 조회 시작 시각과 결과` : '현재 경기의 마지막 조회 시작 시각과 결과';
    // 메뉴에서는 오늘이 아닌 날에 조회했을 때만 날짜를 보여 준다(hamburger-nav.css).
    el.dataset.day = !date ? 'none' : date.toDateString() === new Date().toDateString() ? 'today' : 'other';
    if (poll) el.setAttribute('datetime', new Date(poll.at).toISOString());
    else el.removeAttribute('datetime');
  }

  // 한 번 실패는 다음 갱신에서 대부분 풀리므로 두 번 연달아 실패했을 때부터 알린다.
  const POLL_FAIL_WARN_COUNT = 2;
  /** 자동 갱신이 끊긴 경기가 있으면 메뉴 버튼에 작은 점을 표시한다. 점수판과 패널은 바꾸지 않는다. */
  function renderPollFailures() {
    const failed = boards.filter(board => board.poll.failures >= POLL_FAIL_WARN_COUNT && !board.state.manualMode);
    const label = !failed.length ? '메뉴 열기'
      : `메뉴 열기 - ${boards.length > 1 ? `${failed.map(board => board.id).join(', ')}번 점수판 ` : ''}경기 데이터 갱신 실패`;
    document.querySelectorAll('.float-hamburger').forEach(button => {
      button.classList.toggle('is-poll-failed', !!failed.length);
      button.setAttribute('aria-label', label);
      if (failed.length) button.title = label;
      else button.removeAttribute('title');
    });
  }
  document.addEventListener('boards:list', renderPollFailures);
  // "최근 선택값" 버튼 전용 — 위젯 클릭(persist:false)이든 실제 로딩(persist:true)이든 가장
  // 최근에 "선택"된 경기 ID를 그대로 기억한다. last_fixture_id(localStorage)는 새로고침 복원용이라
  // 위젯 클릭으로는 갱신되지 않는데, 그걸 "최근 선택값" 버튼에 그대로 쓰면 위젯에서 경기를
  // 클릭한 직후에도 예전에 실제로 로딩했던 경기 ID가 나오는 버그가 있었다. "비우기" 버튼도
  // 이 값은 건드리지 않아 — 보드를 비운 뒤에도 방금 보던 경기를 "최근 선택값"으로 다시 불러올 수 있다.
  let lastSeenFixtureId = null;
  // setFixtureId가 저장값을 바꾸기 전에 복원된 타이머의 경기 ID를 보관한다(board.poll.restoredId의 기본값).
  const initialFixtureId = (() => {
    try { return String(localStorage.getItem('last_fixture_id') ?? '').trim(); }
    catch { return ''; }
  })();
  let toastTimer = null;

  /** 화면 하단에 토스트 메시지를 1.8초 동안 표시 */
  function showToast(msg) {
    if (!copyToast) return;
    copyToast.textContent = msg;
    copyToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => copyToast.classList.remove('show'), 1800);
  }

  /**
   * api.js가 429 응답을 받으면 api:rate-limit 이벤트를 발행한다.
   *
   * 여기서는 "수동 조회"처럼 사용자가 직접 트리거한 요청에만
   * 토스트 + API 상태 문구를 갱신하고,
   * silent poll(detail.silent=true)은 시청자 화면을 건드리지 않는다.
   *
   * 참고:
   *   - 실제 재시도 대기/재호출은 api.js의 공통 fetch 레이어가 담당.
   *   - fixture.js는 사용자에게 "몇 초 뒤 자동 재시도 중인지"를 알려주는 UI 역할만 한다.
   */
  document.addEventListener('api:rate-limit', event => {
    const detail = event.detail || {};
    if (detail.silent) return;

    const waitMs = Math.max(0, Number(detail.waitMs) || 0);
    const retrySeconds = Math.max(1, Math.ceil(waitMs / 1000));
    const message = `요청 제한 도달 - ${retrySeconds}초 후 재시도`;

    showToast(message);
    setApiStatus('loading', message, { noOverlay: true });

    const loading = $('dpLoading');
    const loadingMsg = $('dpLoadingMsg');
    if (loading?.classList.contains('open') && loadingMsg) {
      loadingMsg.textContent = message;
    }
  });

  /**
   * 메뉴에 보이는 경기 ID. 점수판이 여러 개면 선택된 점수판의 줄 안에 있으므로 그 점수판에 불러온 경기를 쓴다.
   * 일정 위젯은 자동으로 새로 그려질 때마다 보고 있던 경기를 다시 알려 주므로 currentFixtureId는 다른 경기일 수 있다.
   */
  function menuFixtureId() {
    return boards.length > 1 ? selectedBoard().poll.activeId || selectedBoard().poll.cacheId : currentFixtureId;
  }
  function syncMenuFixtureId() {
    const id = menuFixtureId();
    const label = $('selected-fixture-id');
    if (label) label.textContent = id || '-';
    fixtureInlineWraps.forEach(wrap => {
      // 일정 탭의 칸은 메뉴와 달리 일정에서 고른 경기를 보여 준다.
      const shownId = wrap.contains(label) ? id : currentFixtureId;
      wrap.style.display = shownId ? '' : 'none';
      // 인라인 스타일 속성을 CSS에서 검색하면 선수 이름 폭을 바꿀 때마다 스타일을 재계산한다.
      wrap.classList.toggle('is-empty', !shownId);
    });
  }

  /**
   * 현재 선택된 경기 ID를 전역 변수에 저장하고 UI(표시 텍스트, 인라인 래퍼)를 갱신.
   * persist=true(기본값)면 id가 truthy일 때 last_fixture_id로 영속화 →
   * 다음 세션 "최근값 불러오기" 버튼 + 새로고침 시 자동 복원에서 사용.
   *
   * persist=false는 "일정 확인" 위젯에서 경기를 클릭해 미리보기만 하는 경우 전용 — 이때는
   * currentFixtureId(= "바로 불러오기" 버튼의 대상)만 바뀔 뿐 실제로 스코어보드에 아직 반영된
   * 게 아니므로 last_fixture_id를 덮어쓰면 안 된다. 예전에는 무조건 영속화해서, 이미 A 경기를
   * 불러온 뒤 위젯에서 B 경기를 구경만 해도 last_fixture_id가 B로 바뀌어버려 — 새로고침하면
   * 실제로 로딩했던 A가 아니라 클릭만 해봤던 B로 복원되는 버그가 있었다. 실제 로딩(위젯 클릭이
   * 아니라 fetchAndApplyFixtureData 성공 시 호출되는 지점들)에서는 인자를 생략해 기존처럼 영속화한다.
   */
  function setFixtureId(id, { persist = true } = {}) {
    fixtureSelectionVersion += 1;
    currentFixtureId = id || null;
    renderLastFixturePoll();
    if (currentFixtureId) lastSeenFixtureId = currentFixtureId;
    selectedEls.forEach(selectedEl => { selectedEl.textContent = currentFixtureId ?? '-'; });
    syncMenuFixtureId();
    window.syncBoardList?.();
    if (panelFixtureLoadBtn && !_mainShowBtnBusy) {
      panelFixtureLoadBtn.disabled = !currentFixtureId;
    }
    if (persist && currentFixtureId) localStorage.setItem('last_fixture_id', currentFixtureId);
  }
  /**
   * matchInfo에서 한 팀의 표시명 선택 — 설정의 'teamName' 토글에 따라 long/short 분기.
   * long 모드: 한글 풀네임(homeTeamName) 우선, 없으면 short fallback.
   * short 모드: 한글 단축명(homeTeamNameShort) 우선, 없으면 long fallback.
   */
  function pickMatchTeamName(matchInfo, side) {
    const shortName = side === 'home'
      ? (matchInfo?.homeTeamNameShort || '')
      : (matchInfo?.awayTeamNameShort || '');
    const longName = side === 'home'
      ? (matchInfo?.homeTeamName || '')
      : (matchInfo?.awayTeamName || '');
    const useLong = (typeof isLongName === 'function') && isLongName('teamName');
    return useLong ? (longName || shortName) : (shortName || longName);
  }

  /** 입력값을 finite 숫자로 변환. NaN/undefined는 null 반환. 템플릿 leagueId 비교용. */
  function toFixtureLeagueId(value) {
    const leagueId = Number(value);
    return Number.isFinite(leagueId) ? leagueId : null;
  }

  /**
   * 응답 객체에서 leagueId를 우선순위에 따라 추출.
   * matchInfo.leagueId (현재 백엔드 표준) > matchInfo.league.id (legacy) > 최상위 leagueId/league.id 순.
   * 첫 번째로 finite 정수가 나오는 값을 반환. 모두 실패 시 null.
   */
  function extractLeagueIdFromFixtureData(data) {
    const candidates = [
      data?.matchInfo?.leagueId,
      data?.matchInfo?.league?.id,
      data?.leagueId,
      data?.league?.id,
    ];
    for (const candidate of candidates) {
      const leagueId = toFixtureLeagueId(candidate);
      if (leagueId != null) return leagueId;
    }
    return null;
  }
  /** 컨테이너 엘리먼트에서 api-sports-widget의 data-game-id 속성을 읽어 반환 */
  function readFixtureIdFromTarget(targetEl){ const w=targetEl.querySelector('api-sports-widget[data-type="game"]'); if(w){ const id=w.getAttribute('data-game-id'); if(id) return id; } return null; }

  // [이벤트 등록] 경기 ID 텍스트 클릭 → 클립보드 복사 + 토스트 알림
  async function copyFixtureId(id) {
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      showToast(`경기 ID ${id} 복사되었습니다!`);
    } catch {
      showToast('복사 실패 (브라우저 권한 확인)');
    }
  }
  selectedEls.forEach(selectedEl => {
    selectedEl.addEventListener('click', () => copyFixtureId(selectedEl.id === 'selected-fixture-id' ? menuFixtureId() : currentFixtureId));
  });
  $('fixture-copy-btn')?.addEventListener('click', () => copyFixtureId(menuFixtureId()));


  if(gameTarget){
    const observer=new MutationObserver(()=>{
      const w = gameTarget.querySelector('api-sports-widget[data-type="game"]');
      const id = w ? w.getAttribute('data-game-id') : null;
      if(id && id !== currentFixtureId){
        setFixtureId(id, { persist: false });
        autoClickStandings(id);
      }
    });
    observer.observe(gameTarget,{childList:true,subtree:true,attributes:true,attributeFilter:['data-game-id']});
  }

  /**
   * 경기 선택 시 해당 리그의 순위표(Standings) 탭 버튼을 자동으로 클릭.
   * game-item → games-container → game-list-header → .league-standings 순서로 DOM을 탐색한다.
   */
  function autoClickStandings(fixtureId) {
    const gamesList = document.querySelector('#games-list');
    if (!gamesList) return;

    setTimeout(() => {
      // game-item[data-id="fixtureId"] 찾기
      const gameItem = gamesList.querySelector(`game-item[data-id="${fixtureId}"]`);
      if (!gameItem) return;

      // 부모 games-container → 이전 형제 game-list-header → .league-standings 클릭
      const gamesContainer = gameItem.closest('.games-container');
      if (!gamesContainer) return;

      const header = gamesContainer.previousElementSibling;
      if (!header || !header.classList.contains('game-list-header')) return;

      const standingsBtn = header.querySelector('.league-standings');
      if (standingsBtn) standingsBtn.click();
    }, 300);
  }

  /** 경기 ID 입력값으로 API 데이터를 가져와 스코어보드에 반영하는 메인 진입점 */
  const mainInput          = $('main-fixture-input');
  const mainShowBtn        = $('main-show-btn');
  const mainUseLastBtn     = $('main-use-last-btn');
  const mainClearBtn       = $('main-clear-btn');
  // Details 패널의 "바로 불러오기" — 위젯에서 클릭으로 선택된 currentFixtureId를
  // 오버레이를 거치지 않고 즉시 조회. 선택된 경기가 없으면 비활성화(setFixtureId에서 토글).
  const panelFixtureLoadBtn = $('panel-fixture-load-btn');

  /**
   * 입력된 fixtureId로 fetchAndApplyFixtureData를 호출하고 오버레이를 닫음.
   * 반환값: 실제로 fetch가 걸렸으면 그 Promise, 빈 입력이라 reset만 했으면 null
   * (호출부에서 버튼 중복 클릭 가드에 사용).
   */
  function renderMainGame(fixtureId){
    const id = (fixtureId||'').trim();
    if(!id){
      resetFixtureDrivenState({
        clearFixtureId: true,
        clearCache: true,
        statusMessage: '경기 선택 대기'
      });
      return null;
    }
    return fetchAndApplyFixtureData(id, { keepOnFail: true });
  }

  /**
   * 이 경기를 이미 불러온 점수판. 수동 모드 점수판에 남은 경기 ID는 세지 않는다.
   * @param {string} id 경기 ID @param {object} [except] 찾지 않을 점수판
   */
  function boardWithFixture(id, except) {
    return boards.find(board => board !== except && !board.state.manualMode && board.poll.cacheId === id);
  }

  /**
   * 다른 경기로 바꾸기 직전의 점수판을 기억해 두고, 되돌리는 함수를 만든다(A-15).
   * 되돌릴 때는 보관한 응답을 쓰므로 새로 조회하지 않으며, 돌아가던 시계는 그사이 흐른 시간을 더한다.
   */
  function captureBoardFixture(board) {
    window.boardTest?.stop(board);
    const { data, activeId, cacheId, last, ftFirstDetectedAt, intFirstDetectedAt, intAlertShown, abdAlertShown } = board.poll;
    const saved = JSON.parse(JSON.stringify(boardOnlyState(board.state)));
    if (saved.running) saved.lastRunningTickMs = Date.now();
    return () => runForBoard(board, () => {
      const applyVersion = Number(state.leagueThemeApplyVersion) || 0;
      clearPolling();
      _fetchSeq += 1; // 지금 조회 중인 응답은 버린다
      applySavedBoardState(saved);
      state.leagueThemeApplyVersion = applyVersion + 1;
      if (state.running) state.lastRunningTickMs = Date.now();
      Object.assign(board.poll, { data, activeId, cacheId, last, ftFirstDetectedAt, intFirstDetectedAt, intAlertShown, abdAlertShown });
      if (board === selectedBoard()) {
        resetPanelModes(data);
      }
      window.autoApplyTemplateByLeagueId?.(state.leagueId, state.leagueLogoUrl);
      saveFixtureCache(cacheId, data);
      restoreBoardFixture(board, data, { resetRunning: false });
      refreshClockText();
      renderLastFixturePoll();
    });
  }

  // [이벤트 등록] 경기 ID 입력 패널 버튼 (조회/최근값 불러오기/비우기/바로 불러오기)
  // 데이터 로딩 + 설정의 'mainPage'(big/small/watch)에 따라 해당 페이지로 자동 이동.
  // mainShowBtn(오버레이 안 "불러오기")과 panelFixtureLoadBtn(Details 패널 "바로 불러오기")이 공유.
  //
  // 중복 클릭 가드: 조회 중(_mainShowBtnBusy)에 다시 누르면 무시.
  // 원인 - fetchAndApplyFixtureData가 겹쳐 실행되면 FixtureService.buildInjuries()의
  // 선수별 프로필 API 호출(캐시가 비어있는 첫 로딩 시)이 그대로 2배로 나가는 게 확인됐음
  // (API-Football 대시보드에서 같은 playerId가 동시각에 정확히 2번씩 찍히는 패턴으로 발견).
  let _mainShowBtnBusy = false;
  /**
   * 사용자가 경기를 불러오는 모든 버튼의 공통 경로. 선택된 점수판에 불러온다(Iter 12 D-5d).
   * 1) 이미 다른 점수판에 있는 경기면 다시 불러오지 않고 그 점수판을 선택한다.
   * 2) newBoard면 빈 점수판을 고르거나 새로 만든 뒤 거기에 불러온다.
   * 3) 점수판이 여러 개일 때 있던 경기를 바꾸면 되돌리기 알림을 띄운다. 실패하면 원래 경기를 유지한다(failFixtureRequest).
   * @param {string} fixtureId 경기 ID @param {{newBoard?:boolean}} [options]
   */
  function triggerFixtureLoad(fixtureId, { newBoard = false } = {}){
    if (_mainShowBtnBusy) return;
    const editing = window.boardEditing; // 별도 창에는 없다
    const id = String(fixtureId || '').trim();
    const owner = id && editing && boardWithFixture(id, newBoard ? null : selectedBoard());
    if (owner) {
      editing.pick(owner);
      editing.notify(`이미 ${owner.id}번 점수판에 있는 경기입니다.`);
      closeOverlay();
      return;
    }
    if (newBoard && !editing?.add()) return;
    const board = selectedBoard();
    const previousId = board.state.manualMode ? '' : String(board.poll.data?.matchInfo?.fixtureId ?? '');
    const undo = editing && boards.length > 1 && previousId && id && previousId !== id ? captureBoardFixture(board) : null;
    const result = renderMainGame(id);
    if (undo) result?.then(data => {
      if (!data || !boards.includes(board)) return;
      editing.offerUndo(`${board.id}번 점수판의 경기를 바꿨습니다`, undo,
        () => boards.includes(board) && !board.state.manualMode && board.poll.activeId === id);
    });
    if (result && typeof result.finally === 'function') {
      _mainShowBtnBusy = true;
      if (mainShowBtn) mainShowBtn.disabled = true;
      if (panelFixtureLoadBtn) panelFixtureLoadBtn.disabled = true;
      result.finally(() => {
        _mainShowBtnBusy = false;
        if (mainShowBtn) mainShowBtn.disabled = false;
        if (panelFixtureLoadBtn) panelFixtureLoadBtn.disabled = !currentFixtureId;
      });
    }
    closeOverlay();
    if (!result) return;
    // 같이보기에서 경기만 교체한 경우에는 하단 패널과 캠 배치를 유지한다. 다른 화면에서 불러온 경우에만 기본 중계 화면으로 이동한다.
    if (document.body.classList.contains('watch-active')) return;
    const mainPage = typeof getSetting === 'function' ? getSetting('mainPage') : 'big';
    const target = mainPage === 'watch' ? 'watch' : mainPage === 'small' ? 'main-small' : 'main-big';
    if (typeof window.activatePage === 'function') window.activatePage(target);
  }
  if(mainShowBtn) mainShowBtn.addEventListener('click', ()=> triggerFixtureLoad(mainInput?.value));
  if(mainInput) mainInput.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || e.repeat) return;
    e.preventDefault();
    mainShowBtn?.click();
  });
  // 불러올 점수판 목록(board-schedule.js)과 같이보기에서 연 별도 일정 창(popout=schedule)이 메인 창에서 경기를 불러올 때 쓴다.
  window.loadFixtureFromSchedule = (id, options) => triggerFixtureLoad(String(id || ''), options);
  if(panelFixtureLoadBtn) panelFixtureLoadBtn.addEventListener('click', ()=> {
    // 별도 일정 창에서는 이 창이 아니라 같이보기 중인 메인 창에서 불러오고 창을 닫는다.
    const opener = window.__POPOUT_PARAMS__?.popout === 'schedule' && window.opener && !window.opener.closed ? window.opener : null;
    if (opener?.loadFixtureFromSchedule && currentFixtureId) {
      opener.loadFixtureFromSchedule(currentFixtureId);
      window.close();
      return;
    }
    triggerFixtureLoad(currentFixtureId);
  });
  if(mainUseLastBtn) mainUseLastBtn.addEventListener('click', ()=>{
    // lastSeenFixtureId 우선(위젯 클릭 포함 최신 선택) — 아직 이번 세션에 아무것도 선택 안 했으면
    // last_fixture_id(localStorage, 실제 로딩된 마지막 경기)로 폴백.
    const last = lastSeenFixtureId || localStorage.getItem('last_fixture_id');
    if(!last) return;
    if(mainInput) mainInput.value=last;
    mainInput.focus();
  });
  if(mainClearBtn)   mainClearBtn.addEventListener('click', ()=>{
    if(mainInput){
      mainInput.value='';
      mainInput.focus();
    }
    resetFixtureDrivenState({
      clearFixtureId: true,
      clearCache: true,
      statusMessage: '경기 선택 대기'
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [최근 불러온 경기 목록] 경기 ID 입력 오버레이에 최근 7일 / 최대 20개까지 표시.
  // "바로 불러오기" 위젯 클릭, 오버레이 입력, Details 패널 로딩 등 실제로 데이터가
  // 적용된 경우(fetchAndApplyFixtureData 성공 시)에만 recordRecentFixture로 기록한다.
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const RECENT_FIXTURE_KEY = 'recent_fixture_history_v1';
  const RECENT_FIXTURE_MAX = 20;
  const RECENT_FIXTURE_MS = 7 * 24 * 60 * 60 * 1000;
  const RECENT_FIXTURE_VISIBLE_ROWS = 5;
  const recentFixtureListEl = $('fixture-recent-list');
  const recentFixtureEmptyEl = document.querySelector('[data-fixture-recent-empty]');

  /** localStorage에서 최근 경기 기록을 읽고, 7일 지난 항목은 걸러낸다 (저장은 별도로 안 함). */
  function loadRecentFixtureHistory(){
    let list;
    try { list = JSON.parse(localStorage.getItem(RECENT_FIXTURE_KEY) || '[]'); }
    catch { list = []; }
    if(!Array.isArray(list)) return [];
    const cutoff = Date.now() - RECENT_FIXTURE_MS;
    return list.filter(entry => entry && entry.id && Number(entry.ts) >= cutoff);
  }

  function saveRecentFixtureHistory(list){
    try { localStorage.setItem(RECENT_FIXTURE_KEY, JSON.stringify(list)); } catch {}
  }

  /**
   * 성공적으로 로딩된 경기를 최근 목록 맨 앞에 기록 (같은 id는 갱신 후 맨 앞으로 이동).
   * long/short 팀 이름을 둘 다 저장 — 목록에 표시할 때 점수판의 'teamName'(풀네임/단축명) 설정을
   * 그대로 따라가도록 하기 위함이다(로딩 시점 설정값 하나로 고정해버리면, 나중에 설정을 바꿔도
   * 예전에 기록된 항목은 그때 그 표기로 남아있어 헷갈린다).
   */
  function recordRecentFixture(id, matchInfo, kickoffAt){
    const fixtureId = String(id || '').trim();
    if(!fixtureId) return;
    const m = matchInfo || {};
    const list = loadRecentFixtureHistory().filter(entry => entry.id !== fixtureId);
    list.unshift({
      id: fixtureId,
      homeLong: m.homeTeamName || '',
      homeShort: m.homeTeamNameShort || '',
      awayLong: m.awayTeamName || '',
      awayShort: m.awayTeamNameShort || '',
      kickoffAt: kickoffAt || null,
      ts: Date.now(),
    });
    saveRecentFixtureHistory(list.slice(0, RECENT_FIXTURE_MAX));
    renderRecentFixtureList();
  }

  /**
   * 최근 목록 항목에서 한 팀의 표시명을 pickMatchTeamName과 동일한 규칙(long/short 토글, fallback)으로
   * 계산. `home`/`away` 구버전 필드(단일 문자열)만 있는 예전 저장 데이터는 그대로 사용해 호환.
   */
  function pickRecentEntryTeamName(entry, side) {
    const shortName = side === 'home' ? (entry.homeShort || '') : (entry.awayShort || '');
    const longName = side === 'home' ? (entry.homeLong || '') : (entry.awayLong || '');
    if (!shortName && !longName) return side === 'home' ? (entry.home || '') : (entry.away || '');
    const useLong = (typeof isLongName === 'function') && isLongName('teamName');
    return useLong ? (longName || shortName) : (shortName || longName);
  }

  /** ISO 문자열/epoch ms를 "YY.MM.DD HH:mm" 형식으로 변환 (로컬 타임존). 값이 없거나 파싱 실패 시 '-'. */
  function formatRecentFixtureDateTime(value){
    if(!value) return '-';
    const d = new Date(value);
    if(Number.isNaN(d.getTime())) return '-';
    const pad = n => String(n).padStart(2, '0');
    return `${String(d.getFullYear()).slice(2)}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  /** 오버레이 안 최근 목록 UI를 다시 그림. 항목 클릭 시 그 경기를 즉시 불러온다. */
  function renderRecentFixtureList(){
    if(!recentFixtureListEl) return;
    const list = loadRecentFixtureHistory();
    saveRecentFixtureHistory(list); // 오래된 항목 정리분 즉시 반영
    recentFixtureListEl.querySelectorAll('.fixture-recent-item').forEach(el => el.remove());
    if(recentFixtureEmptyEl) recentFixtureEmptyEl.style.display = list.length ? 'none' : '';
    list.forEach(entry => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fixture-recent-item';
      const homeDisplay = pickRecentEntryTeamName(entry, 'home');
      const awayDisplay = pickRecentEntryTeamName(entry, 'away');
      const teams = (homeDisplay || awayDisplay) ? `${homeDisplay || '?'} vs ${awayDisplay || '?'}` : '팀 정보 없음';
      const kickoffStr = formatRecentFixtureDateTime(entry.kickoffAt);
      const loadedStr = formatRecentFixtureDateTime(entry.ts);
      const idSpan = document.createElement('span');
      idSpan.className = 'fixture-recent-id';
      // flex item(span)은 블록화되어 텍스트 앞/뒤 공백이 자동으로 잘려나간다 — 구분용 "-"를
      // 각 span 앞/뒤에 걸쳐 걸치는 여백 문자로 넣으면 렌더링 시 간격이 사라지므로, 대시는
      // idSpan 안쪽(공백-대시 순서, 끝 문자가 대시라 안 잘림)에 넣고 나머지 간격은 flex gap으로 처리.
      idSpan.textContent = `${entry.id} -`;
      const detailSpan = document.createElement('span');
      detailSpan.className = 'fixture-recent-detail';
      detailSpan.textContent = `${teams} - 경기 시간: ${kickoffStr} - 로딩 시점: ${loadedStr}`;
      btn.append(idSpan, detailSpan);
      btn.addEventListener('click', () => {
        if(mainInput) mainInput.value = entry.id;
        triggerFixtureLoad(entry.id);
      });
      recentFixtureListEl.appendChild(btn);
    });
    // 5번째 줄까지는 잘리지 않고 보이도록, 실제 렌더된 행 높이를 측정해 max-height를 동적으로 맞춘다
    // (CSS 고정값은 폰트/줄바꿈에 따라 행 높이가 달라지면 5번째 줄이 살짝 잘려 보이는 문제가 있었음).
    const firstItem = recentFixtureListEl.querySelector('.fixture-recent-item');
    if (firstItem) {
      const rowHeight = firstItem.getBoundingClientRect().height;
      const visibleRows = Math.min(RECENT_FIXTURE_VISIBLE_ROWS, list.length);
      recentFixtureListEl.style.maxHeight = rowHeight > 0 ? `${Math.ceil(rowHeight * visibleRows)}px` : '';
    } else {
      recentFixtureListEl.style.maxHeight = '';
    }
  }

  /** 경기 ID 입력 오버레이 패널을 열고 입력 필드에 포커스 */
  const overlay = $('fixture-overlay');
  const openBtn = $('open-fixture-overlay');
  const closeBtn = $('close-fixture-overlay');

  function openOverlay(){
    if(!overlay) return;
    overlay.classList.add('open');
    overlay.setAttribute('aria-hidden','false');
    renderRecentFixtureList();
    window.syncBoardList?.();
    // 이전 경기 ID를 선택해 두어, 그대로 입력하거나 붙여 넣으면 새 ID로 바뀐다.
    setTimeout(()=>{ mainInput?.focus(); mainInput?.select(); },0);
  }
  /** 경기 ID 입력 오버레이 패널을 닫음 */
  function closeOverlay(){ if(!overlay) return; overlay.classList.remove('open'); overlay.setAttribute('aria-hidden','true'); }
  // [이벤트 등록] 오버레이 열기/닫기 (버튼, 배경 클릭, Escape 키)
  if(openBtn) openBtn.addEventListener('click', openOverlay);
  if(closeBtn) closeBtn.addEventListener('click', closeOverlay);
  if(overlay){ overlay.addEventListener('click', e=>{ if(e.target===overlay) closeOverlay(); }); }
  document.addEventListener('keydown', e=>{ if(e.key==='Escape'&&overlay?.classList.contains('open')) closeOverlay(); });

  /**
   * API 상태 표시 배지 업데이트 (ok/loading/idle 상태에 따라 dot 색상과 텍스트 변경).
   * @param {string} status  'ok' | 'loading' | 'idle'
   * @param {string=} msg
   * @param {{noOverlay?: boolean}=} opts  noOverlay=true면 풀스크린 로딩 오버레이를 토글하지 않음
   *                                        (폴링/silent 갱신 시 시청자 화면 깜빡임 방지)
   */
  function setApiStatus(status, msg, opts){
    const dot=$('apiDot'), text=$('apiStatus');
    if(dot && text){
      dot.className='dot';
      if(status==='ok'){ dot.classList.add('ok'); text.textContent=msg||'데이터 수신 완료'; }
      else if(status==='loading'){ dot.classList.add('loading'); text.textContent=msg||'가져오는 중...'; }
      else { dot.classList.add('idle'); text.textContent=msg||'대기 중'; }
      const ts=$('apiLastFetched');
      if(ts&&status==='ok') ts.textContent=`(${new Date().toLocaleTimeString('ko-KR')})`;
    }
    // noOverlay=true면 오버레이 토글 스킵 (열린 상태도 건드리지 않음)
    if (opts && opts.noOverlay) return;
    // 풀스크린 로딩 오버레이 토글
    const loading=$('dpLoading');
    if(loading){
      loading.classList.toggle('open', status==='loading');
      loading.setAttribute('aria-hidden', status==='loading' ? 'false' : 'true');
      const m=$('dpLoadingMsg');
      if(m && status==='loading') m.textContent = msg || '경기 데이터 불러오는 중…';
    }
  }

  // 마지막으로 요청된 경기 ID — 폴링 재개 가드(wakeAndFetch 등) 비교에 사용. fixtureId 문자열 그대로 저장. (_lastFetchId, 점수판별)

  // fetchAndApplyFixtureData 호출마다 증가하는 시퀀스 번호 — in-flight 응답 폐기 가드용.
  // 같은 fixtureId로 겹쳐 호출되면(강제 새로고침 + 폴링 등) _lastFetchId만으로는 둘을 구분 못해
  // 늦게 도착한 이전 요청의 응답이 더 최신 요청의 결과를 덮어쓸 수 있었음. (_fetchSeq, 점수판별)

  // 마지막 fixture 응답 보관 — scorer 토글 변경 시 events에서 notes 재구성용 (_lastFixtureData, 점수판별)

  // 폴링 응답에서 점수/득점자 변경 감지용 스냅샷. fetchAndApplyFixtureData가 성공할 때마다
  // applyFixtureToState로 state 갱신한 직후의 값을 저장해 두고, 다음 호출 때 비교.
  // null이면 첫 fetch라는 뜻 → 깜빡임 없이 스냅샷만 초기화. (_flashSnapshot, 점수판별)

  /**
   * 폴링 응답으로 점수/득점자가 바뀐 부분만 깜빡임 효과 발동.
   * 1) 현재 state에서 비교 키(score/note 4종) 추출.
   * 2) 직전 스냅샷이 있으면 키별 비교 → 변경된 박스만 flashScore/flashNote 호출.
   * 3) 새 스냅샷으로 갱신.
   * 첫 fetch는 _flashSnapshot이 null이라 깜빡임 없이 스냅샷만 채움.
   */
  function maybeTriggerFixtureFlash() {
    const homeNote = state.notes?.home ?? '';
    const awayNote = state.notes?.away ?? '';
    const next = {
      homeScore: state.homeScore,
      awayScore: state.awayScore,
      homeNote,
      awayNote,
    };

    if (_flashSnapshot) {
      // 변경된 항목만 반응. 점수가 늘면 골 애니메이션(goal-player.js)이 맡고, 재생할 수 없거나 줄었으면 숫자를 깜빡인다.
      for (const side of ['home', 'away']) {
        const before = _flashSnapshot[`${side}Score`], after = next[`${side}Score`];
        if (before !== after && !window.goalPlayer?.scored(side, before, after)) window.flashScore?.(side);
      }
      if (_flashSnapshot.homeNote  !== next.homeNote  && typeof window.flashNote  === 'function') window.flashNote('home');
      if (_flashSnapshot.awayNote  !== next.awayNote  && typeof window.flashNote  === 'function') window.flashNote('away');
    }

    _flashSnapshot = next;
    window.goalPlayer?.prepare();
  }

  /**
   * 팀 로고 URL 결정 — 설정 토글 'teamLogo'에 따라 기본/협회 중 선택.
   *   'logo' (default): matchInfo.homeTeamLogo (클럽=팀 로고, 국가대표=국기)
   *   'fa'            : matchInfo.homeTeamFaUrl (협회 로고). null이면 'logo'로 자동 폴백.
   */
  function resolveTeamLogoUrl(matchInfo, side) {
    const override = state[side + 'LogoUpload'];
    if (override?.url && override.fixtureId === String(matchInfo?.fixtureId ?? '')) return override.url;
    const useFa = typeof getSetting === 'function' && getSetting('teamLogo') === 'fa';
    const faKey = side === 'home' ? 'homeTeamFaUrl' : 'awayTeamFaUrl';
    const logoKey = side === 'home' ? 'homeTeamLogo' : 'awayTeamLogo';
    if (useFa && matchInfo?.[faKey]) return matchInfo[faKey];
    return matchInfo?.[logoKey] || '';
  }
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [fixture 팀 컬러 적용]
  // 1) /fixture가 primary/number를 주면 그대로 state.colors에 반영한다.
  //    백엔드가 null일 때만 teams.csv override를 채워서 내려보낸다.
  // 2) 한쪽만 오면 기존 백엔드 보정 정책과 맞춰 단일 색을 배경으로 쓰고 보색을 글자색으로 채운다.
  // 3) 둘 다 없으면 stale color를 막기 위해 variables.css 기본값을 먼저 적용한다.
  // 4) 그 뒤 로고 픽셀 팔레트 추출이 성공하면 기본값을 대표 색 부류 기반 색상으로 교체한다.
  // 5) 로고로 얻은 홈/원정 primary가 비슷하면 원정 primary/number를 뒤집는다.
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // home/away에 따라 API 필드명과 state.colors 필드명이 달라지는 부분을 한 곳에 묶는다.
  // 이후 함수들은 side만 넘기면 같은 로직으로 홈/원정을 모두 처리한다.
  function fixtureTeamColorKeys(side) {
    return side === 'away'
      ? { bg: 'awayBg', text: 'awayText', primary: 'awayPrimaryColor', number: 'awayNumberColor' }
      : { bg: 'homeBg', text: 'homeText', primary: 'homePrimaryColor', number: 'homeNumberColor' };
  }

  // API는 '#' 없는 6자리 hex를 주지만, 프런트 fallback은 '#rrggbb'도 다룬다.
  // 여기서 모두 '#rrggbb'로 통일해 뒤쪽 비교/저장 로직이 한 형식만 보게 한다.
  function fixtureNormalizeApiColor(value) {
    if (typeof normalizeTeamColorHex === 'function') return normalizeTeamColorHex(value);
    const raw = String(value || '').trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(raw)) {
      return '#' + raw.split('').map(ch => ch + ch).join('').toLowerCase();
    }
    if (/^[0-9a-fA-F]{6}$/.test(raw)) return '#' + raw.toLowerCase();
    return null;
  }

  // primary 또는 number 중 한쪽만 있을 때 비어 있는 쪽을 채우는 색.
  // 백엔드의 단일 색 fallback 정책과 맞춰 보색을 우선 사용한다.
  function fixtureFallbackNumberColor(bg) {
    if (typeof teamColorComplementHex === 'function') return teamColorComplementHex(bg) || '#ffffff';
    if (typeof teamColorReadableText === 'function') return teamColorReadableText(bg);
    return '#ffffff';
  }

  // 로고 팔레트 추출까지 실패했을 때 마지막으로 쓰는 기본 팀 컬러.
  // utils.js가 있으면 variables.css의 :root 선언을 읽고, 없으면 동일한 하드코딩 기본값을 쓴다.
  function getFixtureDefaultTeamColors(side) {
    if (typeof getDefaultTeamColors === 'function') return getDefaultTeamColors(side);
    return side === 'away'
      ? { bg: '#ef4444', text: '#ffffff' }
      : { bg: '#1d4ed8', text: '#ffffff' };
  }

  // 실제 state.colors에 색을 쓰는 단일 진입점.
  // applied와 changed를 분리한다. 같은 색을 다시 적용해도 applied=true여야 기본색 fallback으로 오인하지 않는다.
  function setFixtureTeamColorPair(side, colors) {
    const keys = fixtureTeamColorKeys(side);
    const bg = fixtureNormalizeApiColor(colors?.bg);
    const text = fixtureNormalizeApiColor(colors?.text);
    if (!bg || !text) return { applied: false, changed: false };

    state.colors = state.colors || {};
    const changed = state.colors[keys.bg] !== bg || state.colors[keys.text] !== text;
    state.colors[keys.bg] = bg;
    state.colors[keys.text] = text;
    return { applied: true, changed };
  }

  // 동기 적용 경로에서는 "색상 한 쌍이 유효하게 들어왔는지"만 필요하다.
  function applyFixtureTeamColorPair(side, colors) {
    return setFixtureTeamColorPair(side, colors).applied;
  }

  // /fixture 색상 적용 규칙.
  // 둘 다 있으면 그대로 쓰고, 하나만 있으면 있는 색을 배경으로 승격한 뒤 number는 보색으로 채운다.
  function applyFixtureTeamColorsFromApi(side, primaryColor, numberColor) {
    const bg = fixtureNormalizeApiColor(primaryColor);
    const text = fixtureNormalizeApiColor(numberColor);
    if (bg && text) return applyFixtureTeamColorPair(side, { bg, text });
    if (bg) return applyFixtureTeamColorPair(side, { bg, text: fixtureFallbackNumberColor(bg) });
    if (text) return applyFixtureTeamColorPair(side, { bg: text, text: fixtureFallbackNumberColor(text) });
    return false;
  }

  /** 응답의 팀별 API 색을 비교용 문자열로 만든다. 색이 없으면 빈 문자열이다. */
  function fixtureApiColorKey(matchInfo, side) {
    const keys = fixtureTeamColorKeys(side);
    const colors = [matchInfo?.[keys.primary], matchInfo?.[keys.number]].map(value => fixtureNormalizeApiColor(value) || '');
    return colors.some(Boolean) ? colors.join('|') : '';
  }

  // 별도 창의 응답은 메인 창보다 오래됐을 수 있어 기준으로 쓰지 않는다. 기준이 없으면 메인 창의 다음 응답이 기준이 된다.
  window.currentFixtureApiColors = fixtureId => {
    const matchInfo = window.__POPOUT_MODE__ ? null : _lastFixtureData?.matchInfo;
    if (!matchInfo || String(matchInfo.fixtureId ?? '') !== fixtureId) return null;
    return { home: fixtureApiColorKey(matchInfo, 'home'), away: fixtureApiColorKey(matchInfo, 'away') };
  };

  /**
   * 사용자가 색을 바꾼 뒤 API 색이 달라진 팀만 새 API 색으로 바꾼다. 두 팀 모두 달라지면 사용자 색 기록을 지운다.
   * API 색이 그대로이거나 비어 있으면 사용자 색을 유지한다.
   */
  function applyChangedApiTeamColors(matchInfo, fixtureId) {
    const saved = state.teamColorsByFixture?.[fixtureId];
    if (window.__POPOUT_MODE__ || !saved) return;
    const base = saved.api || {};
    const next = { ...base };
    const changed = ['home', 'away'].filter(side => {
      const key = fixtureApiColorKey(matchInfo, side);
      if (base[side] === undefined) { next[side] = key; return false; }
      if (!key || key === base[side]) return false;
      next[side] = key;
      return true;
    });
    saved.api = next;
    if (!changed.length) return;
    if (changed.length === 2) {
      delete state.teamColorsByFixture[fixtureId];
      state.teamColorOverride = false;
      state.teamColorOverrideFixtureId = null;
      return;
    }
    const side = changed[0];
    const keys = fixtureTeamColorKeys(side);
    applyFixtureTeamColorsFromApi(side, matchInfo[keys.primary], matchInfo[keys.number]);
    if (side === 'away') swapFixtureAwayColorsIfPrimaryConflicts(state.colors.homeBg, matchInfo.awayPrimaryColor);
    saveFixtureTeamColors();
  }

  function fixtureDataForColorReset() {
    if (_lastFixtureData?.matchInfo) return _lastFixtureData;
    try { return normalizeMissingValues(JSON.parse(sessionStorage.getItem('cached_fixture_data') || 'null')); }
    catch { return null; }
  }

  window.canResetFixtureTeamColors = () => !!fixtureDataForColorReset()?.matchInfo;
  /**
   * 지정한 팀 또는 양 팀의 색상을 현재 경기의 자동 색상으로 되돌립니다.
   * @param {'home'|'away'} [onlySide] 생략하면 양 팀을 초기화한다.
   * @returns {boolean} 초기화할 경기 정보가 있고 요청이 유효하면 true이다.
   */
  window.resetFixtureTeamColors = function(onlySide) {
    if (onlySide !== undefined && onlySide !== 'home' && onlySide !== 'away') return false;
    const data = fixtureDataForColorReset();
    if (!data?.matchInfo) return false;
    // 한 팀만 초기화할 때는 상대 팀의 사용자 지정 색상 보호를 유지한다.
    if (!onlySide) {
      if (state.teamColorsByFixture) delete state.teamColorsByFixture[String(data.matchInfo.fixtureId)];
      state.teamColorOverride = false;
      state.teamColorOverrideFixtureId = null;
    }
    (onlySide ? [onlySide] : ['home', 'away']).forEach(side => {
      const keys = fixtureTeamColorKeys(side);
      if (!applyFixtureTeamColorsFromApi(side, data.matchInfo[keys.primary], data.matchInfo[keys.number])) {
        applyFixtureTeamColorPair(side, getFixtureDefaultTeamColors(side));
      }
    });
    // 원정 색을 되돌렸으면 경기 로딩 때와 같은 기준으로 홈 배경과 비교해 원정 primary/number를 맞바꾼다.
    // 홈만 초기화할 때는 사용자가 정한 원정 색을 건드리지 않는다. 초기화 뒤 사용자가 다시 맞바꾸면 override로 보존된다.
    if (onlySide !== 'home') {
      swapFixtureAwayColorsIfPrimaryConflicts(state.colors?.homeBg, data.matchInfo.awayPrimaryColor);
    }
    if (onlySide) saveFixtureTeamColors();
    render();
    persist();
    document.dispatchEvent(new CustomEvent('theme:colors-changed'));
    queueFixtureLogoTeamColorFallback(data, false, onlySide);
    return true;
  };

  // 로고 fallback은 API 색상이 양쪽 모두 없을 때만 실행한다.
  // 백엔드가 primary/number를 주면 (teams.csv override 포함) 로고로 덮지 않는다.
  function fixtureHasAuthoritativeTeamColor(matchInfo, side) {
    const keys = fixtureTeamColorKeys(side);
    return !!fixtureNormalizeApiColor(matchInfo?.[keys.primary]) || !!fixtureNormalizeApiColor(matchInfo?.[keys.number]);
  }

  function fixtureCurrentTeamColorPair(side) {
    const keys = fixtureTeamColorKeys(side);
    return {
      bg: state.colors?.[keys.bg],
      text: state.colors?.[keys.text],
    };
  }

  function fixtureTeamColorsTooSimilar(a, b) {
    if (typeof teamColorsVisuallySimilar === 'function') return teamColorsVisuallySimilar(a, b);
    return fixtureNormalizeApiColor(a) === fixtureNormalizeApiColor(b);
  }

  // 홈 배경과 원정 API primary가 둘 다 있고 시각적으로 비슷하면 현재 원정 primary/number를 맞바꾼다.
  // 경기 로딩(applyFixtureToState)과 팀컬러 초기화(resetFixtureTeamColors)가 같은 기준을 쓴다.
  function swapFixtureAwayColorsIfPrimaryConflicts(homeBgColor, awayPrimaryColor) {
    const homeBg = fixtureNormalizeApiColor(homeBgColor);
    const awayPrimary = fixtureNormalizeApiColor(awayPrimaryColor);
    if (!homeBg || !awayPrimary || !fixtureTeamColorsTooSimilar(homeBg, awayPrimary)) return false;
    const current = fixtureCurrentTeamColorPair('away');
    if (!current.bg || !current.text) return false;
    return applyFixtureTeamColorPair('away', { bg: current.text, text: current.bg });
  }

  // 홈/원정 fallback primary가 서로 비슷하면 원정 쪽만 뒤집는다.
  // 팀 내부 primary-number는 Delta E 45 이상으로 골라 두었고, 팀 간 similar는 Delta E 30 미만으로 보므로
  // CIE76 거리 기준으로 swap 이후 원정 배경은 홈 배경에서 최소 약 15 이상 떨어지는 여유가 생긴다.
  function resolveFixtureFallbackPrimaryConflict(results) {
    const bySide = new Map(results.map(result => [result.side, result.colors]));
    const awayColors = bySide.get('away');
    if (!awayColors) return results;

    const homeColors = bySide.get('home') || fixtureCurrentTeamColorPair('home');
    const homeBg = fixtureNormalizeApiColor(homeColors?.bg);
    const awayBg = fixtureNormalizeApiColor(awayColors?.bg);
    const awayText = fixtureNormalizeApiColor(awayColors?.text);
    if (!homeBg || !awayBg || !awayText || !fixtureTeamColorsTooSimilar(homeBg, awayBg)) return results;

    return results.map(result => result.side === 'away'
      ? { ...result, colors: { bg: awayText, text: awayBg } }
      : result);
  }

  // 비동기 로고 팔레트 추출.
  // 성공하면 대표 색 부류 기반 색상을, 실패하면 variables.css 기본색을 반환한다.
  async function resolveFixtureLogoTeamColors(matchInfo, side) {
    const logoUrl = resolveTeamLogoUrl(matchInfo, side);
    const extracted = typeof extractTeamColorsFromLogo === 'function'
      ? await extractTeamColorsFromLogo(logoUrl)
      : null;
    return extracted || getFixtureDefaultTeamColors(side);
  }

  // 첫 render는 기본색으로 즉시 끝내고, 로고 색상은 뒤늦게 도착하면 state.colors만 갱신한다.
  // _lastFixtureData.matchInfo는 API 원본 확인용으로 남겨 두기 때문에 여기서 수정하지 않는다.
  // 응답이 늦게 도착했거나 사용자가 컬러를 수동 수정한 경우에는 적용하지 않는다.
  /**
   * API 색상이 없는 팀의 로고 색상을 비동기로 추출해 적용한다.
   * @param {Object} data 색상을 적용할 경기 데이터이다.
   * @param {boolean} preserveTeamColors 사용자 지정 색상을 유지하면 추출을 생략한다.
   * @param {'home'|'away'} [onlySide] 한 팀만 초기화할 때 추출 대상을 제한한다.
   */
  function queueFixtureLogoTeamColorFallback(data, preserveTeamColors, onlySide) {
    if (preserveTeamColors) return;
    const matchInfo = data?.matchInfo || {};
    const sides = (onlySide ? [onlySide] : ['home', 'away']).filter(side => !fixtureHasAuthoritativeTeamColor(matchInfo, side));
    if (!sides.length) return;
    const resetColors = onlySide ? fixtureCurrentTeamColorPair(onlySide) : null;

    const fixtureId = String(matchInfo.fixtureId ?? '').trim();
    // 추출은 나중에 끝나므로 요청한 점수판을 잡아 두고 그 점수판에 적용한다(지워졌으면 버림).
    const board = currentBoard();
    Promise.all(sides.map(async side => ({
      side,
      colors: await resolveFixtureLogoTeamColors(matchInfo, side),
    }))).then(results => runForBoard(board, () => {
      const currentFixtureId = String(_lastFixtureData?.matchInfo?.fixtureId ?? '').trim();
      if (fixtureId && currentFixtureId && currentFixtureId !== fixtureId) return;
      if (onlySide) {
        const current = fixtureCurrentTeamColorPair(onlySide);
        if (current.bg !== resetColors.bg || current.text !== resetColors.text) return;
      } else if (state.teamColorOverride && (!fixtureId || state.teamColorOverrideFixtureId === fixtureId)) return;

      const adjustedResults = resolveFixtureFallbackPrimaryConflict(results);
      let changed = false;
      for (const { side, colors } of adjustedResults) {
        changed = setFixtureTeamColorPair(side, colors).changed || changed;
      }
      if (!changed) return;

      if (onlySide) saveFixtureTeamColors();
      render();
      persist();
      // 패널(라인업 칩 등)은 선택된 점수판 색을 쓰므로 그때만 알린다.
      if (board === selectedBoard()) document.dispatchEvent(new CustomEvent('theme:colors-changed', { detail: { key: 'homeBg' } }));
    })).catch(err => console.warn('Failed to apply logo team color fallback:', err));
  }

  // ─── 자동 폴링 ─────────────────────────────────────────────────
  // 정책:
  //   - 경기 시작 전(NS + kickoffUtc 있음): 1시간 전부터 10분 간격, 1분 전부터 15초 간격
  //   - 진행 중·구간 사이 휴식(1H/HT/2H/ET1/ET2/BT/PSO): 15초 간격으로 호출
  //   - FT 첫 감지 후 3분까지: 15초 간격, 이후 3분: 1분 간격
  //   - FT + 6분 경과: 호출 중단
  //   - INT(중단, 재개 가능): 5분 간격으로 재확인. 첫 감지로부터 30분 넘게 지속되면
  //     수동 새로고침을 안내하는 alert를 1회만 띄우고 그 뒤로는 자동 재확인 중단.
  //   - ABD(중단/취소, 재개 안 됨): 감지 즉시 안내 alert를 1회만 띄우고 호출 영구 중단.
  //   - 그 외 비정상 상태(PST/CANC/SUSP/AWD/WO): 조용히 호출 중단.
  //   - kickoffUtc 없는 NS: 안전하게 15초 간격으로 재호출 (fallback)
  const FT_LIKE_STATUSES    = new Set(['FT','AET','PEN']); // 백엔드는 'FT'로 통일하지만 방어

  // 다음 조회 예약(_pollTimer/_pollWake/_pollDueAt/_pollWakeToken)은 점수판별 board.poll에 있다.
  // 예약한 타이머는 나중에 실행되므로 예약할 때의 poll 객체를 직접 잡아 둔다.

  /** @param {object} [poll] 대상 점수판의 board.poll. 생략하면 지금 다루는 점수판 */
  function cancelPollingWake(poll = currentBoard().poll) {
    if (poll.timer != null) clearTimeout(poll.timer);
    poll.timer = null;
    poll.wake = null;
    poll.dueAt = 0;
    poll.wakeToken++;
  }

  // 점수판이 둘 이상이면 안내 앞에 어느 점수판 경기인지 붙인다(B-5). 같은 순간에 여러 경기의
  // 안내가 생기면 alert를 연달아 띄우지 않고 다음 작업에서 한 창으로 합친다.
  let _pollingAlertQueue = [];
  function pollingNoticePrefix() {
    if (boards.length < 2) return '';
    const info = _lastFixtureData?.matchInfo;
    const teams = info ? ` (${pickMatchTeamName(info, 'home')} vs ${pickMatchTeamName(info, 'away')})` : '';
    return `${currentBoard().id}번 점수판${teams}: `;
  }
  function queuePollingAlert(message) {
    _pollingAlertQueue.push(message);
    if (_pollingAlertQueue.length > 1) return;
    setTimeout(() => {
      const messages = _pollingAlertQueue;
      _pollingAlertQueue = [];
      alert(messages.join('\n\n'));
    }, 0);
  }

  function showPollingStopReason(reason) {
    const isSelected = currentBoard() === selectedBoard();
    if (reason === 'ABD' && !_abdAlertShown) {
      _abdAlertShown = true;
      showToast(`${pollingNoticePrefix()}경기가 중단(Abandoned)되어 자동 갱신을 중단합니다.`);
      if (isSelected) setApiStatus('idle', '경기 중단 (ABD) — 자동 갱신 중단');
    }
    if (reason === 'INT' && !_intAlertShown) {
      _intAlertShown = true;
      queuePollingAlert(`${pollingNoticePrefix()}경기가 30분 넘게 중단(Interrupted)된 상태입니다. 경기 재개 시 수동으로 새로고침해 주세요.`);
    }
  }

  // 절대 시각으로 예약해 복귀 시 밀린 호출을 한 번만 실행한다.
  // 브라우저 자체의 실행 중단은 웹 타이머로 해제할 수 없다.
  function schedulePollingWake(callback, delayMs, poll = currentBoard().poll) {
    cancelPollingWake(poll);
    const token = poll.wakeToken;
    poll.dueAt = Date.now() + Math.max(0, delayMs);
    const arm = () => {
      const delay = Math.min(2147483647, Math.max(0, poll.dueAt - Date.now()));
      poll.timer = setTimeout(fire, delay);
    };
    const fire = () => {
      if (token !== poll.wakeToken || !poll.wake) return;
      if (Date.now() < poll.dueAt) {
        if (poll.timer != null) clearTimeout(poll.timer);
        arm();
        return;
      }
      cancelPollingWake(poll);
      callback();
    };
    poll.wake = fire;
    arm();
  }

  /** 탭 복귀 등에서 시각이 지난 예약을 모든 점수판에서 한 번씩 실행한다. */
  function resumeOverduePolling() {
    boards.slice().forEach(board => {
      const poll = board.poll;
      if (poll.wake && Date.now() >= poll.dueAt) poll.wake();
    });
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) resumeOverduePolling();
  });
  document.addEventListener('resume', resumeOverduePolling);
  window.addEventListener('pageshow', resumeOverduePolling);
  window.addEventListener('focus', resumeOverduePolling);
  window.addEventListener('online', resumeOverduePolling);

  // FT/INT/ABD 추적값도 점수판별(board.poll): _ftFirstDetectedAt, _intFirstDetectedAt(INT 첫 감지 시각 — 30분 경과 판정용),
  // _intAlertShown(같은 중단 동안 alert 중복 표시 방지), _abdAlertShown(ABD 감지 시 안내 1회만 표시).

  /** 진행 중인 폴링 타이머 취소 + FT/INT/ABD 추적 상태 리셋 */
  function clearPolling(resetFt = true) {
    cancelPollingWake();
    if (resetFt) {
      _ftFirstDetectedAt = null;
      _intFirstDetectedAt = null;
      _intAlertShown = false;
      _abdAlertShown = false;
    }
  }

  /**
   * 다음 호출을 적절한 시점에 예약. 응답 받은 직후 호출하면 됨.
   * 사용자가 다른 fixtureId로 바꾸면 _lastFetchId 비교로 자동 폐기됨.
   *
   * 1) FT 도달 — 킥오프 후 4시간 이상 경과면 종료. 그 외엔 처음 3분은 15초, 이후 3분은 1분 간격.
   * 2) ABD(중단/취소, 재개 안 됨) — 안내 alert 1회 후 폴링 영구 중단.
   * 3) 그 외 비정상 상태(PST/CANC/SUSP/AWD/WO) — 조용히 폴링 중단. (INT는 5)에서 별도 처리)
   * 4) NS + kickoffUtc 알면 — 1시간 전부터 10분 간격, 1분 전부터 15초 간격.
   * 5) INT(중단, 재개 가능) — 5분 간격 재확인. 30분 경과 시 안내 alert 1회 후 재확인도 중단.
   * 6) FT-like — 위 종료 유예 정책을 적용.
   * 7) LIVE/NS — 15초 간격.
   * 8) 그 외 미지의 status — 안전하게 폴링 안 함.
   */
  function schedulePoll(data) {
    if (window.__POPOUT_MODE__) return;
    const fixtureId = String(data?.matchInfo?.fixtureId ?? '').trim();
    const tracking = { ftFirstDetectedAt: _ftFirstDetectedAt, intFirstDetectedAt: _intFirstDetectedAt };
    const plan = getFixturePollingPlan(data, tracking);
    _ftFirstDetectedAt = tracking.ftFirstDetectedAt;
    _intFirstDetectedAt = tracking.intFirstDetectedAt;
    if (tracking.intFirstDetectedAt == null) _intAlertShown = false;
    if (data?.matchInfo?.status !== 'ABD') _abdAlertShown = false;
    showPollingStopReason(plan.reason);
    cancelPollingWake();
    console.info('[경기 폴링 예약]', {
      fixtureId, status: data?.matchInfo?.status,
      nextPollAt: plan.delay == null || state.manualMode ? null : new Date(Date.now() + plan.delay).toISOString(),
      stopped: !fixtureId || state.manualMode || plan.delay == null,
      visibility: document.visibilityState, focused: document.hasFocus()
    });
    if (!fixtureId || state.manualMode || plan.delay == null) return;
    // 예약을 건 점수판을 잡아 둔다. 실행될 때 선택이 바뀌어 있어도 이 점수판 경기를 조회한다.
    const board = currentBoard();
    const poll = board.poll;
    const wakeAndFetch = async () => {
      if (!boards.includes(board)) return;
      if (poll.fetchId !== fixtureId || board.state.manualMode || window.__POPOUT_MODE__) return;
      const before = poll.seq;
      try {
        const result = await fetchAndApplyFixtureData(fixtureId, { silent: true, board });
        if (result) return;
      } catch (error) { console.error('Silent poll error:', error); }
      if (poll.seq === before + 1 && poll.fetchId === fixtureId && !board.state.manualMode && poll.data && !poll.wake) {
        runForBoard(board, () => schedulePoll(poll.data));
      }
    };
    schedulePollingWake(wakeAndFetch, plan.delay, poll);
  }

  // [새로고침용 경기 응답 캐시] 탭을 닫으면 지워지는 sessionStorage에 둔다.
  //   cached_fixture_data            선택된 점수판 경기의 응답 하나(점수판이 하나였을 때와 같음, 이전 버전과 별도 창도 읽음)
  //   obs.boards.fixtureCache.v1     나머지 점수판 경기 { 경기ID: 응답 }. 점수판이 하나면 만들지 않는다.
  // 폴링마다 모든 응답을 다시 풀고 묶지 않도록 JSON 문자열을 경기 ID별로 들고 있다가 이어 붙여 쓴다.
  const SUB_FIXTURE_CACHE_KEY = 'obs.boards.fixtureCache.v1';
  const _fixtureCacheTexts = new Map();

  /** 지금 다루는 점수판의 경기 응답을 캐시에 넣고 저장한다. */
  function saveFixtureCache(fixtureId, data) {
    const id = String(fixtureId ?? '').trim();
    if (!id) return;
    currentBoard().poll.cacheId = id;
    _fixtureCacheTexts.set(id, JSON.stringify(data));
    writeFixtureCaches();
  }

  /** 들고 있는 캐시를 sessionStorage에 쓴다. 어느 점수판에도 없는 경기는 버린다. */
  function writeFixtureCaches() {
    const owned = new Set([...boards.map(board => board.poll.cacheId), ...unopenedBoards.map(entry => entry.fixtureId)].filter(Boolean));
    [..._fixtureCacheTexts.keys()].forEach(id => { if (!owned.has(id)) _fixtureCacheTexts.delete(id); });
    const put = (key, value) => { try { sessionStorage.setItem(key, value); return true; } catch { return false; } };
    const remove = key => { try { sessionStorage.removeItem(key); } catch {} };

    const selectedId = selectedBoard().poll.cacheId;
    const selectedText = _fixtureCacheTexts.get(selectedId);
    owned.delete(selectedId);
    if (!selectedText) remove('cached_fixture_data');
    else if (!put('cached_fixture_data', selectedText)) {
      // 용량이 모자라면 나머지 점수판 캐시를 먼저 비운다. 빠진 경기는 새로고침 때 새로 조회한다.
      remove(SUB_FIXTURE_CACHE_KEY);
      if (!put('cached_fixture_data', selectedText)) {
        // 이전 응답이 새 경기 ID를 덮지 않게 지우고 단일 점수판도 새로고침 때 다시 조회한다.
        remove('cached_fixture_data');
        if (!owned.size) {
          put(SUB_FIXTURE_CACHE_KEY, '{}');
          return;
        }
      }
    }
    if (!owned.size) { remove(SUB_FIXTURE_CACHE_KEY); return; }
    // 다 들어가지 않으면 하나씩 줄인다. 빈 객체라도 남겨 두면 새로고침인지 새 탭인지 구분할 수 있다.
    const subs = [...owned].filter(id => _fixtureCacheTexts.has(id)).map(id => `${JSON.stringify(id)}:${_fixtureCacheTexts.get(id)}`);
    while (!put(SUB_FIXTURE_CACHE_KEY, `{${subs.join(',')}}`) && subs.length) subs.pop();
  }

  /**
   * 저장된 캐시를 읽어 들고 있는다. 손상된 값은 버린다.
   * @returns {{caches:Map<string, object>, sameTab:boolean}} 경기 ID별 응답과, 점수판이 여러 개인 채로
   *   같은 탭을 새로고침했는지 여부(나머지 점수판 캐시 키가 남아 있는지로 구분)
   */
  function loadFixtureCaches() {
    const caches = new Map();
    // sessionStorage 우선 — localStorage는 구버전 마이그레이션용 fallback 후 정리
    let raw = sessionStorage.getItem('cached_fixture_data');
    if (!raw) {
      raw = localStorage.getItem('cached_fixture_data');
      if (raw) try { sessionStorage.setItem('cached_fixture_data', raw); } catch {}
    }
    try { localStorage.removeItem('cached_fixture_data'); } catch {}
    const subRaw = sessionStorage.getItem(SUB_FIXTURE_CACHE_KEY);
    const add = (id, data) => {
      if (!id || !data?.matchInfo) return;
      caches.set(id, data);
      _fixtureCacheTexts.set(id, JSON.stringify(data));
    };
    try {
      Object.entries(JSON.parse(subRaw || '{}') || {}).forEach(([id, data]) => add(normalizeSavedFixtureId(id), data));
    } catch {}
    try {
      const data = JSON.parse(raw || 'null');
      const id = String(data?.matchInfo?.fixtureId ?? '').trim();
      add(id, data);
      // 선택된 점수판의 경기는 이 캐시가 기준이다(점수판 목록이 없던 버전에서 온 값 포함).
      if (caches.has(id)) selectedBoard().poll.cacheId = id;
    } catch {}
    return { caches, sameTab: !!subRaw };
  }

  /**
   * 경기 ID 변경/취소 시 fixture에서 파생된 모든 state를 초기 상태로 되돌린다.
   *
   * 1) 폴링 타이머 정리 + 마지막 fetch id/스냅샷/팀컬러 override 리셋.
   * 2) 옵션에 따라 경기 캐시 + fixtureId 제거.
   * 3) 수동 모드면 패널만 비우고 종료(state는 사용자 입력 유지).
   * 4) 자동 모드면 점수/이름/하프/추가시간/PK까지 모두 default로 초기화 + 타이머 정지.
   * 5) 라인업/이벤트/스탯 패널 비우고 render+persist+상태 배지 갱신.
   */
  function resetFixtureDrivenState({ clearFixtureId = false, clearCache = false, statusMessage = '' } = {}) {
    window.boardTest?.stop(currentBoard());
    // 지금 다루는 점수판(withBoard 대상)을 비운다. 패널·경기 ID 입력·캐시·상태 표시는 선택된 점수판일 때만 바꾼다.
    const isSelected = currentBoard() === selectedBoard();
    const hadFixture = !!_lastFixtureData;
    clearPolling();
    lastFixturePoll = null;
    currentBoard().poll.failures = 0;
    renderPollFailures();
    renderLastFixturePoll();
    _lastFetchId = null;
    _lastFixtureData = null;
    _flashSnapshot = null;
    state.teamColorOverride = false;
    state.teamColorOverrideFixtureId = null;

    if (clearCache) {
      currentBoard().poll.cacheId = null;
      writeFixtureCaches();
    }
    if (clearFixtureId) {
      activeFixtureId = null;
    }
    if (clearFixtureId && isSelected) {
      setFixtureId(null);
      // 불러올 경기 없이 메인 화면이 비면 일정에서 다음 경기를 고를 수 있게 한다.
      // 다른 점수판에 경기나 수동 입력이 있으면 방송 중인 화면을 벗어나지 않는다.
      const page = document.querySelector('.page.active')?.id;
      const othersInUse = boards.some(board => board !== currentBoard() && (board.poll.cacheId || board.state.manualMode));
      if (!state.manualMode && !othersInUse && !window.__POPOUT_MODE__
        && (page === 'page-main-big' || page === 'page-main-small')) {
        window.activatePage?.('schedule', { historyMode: 'replace' });
      }
    }

    if (state.manualMode) {
      if (isSelected) clearFixturePanels(statusMessage);
      return;
    }

    window.goalPlayer?.stop(currentBoard());
    state.teamNicknameTeams = null;
    state.homeName = 'HOME';
    state.awayName = 'AWAY';
    state.homeScore = 0;
    state.awayScore = 0;
    state.homeLogo = '';
    state.awayLogo = '';
    state.extra = 0;
    state.extraShown = false;
    state.extraManualOverride = false; // 새 fixture로 넘어가면 override 풀림
    state.redHome = 0;
    state.redAway = 0;
    state.subsUsed = { home: 0, away: 0 };
    state.subsBench = { home: 0, away: 0 };
    state.subsExtraTime = false;
    state.subsLinked = false;
    state.notes = { home: '', away: '' };
    if (typeof window.pauseClockTimer === 'function') window.pauseClockTimer();
    else state.running = false;
    state.pk = { home: [], away: [] };
    state.pkScore = { home: null, away: null };
    state.pkLastExitedAt = 0;
    state.psoModeForced = false;
    state.psoModeFixtureId = null;
    setMatchHalf('1');

    // 점수판이 여럿이면 경기가 없던 점수판을 비울 때 직전 점수판의 패널을 그대로 둔다(A-13).
    if (isSelected && (hadFixture || boards.length < 2)) {
      cancelSelectedPanels();
      pendingTacticsTimeline = null;
      if (typeof applyLineupPanels === 'function') applyLineupPanels(null);
      if (typeof applyEventsPanel === 'function') applyEventsPanel(null);
      if (typeof applyStatsPanel === 'function') applyStatsPanel(null);
      if (typeof applyTacticsTimeline === 'function') applyTacticsTimeline(null);
    }

    render();
    persist();
    if (isSelected) setApiStatus('idle', statusMessage);
  }

  /** 선택된 점수판에 경기가 없을 때 패널을 비우고 상태 표시를 바꾼다. */
  function clearFixturePanels(statusMessage) {
    cancelSelectedPanels();
    pendingTacticsTimeline = null;
    setPanelBoard(null);
    if (typeof applyLineupPanels === 'function') applyLineupPanels(null);
    if (typeof applyEventsPanel === 'function') applyEventsPanel(null);
    if (typeof applyStatsPanel === 'function') applyStatsPanel(null);
    if (typeof applyTacticsTimeline === 'function') applyTacticsTimeline(null);
    setApiStatus('idle', statusMessage);
  }

  // [폴링 시각 엇갈리기 (Iter 12 B-6)] 여러 점수판의 요청이 한꺼번에 몰리지 않게, 다른 점수판 요청이
  // 2초 안에 있었으면 이 요청을 그만큼 미룬다. 한 점수판의 다음 조회 계산(schedulePoll)은 바꾸지 않는다.
  // 선택된 점수판에서 직접 불러온 요청과 새로고침 버튼은 기다리게 하지 않는다.
  const POLL_GATE_MS = 2000;
  let _pollGate = { board: null, at: 0 };
  function pollGateDelay(board, userRequest) {
    const now = Date.now();
    const wait = userRequest || _pollGate.board === board ? 0
      : Math.max(0, _pollGate.at + POLL_GATE_MS - now);
    _pollGate = { board, at: now + wait };
    return wait;
  }

  /**
   * 경기 ID로 백엔드 API 호출 → FixtureResponseDto를 점수판 state + 패널에 일괄 적용.
   *
   * 처리 단계:
   * 1) 대상 점수판을 정한다(options.board, 기본은 지금 다루는 점수판). 응답이 오는 동안 선택이
   *    바뀌어도 그 점수판에 반영하도록, 요청 전 처리와 응답 반영을 각각 withBoard/runForBoard로 감싼다.
   *    응답 반영은 await 없이 한 번에 실행하며, 그 사이 점수판이 지워졌으면 응답을 버린다.
   * 2) 입력 정규화 — 빈 ID면 reset 후 종료. 수동 모드면 적용 건너뜀.
   * 3) silent 옵션 분기 — 폴링용 갱신은 로딩 오버레이/배지 안 띄움.
   * 4) fetchFixture로 데이터 조회. _fetchSeq 비교로 stale 응답 폐기(같은 fixtureId로 겹쳐 호출돼도 구분됨).
   * 5) fixture 전환 감지 — 이전 ID와 다르면 타이머 / 팀컬러 override / PK / flash 스냅샷 리셋.
   *    같은 ID면 사용자가 켠 타이머를 보존하는 preserveRunningOnRefresh 플래그 set.
   * 6) applyFixtureToState로 state 매핑 + maybeTriggerFixtureFlash로 변경 부위 깜빡임.
   * 7) leagueId 매칭되는 템플릿이 있으면 자동 적용(silent=false일 때만 — 폴링 중 컬러 보호).
   * 8) 선택된 점수판이면 라인업/이벤트/스탯 패널을 채우고, 서브 점수판이면 새 이벤트 알림용 목록만 만든다.
   * 9) API 상태 배지 갱신 + schedulePoll로 다음 폴 예약.
   * 10) 캐시 영속화 — sessionStorage(점수판별 데이터) + localStorage(last_fixture_id, 선택된 점수판만).
   *
   * 반환: 성공 시 fixture data, 실패/스킵 시 null.
   */
  async function fetchAndApplyFixtureData(fixtureId, options){
    const board = options?.board || currentBoard();
    const request = withBoard(board, () => beginFixtureRequest(board, fixtureId, options));
    if (!request.fetch) return request.result;
    const wait = pollGateDelay(board, request.userRequest);
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    let data;
    let error = null;
    try {
      // 수동 로드는 60초, 폴링은 10초(기본값) — Render 콜드 스타트(20~40s) 대응
      data = await fetchFixture(request.fixtureId, { silent: request.silent, timeoutMs: request.silent ? 10000 : 60000, cache: request.cacheMode });
    } catch (e) { error = e; }
    const result = runForBoard(board, () => {
      if (error) return failFixtureRequest(request, error);
      try { return applyFixtureResponse(request, data); }
      catch (e) { return failFixtureRequest(request, e); }
    });
    // 조회 중 다른 점수판을 선택했거나 점수판을 지웠으면 응답 처리가 로딩 화면을 건드리지 않으므로 여기서 닫는다.
    if (!request.silent && board !== selectedBoard()) {
      const m = selectedBoard().poll.data?.matchInfo;
      if (m) setApiStatus('ok', `${pickMatchTeamName(m, 'home')} vs ${pickMatchTeamName(m, 'away')}`);
      else setApiStatus('idle', '경기 선택 대기');
    }
    return result ?? null;
  }

  /**
   * 요청 전 처리. 지금 다루는 점수판(board) 기준으로 실행된다.
   * @returns {{fetch:boolean, result?:null}|object} 조회할 필요가 없으면 fetch:false와 반환값
   */
  function beginFixtureRequest(board, fixtureId, options){
    const isSelected = board === selectedBoard();
    const normalizedFixtureId = String(fixtureId || '').trim();
    if(!normalizedFixtureId){
      resetFixtureDrivenState({
        clearFixtureId: true,
        clearCache: true,
        statusMessage: '경기 선택 대기'
      });
      return { fetch: false, result: null };
    }
    if(state.manualMode){
      if (isSelected) setApiStatus('idle', '수동 모드 ON — API 적용 건너뜀');
      return { fetch: false, result: null };
    }
    // silent=true (폴링 등 자동 갱신) 시 어떤 시각적 피드백도 주지 않음 — 시청자 화면 그대로.
    //   - loading 상태 : setApiStatus 호출 스킵 (배지/오버레이 둘 다 안 바뀜)
    //   - ok 상태      : 호출하되 noOverlay — 'ok' 텍스트는 그대로 유지되고 타임스탬프만 갱신
    //   - 에러         : console.error만, 배지는 직전 'ok' 상태 유지
    const silent = options && options.silent === true;
    const cacheMode = options && options.cache;
    const pollSource = cacheMode === 'reload' ? '수동 새로고침' : silent ? '자동 폴링' : '경기 불러오기';
    console.info(`[경기 조회] ${pollSource} 시작 · 경기 ${normalizedFixtureId} · ${new Date().toLocaleString('ko-KR', { hour12: false })}`);
    _fetchSeq += 1;
    const requestSeq = _fetchSeq;
    // 불러오기에 실패했을 때 되돌릴 이전 경기의 조회 상태(A-19)
    const { data: previousData, cacheId: previousCacheId, fetchId, last, ftFirstDetectedAt, intFirstDetectedAt, intAlertShown, abdAlertShown } = board.poll;
    const previousPoll = options?.keepOnFail && (previousData || previousCacheId)
      ? { fetchId: board.poll.activeId || fetchId, last, ftFirstDetectedAt, intFirstDetectedAt, intAlertShown, abdAlertShown } : null;
    const pollStartedAt = Date.now();
    lastFixturePoll = { fixtureId: normalizedFixtureId, at: pollStartedAt, status: '조회 중' };
    renderLastFixturePoll();
    const selectionVersionAtRequest = fixtureSelectionVersion;
    _lastFetchId = normalizedFixtureId;
    // 새 조회를 시작할 때 이전 폴링 예약을 취소한다.
    clearPolling(String(_lastFixtureData?.matchInfo?.fixtureId ?? '') !== normalizedFixtureId);
    if (!silent && isSelected) setApiStatus('loading');
    return {
      fetch: true, board, fixtureId: normalizedFixtureId, silent, cacheMode, pollSource,
      overlayOpts: silent ? { noOverlay: true } : undefined,
      requestSeq, pollStartedAt, selectionVersionAtRequest, previousPoll, notifyFail: !!options?.keepOnFail,
      // 사용자가 직접 불러오거나 새로고침한 요청(폴링 엇갈리기에서 기다리지 않음). 전체 새로고침은 모든 경기를 동시에 조회한다.
      userRequest: cacheMode === 'reload' || (isSelected && !silent),
    };
  }

  /**
   * 응답 반영. runForBoard 안에서 await 없이 실행되므로 그동안 전역 state는 요청한 점수판을 가리킨다.
   * 선택된 점수판이면 패널까지, 서브 점수판이면 점수판과 새 이벤트 알림만 갱신한다.
   */
  function applyFixtureResponse(request, rawData){
    const { board, fixtureId: normalizedFixtureId, silent, pollSource, overlayOpts, requestSeq, pollStartedAt, selectionVersionAtRequest } = request;
    const isSelected = board === selectedBoard();
    let data = normalizeMissingValues(rawData);
    // requestSeq 비교: 같은 fixtureId로 겹쳐 호출돼도(강제 새로고침 도중 폴링 등) 더 나중에
    // 시작된 호출이 있으면 이 응답은 폐기 — _lastFetchId(fixtureId 문자열) 비교로는 같은
    // fixtureId끼리 겹친 요청을 구분할 수 없었음.
    if (requestSeq !== _fetchSeq || state.manualMode) return null;
    // 표시 테스트 중에 응답이 오면 원래 값으로 되돌린 뒤 반영한다.
    window.boardTest?.stop(board);
    if (!data?.matchInfo && request.previousPoll) return failFixtureRequest(request, new Error('경기 데이터 없음'));
    if(!data || (request.notifyFail && !data.matchInfo)){
      if (request.notifyFail) notifyFixtureLoadFail(board);
      resetFixtureDrivenState({
        clearFixtureId: fixtureSelectionVersion === selectionVersionAtRequest,
        clearCache: true,
        statusMessage: '경기 데이터 없음'
      });
      return null;
    }

    // 사용자가 X로 숨긴 이벤트를 제외(event-hide.js) — 이후 점수판 득점자/이벤트 패널/라인업/
    // 전술판이 전부 이 data를 쓰므로 여기 한 곳에서만 거르면 된다. 원본은 data._rawEvents에 보존.
    if (typeof window.evHideApplyToFixtureData === 'function') data = window.evHideApplyToFixtureData(data);

    const previousFixtureId = String(_lastFixtureData?.matchInfo?.fixtureId ?? '').trim();
    // 새 이벤트 감지용 — _lastFixtureData가 아래서 이번 data로 덮이기 전에 개수를 미리 저장.
    const prevEventCount = Array.isArray(_lastFixtureData?.events) ? _lastFixtureData.events.length : 0;
    // 새로고침으로 되살린 점수판이면 이전 응답이 없어도 시계가 어느 경기 것인지 안다.
    const clockFixtureId = previousFixtureId || board.poll.restoredId;
    // 조회를 기다리는 동안 바뀐 시계와 수동 편집도 보존하도록 실제 반영 직전에 복사한다.
    // 응답은 교체만 하고, 점수판의 중첩된 점수·득점자·색상은 직접 바꾸므로 깊게 복사한다.
    if (request.previousPoll) {
      const { data, flash, activeId, cacheId } = board.poll;
      Object.assign(request.previousPoll, { data, flash, activeId, cacheId });
      request.previousState = JSON.parse(JSON.stringify(boardOnlyState(state)));
      if (isSelected) {
        request.previousSelection = { currentFixtureId, lastSeenFixtureId };
        try { request.previousSelection.storedId = localStorage.getItem('last_fixture_id'); } catch {}
      }
    }
    const preserveRunningOnRefresh = !!silent
      && !!clockFixtureId
      && clockFixtureId === normalizedFixtureId;
    if (previousFixtureId && previousFixtureId !== normalizedFixtureId) {
      state.teamColorOverride = false;
      state.teamColorOverrideFixtureId = null;
      clearPkState();
      state.pkScore = { home: null, away: null };
      state.pkLastExitedAt = 0;
      // 추가시간 수동 override도 다른 경기로 넘어가면 해제 — 이전 경기에서 T키/+-로 손댄 적
      // 있으면 이 플래그가 true로 남아있어(resetFixtureDrivenState는 경기 ID를 완전히
      // 비울 때만 호출됨), 새 경기를 로딩해도 applyFixtureToState의 extraManualOverride
      // 가드에 걸려 이전 경기의 추가시간이 그대로 남아있는 버그가 있었다.
      state.extraManualOverride = false;
      // 다른 경기로 전환 — 깜빡임 비교용 스냅샷도 초기화 (이전 경기와 비교하면 의미 없음)
      _flashSnapshot = null;
      window.goalPlayer?.stop(board);
      // HTH 패널 초기화 (Iter 7)
      if (isSelected) resetPanelModes(data);
    }

    _lastFixtureData = data;
    // 진행 중인 같은 경기의 수동 타이머는 보존하되, 새 응답의 HT/FT는 항상 시각을 보정한다.
    applyFixtureToState(data, {
      resetClock: clockFixtureId !== normalizedFixtureId,
      resetRunning: !preserveRunningOnRefresh,
      syncClockFromFixture: true,
    });
    // applyFixtureToState 직후의 state 값을 이전 스냅샷과 비교 → 변경된 점수/득점자 박스만 깜빡임.
    // 첫 fetch는 _flashSnapshot이 null이라 깜빡임 없이 스냅샷만 채움.
    maybeTriggerFixtureFlash();
    // 자동 갱신은 보드 데이터만 갱신한다. 조회 중 다른 경기를 선택한 경우에도
    // 늦게 도착한 응답이 선택 ID와 최근 선택값을 되돌리지 않도록 한다.
    if (isSelected && !silent && fixtureSelectionVersion === selectionVersionAtRequest) {
      setFixtureId(normalizedFixtureId);
    }
    activeFixtureId = normalizedFixtureId;
    board.poll.cacheId = normalizedFixtureId; // 아래 persist가 점수판 목록에 같이 적는다
    syncMenuFixtureId();
    window.syncBoardList?.();
    const leagueId = extractLeagueIdFromFixtureData(data);
    state.leagueId = leagueId;
    state.leagueLogoUrl = data.matchInfo?.leagueLogoUrl || null;
    state.leagueThemeUpdateSilent = silent === true;
    // 같은 리그를 비-silent로 다시 불러와도 팝업에서 테마 적용을 재개한다.
    if (!silent) state.leagueThemeApplyVersion = (Number(state.leagueThemeApplyVersion) || 0) + 1;
    persist();
    // autoApplyTemplateByLeagueId는 동기 함수다. await를 두면 그 뒤가 선택된 점수판 기준으로 실행되므로 두지 않는다.
    if (!silent && leagueId != null && typeof window.autoApplyTemplateByLeagueId === 'function') {
      try {
        window.autoApplyTemplateByLeagueId(leagueId, data.matchInfo.leagueLogoUrl);
      } catch (templateErr) {
        console.warn('Auto template apply failed:', templateErr);
      }
    }
    // 이벤트 타임라인 + 경기 스탯 패널 (Iter 5-2)
    // buildEffectiveFixtureData를 거쳐야 alt→canonical ID 유사도 매칭 결과(닉네임 조회의
    // 기준이 되는 playerId)가 이벤트에도 반영된다 — raw data 그대로 넘기면 alt ID가 남아
    // 닉네임/한글화가 누락된다.
    const eventsPanelData = (typeof buildEffectiveFixtureData === 'function') ? buildEffectiveFixtureData(data) : data;
    const newEventCount = Array.isArray(data.events) ? data.events.length : 0;
    const isNewEventForSameFixture = previousFixtureId === normalizedFixtureId && newEventCount > prevEventCount;
    // 신규 이벤트 화면 중앙 하단 표시(event-spotlight.js)는 패널 자동 전환과 관계없이 동작한다.
    if (isNewEventForSameFixture) window.evSpotlightMarkNewEvents?.(board);
    if (isSelected) {
      applySelectedFixturePanels(data, eventsPanelData, {
        isNewEventForSameFixture,
        isNewFixture: previousFixtureId !== normalizedFixtureId,
      });
    } else {
      // 서브 점수판은 패널을 그리지 않는다. 새 이벤트 알림만 같은 행 생성 코드로 화면 밖에서 비교한다(B-3).
      window.evSpotlightRenderOffscreen?.(eventsPanelData, board);
      window.watchOtherUpdated?.(board, isNewEventForSameFixture);
      window.syncOtherMatches?.();
    }

    const m = data.matchInfo || {};
    const homeName = pickMatchTeamName(m, 'home');
    const awayName = pickMatchTeamName(m, 'away');
    if (isSelected) setApiStatus('ok', `${homeName} vs ${awayName}`, overlayOpts);
    // 최근 목록은 silent(자동 폴링) 갱신마다 남기지 않고 실제 사용자 로딩 시점에만 기록.
    if (!silent) recordRecentFixture(normalizedFixtureId, m, m.kickoffAt || m.kickoffUtc);

    // 같은 점수판 테마를 재사용하는 새 경기에도 최초 표시 효과를 적용한다.
    // 자동 폴링/같은 경기 새로 조회에는 반복하지 않고 성공한 새 경기 로딩에만 적용한다.
    if (!silent && previousFixtureId !== normalizedFixtureId
      && typeof window.replayFsmBoardEntrance === 'function') {
      window.replayFsmBoardEntrance();
    }

    // 다음 호출 자동 예약 (종료 직후 15초→1분 간격, FT+6분 후 중단, 비정상 상태 중단, 경기 시작 전 대기)
    schedulePoll(data);

    //   sessionStorage: 점수판별 경기 캐시 (탭 닫으면 자동 소거)
    //   localStorage : 선택된 점수판의 마지막 fixtureId (다음 세션에서 '최근 선택값'으로 의도적 재호출용)
    saveFixtureCache(normalizedFixtureId, data);
    if (isSelected) try { localStorage.setItem('last_fixture_id', normalizedFixtureId); } catch {}
    if (requestSeq === _fetchSeq) {
      lastFixturePoll = { fixtureId: normalizedFixtureId, at: pollStartedAt, status: '성공' };
      board.poll.failures = 0;
      renderPollFailures();
      renderLastFixturePoll();
    }
    console.info(`[경기 조회] ${pollSource} 성공 · 경기 ${normalizedFixtureId} · 마지막 폴링 시각 ${new Date(pollStartedAt).toLocaleString('ko-KR', { hour12: false })}`);
    // DOM 반영과 화면 프레임 실행은 별개다. 프레임 지연 여부를 비교할 수 있도록 각각 기록한다.
    // requestAnimationFrame 실행도 실제 모니터 출력 완료를 보장하지는 않는다.
    const appliedAt = Date.now();
    console.info('[경기 화면 DOM 반영]', {
      fixtureId: normalizedFixtureId, requestSeq, status: data.matchInfo?.status,
      eventCount: data.events?.length || 0,
      visibility: document.visibilityState, focused: document.hasFocus()
    });
    const poll = board.poll;
    requestAnimationFrame(() => {
      console.info('[경기 화면 프레임 실행]', {
        fixtureId: normalizedFixtureId, requestSeq, superseded: requestSeq !== poll.seq,
        delayMs: Date.now() - appliedAt, visibility: document.visibilityState,
        focused: document.hasFocus()
      });
    });
    return data;
  }

  /**
   * 선택된 점수판의 경기 응답으로 라인업·이벤트·스탯·상대전적·전술판·같이보기 패널을 채운다.
   * 폴링 응답과 점수판 선택 전환(board:selected)이 같이 쓴다.
   * @param {object} data 숨김/수정이 적용된 경기 응답
   * @param {object} eventsPanelData buildEffectiveFixtureData를 거친 이벤트 패널용 데이터
   * @param {{isNewEventForSameFixture?:boolean, isNewFixture?:boolean, animate?:boolean}} [flags]
   */
  function applySelectedFixturePanels(data, eventsPanelData, flags = {}) {
    // 선택 전환으로 미뤄 둔 그리기가 있으면 이번에 함께 끝낸다.
    if (cancelSelectedPanels() && !flags.isNewFixture) resetPanelModes(data);
    setPanelBoard(selectedBoard());
    // 벤치/부상 패널 채우기 (lineup-render.js)
    if (typeof applyLineupPanels === 'function') applyLineupPanels(data);
    applyFixtureDataPanels(data, eventsPanelData, flags);
  }

  /**
   * 새 경기를 보여 주기 전에 상대전적과 카메라 뷰 패널 전환을 처음 상태로 돌린다.
   * 초기화하면서 첫 패널을 고르고 바로 조회하므로 새 경기 데이터를 먼저 넣는다. 이전 경기 데이터가 남아 있으면
   * 스탯이 없는 경기에서 상대전적이 골라져 이전 경기의 전적이 새 점수판 옆에 나온다.
   */
  function resetPanelModes(data) {
    window._eventsLastData = data;
    if (typeof window.hthReset === 'function') window.hthReset();
    if (typeof window.lpStatReset === 'function') window.lpStatReset();
  }

  /** applySelectedFixturePanels에서 라인업 뒤에 이어지는 이벤트·상대전적·스탯·전술판 타임라인. */
  function applyFixtureDataPanels(data, eventsPanelData, { isNewEventForSameFixture = false, isNewFixture = false, animate, deferTactics = false } = {}) {
    // 새 이벤트가 로드됐으면(같은 fixture, 개수 증가) 캠 큰 메뉴 패널 자동 로테이션 중이던
    // 순서를 끊고 이벤트 패널로 전환한다 — 단, applyEventsPanel이 새 row를 렌더하기 *전에*
    // 먼저 컨테이너를 보이는 상태로 바꿔둬야 한다. applyEventsPanel의 삽입 애니메이션은
    // display:none인 채로 렌더되면 재생되지 않고 그냥 순간 이동한 것처럼 보이기 때문
    // (stat-cycle.js: lpStatPrepareForNewEvent 참고).
    let preparedForNewEvent = false;
    if (isNewEventForSameFixture && typeof window.lpStatPrepareForNewEvent === 'function') {
      // lpStatAvailableModes()가 최신 이벤트 유무를 바로 반영하도록 미리 갱신 —
      // applyEventsPanel도 곧 같은 값으로 다시 대입하므로 중복 대입이라도 무해하다.
      window._eventsLastData = eventsPanelData;
      preparedForNewEvent = window.lpStatPrepareForNewEvent();
      window.smallPanelCycle?.prepareForNewEvent();
    }
    if (typeof applyEventsPanel === 'function') applyEventsPanel(eventsPanelData, animate === false ? { animate: false } : undefined);
    if (preparedForNewEvent && typeof window.lpStatResumeAfterNewEventRendered === 'function') {
      window.lpStatResumeAfterNewEventRendered();
    }
    // 자동 표시된 상대전적만 이벤트 발생 시 전환하고 직접 선택한 화면은 유지한다.
    if (typeof window.hthAutoSwitch === 'function') window.hthAutoSwitch(data.events);
    if (typeof applyStatsPanel === 'function') applyStatsPanel(data);
    // 같은 경기의 새 이벤트만 하단 순환을 잠시 중단한다. 첫 조회에서 받은 과거 기록은 일반 갱신으로 전달한다.
    window.watchFixtureUpdated?.(isNewEventForSameFixture);
    pendingTacticsTimeline = deferTactics ? data : null;
    if (!deferTactics && typeof applyTacticsTimeline === 'function') applyTacticsTimeline(data);
    // HTH는 lazy-load. 새 fixture에서 이벤트가 없을 때만 대체 메인 패널용으로 자동 조회한다.
    const hasEvents = Array.isArray(data.events) && data.events.length > 0;
    if (isNewFixture
      && !hasEvents
      && typeof window.hthShowForFixture === 'function') {
      window.hthShowForFixture(data, { automatic: true }).catch(err => console.warn('HTH fetch failed:', err));
    }
  }

  // [점수판 선택 뒤 패널 그리기] 라인업·스탯·전술판을 한 번에 그리면 선택할 때마다 화면이 멈추므로 나눠서 그린다.
  //  1. 선택 표시가 먼저 화면에 나오도록 다음 프레임 뒤로 미룬다. 연달아 선택하면 마지막 점수판만 그린다.
  //  2. 라인업을 그리고, 한 프레임 쉬었다가 이벤트·스탯을 그린다.
  //  3. 패널이 없는 화면(일정, 테마, About)에서는 패널이 있는 화면으로 갈 때 그린다. 전술판은 전술판을 열 때 그린다.
  // 그 전에 패널 데이터가 필요한 곳(설정 창, 폴링 응답)은 flushSelectedPanels나 applySelectedFixturePanels로 먼저 끝낸다.
  const PANEL_PAGE_SELECTOR = '#page-main-big.active, #page-main-small.active, #page-tactics.active, #page-watch.active';
  let pendingPanelBoard = null;      // 아직 패널에 반영하지 않은 선택된 점수판
  let pendingPanelStep = null;       // 라인업 다음에 이어서 그릴 함수
  let pendingPanelTimer = 0;
  let pendingTacticsTimeline = null; // 전술판을 열 때 타임라인에 넣을 경기

  /** 미뤄 둔 그리기를 취소한다. @returns {boolean} 취소한 것이 있었으면 true */
  function cancelSelectedPanels() {
    const had = !!(pendingPanelBoard || pendingPanelStep);
    pendingPanelBoard = pendingPanelStep = null;
    clearTimeout(pendingPanelTimer);
    return had;
  }

  /** 다음 화면이 그려진 뒤에 실행한다. 화면이 가려져 프레임이 멈춘 동안에도 실행되도록 타이머만 쓴다. */
  function schedulePanelStep() {
    clearTimeout(pendingPanelTimer);
    pendingPanelTimer = setTimeout(runPanelStep, 20);
  }

  function runPanelStep() {
    if (pendingPanelStep) {
      const step = pendingPanelStep;
      pendingPanelStep = null;
      step();
      return;
    }
    const board = pendingPanelBoard;
    pendingPanelBoard = null;
    if (!boards.includes(board) || board.state.manualMode || !board.poll.data?.matchInfo) return;
    const data = board.poll.data;
    const deferTactics = !document.getElementById('page-tactics')?.classList.contains('active');
    withBoard(board, () => {
      resetPanelModes(data);
      setPanelBoard(board);
      if (typeof applyLineupPanels === 'function') applyLineupPanels(data, { deferTactics });
    });
    pendingPanelStep = () => runForBoard(board, () => {
      const eventsPanelData = (typeof buildEffectiveFixtureData === 'function') ? buildEffectiveFixtureData(data) : data;
      applyFixtureDataPanels(data, eventsPanelData, { isNewFixture: true, animate: false, deferTactics });
    });
    schedulePanelStep();
  }

  /** 선택 전환으로 미뤄 둔 패널 그리기를 지금 끝낸다. 미뤄 둔 것이 없으면 아무것도 하지 않는다. */
  window.flushSelectedPanels = () => {
    clearTimeout(pendingPanelTimer);
    if (pendingPanelBoard) runPanelStep();
    if (pendingPanelStep) runPanelStep();
  };
  document.addEventListener('page:activated', event => {
    if (document.querySelector(PANEL_PAGE_SELECTOR)) window.flushSelectedPanels();
    if (event.detail?.page !== 'tactics') return;
    window.flushTacticsLineup?.();
    const data = pendingTacticsTimeline;
    pendingTacticsTimeline = null;
    if (data && typeof applyTacticsTimeline === 'function') applyTacticsTimeline(data);
  });

  /** 직접 불러온 경기가 실패했음을 알린다. */
  function notifyFixtureLoadFail(board, kept = false){
    const message = `${boards.length > 1 ? `${board.id}번 점수판: ` : ''}경기를 불러오지 못했습니다.${kept ? ' 원래 경기를 그대로 둡니다.' : ''}`;
    if (window.boardEditing) window.boardEditing.notify(message);
    else showToast(message);
  }

  /** 요청 실패 처리. runForBoard 안에서 실행된다. 경기를 바꾸려다 실패했으면 원래 경기의 자동 갱신을 다시 이어간다. */
  function failFixtureRequest(request, e){
    const { board, fixtureId: normalizedFixtureId, silent, pollSource, requestSeq } = request;
    if (requestSeq === _fetchSeq && lastFixturePoll?.fixtureId === normalizedFixtureId) {
      lastFixturePoll.status = '실패';
      // 다른 경기로 바꾸려다 실패한 것은 따로 알리고 원래 경기로 돌아가므로 세지 않는다.
      if (!request.previousPoll) board.poll.failures++;
      renderPollFailures();
      renderLastFixturePoll();
    }
    console.warn(`[경기 조회] ${pollSource} 실패 · 경기 ${normalizedFixtureId} · ${new Date().toLocaleString('ko-KR', { hour12: false })}`);
    console.error('API 오류:', e);
    // 교체 요청은 아래에서 원래 응답을 복원한 뒤 한 번만 예약한다.
    if (!request.previousPoll && requestSeq === _fetchSeq && !state.manualMode
      && String(_lastFixtureData?.matchInfo?.fixtureId ?? '') === normalizedFixtureId) {
      schedulePoll(_lastFixtureData);
    }
    // silent(폴링) 에러는 배지 그대로 두고 콘솔에만 — 시청자 화면 그대로 유지
    if (!silent && board === selectedBoard()) {
      const msg = (e && e.code) ? `${e.code}: ${e.message}` : (e?.message || '데이터 가져오기 실패');
      setApiStatus('idle', msg);
    }
    if (requestSeq === _fetchSeq && request.notifyFail && !state.manualMode) {
      const { previousPoll } = request;
      notifyFixtureLoadFail(board, !!previousPoll);
      if (previousPoll) {
        Object.assign(board.poll, previousPoll);
        if (request.previousState) Object.assign(state, request.previousState);
        renderLastFixturePoll();
        const kept = _lastFixtureData;
        if (kept) schedulePoll(kept);
        else refetchRestoredBoard(board, board.poll.cacheId);
        if (request.previousState) {
          // 실패한 저장을 다시 거치지 않고 선택 표시를 복원한다. 조회 중 따로 고른 경기는 유지한다.
          const selection = request.previousSelection;
          if (selection && board === selectedBoard()) {
            if (currentFixtureId !== selection.currentFixtureId) setFixtureId(selection.currentFixtureId, { persist: false });
            lastSeenFixtureId = selection.lastSeenFixtureId;
            try {
              if (selection.storedId === null) localStorage.removeItem('last_fixture_id');
              else if (selection.storedId !== undefined) localStorage.setItem('last_fixture_id', selection.storedId);
            } catch {}
          }
          persist();
          if (kept) saveFixtureCache(previousPoll.cacheId, kept);
          // 패널 자체가 실패한 경우에도 복원한 조회와 저장 상태는 유지한다.
          try {
            window.autoApplyTemplateByLeagueId?.(state.leagueId, state.leagueLogoUrl);
            render();
            refreshClockText();
            if (kept && board === selectedBoard()) applySelectedFixturePanels(kept, buildEffectiveFixtureData(kept));
          } catch (error) { console.warn('기존 경기 화면 복원 실패:', error); }
        }
        const m = kept?.matchInfo;
        if (m && board === selectedBoard()) setApiStatus('ok', `${pickMatchTeamName(m, 'home')} vs ${pickMatchTeamName(m, 'away')}`);
      }
    }
    return null;
  }

  /**
   * FixtureResponseDto → state 매핑.
   *
   * 1) teamColorOverride 가드 — 같은 fixture에서 사용자가 컬러 직접 수정한 적 있으면 API 컬러 보존.
   *    그 뒤 API 컬러가 달라진 팀은 새 컬러로 바꾼다(applyChangedApiTeamColors).
   *    다른 fixture로 바뀌면 override 해제.
   * 2) 팀 이름 — 'teamName' 토글에 따라 long/short 선택.
   * 3) 점수 — homeScore/awayScore 그대로 반영 (정규+연장 합산값).
   * 4) 로고 — 'teamLogo' 토글에 따라 기본/협회 중 선택. 협회 URL 없으면 기본으로 폴백.
   * 5) 팀 컬러 — preserveTeamColors가 false인 경우만 API 값(`#` prefix 추가)을 적용.
   * 6) 하프 — mapApiStatusToHalf로 PSO만 PK 변환, 나머지는 status 그대로.
   * 7) 추가시간 — extraManualOverride가 false일 때만 API extra로 갱신. 후반·연장 전반·연장 후반이 새로 시작되면 override를 풀어
   *    이전 구간에서 켜 둔 추가시간이 꺼지게 한다.
   * 8) 페널티 슛아웃 — events에서 PK 시퀀스 재구성. 단, 새 시퀀스가 더 짧으면 기존 값 유지.
   * 9) 득점자/레드카드 — applyScorersAndCards에서 events 가공.
   * 10) 타이머 — HT/BT는 구간 종료 시각, 승부차기·경기 종료는 elapsed 기준 90/120분으로 보정하고 정지.
   *     다른 경기를 조회하면 00:00으로 초기화하고, 같은 경기 갱신/설정 재적용은 수동 시계를 보존한다.
   */
  function applyFixtureToState(data, options){
    window.boardTest?.stop(currentBoard());
    if (state.psoModeForced && String(state.psoModeFixtureId ?? '') !== String(data?.matchInfo?.fixtureId ?? '')) {
      state.psoModeForced = false;
      state.psoModeFixtureId = null;
      state.manualPsoPreviousHalf = null;
    }
    const m = data?.matchInfo || {};
    const fixtureId = String(m.fixtureId ?? '').trim();
    const savedTeamColors = state.teamColorsByFixture?.[fixtureId];
    if (savedTeamColors && typeof savedTeamColors === 'object') {
      let restored = false;
      for (const key of ['homeBg', 'homeText', 'awayBg', 'awayText']) {
        if (!/^#[0-9a-f]{6}$/i.test(savedTeamColors[key])) continue;
        state.colors[key] = savedTeamColors[key];
        restored = true;
      }
      if (restored) {
        state.teamColorOverride = true;
        state.teamColorOverrideFixtureId = fixtureId;
        applyChangedApiTeamColors(m, fixtureId);
      }
    }
    const preserveTeamColors = !!state.teamColorOverride
      && !!fixtureId
      && state.teamColorOverrideFixtureId === fixtureId;

    if (!preserveTeamColors && state.teamColorOverrideFixtureId && state.teamColorOverrideFixtureId !== fixtureId) {
      state.teamColorOverride = false;
      state.teamColorOverrideFixtureId = null;
    }

    state.teamNicknameTeams = {
      home: teamNicknameIdentity(m, 'home'),
      away: teamNicknameIdentity(m, 'away'),
    };
    // 팀 이름 (단축명 우선, 없으면 풀네임)
    const homeTeamName = pickMatchTeamName(m, 'home');
    const awayTeamName = pickMatchTeamName(m, 'away');
    if (homeTeamName) state.homeName = homeTeamName;
    if (awayTeamName) state.awayName = awayTeamName;

    // 점수 (정규+연장 합산값을 그대로 사용)
    if (m.homeScore != null) state.homeScore = m.homeScore;
    if (m.awayScore != null) state.awayScore = m.awayScore;

    // 로고 — 설정의 teamLogo('logo'|'fa')에 따라 기본 로고/협회 로고 중 선택. 협회 URL 없으면 기본으로 자동 폴백.
    state.homeLogo = resolveTeamLogoUrl(m, 'home');
    state.awayLogo = resolveTeamLogoUrl(m, 'away');

    // 팀 컬러 — 수동 매핑 > API 색상 > CSS 기본색 순서. 로고 팔레트는 render 후 비동기로 보정한다.
    state.colors = state.colors || {};
    if (!preserveTeamColors) {
      const homeApplied = applyFixtureTeamColorsFromApi('home', m.homePrimaryColor, m.homeNumberColor);
      const awayApplied = applyFixtureTeamColorsFromApi('away', m.awayPrimaryColor, m.awayNumberColor);
      if (!homeApplied) applyFixtureTeamColorPair('home', getFixtureDefaultTeamColors('home'));
      if (!awayApplied) applyFixtureTeamColorPair('away', getFixtureDefaultTeamColors('away'));

      // 홈/원정 primary가 둘 다 API로 제공됐고 시각적으로 유사하면 원정 primary/number를 swap해 구분 가능하게 함.
      // 로고 팔레트 기반 fallback의 유사 충돌 처리(resolveFixtureFallbackPrimaryConflict)와 별개 경로.
      swapFixtureAwayColorsIfPrimaryConflicts(m.homePrimaryColor, m.awayPrimaryColor);
    }
    // 하프 (PSO만 PK로 변환, 그 외 그대로)
    const previousHalf = state.half;
    if (m.status) {
      const nextHalf = mapApiStatusToHalf(m.status, m, data._rawEvents || data.events);
      if (!state.psoModeForced) {
        if (!state.manualMode && nextHalf === 'PK') state.manualPsoPreviousHalf = null;
        setMatchHalf(nextHalf);
      }
    }

    // 추가시간
    // 추가시간: 사용자가 수동으로 토글/조정한 적 있으면(extraManualOverride) API 값으로 덮지 않음.
    // 새 fixture id로 바뀌면 resetFixtureDrivenState에서 override가 풀림.
    // 새 구간(후반·연장 전반·연장 후반)이 시작되면 이전 구간에서 켜 둔 추가시간은 끝난 것이므로
    // override를 풀고 API 값(구간 시작에는 보통 없음)을 따른다. HT에 시계를 45:00으로 맞추는 것과 같은 자동 정리.
    if (previousHalf !== state.half && ['2', 'ET1', 'ET2'].includes(state.half)) state.extraManualOverride = false;
    if (!state.extraManualOverride) {
      state.extra = Math.max(0, Number(m.extra) || 0);
      state.extraShown = m.extra != null && state.extra > 0;
    }

    // 페널티 슛아웃 결과 — events에서 PK 이벤트 추출해 배열 재구성
    state.pk = state.pk || { home: [], away: [] };
    state.pkScore = state.pkScore || { home: null, away: null };
    if (m.homePenaltyScore != null || m.awayPenaltyScore != null) {
      state.pkScore.home = normalizePenaltyScore(m.homePenaltyScore);
      state.pkScore.away = normalizePenaltyScore(m.awayPenaltyScore);

      const nextPkHome = buildPkArray(data.events || [], 'home');
      const nextPkAway = buildPkArray(data.events || [], 'away');
      const nextPkCount = nextPkHome.length + nextPkAway.length;
      const currentPkCount = (state.pk.home?.length || 0) + (state.pk.away?.length || 0);

      // API가 PK 이벤트를 생략하거나 더 짧게 보내도, 이미 확보한 시퀀스는 유지한다.
      if (nextPkCount > 0 && nextPkCount >= currentPkCount) {
        state.pk.home = nextPkHome;
        state.pk.away = nextPkAway;
      }
    } else {
      state.pkScore.home = null;
      state.pkScore.away = null;
      if (!state.psoModeForced) clearPkState();
    }

    // 득점자/레드카드 (events 가공)
    applyScorersAndCards(data);

    // 폴링/수동 조회로 받은 새 상태는 같은 경기라도 반드시 보정한다.
    // 설정 토글의 캐시 재적용(resetRunning:false)은 수동으로 편집한 시계를 유지한다.
    const status = String(m.status || '').toUpperCase();
    const breakElapsed = typeof evBreakElapsed === 'function'
      ? evBreakElapsed(m, data._rawEvents || data.events)
      : (status === 'BT' ? 90 : null);
    const stoppedSeconds = status === 'HT' ? 45 * 60
      : breakElapsed !== null ? breakElapsed * 60
      : FT_LIKE_STATUSES.has(status) || ['PSO', 'P'].includes(status)
        ? (Number(m.elapsed) > 90 ? 120 : 90) * 60
      : null;
    // 새 경기에는 이전 경기의 시간을 넘기지 않는다. HT/FT의 고정 시각은 우선 적용한다.
    const nextClockSeconds = stoppedSeconds ?? (options?.resetClock === true ? 0 : null);
    if (nextClockSeconds !== null
      && (options?.syncClockFromFixture === true || options?.resetRunning !== false)) {
      if (typeof window.setClockSeconds === 'function') window.setClockSeconds(nextClockSeconds, { keepAuto: true });
      else {
        state.seconds = nextClockSeconds;
        state.running = false;
        state.lastRunningTickMs = 0;
        if (el.clock) el.clock.textContent = fmtClock(nextClockSeconds);
      }
    } else if (options?.resetRunning !== false) {
      const LIVE_STATUSES = new Set(['1H','2H','ET1','ET2','PSO']);
      if (status && !LIVE_STATUSES.has(status)) {
        if (typeof window.pauseClockTimer === 'function') window.pauseClockTimer();
        else state.running = false;
      }
    }

    render();
    persist();
    queueFixtureLogoTeamColorFallback(data, preserveTeamColors);
  }

  /** events 배열에서 득점자 텍스트와 레드카드 카운트를 state에 반영 */
  function applyScorersAndCards(data){
    const events = data?.events || [];
    state.notes = state.notes || { home: '', away: '' };
    state.notes.home = buildScorers(events, 'home');
    state.notes.away = buildScorers(events, 'away');
    state.redHome = countRedCards(events, 'home');
    state.redAway = countRedCards(events, 'away');
    // 점수판 교체 장수 점: 숨김/수정이 반영된 subst 이벤트 수, 교체 명단 인원(최대 칸 수), 연장 진행 여부.
    // subsLinked는 경기 ID 응답으로 채운 값이라는 표시(경기 ID를 지우면 resetFixtureDrivenState가 false로 되돌림).
    state.subsLinked = !!data?.matchInfo;
    state.subsUsed = { home: countSubstitutions(events, 'home'), away: countSubstitutions(events, 'away') };
    state.subsBench = {
      home: Array.isArray(data?.homeLineup?.substitutes) ? data.homeLineup.substitutes.length : 0,
      away: Array.isArray(data?.awayLineup?.substitutes) ? data.awayLineup.substitutes.length : 0,
    };
    state.subsExtraTime = typeof evComputePeriodFlags === 'function'
      && !!evComputePeriodFlags(data?.matchInfo, data?._rawEvents || events).extraTimePlayed;
  }

  // ── 득점자 텍스트 빌드 헬퍼 ──────────────────────────────────────────
  // buildScorers는 같은 선수가 여러 골을 넣었을 때 한 줄로 묶어준다.
  // 예) "24', 56' 흐비차 크바라츠헬리아", "45' (PK), 58' 우스만 뎀벨레"
  // 그룹화 기준은 playerId 우선, 없으면 정규화된 이름, 그것도 없으면 이벤트 인덱스.

  /**
   * 득점자 그룹화 키. 같은 선수의 다중 득점을 한 줄로 묶기 위해 사용.
   * playerId(가장 안정) > 정규화 이름 > 인덱스(unique fallback).
   */
  function buildScorerGroupKey(event, fallbackIndex) {
    // playerId=0은 "미해결 선수"를 뜻하는 플레이스홀더 — 동명이인 아닌 서로 다른
    // 선수가 전부 pid:0으로 묶여 득점이 합쳐지므로 이름/인덱스 fallback으로 넘긴다.
    if (event?.playerId != null && String(event.playerId).trim() !== '' && Number(event.playerId) !== 0) {
      return `pid:${String(event.playerId).trim()}`;
    }

    const stableName = String(
      event?.playerNameKoLong
      || event?.playerName
      || event?.nameKoLong
      || event?.name
      || ''
    ).trim().toLowerCase();
    if (stableName) return `name:${stableName}`;

    return `event:${fallbackIndex}`;
  }

  /** 이벤트 시각 포맷 — "45'" 또는 "45+1'". */
  function formatEventMinute(event) {
    const elapsed = event?.elapsed ?? 0;
    const extra = Number(event?.extra ?? 0);
    return extra ? `${elapsed}+${extra}'` : `${elapsed}'`;
  }

  function eventSortKey(event) {
    const elapsed = Number(event?.elapsed ?? 0);
    const extra = Number(event?.extra ?? 0);
    return (elapsed * 100) + extra;
  }

  function isFixtureEventType(event, type) {
    return String(event?.type || '').toLowerCase() === String(type).toLowerCase();
  }

  function isFixtureEventDetail(event, detail) {
    return String(event?.detail || '').toLowerCase() === String(detail).toLowerCase();
  }

  function isPenaltyShootoutEvent(event) {
    return String(event?.comments || '').toLowerCase() === 'penalty shootout';
  }

  /**
   * 골 시각 포맷 — detail 따라 (OG)/(PK) 접미.
   * 일반골은 시간만, OG/PK는 시간 뒤 괄호 표기.
   */
  function formatScorerMinute(event) {
    const min = formatEventMinute(event);
    if (isFixtureEventDetail(event, 'Own Goal')) return `${min} (OG)`;
    if (isFixtureEventDetail(event, 'Penalty')) return `${min} (PK)`;
    return min;
  }

  /** 표시명 sanitize — 공백/null/undefined/하이픈 단독은 fallback으로 대체. */
  function normalizeScorerDisplayName(value, fallback = '') {
    const trimmed = String(value ?? '').trim();
    if (!trimmed || /^(null|undefined|-)$/i.test(trimmed)) return fallback;
    return trimmed;
  }

  let scorerNameOptions;   // boardNoteText가 설정과 다른 길이의 이름으로 다시 만드는 동안만 쓰는 pickName 옵션
  function getEventPlayerDisplayName(event, fallback = '') {
    const rawName = (typeof pickName === 'function') ? pickName(event, 'scorer', scorerNameOptions) : (event?.playerName || '');
    return normalizeScorerDisplayName(rawName, fallback);
  }

  function buildTaggedPlayerLine(event, label) {
    const name = getEventPlayerDisplayName(event);
    return `${formatEventMinute(event)} (${label}) ${name}`.trim();
  }

  function isNoteEventEnabled(category) {
    return typeof getSetting !== 'function' || getSetting(category) !== 'off';
  }

  /**
   * 한 팀(side)의 득점자/PK 실축/퇴장 텍스트를 \n 구분 문자열로 빌드.
   * 1) PSO 제외 후, 골은 같은 선수끼리 한 줄로 묶는다.
   * 2) PK 실축과 퇴장은 개별 줄로 추가한다.
   * 3) 각 줄을 첫 이벤트 시각 기준으로 정렬한다.
   */
  function buildScorers(events, side){
    const scorerEvents = events
      .map((event, index) => ({ event, index }))
      .filter(({ event }) =>
        event.side === side &&
        isFixtureEventType(event, 'Goal') &&
        !isPenaltyShootoutEvent(event) &&
        !isFixtureEventDetail(event, 'Missed Penalty'));
    const groups = [];
    const groupMap = new Map();

    scorerEvents.forEach(({ event, index }) => {
      const key = buildScorerGroupKey(event, index);
      let group = groupMap.get(key);
      if (!group) {
        // pickName은 settings-popup.js의 헬퍼 — playerName/playerNameKoLong 양쪽 지원
        group = {
          name: getEventPlayerDisplayName(event, '득점'),
          minutes: [],
          sortKey: eventSortKey(event),
          order: index,
        };
        groupMap.set(key, group);
        groups.push(group);
      }

      group.minutes.push(formatScorerMinute(event));
    });

    const entries = groups.map(group => ({
      text: `${group.minutes.join(', ')} ${group.name}`.trim(),
      sortKey: group.sortKey,
      order: group.order,
    }));
    const showPenaltyMisses = isNoteEventEnabled('noteShowPenaltyMisses');
    const showRedCards = isNoteEventEnabled('noteShowRedCards');

    events.forEach((event, index) => {
      if (event.side !== side || isPenaltyShootoutEvent(event)) return;

      if (showPenaltyMisses && isFixtureEventType(event, 'Goal') && isFixtureEventDetail(event, 'Missed Penalty')) {
        entries.push({
          text: buildTaggedPlayerLine(event, 'PK 실축'),
          sortKey: eventSortKey(event),
          order: index,
        });
        return;
      }

      if (
        showRedCards &&
        isFixtureEventType(event, 'Card') &&
        (isFixtureEventDetail(event, 'Red Card') || isFixtureEventDetail(event, 'Second Yellow Card'))
      ) {
        entries.push({
          text: buildTaggedPlayerLine(event, '퇴장'),
          sortKey: eventSortKey(event),
          order: index,
        });
      }
    });

    return entries
      .sort((a, b) => (a.sortKey - b.sortKey) || (a.order - b.order))
      .map(entry => entry.text)
      .join('\n');
  }

  /**
   * 지금 다루는 점수판의 득점자 칸에 보일 글. 점수판이 여러 개라 자리가 모자라면(render.js boardNameLevel) 선수 이름을 짧게 쓴다.
   * 점수판 메뉴에서 이 점수판의 풀네임을 직접 켜거나 껐으면 그 선택을 따른다.
   * state.notes는 그대로 두며, 직접 고친 글은 경기 응답으로 만든 글과 다르므로 줄이지 않는다.
   * @param {'home'|'away'} side
   * @param {number} [level] 이름을 줄이는 단계. 2부터 득점자 이름을 줄인다
   * @returns {string}
   */
  function boardNoteText(side, level = boardNameLevel) {
    const text = state.notes?.[side] ?? '', events = window.boardTest?.noteEvents(currentBoard()) || _lastFixtureData?.events;
    const choice = boards.length > 1 && state.boardLongNames?.scorer;
    if ((level < 2 && !choice) || !text || !Array.isArray(events) || buildScorers(events, side) !== text) return text;
    scorerNameOptions = choice === true ? { forceLong: true } : { forceShort: true };
    try { return buildScorers(events, side); } finally { scorerNameOptions = undefined; }
  }

  // 설정 예시도 운영 화면과 같은 득점 시간·이벤트 표기 규칙을 사용한다.
  window.buildScorerPreviewText = (events, side = 'home') => buildScorers(events, side);

  /** Red Card + Second Yellow Card 합산 */
  /** 한 팀의 교체(subst) 이벤트 수 — 점수판 교체 장수 점에 사용 */
  function countSubstitutions(events, side){
    return events.filter(e => e.side === side && isFixtureEventType(e, 'subst')).length;
  }

  function countRedCards(events, side){
    return events.filter(e =>
      e.side === side &&
      isFixtureEventType(e, 'Card') &&
      (isFixtureEventDetail(e, 'Red Card') || isFixtureEventDetail(e, 'Second Yellow Card'))
    ).length;
  }

  /** PSO 이벤트 → 'G'/'M' 배열 (일반 'Penalty'=득점, 'Missed Penalty'=실패) */
  function buildPkArray(events, side){
    return events
      .filter(e => e.type === 'Goal' && e.comments === 'Penalty Shootout' && e.side === side)
      .map(e => e.detail === 'Penalty' ? 'G' : 'M');
  }

  /** API status → state.half 매핑 (PSO만 PK로 치환, 나머지는 그대로) */
  function mapApiStatusToHalf(status, matchInfo, events){
    const s = String(status || '').toUpperCase();
    const elapsed = Number(matchInfo?.elapsed) || 0;
    const hasPenaltyScore = matchInfo?.homePenaltyScore != null || matchInfo?.awayPenaltyScore != null;

    if (s === '1H' || s === 'HT' || s === 'NS') return '1';
    if (s === '2H') return '2';
    if (s === 'ET1') return 'ET1';
    if (s === 'ET2' || s === 'AET') return 'ET2';
    if (s === 'ET') return elapsed > 105 ? 'ET2' : 'ET1';
    if (s === 'PSO' || s === 'P' || s === 'PEN') return 'PK';
    if (s === 'FT') {
      if (hasPenaltyScore) return 'PK';
      if (elapsed > 105) return 'ET2';
      return '2';
    }
    // BT는 종료된 구간에 맞춰 유지: 정규 후반 / 연장 전반 / 연장 후반.
    if (s === 'BT') {
      const boundary = typeof evBreakElapsed === 'function' ? evBreakElapsed(matchInfo, events) : 90;
      return boundary === 120 ? 'ET2' : boundary === 105 ? 'ET1' : '2';
    }
    return '1';
  }

  /**
   * 이벤트 숨김/수정/복원 직후 호출(event-hide.js) — 마지막 응답의 원본 이벤트(_rawEvents)·점수(_rawScores)로
   * 숨김/수정과 점수 보정을 다시 적용하고, 새 응답이 왔을 때와 같은 소비처(점수판 득점자/PK, 라인업, 이벤트 패널, 전술판
   * 타임라인)를 API 재호출 없이 갱신한다. 타이머는 보존하고, 득점자 박스 깜빡임 스냅샷도 새 값으로
   * 맞춰 다음 폴링에서 괜히 깜빡이지 않게 한다.
   */
  function reapplyFixtureEventHide() {
    if (typeof window.evHideApplyToFixtureData !== 'function') return;
    // 별도 창에서 고친 경기가 지금 선택된 점수판 경기가 아닐 수 있어 모든 점수판에 반영하고, 패널은 선택된 점수판만 그린다.
    boards.forEach(board => {
      if (!board.poll.data) return;
      withBoard(board, () => {
        const data = window.evHideApplyToFixtureData(_lastFixtureData);
        _lastFixtureData = data;
        // 수동 모드의 점수, 팀 이름, 득점자는 사용자가 입력한 값이므로 덮지 않는다.
        if (!state.manualMode) applyFixtureToState(data, { resetRunning: false });
        if (_flashSnapshot) _flashSnapshot = scoreFlashSnapshot();
        saveFixtureCache(board.poll.cacheId || data?.matchInfo?.fixtureId, data);
      });
      if (board !== selectedBoard()) window.watchOtherUpdated?.(board, false);
    });
    window.syncOtherMatches?.();
    const data = _lastFixtureData;
    if (!data) return;
    if (typeof applyLineupPanels === 'function') applyLineupPanels(data);
    if (typeof applyEventsPanel === 'function') {
      const eventsPanelData = (typeof buildEffectiveFixtureData === 'function') ? buildEffectiveFixtureData(data) : data;
      applyEventsPanel(eventsPanelData, { animate: false });
    }
    // 전술판 타임라인은 슬라이더 위치를 유지한 채 이벤트만 교체(교체 선수 override와 같은 경로).
    if (typeof window.ttRefreshEventsData === 'function') {
      const fixtureId = String(data?.matchInfo?.fixtureId ?? '').trim();
      const events = typeof window.evPatchSubstEvents === 'function' ? window.evPatchSubstEvents(data.events, fixtureId, data) : data.events;
      window.ttRefreshEventsData({ ...data, events });
    }
  }

  /** 지금 다루는 점수판의 점수와 득점자. 다음 응답과 비교해 바뀐 곳만 깜빡이게 한다. */
  function scoreFlashSnapshot() {
    return { homeScore: state.homeScore, awayScore: state.awayScore, homeNote: state.notes?.home ?? '', awayNote: state.notes?.away ?? '' };
  }
  window.fixtureReapplyEventHide = reapplyFixtureEventHide;

  // 토글 변경 시 fixture를 다시 적용 — scorer/teamName(이름 표기), teamLogo(기본/협회 로고).
  // 사용자가 수동으로 켠 타이머는 보존(resetRunning: false). 팀 컬러 보존은 state.teamColorOverride
  // 플래그가 처리하므로 별도 옵션 불필요.
  document.addEventListener('settings:change', e => {
    const category = e.detail?.category;
    // teamName 토글은 최근 목록 표시명에도 영향 — 열려있으면 즉시 다시 그림(닫혀 있으면 no-op).
    if (category === 'teamName') renderRecentFixtureList();
    if (
      category !== 'scorer' &&
      category !== 'teamName' &&
      category !== 'teamLogo' &&
      category !== 'noteShowPenaltyMisses' &&
      category !== 'noteShowRedCards'
    ) return;
    // 서브 점수판도 이름 표기/로고 설정을 따라가도록 경기가 있는 모든 점수판에 다시 적용한다. 수동 모드는 입력값을 유지한다.
    boards.forEach(board => {
      if (board.poll.data && !board.state.manualMode) withBoard(board, () => applyFixtureToState(board.poll.data, { resetRunning: false }));
    });
  });

  /**
   * 점수판 선택이 바뀌면(board-registry.js selectBoard) 그 점수판의 마지막 경기 응답으로 패널을 다시 그린다.
   * 네트워크 요청은 하지 않는다. 경기가 없는 점수판을 고르면 패널은 직전 경기를 그대로 둔다(A-13).
   * 선택은 저장 위치(SKEY, cached_fixture_data)도 정하므로 캐시와 점수판 목록을 같이 다시 쓴다. 별도 창은
   * SKEY 변경을 보고 따라오면서 캐시를 읽으므로 캐시를 먼저 쓴다.
   */
  document.addEventListener('board:selected', event => {
    // 일정 탭에서 다른 경기를 고르는 중이면 그 선택을 유지하고, 아니면 새로 선택한 점수판의 경기 ID를 보여 준다.
    const { board, previous } = event.detail;
    if ((currentFixtureId || null) === (previous.poll.activeId || null)) setFixtureId(board.poll.activeId, { persist: false });
    syncMenuFixtureId();
    writeFixtureCaches();
    persist();
    renderLastFixturePoll();
    const data = _lastFixtureData;
    if (!data?.matchInfo || state.manualMode) return;
    cancelSelectedPanels();
    pendingPanelBoard = board;
    if (document.querySelector(PANEL_PAGE_SELECTOR)) schedulePanelStep();
    const m = data.matchInfo;
    setApiStatus('ok', `${pickMatchTeamName(m, 'home')} vs ${pickMatchTeamName(m, 'away')}`, { noOverlay: true });
  });

  // 지운 점수판의 경기는 더 조회하지 않는다. 되돌리면 board-editing.js가 다시 예약한다.
  document.addEventListener('boards:change', event => {
    if (event.detail?.removed) cancelPollingWake(event.detail.removed.poll);
    syncMenuFixtureId();
  });

  /** 새 탭에서는 경기를 되살리지 않으므로 빈 점수판을 정리하고 수동 점수판만 남긴다. 새로고침이면 빈 자리도 그대로 둔다. */
  function dropEmptyBoardsInNewTab() {
    if (window.__POPOUT_MODE__) return;
    let sameTab = true;
    try {
      sameTab = !!sessionStorage.getItem(BOARDS_TAB_KEY);
      if (!sameTab) sessionStorage.setItem(BOARDS_TAB_KEY, `${Date.now()}-${Math.random()}`);
    } catch {}
    if (sameTab) return;
    const dropped = boards.filter(board => !board.state.manualMode && !board.poll.data && !board.poll.cacheId)
      .filter(board => removeBoard(board));
    if (!dropped.length) return;
    dropped.forEach(releaseBoardTheme);
    writeFixtureCaches();
    persist();
  }

  /**
   * DOMContentLoaded 시 같은 탭 내 새로고침 캐시 복원 — API 호출 없이 모든 점수판을 즉시 표시.
   *
   * 1) 점수판별 경기 캐시를 읽는다(loadFixtureCaches). 수동 모드 점수판은 건드리지 않는다.
   * 2) 캐시가 있으면 restoreBoardFixture로 점수판과(선택된 점수판이면) 패널을 채우고 폴링을 다시 시작한다.
   * 3) 같은 탭 새로고침인데 용량 문제로 그 경기 캐시만 빠졌으면 그 경기만 새로 조회한다.
   * 4) 그 외(새 탭, 손상된 값)는 빈 점수판으로 되돌린다. 새 탭이면 빈 점수판은 하나만 남기고 없앤다.
   *
   * 탭/브라우저를 완전히 닫고 다시 열면 sessionStorage가 비어있어 빈 화면으로 시작한다.
   */
  document.addEventListener('DOMContentLoaded', () => {
    let restored = { caches: new Map(), sameTab: false };
    try { restored = loadFixtureCaches(); } catch {}
    // 되살릴 수 없는 경기는 먼저 비워 두어야 "다른 점수판에 경기가 있는지"를 잘못 판단하지 않는다.
    const canRefetch = restored.sameTab && !window.__POPOUT_MODE__;
    boards.forEach(board => {
      if (!board.state.manualMode && !canRefetch && !restored.caches.has(board.poll.cacheId)) board.poll.cacheId = null;
    });
    boards.forEach(board => withBoard(board, () => {
      if (state.manualMode) return;
      const id = board.poll.cacheId;
      try {
        // 캐시에는 원본(_rawEvents)이 함께 저장돼 있어, 숨김 기록을 다시 적용하면 복원도 그대로 동작한다.
        let data = normalizeMissingValues(restored.caches.get(id) || null);
        if (data && typeof window.evHideApplyToFixtureData === 'function') data = window.evHideApplyToFixtureData(data);
        if (data?.matchInfo) {
          _lastFixtureData = data;
          // init.js의 첫 render() 다음 사이클에서 적용 — 레이아웃 안정화 후
          requestAnimationFrame(() => runForBoard(board, () => restoreBoardFixture(board, data)));
          return;
        }
      } catch {}
      if (id && canRefetch) refetchRestoredBoard(board, id);
      else resetFixtureDrivenState({ clearFixtureId: true, clearCache: true, statusMessage: '경기 선택 대기' });
    }));
    dropEmptyBoardsInNewTab();
  });

  /** 캐시에서 되살린 경기 응답을 지금 다루는 점수판에 반영한다. 선택된 점수판이면 패널까지 채운다. */
  function restoreBoardFixture(board, data, { resetRunning = !state.running } = {}) {
    // restore()가 이미 running 타이머를 복원했으면, 캐시 재적용으로 다시 멈추지 않는다.
    applyFixtureToState(data, { resetRunning });
    // 캐시 복원 직후 깜빡임 스냅샷 초기화 — 다음 폴링 응답이 캐시 대비 점수/득점자 변화가
    // 있으면 자연스럽게 깜빡임이 발동되도록. 복원 자체로는 깜빡임 발동 안 함 (값 동일).
    _flashSnapshot = scoreFlashSnapshot();
    const isSelected = board === selectedBoard();
    const fixtureId = String(data?.matchInfo?.fixtureId ?? '').trim();
    if (fixtureId) {
      if (isSelected) setFixtureId(fixtureId);
      activeFixtureId = fixtureId;
      _lastFetchId = fixtureId; // 폴링 콜백의 _lastFetchId 비교용
    }
    const eventsPanelData = (typeof buildEffectiveFixtureData === 'function') ? buildEffectiveFixtureData(data) : data;
    if (isSelected) {
      setPanelBoard(board);
      if (typeof applyLineupPanels === 'function') applyLineupPanels(data);
      if (typeof applyEventsPanel === 'function') applyEventsPanel(eventsPanelData);
      if (typeof applyStatsPanel === 'function') applyStatsPanel(data);
      if (typeof applyTacticsTimeline === 'function') applyTacticsTimeline(data);
      if (typeof window.hthAutoSwitch === 'function') window.hthAutoSwitch(data.events);
      // 캐시 복원에서도 events가 없을 때만 HTH를 대체 메인 패널로 lazy-load한다.
      if ((!Array.isArray(data.events) || data.events.length === 0)
        && typeof window.hthShowForFixture === 'function') {
        window.hthShowForFixture(data, { automatic: true }).catch(() => {});
      }
      const m = data.matchInfo;
      setApiStatus('ok', `${pickMatchTeamName(m, 'home')} vs ${pickMatchTeamName(m, 'away')} (캐시)`);
    } else {
      // 새 이벤트 알림의 비교 기준만 만들어 둔다. 이미 지나간 이벤트는 알리지 않는다.
      window.evSpotlightRenderOffscreen?.(eventsPanelData, board);
    }
    // 캐시 복원 후에도 폴링 시작 (stale 방지)
    schedulePoll(data);
  }

  /**
   * 새로고침 때 캐시가 빠진 점수판의 경기만 다시 조회한다. 실패하면 이전 응답이 없어 폴링이 이어지지 않으므로
   * 15초 뒤 다시 시도한다. 그 사이 점수판이 지워지거나 다른 경기, 수동 모드로 바뀌면 멈춘다.
   */
  async function refetchRestoredBoard(board, fixtureId) {
    const result = await fetchAndApplyFixtureData(fixtureId, { silent: true, board });
    if (result) {
      if (board === selectedBoard()) setFixtureId(fixtureId);
      return;
    }
    if (board.poll.data || board.poll.fetchId !== fixtureId) return;
    setTimeout(() => {
      if (boards.includes(board) && !board.state.manualMode && !board.poll.data && board.poll.fetchId === fixtureId) refetchRestoredBoard(board, fixtureId);
    }, 15000);
  }

  /**
   * 마지막으로 로드된 fixture 데이터의 ID를 반환.
   * theme.js 등에서 _lastFixtureData 직접 접근 불가하므로 이 getter 사용.
   */
  function getLastFixtureId() {
    const fixtureId = String(_lastFixtureData?.matchInfo?.fixtureId ?? '').trim();
    return fixtureId || null;
  }

  /** 현재 자동 경기에서 선택한 팀의 국기와 협회 로고가 모두 제공되는지 확인한다. */
  function hasFixtureLogoFormats(side) {
    const info = _lastFixtureData?.matchInfo;
    return !state.manualMode && ['TeamLogo', 'TeamFaUrl'].every(key => {
      const url = info?.[side + key];
      return typeof url === 'string' && url.trim().length > 0;
    });
  }

  function reapplyFixtureLogos() {
    if (state.manualMode || !_lastFixtureData?.matchInfo) return;
    for (const side of ['home', 'away']) state[side + 'Logo'] = resolveTeamLogoUrl(_lastFixtureData.matchInfo, side);
  }

  /**
   * 강제 새로고침 — 탭 비활성화로 setTimeout 폴링 체인이 지연될 때, 사용자가 즉시 1회 재조회.
   * 캠 큼(.lp-stat-refresh-btn)/캠 작음(.lp-bench-refresh-btn) 두 버튼이 같은 쿨다운을 공유.
   * 클릭 시 5초간 비활성화 + 아이콘 대신 카운트다운 숫자(5→1) 표시.
   * 선택된 점수판의 경기만 다시 조회하며, 쿨다운도 점수판마다 따로 센다(board.poll.refreshUntil).
   * 메뉴 목록의 줄마다 있는 버튼(data-board-id)은 선택을 바꾸지 않고 그 점수판의 경기를 조회한다.
   */
  const FORCE_REFRESH_COOLDOWN_SEC = 5;
  const FORCE_REFRESH_ICON_HTML = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7A5 5 0 1 1 10.4 3.4"/><path d="M12 2.2v3.6H8.4"/></svg>';
  let _forceRefreshTimer = null;
  // 선택된 점수판의 쿨다운 남은 초(null=쉬는 중) — 교체 명단 버튼은 fixture 갱신마다 setPanelTitle()이 DOM을 새로 그려
  // 쿨다운 도중 새 버튼 노드로 교체되면 idle 모양으로 보였다가 다음 tick에야 따라잡던 문제가 있어,
  // 새로 그려진 직후 lineup-render.js가 syncForceRefreshButtons()를 호출해 즉시 현재 상태를 재적용한다.
  function forceRefreshSecondsLeft(board = selectedBoard()) {
    const left = Math.ceil(((board.poll.refreshUntil || 0) - Date.now()) / 1000);
    return left > 0 ? Math.min(left, FORCE_REFRESH_COOLDOWN_SEC) : null;
  }

  /** 버튼이 조회할 점수판 목록. 번호가 적혀 있지 않으면 선택된 점수판이고, 'all'이면 경기가 있는 모든 점수판이다. */
  function refreshButtonBoards(btn) {
    const id = btn.dataset.boardId;
    if (id === 'all') return boards.filter(board => !board.state.manualMode && (board.poll.activeId || board.poll.cacheId));
    return id ? boards.filter(board => String(board.id) === id) : [selectedBoard()];
  }

  function syncForceRefreshButtons() {
    document.querySelectorAll('.lp-force-refresh-btn').forEach(btn => {
      const waits = refreshButtonBoards(btn).map(forceRefreshSecondsLeft);
      if (!waits.length && btn.dataset.boardId !== 'all') return;
      // 바로 조회할 수 있는 점수판이 하나라도 있으면 누를 수 있다.
      const secondsLeft = waits.length && waits.every(Boolean) ? Math.min(...waits) : null;
      const label = btn.dataset.boardId === 'all' ? '전체 경기 새로고침' : '새로고침';
      if (secondsLeft == null) {
        btn.disabled = false;
        btn.classList.remove('is-cooldown');
        btn.innerHTML = `${FORCE_REFRESH_ICON_HTML}<span class="lp-force-refresh-label">새로고침</span>`;
        btn.title = label;
      } else {
        btn.disabled = true;
        btn.classList.add('is-cooldown');
        // "진행중" 단어는 lp-stat-refresh-btn(캠 큼)에서 CSS로 숨겨 숫자만 보이게 한다.
        btn.innerHTML = `${FORCE_REFRESH_ICON_HTML}<span class="lp-force-refresh-label">진행중</span><span class="lp-force-refresh-count">${secondsLeft}</span>`;
        btn.title = `${label} 진행중 (${secondsLeft})`;
      }
    });
  }

  function forceRefreshCurrentFixture(board = selectedBoard()) {
    if (forceRefreshSecondsLeft(board) || _mainShowBtnBusy) return;
    const fixtureId = board.poll.activeId || board.poll.cacheId;
    if (board.state.manualMode || !fixtureId) {
      showToast('연동된 경기가 없습니다');
      return;
    }
    board.poll.refreshUntil = Date.now() + FORCE_REFRESH_COOLDOWN_SEC * 1000;
    syncForceRefreshButtons();
    clearInterval(_forceRefreshTimer);
    _forceRefreshTimer = setInterval(() => {
      syncForceRefreshButtons();
      if (boards.every(board => !forceRefreshSecondsLeft(board))) clearInterval(_forceRefreshTimer);
    }, 1000);
    fetchAndApplyFixtureData(fixtureId, { silent: true, cache: 'reload', board })
      .catch(err => console.error('Force refresh failed:', err));
  }

  // 교체 명단(.lp-bench-refresh-btn)은 fixture 갱신마다 setPanelTitle()이 새로 그려 DOM 노드가 교체되므로
  // 위임 방식으로 바인딩 — 캠 큼(.lp-stat-refresh-btn)은 정적 마크업이라 상관없이 동작.
  document.addEventListener('click', e => {
    const btn = e.target.closest('.lp-force-refresh-btn');
    if (!btn) return;
    const targets = refreshButtonBoards(btn);
    if (!targets.length) { showToast('연동된 경기가 없습니다'); return; }
    targets.forEach(board => forceRefreshCurrentFixture(board));
  });

  document.addEventListener('board:selected', syncForceRefreshButtons);
  window.syncForceRefreshButtons = syncForceRefreshButtons;

  window.forceRefreshCurrentFixture = forceRefreshCurrentFixture;

