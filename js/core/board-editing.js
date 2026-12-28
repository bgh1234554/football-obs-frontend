/**
 * [점수판 여러 개 편집: 선택, 추가, 삭제, 되돌리기 (Iter 12 D-5b)]
 * 점수판 목록 자체는 board-registry.js가 관리하고, 이 파일은 사용자의 조작을 그 함수들에 연결한다.
 *
 * 처리 흐름:
 *  1. 선택되지 않은 점수판을 누르면 시계 버튼과 추가시간을 제외하고는 그 클릭으로 선택만 한다.
 *     Ctrl+클릭이나 드래그로 여러 개를 고르면 단축키가 고른 점수판 모두에 적용된다(boardEditing.targets).
 *  2. 메뉴의 (+)는 빈 점수판을 만들고 선택한다. 경기도 수동 입력도 없는 점수판은 점선 자리로 보인다.
 *     점수판을 끌면 여러 개 선택 대신 자리를 바꾼다(board-swap.js). 여러 개 선택은 점수판 밖의 빈 곳에서 시작한다.
 *  3. X나 Backspace로 지우면 되돌리기 알림을 띄우고, 지운 점수판을 잠시 보관했다가 Ctrl+Z로 되살린다.
 *
 * 선택 테두리, X, 빈 자리는 점수판 바깥의 표시 요소(.board-mark)에 그린다. 점수판 안에 넣으면 점수판
 * 크기와 배율 계산에 들어가기 때문이다. 점수판이 하나이거나 메뉴를 숨긴 화면에는 만들지 않는다.
 * 별도 창은 점수판 하나만 다루므로 이 파일의 기능을 쓰지 않는다.
 */
(function () {
  const wrap = document.getElementById('boardStageWrap');
  if (!wrap || window.__POPOUT_MODE__) return;

  const UNDO_MS = 60000;      // 지운 점수판을 되돌릴 수 있는 시간
  const TOAST_MS = 8000;      // 되돌리기 알림이 보이는 시간
  const PICK_FLASH_MS = 1000; // 단축키로 고른 점수판의 테두리가 보이는 시간
  const DRAG_START_PX = 6;    // 이보다 적게 움직이면 드래그가 아닌 클릭으로 본다

  const marks = new Map();    // 점수판 -> 표시 요소
  let multi = new Set();      // 함께 선택한 점수판(선택된 점수판 포함). 두 개 미만이면 비운다
  let hovered = null;         // 마우스를 올린 점수판
  let flashed = null;         // 방금 단축키로 고른 점수판
  let flashTimer = 0;
  const undoStack = [];       // 지운 점수판 { entries:[{ board, index }], selected, replacement, timer } 또는 그 밖의 동작 { run, isValid, timer }

  const controlsHidden = () => document.body.classList.contains('controls-hidden');
  /** 경기도 수동 입력도 없는 점수판인지. 첫 조회가 끝나기 전에는 비어 있는 것으로 본다. */
  const isUnused = board => !board.state.manualMode && !board.poll.data && !board.poll.cacheId;
  /** 점선 자리로 보일 점수판인지. 모두 비어 있으면 1번은 평소의 기본 점수판으로 둔다. */
  const isSlot = board => boards.length > 1 && isUnused(board)
    && (board !== boards[0] || boards.some(item => !isUnused(item)));

  // ── 선택 ──────────────────────────────────────────────────────────────

  function clearMulti() {
    if (!multi.size) return;
    multi = new Set();
    syncMarks();
    window.syncBoardList?.();
  }

  /** 점수판 하나만 선택한다. */
  function pick(board) {
    if (!boards.includes(board)) return;
    clearMulti();
    selectBoard(boards.indexOf(board));
    syncMarks();
  }

  /** 번호 단축키로 선택한다. 마우스가 점수판 위에 없어도 무엇을 골랐는지 보이게 테두리를 잠깐 띄운다. */
  function pickNumber(number) {
    const board = boards[number - 1];
    if (!board) return;
    clearTimeout(flashTimer);
    flashed = board;
    flashTimer = setTimeout(() => { flashed = null; syncMarks(); }, PICK_FLASH_MS);
    pick(board);
  }

  /** Ctrl+클릭: 함께 선택한 목록에 넣거나 뺀다. 패널은 마지막에 고른 점수판을 따른다. */
  function toggleMulti(board) {
    const next = multi.size ? new Set(multi) : new Set([selectedBoard()]);
    if (!next.has(board)) next.add(board);
    else if (next.size > 1) next.delete(board);
    const target = next.has(board) ? board : next.has(selectedBoard()) ? selectedBoard() : [...next].at(-1);
    multi = next.size > 1 ? next : new Set();
    selectBoard(boards.indexOf(target));
    syncMarks();
    window.syncBoardList?.();
  }

  /**
   * 단축키를 적용할 점수판. 선택된 점수판이 마지막에 와서 테마 탭 입력과 알림이 그 점수판 값으로 끝난다.
   * 빈 자리는 화면에 점수판이 없으므로 뺀다.
   * @returns {object[]}
   */
  function targets() {
    const selected = selectedBoard();
    return [...boards.filter(board => board !== selected && multi.has(board)), selected].filter(board => !isSlot(board));
  }

  // 선택되지 않은 점수판의 클릭과 Enter/Space는 여기서 끝낸다(선택만).
  // 시계 버튼과 추가시간은 선택을 바꾸지 않고 그 점수판에 바로 적용한다(timer.js).
  const isTimerControl = node => !!node.closest?.('.clock-hover-controls button, [data-fsm-part="extra"], .extra-editor');
  wrap.addEventListener('click', event => {
    const board = boardOfNode(event.target);
    if (!board || boards.length < 2) return;
    const toggle = event.ctrlKey || event.metaKey;
    if (board === selectedBoard() && !toggle) { clearMulti(); return; }
    if (!toggle && isTimerControl(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    // 누른 팀 이름 등에 초점이 남으면 다음 Space가 시계가 아니라 그 편집창을 연다.
    if (board.root.contains(document.activeElement)) document.activeElement.blur();
    if (toggle && !controlsHidden()) toggleMulti(board); else pick(board);
    // 바깥 클릭으로 닫히는 메뉴는 문서에서 클릭을 기다린다. 막은 클릭 대신 점수판 밖 클릭으로 알린다.
    wrap.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }, true);
  wrap.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const board = boardOfNode(event.target);
    if (!board || board === selectedBoard() || isTimerControl(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    pick(board);
  }, true);

  // ── 드래그로 여러 개 선택 ─────────────────────────────────────────────

  /** 점수판 위에 열린 메뉴나 편집창 안인지. 그 안에서는 글자를 끌어 고를 수 있어야 하므로 점수판 끌기를 시작하지 않는다. */
  const inBoardMenu = node => !!node.closest?.('.clock-editor, .extra-editor, .note-quick-menu, .note-inline-editor, #boardAggControls, #boardPsoControls, .pm-popup');

  /** 끌어서 자리를 바꿀 수 있는 부분(팀 띠와 시계, 득점자 글, 빈 자리 상자)의 점수판. 그 밖의 여백이면 null */
  function boardAt(node) {
    const slot = node.closest?.('.board-slot, .board-slot-time');
    if (slot) return [...marks].find(([, mark]) => mark.contains(slot))?.[0] || null;
    const board = boardOfNode(node);
    return board && ['board', 'homeNoteSide', 'awayNoteSide'].some(part => boardPartIn(board.root, part)?.contains(node)) ? board : null;
  }

  /** 드래그 영역과 겹치는 점수판 */
  function boardsInRect(rect) {
    return stagedBoards().filter(({ root }) => {
      const box = boardPartIn(root, 'board').getBoundingClientRect();
      return box.right > rect.left && box.left < rect.right && box.bottom > rect.top && box.top < rect.bottom;
    });
  }

  wrap.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.pointerType === 'touch' || boards.length < 2 || controlsHidden()) return;
    if (event.target.closest('input, textarea, select, button, [contenteditable="true"], .fsm-scale-control')) return;
    if (boardAt(event.target) || inBoardMenu(event.target)) return;
    const start = { x: event.clientX, y: event.clientY };
    const session = new AbortController();
    const listen = (type, fn, options = {}) => window.addEventListener(type, fn, { signal: session.signal, ...options });
    let box = null;
    let rect = null;
    const finish = () => { session.abort(); box?.remove(); document.body.classList.remove('board-marquee-active'); };
    listen('pointermove', move => {
      if (move.pointerId !== event.pointerId) return;
      if (!box) {
        if (Math.hypot(move.clientX - start.x, move.clientY - start.y) < DRAG_START_PX) return;
        box = document.createElement('div');
        box.className = 'board-marquee';
        wrap.append(box);
        document.body.classList.add('board-marquee-active');
        getSelection()?.removeAllRanges();
      }
      rect = {
        left: Math.min(start.x, move.clientX), right: Math.max(start.x, move.clientX),
        top: Math.min(start.y, move.clientY), bottom: Math.max(start.y, move.clientY),
      };
      placeOnStage(box, rect);
    });
    listen('pointerup', up => {
      if (up.pointerId !== event.pointerId) return;
      finish();
      if (!rect) return;
      // 드래그를 놓을 때 나는 클릭이 점수판을 다시 고르거나 메뉴를 열지 않게 한 번 막는다.
      const block = click => { click.preventDefault(); click.stopPropagation(); };
      window.addEventListener('click', block, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', block, true), 0);
      const hits = boardsInRect(rect);
      if (hits.length < 2) { if (hits[0]) pick(hits[0]); return; }
      multi = new Set(hits);
      if (!multi.has(selectedBoard())) selectBoard(boards.indexOf(hits[0]));
      syncMarks();
      window.syncBoardList?.();
    });
    listen('pointercancel', finish);
    listen('blur', finish);
    listen('dragstart', drag => drag.preventDefault());
    listen('keydown', key => { if (key.key === 'Escape') finish(); });
  });

  // ── 선택 표시, X, 빈 자리 ──────────────────────────────────────────────

  /** 화면 좌표 사각형을 스테이지 안의 배치 좌표(화면 배율 적용 전)로 바꿔 요소를 놓는다. */
  function placeOnStage(node, rect) {
    const bounds = wrap.getBoundingClientRect();
    const scale = bounds.width / wrap.offsetWidth || 1;
    Object.assign(node.style, {
      left: `${(rect.left - bounds.left) / scale}px`, top: `${(rect.top - bounds.top) / scale}px`,
      width: `${(rect.right - rect.left) / scale}px`, height: `${(rect.bottom - rect.top) / scale}px`,
    });
    return scale;
  }

  function createButton(className, text, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = text;
    button.addEventListener('click', event => { event.stopPropagation(); onClick(); });
    return button;
  }

  /** 경기를 고를 일정 확인을 연다. 같이보기에서는 화면을 떠나지 않고 그 안의 일정 확인을 연다. */
  function openSchedule() {
    if (!WatchView.active()) { activatePage('schedule'); return; }
    closeSidebar();
    WatchView.openSchedule();
  }

  /** 점수판 하나의 표시 요소를 만든다. 빈 자리 버튼도 여기에 두고 상태에 따라 CSS로 보이고 숨긴다. */
  function createMark(board) {
    const node = document.createElement('div');
    node.className = 'board-mark';
    const slot = document.createElement('div');
    slot.className = 'board-slot';
    slot.addEventListener('click', event => (event.ctrlKey || event.metaKey ? toggleMulti(board) : pick(board)));
    slot.append(
      createButton('board-slot-btn', '경기 ID 직접 입력', () => { pick(board); openOverlay(); }),
      createButton('board-slot-btn is-schedule', '일정에서 고르기', () => { pick(board); openSchedule(); }),
      createButton('board-slot-btn', '수동 입력', () => {
        pick(board);
        if (el.manualModeToggle) el.manualModeToggle.checked = true;
        toggleManualMode();
        const mirror = document.getElementById('sidebarManualMirror');
        if (mirror) mirror.checked = state.manualMode;
      }),
    );
    const slotTime = document.createElement('div');
    slotTime.className = 'board-slot-time';
    slotTime.addEventListener('click', () => pick(board));
    const tag = document.createElement('div');
    tag.className = 'board-mark-tag';
    const remove = createButton('board-mark-remove', '×', () => removeBoards([board]));
    node.append(slot, slotTime, tag, remove);
    wrap.append(node);
    return node;
  }

  function dropMark(board) {
    marks.get(board)?.remove();
    marks.delete(board);
  }

  /** 표시 요소를 지금 점수판 자리와 상태에 맞춘다. render.js가 점수판을 배치할 때마다 부른다. */
  function syncMarks() {
    const shown = controlsHidden() || boards.length < 2 ? [] : stagedBoards();
    [...marks.keys()].filter(board => !shown.includes(board)).forEach(dropMark);
    shown.forEach(board => {
      const main = boardPartIn(board.root, 'board');
      const rect = main.getBoundingClientRect();
      if (!rect.width) { dropMark(board); return; }
      if (!marks.has(board)) marks.set(board, createMark(board));
      const node = marks.get(board);
      const slot = isSlot(board);
      const selected = board === selectedBoard();
      const scale = placeOnStage(node, rect);
      node.classList.toggle('is-slot', slot);
      node.classList.toggle('is-selected', selected);
      node.classList.toggle('is-multi-selected', multi.has(board));
      node.classList.toggle('is-hovered', board === hovered);
      node.classList.toggle('is-flashed', board === flashed);
      node.querySelector('.board-mark-tag').textContent = multi.has(board) && !selected ? '함께 선택됨'
        : slot ? `선택됨 · ${board.id}번 빈 점수판` : board.state.manualMode ? '선택됨 · 수동 점수판' : '선택됨 · 라인업/스탯 표시 중';
      node.querySelector('.board-mark-remove').setAttribute('aria-label', `${board.id}번 점수판 지우기`);
      if (!slot) return;
      // 빈 자리는 점수판의 팀 띠와 시계 자리에 점선 상자로 그린다.
      [['.scoreboard-main', '.board-slot'], ['.time', '.board-slot-time']].forEach(([source, target]) => {
        const part = main.querySelector(source)?.getBoundingClientRect();
        const box = node.querySelector(target);
        box.hidden = !part?.width;
        if (box.hidden) return;
        Object.assign(box.style, {
          left: `${(part.left - rect.left) / scale}px`, top: `${(part.top - rect.top) / scale}px`,
          width: `${part.width / scale}px`, height: `${part.height / scale}px`,
        });
      });
    });
  }

  /**
   * 빈 점수판을 점선 자리로 바꾸거나 되돌린다. 메뉴를 숨긴 화면에서는 자리까지 없애고 나머지를 다시 배치한다.
   * render()마다 부르므로 상태가 바뀐 점수판이 있을 때만 배치를 다시 한다.
   */
  function syncSlots() {
    const changed = boards.filter(({ root }, index) => {
      const slot = isSlot(boards[index]);
      const hidden = slot && controlsHidden();
      if (root.classList.contains('is-empty-slot') === slot && root.hidden === hidden) return false;
      root.classList.toggle('is-empty-slot', slot);
      root.hidden = hidden;
      return true;
    });
    if (changed.length) relayoutBoards();
    const count = document.getElementById('boardCount');
    if (count) count.textContent = `${boards.length}/${MAX_BOARDS}`;
  }

  /** 마우스를 올린 점수판. X와 이름표는 표시 요소에 있으므로 그 위에 있어도 유지한다. */
  function setHovered(board) {
    if (hovered === board) return;
    hovered = board;
    marks.forEach((node, item) => node.classList.toggle('is-hovered', item === board));
  }
  wrap.addEventListener('pointerover', event => {
    const mark = event.target.closest('.board-mark');
    setHovered(mark ? [...marks].find(([, node]) => node === mark)?.[0] : boardOfNode(event.target) || null);
  });
  // 터치는 손을 떼면 바로 벗어난 것으로 처리되므로, 다른 곳을 누를 때까지 표시를 남겨 X를 누를 수 있게 한다.
  wrap.addEventListener('pointerleave', event => { if (event.pointerType !== 'touch') setHovered(null); });
  document.addEventListener('pointerdown', event => { if (!wrap.contains(event.target)) setHovered(null); });

  // ── 알림 ──────────────────────────────────────────────────────────────

  let toast = null;
  let toastTimer = null;
  let toastUndo = null;
  function hideToast() {
    toastUndo = null;
    clearTimeout(toastTimer);
    toast?.classList.remove('is-visible');
  }
  /** @param {string} message @param {boolean} [withUndo] 되돌리기 버튼을 붙일지. 메뉴를 숨긴 방송 화면에는 띄우지 않는다. */
  function showBoardToast(message, withUndo = false) {
    if (controlsHidden()) return;
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'board-toast';
      toast.setAttribute('role', 'status');
      document.body.append(toast);
    }
    const text = document.createElement('span');
    text.textContent = message;
    toast.replaceChildren(text);
    toastUndo = withUndo ? undoStack.at(-1) : null;
    if (withUndo) {
      const key = shortcutLabel(shortcutBinding(shortcutActions.find(action => action[0] === 'undo')));
      toast.append(createButton('board-toast-undo', key === '미지정' ? '되돌리기' : `되돌리기 ${key}`, undo));
    }
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, TOAST_MS);
  }

  /** 알림에 쓸 점수판 이름. 빈 점수판이면 번호만 적는다. */
  function boardLabel(board) {
    const name = `${board.id}번 점수판`;
    if (isUnused(board)) return name;
    return withBoard(board, () => `${name}(${scoreboardTeamDisplayName('home')} vs ${scoreboardTeamDisplayName('away')})`);
  }

  // ── 추가 ──────────────────────────────────────────────────────────────

  function createEmptyBoard() {
    const board = addBoard(createBoardRoot());
    withBoard(board, () => {
      window.autoApplyTemplateByLeagueId(null, null);
      refreshClockText();
      render();
    });
    return board;
  }

  /** 점수판 목록이 바뀐 뒤 경기 캐시와 목록을 다시 저장한다. */
  function saveBoards() {
    writeFixtureCaches();
    persist();
  }

  /** (+): 빈 점수판을 만들고 선택한다. 빈 자리는 한 번에 하나이므로 이미 있으면 그 자리를 선택한다. @returns {boolean} 빈 자리를 선택했는지 */
  function add() {
    const slot = boards.find(isSlot);
    if (slot) { pick(slot); return true; }
    if (boards.length >= MAX_BOARDS) { showBoardToast(`최대 ${MAX_BOARDS}개만 추가할 수 있습니다.`); return false; }
    if (boards.every(isUnused)) { showBoardToast('지금 점수판이 비어 있습니다. 먼저 경기를 불러오거나 수동 모드를 켜 주세요.'); return false; }
    pick(createEmptyBoard());
    saveBoards();
    return true;
  }
  // 메뉴의 (+)로 추가하면 바로 경기를 고를 수 있게 일정 확인으로 옮긴다. 경기 ID 입력 창의 추가는 그 창에 머문다.
  document.getElementById('boardAddBtn')?.addEventListener('click', () => { if (add()) openSchedule(); });

  // ── 자리 바꾸기 ───────────────────────────────────────────────────────

  /** 두 점수판의 자리와 번호를 맞바꾸고 되돌리기 알림을 띄운다. 끌기는 board-swap.js가 맡는다. */
  function swap(a, b) {
    const run = () => {
      if (!swapBoards(a, b)) return false;
      window.relayoutBoardsNow(); // 이전 자리에 있는 모습이 한 프레임 보이지 않게 바로 배치한다.
      saveBoards();
      return true;
    };
    const message = `${[a.id, b.id].sort().join('번과 ')}번 점수판의 자리를 바꿨습니다`;
    if (run()) offerUndo(message, run, () => boards.includes(a) && boards.includes(b));
  }

  // ── 삭제와 되돌리기 ───────────────────────────────────────────────────

  /**
   * 점수판을 지우고 되돌리기 알림을 띄운다. 모두 지우면 빈 점수판 하나를 남긴다.
   * @param {object[]} list 지울 점수판
   */
  function removeBoards(list) {
    const doomed = boards.filter(board => list.includes(board));
    if (!doomed.length || boards.length < 2) return;
    const entries = doomed.map(board => ({ board, index: boards.indexOf(board) }));
    const selected = selectedBoard();
    const everyBoard = doomed.length === boards.length;
    const message = everyBoard ? '점수판을 모두 비웠습니다'
      : doomed.length > 1 ? `점수판 ${doomed.length}개(${doomed.map(board => board.id).join(', ')}번)를 지웠습니다`
      : `${boardLabel(doomed[0])}을 지웠습니다`;
    clearMulti();
    let replacement = null;
    let rest = doomed;
    if (everyBoard) {
      // 4개일 때도 새 점수판을 만들 수 있게 하나만 남을 때까지 먼저 지운다.
      const last = doomed.at(-1);
      selectBoard(boards.indexOf(last));
      doomed.slice(0, -1).forEach(removeBoard);
      replacement = createEmptyBoard();
      rest = [last];
    } else if (doomed.includes(selected)) {
      // 바로 앞 번호를, 앞에 남는 점수판이 없으면 남는 점수판 중 첫 번째를 선택한다.
      const keep = boards.filter(board => !doomed.includes(board));
      selectBoard(boards.indexOf(keep.findLast(board => boards.indexOf(board) < boards.indexOf(selected)) || keep[0]));
    }
    rest.forEach(removeBoard);
    // 패널이 지운 경기를 계속 보여 주지 않게 한다. 남은 점수판의 경기면 그대로 둔다.
    if ((!_lastFixtureData || state.manualMode) && doomed.includes(panelOwner)) clearFixturePanels('경기 선택 대기');
    saveBoards();

    const item = { entries, selected, replacement };
    item.timer = setTimeout(() => forgetUndo(item), UNDO_MS);
    undoStack.push(item);
    showBoardToast(message, true);
  }

  /** 만료되거나 직접 복구한 동작과 해당 알림만 정리한다. */
  function forgetUndo(item) {
    if (toastUndo === item) hideToast();
    item.unsubscribe?.();
    clearTimeout(item.timer);
    undoStack.splice(undoStack.indexOf(item), 1);
    item.entries?.forEach(({ board }) => releaseBoardTheme(board));
  }

  /**
   * 점수판 삭제가 아닌 동작도 같은 알림과 Ctrl+Z로 되돌릴 수 있게 한다.
   * @param {string} message 알림 글 @param {() => void} run 되돌리는 동작 @param {() => boolean} isValid 아직 되돌릴 것이 있는지(그사이 직접 되돌렸으면 false)
   * @param {string} [settingCategory] 직접 복구했는지 확인할 설정 항목
   */
  function offerUndo(message, run, isValid, settingCategory) {
    const item = { run, isValid };
    // 설정을 직접 바꾸면 이전 OFF 기록이 이후의 변경까지 되돌리지 않도록 제거한다.
    if (settingCategory) {
      const changed = event => {
        if (event.detail.category === settingCategory && !isValid()) forgetUndo(item);
      };
      document.addEventListener('settings:change', changed);
      item.unsubscribe = () => document.removeEventListener('settings:change', changed);
    }
    item.timer = setTimeout(() => forgetUndo(item), UNDO_MS);
    undoStack.push(item);
    showBoardToast(message, true);
  }

  /** 다른 곳에서 직접 복구해 더 되돌릴 것이 없는 동작과 그 알림을 정리한다. */
  function forgetInvalidUndo() {
    undoStack.filter(item => item.isValid?.() === false).forEach(forgetUndo);
  }

  /** 마지막으로 지운 점수판을 원래 순서와 선택으로 되살린다. @returns {boolean} 되돌릴 것이 있었으면 true */
  function undo() {
    while (undoStack.at(-1)?.isValid?.() === false) forgetUndo(undoStack.at(-1));
    const item = undoStack.at(-1);
    if (!item) return false;
    if (item.run) {
      forgetUndo(item);
      item.run();
      hideToast();
      return true;
    }
    // 모두 지울 때 대신 만든 점수판은 아직 비어 있으면 없앤다.
    let spare = boards.includes(item.replacement) && isUnused(item.replacement) ? item.replacement : null;
    if (boards.length - (spare ? 1 : 0) + item.entries.length > MAX_BOARDS) {
      showBoardToast(`점수판은 최대 ${MAX_BOARDS}개입니다. 하나를 지운 뒤 다시 되돌려 주세요.`);
      return true;
    }
    undoStack.pop();
    clearTimeout(item.timer);
    clearMulti();
    const dropSpare = () => {
      if (!spare) return;
      removeBoard(spare);
      releaseBoardTheme(spare);
      spare = null;
    };
    item.entries.forEach(({ board, index }) => {
      if (boards.length >= MAX_BOARDS) dropSpare();
      insertBoard(board, index);
      withBoard(board, () => {
        render();
        if (state.manualMode || !board.poll.cacheId) return;
        if (board.poll.data) {
          saveFixtureCache(board.poll.cacheId, board.poll.data);
          // 다른 경기를 불러오던 중에 지웠으면 그 요청은 버리고, 되살린 경기를 계속 조회한다.
          if (_lastFetchId !== board.poll.cacheId) {
            _lastFetchId = board.poll.cacheId;
            _fetchSeq += 1;
          }
          schedulePoll(board.poll.data);
        } else refetchRestoredBoard(board, board.poll.cacheId);
      });
    });
    dropSpare();
    selectBoard(boards.indexOf(item.selected));
    saveBoards();
    hideToast();
    return true;
  }

  /** Backspace: 선택한 점수판을 지운다. 편집 표시가 없는 화면이나 전술판에서는 지우지 않는다. */
  function removeSelected() {
    if (boards.length < 2 || controlsHidden() || !wrap.offsetHeight) return;
    if (document.body.classList.contains('tactics-active')) return;
    if (document.getElementById('fixture-overlay')?.classList.contains('open')) return;
    removeBoards(multi.size ? [...multi] : [selectedBoard()]);
  }

  // ── 상태 변화 연결 ────────────────────────────────────────────────────

  document.addEventListener('board:selected', () => {
    if (multi.size && !multi.has(selectedBoard())) multi = new Set();
    syncMarks();
  });
  document.addEventListener('boards:change', event => {
    const { removed } = event.detail || {};
    if (removed) {
      dropMark(removed);
      multi.delete(removed);
      if (multi.size < 2) multi = new Set();
      if (hovered === removed) hovered = null;
    }
    syncSlots();
  });
  document.addEventListener('controls:visibility', event => {
    if (event.detail.hidden) { multi = new Set(); hideToast(); }
    const wasHidden = boards.filter(board => board.root.hidden);
    syncSlots();
    // 숨어 있던 동안에는 폭을 잴 수 없었으므로 다시 보일 때 한 번 그린다.
    wasHidden.filter(board => !board.root.hidden).forEach(board => withBoard(board, render));
    syncMarks();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') clearMulti(); });

  // render.js는 점수판 하나를 다시 맞출 때도 배치를 여러 번 한다. 그때마다 위치를 재면 배치 계산이 반복돼 느려지므로 화면에 그려지기 전에 한 번만 맞춘다.
  let marksQueued = false;
  window.syncBoardEditMarks = () => {
    if (marksQueued) return;
    marksQueued = true;
    queueMicrotask(() => { marksQueued = false; syncMarks(); });
  };
  window.syncBoardSlots = syncSlots;
  window.boardEditing = {
    add, undo, offerUndo, forgetInvalidUndo, removeSelected, targets, pick, toggleMulti, isSlot, isUnused, label: boardLabel, notify: showBoardToast, remove: removeBoards,
    swap, boardAt, inBoardMenu, markOf: board => marks.get(board),
    /** 점수판을 끄는 중인지 */
    isSwapping: () => document.body.classList.contains('is-swapping-board'),
    /** 여러 개를 함께 선택한 상태에서 이 점수판도 들어 있는지 */
    isMulti: board => multi.has(board),
    /** 단축키 Alt+1~4 */
    pickNumber,
  };
  syncSlots();
})();
