/**
 * [일정 확인 탭의 점수판 연결 (Iter 12 D-5d)]
 * 점수판이 여러 개일 때 일정 목록과 "경기 불러오기" 버튼에 점수판 정보를 붙인다.
 *
 * 처리 흐름:
 *  1. 일정 목록에서 이미 불러온 경기의 왼쪽에 점수판 번호를 표시한다. 목록은 api-sports 위젯이 그리고 자동으로
 *     다시 그리므로 경기 줄(game-item)에 번호 속성만 붙이고 그림은 CSS가 맡는다(board-editing.css).
 *  2. "경기 불러오기" 위에 0.5초 머무르면 어느 점수판에 넣을지 고르는 목록(새 점수판 포함)을 아래에 띄운다.
 *
 * 실제 불러오기, 중복 확인, 되돌리기는 fixture.js triggerFixtureLoad가 한다. 별도 창은 점수판이 하나라 쓰지 않는다.
 */
(function () {
  const list = document.getElementById('games-list');
  const loadBtn = document.getElementById('panel-fixture-load-btn');
  if (!list || !loadBtn || !window.boardEditing) return;
  const editing = window.boardEditing;

  // ── 일정 목록의 점수판 번호 ───────────────────────────────────────────

  /** 경기 줄마다 불러온 점수판 번호를 맞춘다. 점수판이 하나면 표시하지 않는다. */
  function syncNumbers() {
    const loaded = new Map(boards.length < 2 ? []
      : boards.filter(board => !board.state.manualMode && board.poll.cacheId).map(board => [board.poll.cacheId, board]));
    list.querySelectorAll('game-item').forEach(row => {
      const board = loaded.get(row.dataset.id);
      if (!board) { delete row.dataset.boardNumber; delete row.dataset.boardSelected; return; }
      if (row.dataset.boardNumber !== String(board.id)) row.dataset.boardNumber = board.id;
      row.toggleAttribute('data-board-selected', board === selectedBoard());
    });
  }
  // 위젯이 목록을 다시 그리거나 같은 줄에 다른 경기를 넣으면 다시 붙인다.
  new MutationObserver(syncNumbers).observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-id'] });
  window.syncScheduleNumbers = syncNumbers;

  // ── "경기 불러오기"에 머무르면 뜨는 점수판 목록 ─────────────────────────

  /** 불러올 곳이 선택된 점수판 하나뿐이면 목록을 띄우지 않는다. */
  const hasChoice = () => !loadBtn.disabled && (boards.length > 1 || !boards.every(editing.isUnused));

  /** 목록 한 줄. @param {string} mark 번호나 + 표시 @param {string} text @param {() => void} load 눌렀을 때 불러오는 동작 */
  function createChoice(mark, text, load) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'board-load-row';
    const number = document.createElement('span'), name = document.createElement('span');
    number.className = 'board-row-number';
    number.textContent = mark;
    name.className = 'board-load-name';
    name.textContent = text;
    button.append(number, name);
    button.addEventListener('click', () => { close(); load(); });
    return button;
  }

  function boardChoice(board) {
    const empty = editing.isUnused(board);
    const text = empty ? '빈 점수판' : withBoard(board, () => `${scoreboardTeamLabel('home', 1)} ${state.homeScore} : ${state.awayScore} ${scoreboardTeamLabel('away', 1)}`);
    const button = createChoice(String(board.id), text, () => { editing.pick(board); loadBtn.click(); });
    if (board === selectedBoard()) {
      button.classList.add('is-selected');
      button.setAttribute('aria-current', 'true');
    }
    return button;
  }

  let menu = null;
  let openTimer = null;
  let closeTimer = null;
  const title = loadBtn.title;
  function close() {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    menu?.remove();
    menu = null;
    loadBtn.classList.remove('is-choice-open');
    loadBtn.title = title;
  }
  const scheduleClose = () => { clearTimeout(closeTimer); closeTimer = setTimeout(close, 180); };

  function open() {
    if (menu || !hasChoice()) return;
    loadBtn.title = ''; // 브라우저 설명이 목록을 가리지 않게 한다
    menu = document.createElement('div');
    menu.className = 'board-load-choice';
    menu.setAttribute('popover', 'manual');
    menu.setAttribute('role', 'group');
    menu.setAttribute('aria-label', '불러올 점수판');
    const heading = document.createElement('div');
    heading.className = 'board-load-title';
    heading.textContent = '불러올 점수판';
    menu.append(heading, ...boards.map(boardChoice));
    if (boards.length < MAX_BOARDS && !boards.some(editing.isUnused)) {
      const add = createChoice('+', '새 점수판', () => {
        loadSelectedFixtureToNewBoard();
        WatchView.closeSchedule?.(); // 같이보기에서는 불러오면 일정 확인을 닫는다
      });
      add.classList.add('is-add');
      menu.append(add);
    }
    document.body.append(menu);
    menu.showPopover();
    // 화면 배율이 적용된 좌표를 배치 단위로 되돌려, 버튼 아래에 오른쪽 끝을 맞춘다.
    const anchor = loadBtn.getBoundingClientRect(), box = menu.getBoundingClientRect();
    const scale = box.width / menu.offsetWidth || 1;
    menu.style.left = `${Math.max(8, anchor.right - box.width) / scale}px`;
    menu.style.top = `${anchor.bottom / scale + 6}px`;
    loadBtn.classList.add('is-choice-open');
    menu.addEventListener('pointerenter', () => clearTimeout(closeTimer));
    menu.addEventListener('pointerleave', scheduleClose);
  }

  loadBtn.addEventListener('pointerenter', event => {
    clearTimeout(closeTimer);
    clearTimeout(openTimer);
    if (event.pointerType === 'touch') return;
    openTimer = setTimeout(() => { if (loadBtn.matches(':hover')) open(); }, 500);
  });
  loadBtn.addEventListener('pointerleave', () => { clearTimeout(openTimer); if (menu) scheduleClose(); });
  loadBtn.addEventListener('pointerdown', close);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && menu) close(); });
  document.addEventListener('page:activated', close);
  syncNumbers();
})();
