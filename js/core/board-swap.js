/**
 * [점수판 자리 바꾸기 (Iter 12)]
 * 점수판을 다른 점수판 위로 끌어 놓으면 두 점수판의 자리와 번호를 맞바꾼다. 포메이션 설정의 바둑알 끌기와 같은
 * 방식이다: 끄는 것이 포인터를 따라오고, 놓을 대상에 테두리가 생기며, 다른 점수판 밖에서 놓으면 그대로 둔다.
 *
 * 처리 흐름:
 *  1. 끌 수 있는 곳은 세 군데다. 화면의 점수판(빈 자리 포함), 메뉴 목록의 줄, 경기 ID 입력 창의 미리보기.
 *  2. 화면의 점수판은 복제본을 끈다. 원본을 옮기면 끄는 동안 경기가 갱신될 때 render.js의 배치 계산에 섞인다.
 *  3. 메뉴 목록과 미리보기는 요소를 그대로 옮긴다. 끄는 동안 board-list.js가 목록을 다시 만들지 않는다(isSwapping).
 *  4. 놓으면 board-editing.js swap이 한 번 맞바꾸고 되돌리기 알림을 띄운다.
 *
 * 터치: 메뉴 목록은 끌어서 스크롤하므로 번호를 잡았을 때만 시작한다. 나머지는 어디를 잡아도 된다.
 */
(function () {
  const editing = window.boardEditing;
  if (!editing) return;
  const DRAG_START_PX = 6; // 이보다 적게 움직이면 클릭으로 본다(board-editing.js와 같은 값)
  const CONTROLS = 'input, textarea, select, [contenteditable="true"], .fsm-scale-control';
  const stage = document.getElementById('boardStageWrap');

  /** 끌 수 있는 세 곳. find는 노드가 속한 { board, item }을, handle은 터치로 잡을 수 있는 부분을 정한다. */
  const places = [
    {
      root: stage,
      find: node => { const board = editing.boardAt(node); return board && { board, item: editing.isSlot(board) ? editing.markOf(board) : board.root }; },
      canStart: node => !document.body.classList.contains('controls-hidden') && !node.closest('button') && !editing.inBoardMenu(node),
    },
    {
      root: document.getElementById('boardList'),
      find: node => { const item = node.closest?.('.board-row'); return item && { board: item._board, item }; },
      // 선택 버튼은 줄 전체를 덮으므로 그 버튼에서는 끌고, 복사/새로고침/삭제와 조회 상태 칸에서는 끌지 않는다.
      canStart: (node, touch) => !!node.closest(touch ? '.board-row-number' : '.board-row-main'),
    },
    {
      root: document.getElementById('boardPicker'),
      find: node => { const item = node.closest?.('.board-pick'); return item?._board && { board: item._board, item }; },
      canStart: () => true,
    },
  ].filter(place => place.root);

  /** 화면의 점수판을 끌 때 포인터를 따라갈 복제본. ID가 겹치지 않게 지우고 원본 옆에 같은 자리로 놓는다. */
  function createGhost(item) {
    const ghost = item.cloneNode(true);
    [ghost, ...ghost.querySelectorAll('[id]')].forEach(node => node.removeAttribute('id'));
    ghost.classList.add('board-swap-ghost');
    ghost.inert = true;
    stage.append(ghost);
    return ghost;
  }

  /** 놓을 때 나는 클릭이 점수판을 고르거나 메뉴와 창을 닫지 않게 한 번 막는다. */
  function blockNextClick() {
    const block = click => { click.preventDefault(); click.stopPropagation(); };
    window.addEventListener('click', block, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', block, true), 0);
  }

  function startDrag(event, place, source) {
    const session = new AbortController();
    const listen = (type, fn, options = {}) => window.addEventListener(type, fn, { signal: session.signal, ...options });
    const onStage = place.root === stage;
    let moving = null; // 포인터를 따라가는 요소. 끌기가 시작되면 생긴다
    let target = null;

    const setTarget = next => {
      if (next?.board === target?.board) return;
      const mark = found => found && (onStage ? editing.markOf(found.board) : found.item);
      mark(target)?.classList.remove('is-drop-target');
      mark(next)?.classList.add('is-drop-target');
      target = next;
    };
    const begin = () => {
      moving = onStage ? createGhost(source.item) : source.item;
      source.item.classList.add('is-swap-source');
      document.body.classList.add('is-swapping-board');
      getSelection()?.removeAllRanges();
    };
    const finish = drop => {
      session.abort();
      if (!moving) return;
      const found = drop ? target : null;
      setTarget(null);
      if (onStage) moving.remove(); else moving.style.translate = '';
      source.item.classList.remove('is-swap-source');
      document.body.classList.remove('is-swapping-board');
      blockNextClick();
      if (found) editing.swap(source.board, found.board);
      window.syncBoardList?.(); // 끄는 동안 미룬 목록 갱신
      if (place.root.id === 'boardPicker') document.getElementById('main-fixture-input')?.focus();
    };

    listen('pointermove', move => {
      if (move.pointerId !== event.pointerId) return;
      const dx = move.clientX - event.clientX, dy = move.clientY - event.clientY;
      if (!moving) {
        if (Math.hypot(dx, dy) < DRAG_START_PX) return;
        begin();
      }
      // 포인터는 화면 좌표이므로 화면 배율과 점수판 배율(zoom)을 나눠 커서를 그대로 따라가게 한다.
      const scale = place.root.getBoundingClientRect().width / place.root.offsetWidth * (Number(moving.style.zoom) || 1) || 1;
      moving.style[onStage ? 'transform' : 'translate'] = onStage ? `translate(${dx / scale}px, ${dy / scale}px)` : `${dx / scale}px ${dy / scale}px`;
      const hit = document.elementsFromPoint(move.clientX, move.clientY)
        .map(node => place.root.contains(node) && place.find(node)).find(found => found && found.board !== source.board);
      setTarget(hit || null);
    });
    listen('pointerup', up => { if (up.pointerId === event.pointerId) finish(true); });
    listen('pointercancel', cancel => { if (cancel.pointerId === event.pointerId) finish(false); });
    listen('blur', () => finish(false));
    listen('dragstart', drag => drag.preventDefault());
    // Esc는 끌기만 취소한다. 같은 키로 메뉴나 입력 창까지 닫히지 않게 먼저 받는다.
    listen('keydown', key => {
      if (key.key !== 'Escape' || !moving) return;
      key.preventDefault();
      key.stopImmediatePropagation();
      finish(false);
    }, { capture: true });
  }

  places.forEach(place => place.root.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || boards.length < 2 || editing.isSwapping()) return;
    if (event.ctrlKey || event.metaKey || event.target.closest(CONTROLS)) return;
    const source = place.find(event.target);
    if (source && place.canStart(event.target, event.pointerType === 'touch')) startDrag(event, place, source);
  }));
})();
