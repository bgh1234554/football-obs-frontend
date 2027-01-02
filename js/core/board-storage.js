/**
 * [점수판 목록 저장: Iter 12 점수판 여러 개]
 * 새로고침 뒤 점수판 목록, 순서, 선택, 점수판별 상태를 되살리기 위한 저장 형식을 다룬다.
 *
 * 저장 위치:
 *  - SKEY(state.js): 선택된 점수판의 state 전체(공통 설정 포함)와 boardId. 점수판이 하나였을 때와 같은
 *    키와 형식이라 기존 사용자의 값이 그대로 1번 점수판이 되고, 이전 버전과 별도 창도 그대로 읽는다.
 *  - obs.boards.v1: { version, selected, boards: [{ id, fixtureId, state? }] }. 선택되지 않은 점수판만
 *    state를 담고 공통 설정은 뺀다. 선택된 점수판을 두 키에 겹쳐 쓰면 업로드 로고가 저장 용량을 두 배로
 *    차지하므로 번호와 경기 ID만 적는다.
 *
 * 저장값은 사용자가 고칠 수 있으므로 읽을 때 개수, 번호, 경기 ID, 필드를 검증한다. 경기 응답 캐시는
 * 탭을 닫으면 지워지는 sessionStorage에 따로 두고 fixture.js가 맡는다.
 */
  const BOARDS_KEY = 'obs.boards.v1';
  // 저장돼 있지만 이 창에 화면이 없는 점수판. 다음 저장에서 사라지지 않도록 읽은 그대로 다시 적는다.
  let unopenedBoards = [];

  // 이 탭의 임의 번호(sessionStorage). 처음 연 탭이면 비어 있어 새로고침과 구분된다. 이 탭이 연 별도 창은
  // 브라우저가 sessionStorage를 복사해 주므로 같은 값을 갖는다.
  const BOARDS_TAB_KEY = 'obs.boards.tab';
  function currentBoardsTab(){
    try { return sessionStorage.getItem(BOARDS_TAB_KEY); } catch { return null; }
  }
  // 점수판을 지우거나 되돌리거나 자리를 바꿔 번호가 바뀌면 메인 창이 별도 창에 알리는 키 { tab, ids: { 이전 번호: 새 번호 또는 null } }
  const BOARDS_RENUMBER_KEY = 'obs.boards.renumber';

  document.addEventListener('boards:change', event => {
    const ids = event.detail?.renumbered;
    if (window.__POPOUT_MODE__ || !ids || !Object.keys(ids).length) return;
    // 같은 값을 다시 쓰면 storage 이벤트가 나지 않으므로 시각을 같이 적는다.
    try {
      localStorage.setItem(BOARDS_RENUMBER_KEY, JSON.stringify({ tab: currentBoardsTab(), ids, at: Date.now() + Math.random() }));
    } catch {}
  });

  /** 저장된 경기 ID를 숫자 문자열로만 받아들인다. 그 외는 null. */
  function normalizeSavedFixtureId(value){
    const id = String(value ?? '').trim();
    return /^\d{1,10}$/.test(id) ? id : null;
  }

  /** 점수판 state에서 공통 설정을 뺀 점수판별 필드만 복사한다. 저장할 때와 읽을 때 같이 쓴다. */
  function boardOnlyState(source){
    const result = {};
    Object.keys(source).forEach(key => {
      if (!['boardId', 'fixtureId', 'tab', 'fromPopout'].includes(key) && !SHARED_BOARD_STATE_KEYS.includes(key)) result[key] = source[key];
    });
    if (source.colors && typeof source.colors === 'object') {
      result.colors = Object.fromEntries(Object.entries(source.colors).filter(([key]) => !SHARED_BOARD_COLOR_KEYS.includes(key)));
    }
    return result;
  }

  /**
   * 저장된 점수판 목록을 검증해 번호 순으로 돌려준다. 저장값이 없거나 손상됐으면 빈 배열이다.
   * @returns {{id:number, fixtureId:string|null, state:object|null}[]}
   */
  function readSavedBoards(){
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(BOARDS_KEY) || 'null'); } catch {}
    if (!Array.isArray(saved?.boards)) return [];
    const result = [];
    for (const entry of saved.boards) {
      const id = entry?.id;
      if (!Number.isInteger(id) || id < 1 || id > MAX_BOARDS || result.some(item => item.id === id)) continue;
      const hasState = entry.state && typeof entry.state === 'object' && !Array.isArray(entry.state);
      result.push({ id, fixtureId: normalizeSavedFixtureId(entry.fixtureId), state: hasState ? boardOnlyState(entry.state) : null });
    }
    return result.sort((a, b) => a.id - b.id);
  }

  /**
   * obs.boards.v1에 적을 문자열을 만든다.
   * @param {(board:object) => object} snapshot 점수판 state의 저장용 복사본(용량 초과 때 큰 로고를 뺀 값)
   */
  function serializeBoardList(snapshot){
    const selected = selectedBoard();
    const entries = boards.map(board => ({
      id: board.id,
      fixtureId: board.poll.cacheId,
      ...(board === selected ? {} : { state: boardOnlyState(snapshot(board)) }),
    }));
    return JSON.stringify({
      version: 1, selected: selected.id,
      boards: [...entries, ...unopenedBoards].sort((a, b) => a.id - b.id),
    });
  }

  let boardListQueued = false;
  let announcedBoardList = '';
  /**
   * 점수판 추가/삭제/선택, 경기 변경, 수동 모드 전환 뒤 목록이 달라졌으면 boards:list를 한 번 보낸다.
   * 이 변경은 모두 persist()로 저장되므로 거기서만 부른다. 화면은 쓰지 않으며, 점수판 목록을
   * 화면 밖(백엔드 알림 등)에 전해야 할 때 이 이벤트 하나만 받으면 된다(C-8).
   * detail: { selected: 번호, boards: [{ id, fixtureId, manual }] }. 수동 점수판의 fixtureId는 null이다.
   */
  function announceBoardList(){
    if (boardListQueued) return;
    boardListQueued = true;
    queueMicrotask(() => {
      boardListQueued = false;
      const detail = {
        selected: selectedBoard().id,
        boards: boards.map(({ id, poll, state: { manualMode } }) => ({ id, fixtureId: manualMode ? null : poll.cacheId, manual: !!manualMode })),
      };
      const key = JSON.stringify(detail);
      if (key === announcedBoardList) return;
      announcedBoardList = key;
      document.dispatchEvent(new CustomEvent('boards:list', { detail }));
    });
  }

  /**
   * restore()가 선택된 점수판 state를 되살린 직후 한 번 부른다. 저장된 나머지 점수판을 만들고
   * 번호, 순서, 선택을 맞춘다. 화면 그리기는 init.js가 맡으므로 board:selected는 보내지 않는다.
   * @param {(() => Element)|null} createRoot 점수판 화면 요소를 만드는 함수. 없으면(별도 창 등) 선택된
   *   점수판만 띄우고 나머지는 저장값을 그대로 보관한다.
   */
  function restoreBoards(createRoot){
    let savedId = null;
    try { savedId = JSON.parse(localStorage.getItem(SKEY) || 'null')?.boardId; } catch {}
    const saved = readSavedBoards();
    // SKEY의 boardId가 실제로 담긴 state의 번호이므로 목록의 selected보다 우선한다.
    const selectedId = Number.isInteger(savedId) && savedId >= 1 && savedId <= MAX_BOARDS ? savedId
      : saved.find(entry => !entry.state)?.id || 1;
    const selectedEntry = saved.find(entry => entry.id === selectedId);
    const first = boards[0];
    first.id = selectedId;
    first.poll.cacheId = selectedEntry?.fixtureId || null;
    first.poll.restoredId = first.poll.cacheId || initialFixtureId;
    // 별도 창은 자기 점수판만 저장하므로 나머지를 보관할 필요가 없다.
    if (window.__POPOUT_MODE__) return;
    const others = saved.filter(entry => entry.id !== selectedId);
    if (!createRoot) { unopenedBoards = others; return; }

    // 화면 순서는 번호 순이다. 이미 있는 첫 화면(#boardStageInner)은 가장 앞 번호가 쓴다.
    const selectedState = first.state;
    const selectedPoll = first.poll;
    const entries = [...others, { id: selectedId, fixtureId: first.poll.cacheId, state: null }].sort((a, b) => a.id - b.id);
    entries.forEach((entry, index) => {
      const board = index === 0 ? first : addBoard(createRoot());
      if (!board) { unopenedBoards.push(entry); return; }
      board.id = entry.id;
      if (entry.id === selectedId) {
        board.state = selectedState;
        board.poll = selectedPoll;
        selectedBoardIndex = index;
        return;
      }
      if (index === 0) { board.state = createBoardState(); board.poll = createBoardPoll(); }
      board.poll.cacheId = entry.fixtureId;
      board.poll.restoredId = entry.fixtureId || '';
      withBoard(board, () => {
        bindBoardGlobals(board);
        try { applySavedBoardState(entry.state); } catch (e) { console.warn('점수판 복원 실패:', e); }
      });
    });
    bindBoardGlobals(selectedBoard());
  }
