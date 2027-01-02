/**
 * [점수판 목록과 선택: Iter 12 점수판 여러 개]
 * 화면에 띄운 점수판들을 { id, root, el, state }로 관리하고 "선택된 점수판"을 정한다.
 *
 * 처리 흐름:
 *  1. 1번 점수판은 페이지에 이미 있는 #boardStageInner와 state.js의 state로 만든다.
 *  2. 점수판 DOM 참조(el)는 그 점수판 root 안에서 data-fsm-part로 찾는다. 1번 점수판은
 *     ID도 그대로 남아 있어 기존 코드와 테스트가 같은 요소를 본다.
 *  3. selectBoard가 전역 state와 전역 el의 점수판 항목을 선택된 점수판 것으로 바꾼다.
 *     라인업/스탯/전술판/테마 탭/단축키처럼 "선택된 점수판"을 보는 코드는 고치지 않는다.
 *  4. withBoard는 선택되지 않은 점수판을 잠시 현재 점수판으로 두고 동기 함수를 실행한다.
 *     렌더처럼 점수판 하나를 다루는 기존 함수를 서브 점수판에도 그대로 쓰기 위한 통로다.
 *  5. addBoard/removeBoard/insertBoard가 목록을 바꾸고 번호를 1부터 다시 매긴 뒤 boards:change로 알린다.
 *     저장, 알림, 되돌리기는 board-editing.js가 맡는다.
 *
 * withBoard 안에서는 await나 타이머로 나중에 실행되는 코드를 두지 않는다. 나중에 실행되는
 * 코드는 그 시점의 선택된 점수판을 보므로, 필요한 점수판을 미리 잡아 두고 다시 withBoard로 감싼다.
 */

  // 전역 el에서 점수판마다 다른 요소를 가리키는 항목. 테마 탭 입력 요소는 공용이라 여기에 없다.
  const BOARD_EL_PART_KEYS = Object.freeze([
    'homeCard', 'awayCard', 'homeName', 'awayName', 'homeScore', 'awayScore',
    'homeLogo', 'awayLogo', 'clock', 'extra', 'rcHome', 'rcAway',
    'homeNote', 'awayNote', 'homeNoteSide', 'awayNoteSide',
  ]);
  const MAX_BOARDS = 4;

  const boards = [];
  let selectedBoardIndex = 0;
  // withBoard로 잠시 바꾼 현재 점수판. 없으면 선택된 점수판이 현재 점수판이다.
  let activeBoardOverride = null;

  // 새 점수판을 만들 원본(D-5a). 렌더가 인라인 스타일, 로고 보정, 편집창을 붙이기 전의 마크업을 보관한다.
  // 이 파일은 점수판을 건드리는 스크립트보다 먼저 실행된다. template 안의 이미지는 받지 않는다.
  const boardRootTemplate = document.createElement('template');
  {
    const source = document.getElementById('boardStageInner');
    if (source) boardRootTemplate.innerHTML = source.outerHTML;
    // 문서에 같은 ID가 둘이 되지 않게 지운다. 요소는 data-fsm-part로 찾는다.
    boardRootTemplate.content.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  }

  /**
   * 점수판 화면 요소를 하나 더 만들어 스테이지에 붙인다(D-5a). 점수판으로 쓰려면 addBoard(root)로 등록한다.
   * @returns {HTMLElement} ID 없이 data-fsm-part만 있는 점수판 단위 컨테이너
   */
  function createBoardRoot(){
    const root = document.importNode(boardRootTemplate.content, true).firstElementChild;
    document.getElementById('boardStageWrap').append(root);
    return root;
  }

  /** @returns {object[]} 스테이지에 보이는 점수판(메뉴를 숨겼을 때의 빈 자리와 첫 테마를 기다리는 점수판은 뺌). 순서는 boards와 같다. */
  function stagedBoards(){
    const wrap = document.getElementById('boardStageWrap');
    return boards.filter(board => board.root?.parentElement === wrap && !board.root.hidden && !board.root.classList.contains('is-awaiting-theme'));
  }

  /**
   * 모든 점수판 화면 요소에 클릭 처리를 붙인다. 지금 있는 점수판과 나중에 추가되는 점수판에 root마다 한 번만
   * 실행하므로, 지웠다가 되돌린 점수판에 같은 처리가 두 번 붙지 않는다.
   * 선택되지 않은 점수판의 클릭은 보통 board-editing.js가 선택만 하고 끝낸다. 시계 버튼과 추가시간처럼
   * 선택을 바꾸지 않는 조작은 해당 점수판의 state/el을 쓰도록 withBoard로 처리한다.
   * @param {(root:HTMLElement) => void} fn
   */
  function onBoardRoot(fn){
    const wired = new WeakSet();
    const wire = board => {
      if (!board?.root || wired.has(board.root)) return;
      wired.add(board.root);
      withBoard(board, () => fn(board.root));
    };
    boards.forEach(wire);
    document.addEventListener('boards:change', event => wire(event.detail?.added));
  }

  /** 스테이지의 점수판마다 fn을 그 점수판을 현재 점수판으로 두고 실행한다. */
  function forEachStagedBoard(fn){
    stagedBoards().forEach(board => withBoard(board, () => fn(board)));
  }

  /** @returns {object|undefined} 그 노드를 담고 있는 점수판 */
  function boardOfNode(node){
    return boards.find(board => board.root?.contains(node));
  }

  /**
   * 점수판 root 안에서 data-fsm-part 요소를 찾는다.
   * @param {Element|null} root 점수판 단위 컨테이너(1번은 #boardStageInner)
   * @param {string} part data-fsm-part 값(1번 점수판에서는 요소 ID와 같음)
   * @returns {HTMLElement|null}
   */
  function boardPartIn(root, part){
    if (!root) return null;
    if (root.dataset?.fsmPart === part) return root;
    return root.querySelector(`[data-fsm-part="${part}"]`);
  }

  /**
   * 점수판 하나의 경기 조회 상태를 만든다(D-3). fixture.js가 예전 모듈 변수 이름으로 읽고 쓴다.
   * 경기마다 다음 조회 시각, 늦게 온 응답 비교, FT/INT/ABD 판단이 따로라서 점수판에 둔다.
   * @returns {object}
   */
  function createBoardPoll(){
    return {
      timer: null, wake: null, dueAt: 0, wakeToken: 0, // 다음 조회 예약
      fetchId: null, seq: 0,                           // 마지막 요청 경기 ID와 순번(늦게 온 응답 버리기)
      data: null, flash: null,                         // 마지막 응답, 점수/득점자 깜빡임 비교값
      ftFirstDetectedAt: null, intFirstDetectedAt: null, intAlertShown: false, abdAlertShown: false,
      activeId: null, last: null,                      // 실제 적용한 경기 ID, 사이드바 "마지막 조회" 기록
      cacheId: null,                                   // 새로고침용 응답 캐시와 점수판 목록에 적는 경기 ID
      failures: 0,                                     // 연달아 실패한 갱신 횟수(메뉴 버튼의 점)
      restoredId: '',                                  // 저장값에서 되살린 시계가 어느 경기 것인지
    };
  }

  /**
   * 점수판 객체를 만든다. el은 그 root 안의 점수판 요소만 담는다.
   * @param {number} id 점수판 번호(1부터)
   * @param {Element} root 점수판 단위 컨테이너
   * @param {object} boardState createBoardState()로 만든 state
   * theme은 fsm-board.js가 쓰는 점수판별 테마 상태다(지금 테마 키, 대기 중인 CSS link 등).
   * poll은 그 점수판 경기의 조회 상태다(createBoardPoll).
   * @returns {{id:number, root:Element, el:object, state:object, theme:object, poll:object}}
   */
  function createBoardInstance(id, root, boardState){
    const boardEl = {};
    BOARD_EL_PART_KEYS.forEach(key => { boardEl[key] = boardPartIn(root, key); });
    const theme = {
      current: 'default', type: 'club', timerMargin: 'none',
      link: null, chain: [], pendingLink: null, pendingChain: null, entranceEndListener: null,
    };
    return { id, root, el: boardEl, state: boardState, theme, poll: createBoardPoll() };
  }

  /** @returns {object} 선택된 점수판 */
  function selectedBoard(){ return boards[selectedBoardIndex]; }

  /** @returns {object} 지금 다루는 점수판(withBoard 안이면 그 점수판, 아니면 선택된 점수판) */
  function currentBoard(){ return activeBoardOverride || selectedBoard(); }

  // 라인업·스탯·전술판 패널이 마지막으로 채운 경기의 점수판. 패널을 비우면 null이다.
  let panelOwner = null;
  function setPanelBoard(board){ panelOwner = board; }
  /**
   * 패널이 색, 로고, 팀 이름을 읽을 점수판 state. 빈 점수판이나 수동 점수판을 골라도 패널은 직전 경기를 계속
   * 보여 주므로(A-13) 그 경기의 점수판 값을 쓴다. 그 밖에는 지금 다루는 점수판의 state와 같다.
   */
  function panelState(){
    const board = currentBoard();
    return board === selectedBoard() && boards.includes(panelOwner) ? panelOwner.state : board.state;
  }

  /**
   * 지금 다루는 점수판의 .fsm-board 요소. 문서 전체에서 첫 .fsm-board를 찾던 곳을 대신한다.
   * @returns {HTMLElement|null}
   */
  function currentFsmBoard(){
    const board = currentBoard();
    return board ? boardPartIn(board.root, 'board') : document.querySelector('.fsm-board');
  }

  /**
   * 지금 다루는 점수판에서 data-fsm-part 요소를 찾는다. document.getElementById(점수판 ID)를 대신한다.
   * @param {string} part 점수판 요소 이름(1번 점수판의 ID와 같음)
   * @returns {HTMLElement|null}
   */
  function currentBoardPart(part){
    const board = currentBoard();
    return board ? boardPartIn(board.root, part) : document.getElementById(part);
  }

  /**
   * 지금 다루는 점수판에 표시할 점수. 골 장면이 새 점수를 드러내기 전에는 이전 점수(goalHold)를 계속 보여 준다.
   * state 점수는 즉시 바뀌므로 득점 취소로 더 낮아졌으면 그 값을 쓴다.
   */
  function shownScore(side){
    const actual = state[`${side}Score`], held = currentBoard().goalHold?.[side];
    return held === undefined ? actual : Math.min(held, actual);
  }

  /** 전역 state/el의 점수판 항목을 지금 다루는 점수판으로 맞춘다. */
  function bindBoardGlobals(board){
    state = board.state;
    Object.assign(el, board.el);
  }

  /**
   * 점수판을 선택한다. 전역 state와 el이 그 점수판을 가리키게 된다.
   * 바꾸기 전에 board:will-select를 보내 이전 점수판에 열린 편집창과 메뉴를 닫게 한다.
   * 패널 다시 그리기와 저장은 board:selected를 받는 fixture.js가 맡는다.
   * @param {number} index boards 배열 순서
   * @returns {boolean} 선택이 바뀌었으면 true
   */
  function selectBoard(index){
    if (activeBoardOverride) throw new Error('selectBoard cannot run inside withBoard');
    if (!Number.isInteger(index) || !boards[index] || index === selectedBoardIndex) return false;
    const previous = selectedBoard();
    document.dispatchEvent(new CustomEvent('board:will-select', { detail: { board: boards[index], previous } }));
    selectedBoardIndex = index;
    bindBoardGlobals(boards[index]);
    // 패널·전술판이 읽는 :root의 점수판별 변수(팀 컬러 등)를 새로 선택한 점수판 값으로 맞춘다.
    BOARD_CSS_VARS.forEach(name => {
      const value = boards[index].root?.style.getPropertyValue(name);
      if (value) document.documentElement.style.setProperty(name, value);
    });
    // 패널을 그 점수판의 마지막 경기 응답으로 다시 그리게 알린다(fixture.js, 네트워크 요청 없음).
    document.dispatchEvent(new CustomEvent('board:selected', { detail: { board: boards[index], previous } }));
    return true;
  }

  /**
   * 점수판 하나를 잠시 현재 점수판으로 두고 fn을 동기 실행한다. 끝나면 선택된 점수판으로 되돌린다.
   * fn이 Promise를 돌려주면 개발 중 실수이므로 경고한다(그 뒤 코드는 선택된 점수판을 봄).
   * @template T
   * @param {object} board boards 항목
   * @param {() => T} fn 실행할 함수
   * @returns {T}
   */
  function withBoard(board, fn){
    if (!board || board === currentBoard()) return fn();
    const previous = activeBoardOverride;
    activeBoardOverride = board;
    bindBoardGlobals(board);
    try {
      const result = fn();
      if (result && typeof result.then === 'function') console.warn('withBoard: async callback runs later on the selected board');
      return result;
    } finally {
      activeBoardOverride = previous;
      bindBoardGlobals(previous || selectedBoard());
    }
  }

  /**
   * 나중에 실행되는 콜백(rAF, Promise, 타이머)에서 요청한 점수판을 다시 현재 점수판으로 두고 실행한다.
   * 그 사이 점수판이 지워졌으면 실행하지 않는다.
   * @param {object} board 콜백을 예약할 때의 currentBoard()
   * @param {Function} fn 실행할 함수
   */
  function runForBoard(board, fn){
    if (boards.includes(board)) return withBoard(board, fn);
    return undefined;
  }

  // 스위치의 change 이벤트에는 Shift 정보가 없어 바로 앞의 클릭에서 읽어 둔다.
  let shiftClicked = false;
  document.addEventListener('click', event => { shiftClicked = event.shiftKey; }, true);
  // Shift+클릭으로 글자가 선택되면 브라우저가 스위치를 누르지 않은 것으로 처리하므로 선택을 막는다.
  document.addEventListener('mousedown', event => {
    if (event.shiftKey && event.target.closest?.('.sp-switch, .agg-quick-toggle')) event.preventDefault();
  }, true);
  const SHIFT_ALL_BOARDS_HINT = 'Shift를 누른 채 클릭하면 모든 점수판에 적용됩니다.';
  /** 점수판별 ON/OFF를 클릭했을 때 바꿀 점수판. Shift를 누르고 클릭했으면 모든 점수판이다. */
  function toggleTargets(board = currentBoard()){
    return shiftClicked ? [...boards] : [board];
  }

  /**
   * 점수판을 하나 더 등록하고 boards:change로 알린다. 화면 요소(root)는 createBoardRoot로 만든다.
   * state는 새로 만들고 공통 설정은 boardSettings를 같이 쓴다. 번호는 비어 있는 가장 작은 수다.
   * @param {Element} root data-fsm-part 요소를 담은 점수판 단위 컨테이너
   * @returns {object|null} 등록한 점수판. 이미 최대 개수면 null
   */
  function addBoard(root){
    if (!root || boards.length >= MAX_BOARDS) return null;
    const id = [1, 2, 3, 4].find(n => !boards.some(board => board.id === n));
    const board = createBoardInstance(id, root, createBoardState());
    boards.push(board);
    // render.js가 스테이지 배치와 크기 감지에 새 점수판을 넣는다.
    document.dispatchEvent(new CustomEvent('boards:change', { detail: { added: board } }));
    return board;
  }

  /**
   * 점수판 요소의 ID를 다른 점수판 root로 옮긴다. ID는 한 점수판에만 있고 그 점수판을 지울 때 쓴다.
   * 점수판 안의 ID는 모두 data-fsm-part와 같은 이름이라 이름만으로 짝을 찾을 수 있다.
   */
  function moveBoardIds(from, to){
    if (!from.id || from === to) return;
    to.id = from.id;
    from.removeAttribute('id');
    from.querySelectorAll('[id]').forEach(node => {
      const target = boardPartIn(to, node.id);
      if (!target) return;
      target.id = node.id;
      node.removeAttribute('id');
    });
  }

  /** 번호를 순서대로 1부터 다시 매긴다. @returns {Object<number, number>} 바뀐 번호 { 이전: 새 번호 } */
  function renumberBoards(){
    const changed = {};
    boards.forEach((board, index) => {
      if (board.id === index + 1) return;
      changed[board.id] = index + 1;
      board.id = index + 1;
    });
    return changed;
  }

  /**
   * 점수판을 목록과 화면에서 뺀다. 선택된 점수판이면 바로 앞 번호(1번이면 다음 점수판)를 먼저 선택한다.
   * 점수판 객체와 화면 요소는 그대로라 insertBoard로 되돌릴 수 있다. 마지막 하나는 뺄 수 없다.
   * @returns {boolean}
   */
  function removeBoard(board){
    const index = boards.indexOf(board);
    if (index < 0 || boards.length < 2) return false;
    if (board === selectedBoard()) selectBoard(index ? index - 1 : 1);
    const selected = selectedBoard();
    const removedId = board.id;
    boards.splice(index, 1);
    selectedBoardIndex = boards.indexOf(selected);
    moveBoardIds(board.root, boards[0].root);
    board.root.remove();
    const renumbered = { ...renumberBoards(), [removedId]: null };
    // 뒤 점수판이 지운 번호를 이어받아도 지운 번호 자체는 없어진 것으로 알린다.
    document.dispatchEvent(new CustomEvent('boards:change', { detail: { removed: board, renumbered } }));
    return true;
  }

  /**
   * removeBoard로 뺀 점수판을 원래 순서에 다시 넣는다.
   * @param {object} board 뺐던 점수판
   * @param {number} index boards 배열 순서
   * @returns {boolean} 이미 있거나 최대 개수면 false
   */
  function insertBoard(board, index){
    if (boards.includes(board) || boards.length >= MAX_BOARDS) return false;
    const selected = selectedBoard();
    const next = boards[index];
    if (next) next.root.before(board.root);
    else boards.at(-1).root.after(board.root);
    boards.splice(index, 0, board);
    selectedBoardIndex = boards.indexOf(selected);
    moveBoardIds(boards.find(item => item.root.id).root, boards[0].root); // ID는 언제나 첫 점수판에 둔다
    board.id = 0; // 번호를 다시 매기는 동안 다른 점수판 번호와 겹치지 않게 한다
    const renumbered = renumberBoards();
    delete renumbered[0];
    document.dispatchEvent(new CustomEvent('boards:change', { detail: { added: board, renumbered } }));
    return true;
  }

  /**
   * 두 점수판의 순서와 번호를 맞바꾼다. 선택, 시계, 경기 데이터는 점수판을 따라가므로 다시 조회하지 않는다.
   * @returns {boolean} 바꿨으면 true
   */
  function swapBoards(a, b){
    const from = boards.indexOf(a), to = boards.indexOf(b);
    if (from < 0 || to < 0 || from === to) return false;
    const selected = selectedBoard();
    // 화면 요소 순서도 목록과 같게 둔다. 자리 표시를 두고 하나씩 옮긴다.
    const place = document.createComment('');
    a.root.replaceWith(place);
    b.root.replaceWith(a.root);
    place.replaceWith(b.root);
    boards[from] = b;
    boards[to] = a;
    selectedBoardIndex = boards.indexOf(selected);
    moveBoardIds(boards.find(item => item.root.id).root, boards[0].root); // ID는 언제나 첫 점수판에 둔다
    document.dispatchEvent(new CustomEvent('boards:change', { detail: { renumbered: renumberBoards() } }));
    return true;
  }

  boards.push(createBoardInstance(1, document.getElementById('boardStageInner'), state));
