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

  /** @returns {object[]} 스테이지에 놓인 점수판. 순서는 boards와 같다. */
  function stagedBoards(){
    const wrap = document.getElementById('boardStageWrap');
    return boards.filter(board => board.root?.parentElement === wrap);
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

  /** 전역 state/el의 점수판 항목을 지금 다루는 점수판으로 맞춘다. */
  function bindBoardGlobals(board){
    state = board.state;
    Object.assign(el, board.el);
  }

  /**
   * 점수판을 선택한다. 전역 state와 el이 그 점수판을 가리키게 된다.
   * 패널 다시 그리기와 저장은 board:selected를 받는 fixture.js가 맡는다.
   * @param {number} index boards 배열 순서
   * @returns {boolean} 선택이 바뀌었으면 true
   */
  function selectBoard(index){
    if (activeBoardOverride) throw new Error('selectBoard cannot run inside withBoard');
    if (!Number.isInteger(index) || !boards[index] || index === selectedBoardIndex) return false;
    selectedBoardIndex = index;
    bindBoardGlobals(boards[index]);
    // 패널·전술판이 읽는 :root의 점수판별 변수(팀 컬러 등)를 새로 선택한 점수판 값으로 맞춘다.
    BOARD_CSS_VARS.forEach(name => {
      const value = boards[index].root?.style.getPropertyValue(name);
      if (value) document.documentElement.style.setProperty(name, value);
    });
    // 패널을 그 점수판의 마지막 경기 응답으로 다시 그리게 알린다(fixture.js, 네트워크 요청 없음).
    document.dispatchEvent(new CustomEvent('board:selected', { detail: { board: boards[index] } }));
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

  boards.push(createBoardInstance(1, document.getElementById('boardStageInner'), state));
