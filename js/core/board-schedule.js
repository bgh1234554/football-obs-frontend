/**
 * [일정 확인 탭의 점수판 연결 (Iter 12 D-5d)]
 * 점수판이 여러 개일 때 일정 목록과 "경기 불러오기" 버튼에 점수판 정보를 붙인다.
 *
 * 처리 흐름:
 *  1. 일정 목록에서 이미 불러온 경기의 왼쪽에 점수판 번호를 표시한다. 목록은 api-sports 위젯이 그리고 자동으로
 *     다시 그리므로 경기 줄(game-item)에 번호 속성만 붙이고 그림은 CSS가 맡는다(board-editing.css).
 *  2. "경기 불러오기" 위에 0.5초 머무르면 새 점수판이나 빈 점수판에 불러오는 버튼을 아래에 띄운다.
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

  // ── "경기 불러오기"에 머무르면 뜨는 버튼 ─────────────────────────────

  /** 버튼에 적을 글. 새로 불러올 자리가 없거나 누르는 것과 결과가 같으면 null */
  function choiceText() {
    if (loadBtn.disabled || document.body.classList.contains('watch-active')) return null;
    const slot = boards.find(editing.isSlot);
    if (slot) return slot === selectedBoard() ? null : `${slot.id}번 빈 점수판에 불러오기`;
    return boards.length < MAX_BOARDS && !boards.every(editing.isUnused) ? '+ 새 점수판으로 불러오기' : null;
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
    const text = choiceText();
    if (!text || menu) return;
    loadBtn.title = ''; // 브라우저 설명이 버튼을 가리지 않게 한다
    menu = document.createElement('div');
    menu.className = 'board-load-choice';
    menu.setAttribute('popover', 'manual');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'panel-fixture-btn panel-fixture-btn-primary';
    button.textContent = text;
    button.addEventListener('click', () => { close(); loadSelectedFixtureToNewBoard(); });
    menu.append(button);
    document.body.append(menu);
    menu.showPopover();
    // 화면 배율이 적용된 좌표를 배치 단위로 되돌린다.
    const anchor = loadBtn.getBoundingClientRect();
    menu.style.width = '100px'; // 반올림되지 않은 배율을 얻기 위한 기준 폭
    const scale = menu.getBoundingClientRect().width / 100 || 1;
    menu.style.width = `${anchor.width / scale}px`;
    menu.style.left = `${anchor.left / scale}px`;
    menu.style.top = `${anchor.bottom / scale - 1}px`; // 테두리 한 줄을 겹쳐 두 버튼을 잇는다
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
