/**
 * [신규 이벤트 표시: 렌더 결과 비교와 순차 알림]
 * 설정 eventSpotlight(off/board/bottom)와 eventSpotlightScale에 따라 신규 이벤트를 잠깐 표시한다.
 * 이벤트 원본을 별도 형식으로 다시 그리지 않고 events-panel.js가 만든 행을 복제해 사용한다.
 *
 * 처리 순서:
 *  1. fixture.js가 신규 이벤트를 받은 응답에서 evSpotlightMarkNewEvents로 다음 렌더를 표시한다.
 *  2. 패널 렌더 후 evSpotlightAfterRender가 이전 이벤트 키/구간 키와 비교해 새 행을 추린다.
 *  3. 새 행을 발생 순서대로 보관하고, 이후 렌더에서 대기 중인 행을 최신 행으로 교체한다.
 *  4. showNext가 하나씩 글자 맞춤과 위치 계산을 마친 후 표시·퇴장 타이머를 진행한다.
 *  5. 경기 변경/설정 끄기 때 표시와 대기열을 정리한다. 크기 견본은 별도 레이어로 관리한다.
 *  6. 테마 탭의 표시 테스트(board-test.js)는 evSpotlightTest로 같은 대기열에 행을 넣는다. 테스트 행은 알림이
 *     꺼져 있거나 카메라/대시보드 뷰가 아니어도 표시한다.
 *
 * 폴링으로 같은 경기에 새 이벤트가 들어오거나 실제 경기 구간이 끝나면,
 * 이벤트 패널에 새로 생긴 행(.ev-row)을 복제해 점수판 아래 또는 화면 가운데 하단에 잠깐 띄운다.
 * 캠 큰 메뉴 패널 자동 전환을 꺼 둬도 새 이벤트를 화면에서 알 수 있게 하기 위한 기능.
 *
 * - 기본 너비는 그 페이지의 이벤트 패널 칼럼 너비(캠 큼: .lp-stat, 캠 작음: .lp-events-s)이고,
 *   배율(100~250%)만큼 키운다. 점수판 아래는 윗변 고정·아래로, 하단은 패널 하단선에 아랫변 고정·위로 커진다.
 * - 여러 이벤트가 한 번에 들어오면 오래된 것부터 하나씩 보여 준다.
 * - 메인 화면(캠 큼/캠 작음)이 아닐 때는 표시하지 않는다.
 * - 점수판이 여러 개면(Iter 12) 점수판마다 확인 상태를 따로 둔다. 서브 점수판 경기는 이벤트 패널이 없으므로
 *   events-panel.js가 화면 밖에서 만든 목록으로 비교하고, 알림 위에 "홈 vs 원정" 줄을 붙인다.
 */
(() => {
  const SHOW_MS = 5000;   // 한 이벤트를 보여 주는 시간 (캠 큰 패널 새 이벤트 유지 시간과 같음)
  const FADE_MS = 320;
  const MISSED_FILL_COUNT = 5;
  const MISSED_ORDINARY_COUNT = 3;
  const SPOTLIGHT_FONT_SIZE = 15; // 패널 글씨 크기와 분리한 알림 전용 기준 크기
  const SPOTLIGHT_BASE_SCALE = 1.25; // 설정 100%일 때의 실제 배율(이벤트 패널 칼럼 너비 기준)
  const SPOTLIGHT_BOARD_GAP = 6; // 점수판 아래 위치에서 점수판과의 간격(px)
  // 중복 판정 상태와 표시 대기열은 역할이 다르다. 알림이 꺼져 있어도 렌더 후 확인 키는
  // 갱신해 두며, 다시 켰을 때 이미 지나간 이벤트를 새로운 이벤트로 취급하지 않는다.
  // 확인 상태는 점수판마다 따로 둔다(점수판 id -> 아래 묶음). 점수판이 다른 경기로 바뀌면 그 점수판 것만 초기화한다.
  //   fixtureId      마지막으로 비교한 경기 ID
  //   seenKeys       마지막 렌더에서 본 이벤트 키(data-ev-key)
  //   previousGoals  팀·시간 -> 골 이벤트 키
  //   seenIdentities 마지막 렌더의 이벤트 키 -> [팀/종류/분, 팀/종류/선수 ID]
  //   seenMarkerKeys 같은 경기에서 이미 확인한 구간은 재조회로 다시 알리지 않는다.
  //   pendingNew     fixture.js가 "새 이벤트 수신"을 알린 뒤 다음 렌더에서만 표시
  // 점수판을 지우면 번호가 바뀌므로 번호가 아니라 점수판 객체로 기억한다.
  const memories = new WeakMap();
  const memoryFor = board => {
    if (!memories.has(board)) {
      memories.set(board, { fixtureId: '', seenKeys: null, previousGoals: new Map(), seenIdentities: new Map(), seenMarkerKeys: new Set(), pendingNew: false });
    }
    return memories.get(board);
  };
  const boardOf = board => board || currentBoard();
  // 대기열 항목: { row, board, label, test, position }. 점수판 하나가 다른 경기로 바뀌면 그 점수판 항목만 지운다.
  let queue = [];
  let showing = false;
  let showingItem = null;  // 보이는 중인 알림의 대기열 항목
  let showFrame = null;
  let host = null;
  let hideTimer = null;    // 표시 시간(SHOW_MS)이 끝나면 사라지기 시작
  let fadeTimer = null;    // 사라지는 효과(FADE_MS)가 끝나면 다음 이벤트로
  let previewHost = null;
  let previewTimer = null;
  let previewHideTimer = null;

  /**
   * 대기열·보이는 표시·진행 중인 타이머를 모두 치운다. 설정을 끄거나 다른 경기로 바뀔 때 쓴다.
   * 타이머를 취소하지 않으면 다시 켠 뒤 새 표시가 예전 타이머 때문에 일찍 사라지거나 순서가 꼬인다.
   */
  function clearDisplay() {
    // 현재 표시 수명만 정리한다. 확인 키의 갱신/경기별 구간 키 초기화는 AfterRender가 맡으므로,
    // 설정을 껐다 켜는 동작 자체가 과거 이벤트를 다시 알리는 기준 초기화가 되지 않는다.
    window.notificationSounds?.stop('event');
    if (showFrame !== null) cancelAnimationFrame(showFrame);
    showFrame = null;
    clearTimeout(hideTimer);
    clearTimeout(fadeTimer);
    hideTimer = fadeTimer = null;
    if (host) { host.classList.remove('is-visible'); host.hidden = true; host.replaceChildren(); }
    showing = false;
    showingItem = null;
  }

  function reset() {
    clearDisplay();
    queue.length = 0;
  }

  /** 한 점수판의 대기 중인 알림만 치운다. 그 점수판 알림이 보이는 중이면 같이 치운다. */
  function resetBoard(board) {
    queue = queue.filter(item => item.board !== board);
    if (showingItem?.board === board) clearDisplay();
  }

  const watching = () => document.body.classList.contains('watch-active');
  const mode = () => watching()
    ? (document.body.classList.contains('watch-board') ? getSetting('watchAlert') : 'off')
    : (typeof getSetting === 'function' ? getSetting('eventSpotlight') : 'off');
  const enabled = () => ['board', 'bottom'].includes(mode());

  /** 알림 한 건을 띄울 위치. 테스트는 고른 위치를 쓰고, 고르지 않았는데 알림이 꺼져 있으면 점수판 아래에 띄운다. */
  const positionOf = item => item?.position || (enabled() ? mode() : item?.test ? 'board' : 'off');
  /** 알림 한 건을 배치할 기준 화면. 표시할 수 없으면 null이다. */
  const layoutFor = item => item?.test ? activeLayout() || { layout: null, column: null, width: cameraColumnWidth() }
    : enabled() ? activeLayout() : null;

  /** 지금 보이는 메인 페이지와 그 페이지의 이벤트 패널 칼럼(기본 너비 기준)을 찾는다. */
  function activeLayout() {
    if (watching()) return { layout:document.getElementById('page-watch'), column:document.getElementById('wt-video') };
    const page = document.querySelector('#page-main-big.active, #page-main-small.active');
    if (!page) return null;
    const layout = page.querySelector('.layout-wrap');
    const column = page.id === 'page-main-big' ? page.querySelector('.lp-stat') : page.querySelector('.lp-events-s');
    if (!layout || !column || !column.offsetWidth) return null;
    return { layout, column };
  }

  /**
   * 실제 신규 이벤트를 표시할 고정 레이어를 한 번 생성하고 이후 표시마다 재사용한다.
   * 원본 이벤트 패널 바깥에 두어 알림 크기가 카메라 레이아웃의 높이 계산에 들어가지 않게 한다.
   * 레이어의 클릭은 크기 설정을 열지만 복제된 행의 원본 편집 동작은 실행하지 않는다.
   */
  function ensureHost() {
    if (host) return host;
    host = document.createElement('div');
    host.className = 'ev-spotlight';
    host.dataset.panelFont = 'eventSpotlightScale';
    host.tabIndex = 0;
    host.setAttribute('role', 'button');
    host.setAttribute('aria-label', '신규 이벤트 표시 크기 조절');
    host.title = '클릭하여 신규 이벤트 표시 크기 조절';
    host.addEventListener('click', event => {
      event.stopPropagation();
      if (watching()) WatchView.settings(4);
      else openPanelFontPopup(host, { x: event.clientX, y: event.clientY });
    }, true);
    host.style.setProperty('--ev-name-base-size', `${SPOTLIGHT_FONT_SIZE}px`);
    host.style.setProperty('--ev-ui-scale', '1');
    host.setAttribute('aria-live', 'polite');
    host.hidden = true;
    document.body.append(host);
    return host;
  }

  // body의 화면 배율이 다시 적용되므로 DOMRect를 먼저 레이아웃 좌표로 되돌린다.
  const layoutRect = element => typeof getDisplayLayoutRect === 'function'
    ? getDisplayLayoutRect(element) : element.getBoundingClientRect();

  /** 점수판이 두 줄이면 첫 줄 띠 아랫변과 둘째 줄 띠 윗변 사이(시계 줄 높이)를, 한 줄이면 null을 돌려준다. */
  function boardRowGap() {
    const bands = stagedBoards().map(({ root }) => ({ row: Number(root.dataset.boardRow) || 0, main: root.querySelector('.scoreboard-main') }))
      .filter(({ main }) => main?.offsetWidth).map(({ row, main }) => ({ row, rect: layoutRect(main) }));
    const upper = bands.filter(band => band.row === 0), lower = bands.filter(band => band.row > 0);
    if (!upper.length || !lower.length) return null;
    return { top: Math.max(...upper.map(({ rect }) => rect.bottom)), bottom: Math.min(...lower.map(({ rect }) => rect.top)) };
  }

  /** 기본 너비·배율·아랫변 위치를 현재 레이아웃에 맞춘다. */
  function place(target, element = host, position = element === previewHost ? mode() : positionOf(showingItem)) {
    // 실제 알림과 크기 견본이 공유하는 배치 계산이다. body 화면 배율과 알림 배율을
    // 분리해 처리하며, 모드마다 기준 변을 정해 확대해도 점수판/패널의 기준선에서 멀어지지 않게 한다.
    const host = element;
    const { layout, column } = target;
    // 패널 영역: 그 페이지의 패널(.lp)들이 차지하는 세로 범위(캠 작음은 이벤트 칼럼이 위쪽 절반뿐이라 전체 패널 기준으로 잰다).
    // 테마 탭처럼 패널이 없는 화면의 테스트는 화면 아래 끝을 패널 하단선으로 본다.
    const viewport = typeof toDisplayLayoutPoint === 'function'
      ? toDisplayLayoutPoint(window.innerWidth, window.innerHeight)
      : { x: window.innerWidth, y: window.innerHeight };
    const panels = layout ? [...layout.querySelectorAll('.lp')].filter(node => node.offsetHeight).map(layoutRect) : [];
    const columnRect = column ? layoutRect(column) : { width: target.width, top: 0, bottom: viewport.y - 24 };
    if (watching()) {
      const upper = position === 'board';
      const scale = SPOTLIGHT_BASE_SCALE * getSetting('watchAlertScale')/100;
      host.classList.toggle('is-board', upper);
      host.style.width = Math.min(columnRect.width*.32,columnRect.width*.94/scale)+'px';
      host.style.left = columnRect.width/2+'px';
      host.style.top = upper ? layoutRect(document.getElementById('boardStageWrap')).bottom+SPOTLIGHT_BOARD_GAP+'px' : '';
      host.style.bottom = upper ? '' : document.body.clientHeight-columnRect.bottom+'px';
      host.style.setProperty('--ev-spotlight-scale',String(scale));
      return;
    }
    const panelBottom = Math.max(...panels.map(rect => rect.bottom), columnRect.bottom);
    // 설정 100%는 이벤트 패널 칼럼 너비의 1.25배(SPOTLIGHT_BASE_SCALE). 칼럼 너비 그대로는 화면에서 너무 작았다.
    const scale = SPOTLIGHT_BASE_SCALE * Math.max(100, Math.min(250, Number(getSetting('eventSpotlightScale')) || SETTINGS_DEFAULTS.eventSpotlightScale)) / 100;
    host.style.width = `${columnRect.width}px`;
    host.classList.toggle('is-board', position === 'board');
    if (position === 'board') {
      // 위: 윗변을 패널 윗선(그 페이지 .lp들의 맨 위)에 맞춰 양옆 패널과 한 줄로 잇고 아래로 커진다.
      // 점수판 배율을 키워 점수판이 패널 윗선보다 내려오면 점수판(시계 포함) 밑으로 물러나 점수판을 가리지 않는다.
      // body에 붙은 고정 레이어라 점수판 영역 높이 계산(캠 작음 패널 배치)에는 들어가지 않는다.
      // 점수판이 여러 개면 어느 경기의 알림이든 화면 가운데, 같은 자리에 띄운다. 경기는 위의 "홈 vs 원정" 줄로 구분한다.
      // 한 줄이면 점수판 아래, 두 줄이면 첫 줄 띠와 둘째 줄 띠 사이 가운데 높이다.
      const rects = stagedBoards().map(({ root }) => boardPartIn(root, 'board')).filter(node => node?.offsetWidth).map(layoutRect);
      const boardBottom = Math.max(0, ...rects.map(rect => rect.bottom + SPOTLIGHT_BOARD_GAP));
      const panelTop = Math.min(...panels.map(rect => rect.top), columnRect.top);
      host.style.bottom = '';
      const gap = boardRowGap();
      if (gap) {
        // 높이 중심만 두 줄 사이에 맞추고 크기는 설정값 그대로 둔다. 크게 키우면 점수판을 일부 덮을 수 있다.
        host.style.top = `${Math.max(0, (gap.top + gap.bottom - host.offsetHeight * scale) / 2)}px`;
      } else host.style.top = `${Math.max(panelTop, boardBottom)}px`;
      host.style.left = `${rects.length === 1 ? (rects[0].left + rects[0].right) / 2 : viewport.x / 2}px`;
    } else {
      // 하단: 화면 가운데에서 아랫변을 패널 하단선(그 페이지에서 가장 아래 있는 패널)에 고정하고 위로 커진다.
      host.style.top = '';
      host.style.left = '';
      host.style.bottom = `${Math.max(0, viewport.y - panelBottom)}px`;
    }
    host.style.setProperty('--ev-spotlight-scale', String(scale));
  }

  /**
   * 표시 중인 이벤트가 없을 때 대기열에서 한 행을 꺼내 표시하고 다음 행까지 이어간다.
   * 행의 글씨 맞춤과 위치 계산을 투명 상태에서 끝낸 뒤 나타나게 해 높이 변화가 보이지 않게 한다.
   * 표시 시간과 사라지는 시간을 별도 타이머로 두어 이전 행이 사라진 뒤에만 다음 행을 시작한다.
   * 알림이 꺼졌거나 카메라 레이아웃이 아니면 대기열을 비워 나중에 과거 이벤트를 몰아 띄우지 않는다.
   */
  function showNext() {
    if (!queue.length) return;
    if (!enabled() || !activeLayout()) {
      queue = queue.filter(item => item.test);
      if (!queue.length) return;
    }
    if (document.hidden) {
      if (queue.length > MISSED_FILL_COUNT) {
        // 주요 이벤트는 모두 남기고, 일반 이벤트는 최근 3건 또는 총 5건을 채우는 데 필요한 만큼 남긴다.
        const ordinary = queue.filter(item => !item.row.dataset.majorEvent);
        const majorCount = queue.length - ordinary.length;
        const keep = Math.max(MISSED_ORDINARY_COUNT, MISSED_FILL_COUNT - majorCount);
        const discard = new Set(ordinary.slice(0, Math.max(0, ordinary.length - keep)));
        if (discard.size) queue = queue.filter(row => !discard.has(row));
      }
      return;
    }
    if (showing || showFrame !== null) return;
    // 골 애니메이션이 나오는 점수판의 알림은 장면이 끝난 직후에 보여 준다.
    if (window.goalPlayer?.busy(queue[0].board)) return;
    // 표시할 프레임까지 행을 큐에 남겨 탭 전환 직전에 받은 이벤트도 복귀 후 표시한다.
    showFrame = requestAnimationFrame(() => {
      showFrame = null;
      if (document.hidden) { showNext(); return; }
      displayNext();
    });
  }

  function displayNext() {
    if (!queue.length) return;
    // 표시를 예약한 뒤 골 애니메이션이 시작됐으면 대기열에 둔 채 goal:end를 기다린다.
    if (window.goalPlayer?.busy(queue[0].board)) return;
    const item = queue.shift();
    const target = layoutFor(item);
    if (!target) { showNext(); return; }
    showing = true;
    const { row: source, board, label } = item;
    showingItem = item;
    const row = source.cloneNode(true);
    row.classList.remove('ev-row-new', 'ev-row-glow-held', 'is-editable', 'has-hide-btn');
    row.removeAttribute('style');
    row.querySelectorAll('.ev-marker-label').forEach(label => { label.style.fontSize = `${SPOTLIGHT_FONT_SIZE}px`; });
    // 구간 종료 알림은 "하프타임", "풀타임"처럼 이름만 보여준다. 그 시점 점수는 이벤트 패널 목록에만 둔다.
    row.querySelectorAll('.ev-marker-score').forEach(node => node.remove());
    row.querySelectorAll('.ev-hide-btn, .ev-row-menu, button').forEach(node => {
      if (node.matches('.ev-hide-btn, .ev-row-menu')) node.remove();
      else node.setAttribute('tabindex', '-1');
    });
    ensureHost();
    const list = document.createElement('div');
    list.className = 'ev-list';
    list.append(row);
    // 점수판이 둘 이상이면 어느 점수판 경기인지 한 줄 붙인다(B-4). 팀 이름은 textContent로만 넣는다.
    if (boards.length > 1) {
      const heading = document.createElement('div');
      heading.className = 'ev-spotlight-board';
      fillBoardHeading(heading, label ?? spotlightBoardLabel(board), board);
      host.replaceChildren(heading, list);
    } else {
      host.replaceChildren(list);
    }
    host.hidden = false;
    host.style.width = `${target.column ? layoutRect(target.column).width : target.width}px`;
    // 패널과 같은 글자 맞춤을 복제 행에도 적용한 뒤(행 높이 확정) 위치를 잡는다. 아직 투명 상태라 보이지 않는다.
    window.evRefitPanelRows?.(host, SPOTLIGHT_FONT_SIZE);
    place(target);
    // 투명 상태의 배치를 먼저 확정하고, 이 프레임에서 표시를 시작한 뒤 5초를 센다.
    void host.offsetWidth;
    host.classList.add('is-visible');
    row.classList.add('ev-row-new');
    hideTimer = setTimeout(() => {
      hideTimer = null;
      window.notificationSounds?.stop('event');
      host.classList.remove('is-visible');
      fadeTimer = setTimeout(() => {
        fadeTimer = null;
        host.hidden = true;
        host.replaceChildren();
        showing = false;
        showingItem = null;
        showNext();
      }, FADE_MS);
    }, SHOW_MS);
  }

  /**
   * 새 이벤트 행을 오래된 것부터 대기열에 넣고, 실제 표시 시점에 최신 행을 복제한다.
   * 실제 이벤트가 오면 크기 견본을 먼저 치워 겹치지 않게 한다.
   * @param {HTMLElement[]} rows 원본 이벤트 패널에서 새로 추가된 행.
   * @param {object} board 이벤트가 난 경기의 점수판
   * @param {string} [label] 점수판이 여럿일 때 알림 위에 붙일 줄. 없으면 표시할 때의 팀 이름으로 만든다
   */
  function enqueue(rows, board, label) {
    window.evSpotlightStopPreview();
    // 패널은 최신순이지만 알림은 발생 순서대로 보여야 하므로 순서를 뒤집는다.
    rows.reverse().forEach(row => queue.push({ row, board, label }));
    showNext();
  }

  /**
   * 표시 테스트용 행을 실제 알림과 같은 대기열에 넣는다. 이미 본 이벤트 기록은 바꾸지 않는다.
   * @param {HTMLElement[]} rows 발생 순서대로 놓은 이벤트 행
   * @param {object} board 테스트하는 점수판
   * @param {'board'|'bottom'} [position] 띄울 위치. 없으면 지금 설정을 따른다
   */
  window.evSpotlightTest = (rows, board, position) => {
    window.evSpotlightStopPreview();
    rows.forEach(row => queue.push({ row, board, position, test: true }));
    showNext();
  };

  /** 대기 중이거나 보이는 테스트 알림만 치운다. 기다리던 실제 알림은 이어서 보여 준다. */
  window.evSpotlightStopTest = () => {
    queue = queue.filter(item => !item.test);
    if (!showingItem?.test) return;
    clearDisplay();
    showNext();
  };

  /** 크기 견본은 실제 이벤트 대기열·중복 감지와 분리해 표시한다. */
  window.evSpotlightStopPreview = () => {
    clearTimeout(previewTimer);
    clearTimeout(previewHideTimer);
    previewHost?.remove();
    previewHost = null;
  };

  /** 카메라 화면이 보이지 않을 때 설정에서 고른 카메라 뷰의 이벤트 칼럼 너비를 잰다. 잴 수 없으면 0이다. */
  function cameraColumnWidth() {
    const page = document.getElementById(getSetting('mainPage') === 'small' ? 'page-main-small' : 'page-main-big');
    const column = page?.querySelector(page.id === 'page-main-big' ? '.lp-stat' : '.lp-events-s');
    if (!page || !column) return 0;
    const style = page.style.cssText;
    try {
      Object.assign(page.style, { display: 'block', visibility: 'hidden', position: 'fixed', inset: '0', pointerEvents: 'none' });
      return layoutRect(column).width;
    } finally { page.style.cssText = style; }
  }

  /**
   * 크기 견본을 현재 카메라 칼럼의 폭으로 배치한다. 일정이나 설정 페이지에서는 선택한
   * 카메라 레이아웃을 보이지 않게 잠시 측정하고 원래 인라인 스타일을 finally에서 복원한다.
   * 실제 이벤트 표시 위치와 견본 위치를 분리해 설정 중에 화면 이동이나 실제 이벤트 재생을 만들지 않는다.
   */
  function placePreview() {
    if (!previewHost) return;
    const target = activeLayout();
    if (target) { place(target, previewHost); return; }
    // 일정/설정 전용 창에서도 선택한 카메라 뷰의 실제 칼럼 너비를 측정한다.
    const width = cameraColumnWidth();
    if (!width) return;
    previewHost.classList.remove('is-board');
    previewHost.style.width = `${width}px`;
    previewHost.style.top = '';
    previewHost.style.left = '50%';
    previewHost.style.bottom = '24px';
    previewHost.style.setProperty('--ev-spotlight-scale', String(SPOTLIGHT_BASE_SCALE * Number(getSetting('eventSpotlightScale')) / 100));
  }

  window.evSpotlightPreview = () => {
    clearTimeout(previewTimer);
    // 슬라이더를 움직이는 동안 여러 견본을 쌓지 않고 마지막 값만 보여 준다.
    previewTimer = setTimeout(() => {
      window.evSpotlightStopPreview();
      if (showing) return; // 실제 이벤트가 보이면 그 이벤트에 새 크기가 바로 적용된다.
      previewHost = document.createElement('div');
      previewHost.className = 'ev-spotlight ev-spotlight-preview';
      previewHost.style.transition = 'none';
      previewHost.setAttribute('role', 'status');
      previewHost.setAttribute('aria-label', '신규 이벤트 크기 미리보기');
      previewHost.style.setProperty('--ev-name-base-size', `${SPOTLIGHT_FONT_SIZE}px`);
      previewHost.style.setProperty('--ev-ui-scale', '1');
      const list = document.createElement('div');
      list.className = 'ev-list';
      const row = evCreateRow({ type: 'Goal', detail: 'Normal Goal', side: 'home',
        playerName: '미리보기 득점자', assistName: '미리보기 도움 선수', elapsed: 88 },
        { matchInfo: { status: '2H', elapsed: 88 } });
      row.classList.add('ev-row-new');
      list.append(row);
      previewHost.append(list);
      (document.fullscreenElement || document.body).append(previewHost);
      placePreview();
      window.evRefitPanelRows?.(previewHost, SPOTLIGHT_FONT_SIZE);
      // 줄 높이가 확정된 다음 실제 팝업과 같은 기준으로 배치한다.
      placePreview();
      void previewHost.offsetWidth;
      previewHost.style.transition = '';
      requestAnimationFrame(() => previewHost?.classList.add('is-visible'));
      previewHideTimer = setTimeout(window.evSpotlightStopPreview, SHOW_MS);
    }, 250);
  };

  /**
   * fixture.js가 같은 경기에서 이벤트 개수가 늘어난 응답을 렌더하기 직전에 호출한다.
   * 즉시 행을 표시하지 않고 다음 AfterRender 한 번에만 쓸 표식을 남긴다. 실제 DOM 행과
   * 중복 키 비교는 렌더 완료 후에 가능하므로, 수신 시점과 표시 판정 시점을 분리한다.
   */
  window.evSpotlightMarkNewEvents = board => { memoryFor(boardOf(board)).pendingNew = true; };

  /**
   * events-panel.js가 렌더한 결과를 이전 키 집합과 비교해 새 이벤트와 구간 알림을 추린다.
   * 같은 경기를 여러 컨테이너에 렌더해도 한 목록만 기준으로 사용한다. 일반 이벤트는
   * fixture.js의 pendingNew 표시가 있는 렌더에서만 알리고, 구간 종료 행은 별도 키로
   * 같은 개수의 응답 변경도 감지한다. 첫 조회나 경기 변경의 과거 이벤트는 표시하지 않는다.
   * @param {string|number} fixtureId 렌더한 경기 ID.
   * @param {Iterable<HTMLElement>} containers 같은 경기의 이벤트 패널 컨테이너들.
   * @param {{board?:object, label?:string}} [options] board: 경기의 점수판(기본은 지금 다루는 점수판),
   *   label: 알림 위에 붙일 점수판 줄(없으면 팀 이름으로 만든다)
   */
  window.evSpotlightAfterRender = (fixtureId, containers, options = {}) => {
    const board = boardOf(options.board);
    const memory = memoryFor(board);
    let { seenKeys, previousGoals, seenIdentities } = memory;
    // 캠 큼/캠 작음 등 여러 패널이 같은 이벤트를 그려도 한 목록만 기준으로 삼는다.
    // 일반 이벤트와 구간 종료 행은 서로 다른 키/갱신 조건을 사용한다.
    const source = Array.from(containers).find(container => container.querySelector('.ev-row[data-ev-key], .ev-period-marker')) || containers[0];
    const allRows = source ? [...source.querySelectorAll('.ev-list > .ev-row')] : [];
    const rows = allRows.filter(row => row.dataset.evKey && !row.classList.contains('ev-period-marker'));
    const markers = allRows.filter(row => row.dataset.evMarkerKey);
    const keys = new Set(rows.map(row => row.dataset.evKey));
    // 다른 경기로 바뀌면 이 점수판 이전 경기의 대기 중·표시 중인 이벤트를 치운다.
    // 그 알림이 보이는 중이었으면 기다리던 다른 점수판의 알림을 이어서 보여 준다.
    if (fixtureId !== memory.fixtureId) { resetBoard(board); showNext(); memory.seenMarkerKeys = new Set(); }
    const seenMarkerKeys = memory.seenMarkerKeys;
    const sameFixture = fixtureId && fixtureId === memory.fixtureId && seenKeys;
    const latestByKey = new Map(rows.map(row => [row.dataset.evKey, row]));
    const goals = new Map();
    for (const row of rows) {
      const moment = row.dataset.goalMoment;
      if (moment) goals.set(moment, goals.has(moment) ? null : row.dataset.evKey);
    }
    const correctedKeys = new Set();
    if (sameFixture) {
      const linkedOld = new Set();
      // 양쪽 목록에서 같은 팀·시간의 골이 하나씩일 때만 변경된 키를 이어 준다.
      for (const [moment, newKey] of goals) {
        const oldKey = previousGoals.get(moment);
        if (oldKey && newKey && oldKey !== newKey && !keys.has(oldKey) && !seenKeys.has(newKey)) {
          latestByKey.set(oldKey, latestByKey.get(newKey));
          correctedKeys.add(newKey);
          linkedOld.add(oldKey);
        }
      }
      // API가 새 이벤트와 같은 응답에서 기존 이벤트의 코멘트/어시스트/분 등을 고치면 키가 바뀐다.
      // 사라진 키와 새 키가 팀·종류·분, 그다음 팀·종류·선수 ID로 같으면 고쳐진 기존 이벤트로 보고
      // 알리지 않는다(패널 glow는 유지). 사라진 개수만큼만 짝지어, 실제로 늘어난 이벤트는 그대로 알린다.
      for (const slot of [0, 1]) {
        const removedByIdentity = new Map();
        for (const [oldKey, identities] of seenIdentities) {
          const identity = identities[slot];
          if (keys.has(oldKey) || linkedOld.has(oldKey) || !identity) continue;
          if (!removedByIdentity.has(identity)) removedByIdentity.set(identity, []);
          removedByIdentity.get(identity).push(oldKey);
        }
        // 같은 정체성의 사라진 키나 새 행이 둘 이상이면 어느 것끼리 짝인지 알 수 없다.
        // 이때는 옛 키를 소모하지 않고 새 행을 그대로 알린다(오매칭으로 새 이벤트를 놓치는 것보다 낫다).
        const pending = rows.filter(row => !seenKeys.has(row.dataset.evKey) && !correctedKeys.has(row.dataset.evKey));
        const addedByIdentity = new Map();
        for (const row of pending) {
          const identity = slot ? row.dataset.evPlayerIdentity : row.dataset.evIdentity;
          if (identity) addedByIdentity.set(identity, (addedByIdentity.get(identity) || 0) + 1);
        }
        for (const row of pending) {
          const newKey = row.dataset.evKey;
          const identity = slot ? row.dataset.evPlayerIdentity : row.dataset.evIdentity;
          const removed = identity && removedByIdentity.get(identity);
          if (!removed || removed.length !== 1 || addedByIdentity.get(identity) !== 1) continue;
          const oldKey = removed.shift();
          latestByKey.set(oldKey, row);
          correctedKeys.add(newKey);
          linkedOld.add(oldKey);
        }
      }
      // 대기 중인 행은 최신 렌더의 행으로 바꾸고, 숨김/삭제/필터로 최신 렌더에서 빠진 행은 버린다.
      // 구간 마커는 이벤트 키가 없으므로 마커 키로 따로 대조한다.
      const latestMarkers = new Map(markers.map(row => [row.dataset.evMarkerKey, row]));
      queue = queue.map(item => {
        if (item.board !== board || item.test) return item; // 테스트 행은 경기 목록에 없으므로 대조하지 않는다
        const row = item.row.dataset.evMarkerKey
          ? latestMarkers.get(item.row.dataset.evMarkerKey)
          : latestByKey.get(item.row.dataset.evKey);
        return row ? { ...item, row } : null;
      }).filter(Boolean);
    }
    memory.previousGoals = goals;
    const freshEvents = sameFixture && memory.pendingNew && enabled()
      ? rows.filter(row => !seenKeys.has(row.dataset.evKey) && !correctedKeys.has(row.dataset.evKey)) : [];
    // 첫 조회의 과거 구간이나 건너뛴 중간 구간을 뒤늦게 나열하지 않는다.
    const latestMarker = markers[0];
    const freshMarker = sameFixture && enabled() && latestMarker && !seenMarkerKeys.has(latestMarker.dataset.evMarkerKey) ? latestMarker : null;
    const fresh = allRows.filter(row => freshEvents.includes(row) || row === freshMarker);
    memory.fixtureId = fixtureId;
    // 표시 대상이 없거나 알림 설정이 꺼졌어도 확인 상태를 먼저 갱신한다. pendingNew는
    // 여기서 소모해 같은 응답의 다른 렌더가 신규 알림을 다시 만들지 않게 한다.
    memory.seenKeys = keys;
    memory.seenIdentities = new Map(rows.map(row => [row.dataset.evKey,
      [row.dataset.evIdentity || '', row.dataset.evPlayerIdentity || '']]));
    markers.forEach(row => seenMarkerKeys.add(row.dataset.evMarkerKey));
    memory.pendingNew = false;
    if (fresh.length) enqueue(fresh, board, options.label);
  };

  /**
   * 경기 탭을 채운다. 두 팀의 로고와 이름을 넣고, 탭 윗변의 두 팀 색은 CSS 변수로 넘긴다.
   * 그사이 점수판이 다른 경기로 바뀌어 적어 둔 이름과 다르면 로고와 팀 색 없이 글자만 보여 준다.
   */
  function fillBoardHeading(heading, label, board) {
    if (!boards.includes(board) || label !== spotlightBoardLabel(board)) { heading.textContent = label; return; }
    const team = side => {
      const node = document.createElement('span');
      const name = document.createElement('b');
      name.textContent = withBoard(board, () => scoreboardTeamDisplayName(side));
      node.append(name);
      const url = board.state[`${side}Logo`];
      if (url) {
        // 이벤트 행의 팀 로고와 같은 상자라 로고 여백 보정(logo-trim.js)도 같게 받는다.
        const box = document.createElement('span');
        box.className = 'ev-team-logo-box';
        const img = document.createElement('img');
        img.className = 'ev-team-logo';
        img.alt = '';
        box.append(img);
        if (side === 'home') node.prepend(box); else node.append(box);
        LogoTrim.render(img, url);
      }
      return node;
    };
    const versus = document.createElement('i');
    versus.textContent = ' vs ';
    heading.append(team('home'), versus, team('away'));
    colorBoardHeading(heading, board);
  }

  /** 경기 탭 윗변과 글로우에 그 점수판의 지금 팀 색을 넣는다. */
  function colorBoardHeading(heading, board) {
    ['home', 'away'].forEach(side => {
      heading.style.setProperty(`--${side}-line`, chromaSafe(board.state.colors[`${side}Bg`]));
      heading.style.setProperty(`--${side}-edge`, chromaSafe(board.state.colors[`${side}Text`]));
    });
  }
  // 알림이 떠 있는 동안 팀컬러를 바꿔도 바로 따라간다. 글자만 있는 탭(다른 경기로 바뀐 점수판)은 색을 넣지 않는다.
  document.addEventListener('theme:colors-changed', () => {
    const heading = host?.querySelector('.ev-spotlight-board');
    if (heading?.children.length && boards.includes(showingItem?.board)) colorBoardHeading(heading, showingItem.board);
  });

  /** 점수판이 여럿일 때 알림에 붙일 "홈 vs 원정". 팀 이름은 그 점수판에 표시된 이름(닉네임 포함)이다. */
  function spotlightBoardLabel(board) {
    return withBoard(board, () => `${scoreboardTeamDisplayName('home')} vs ${scoreboardTeamDisplayName('away')}`);
  }

  // 지운 점수판의 대기 중인 알림은 띄우지 않는다. 이미 본 이벤트 기록은 남아 되돌려도 다시 알리지 않는다.
  document.addEventListener('boards:change', event => {
    if (!event.detail?.removed) return;
    resetBoard(event.detail.removed);
    showNext();
  });

  // 설정을 끄면 대기 중인 표시도 바로 치운다. 배율을 바꾸면 보이는 중인 표시에도 바로 반영한다.
  document.addEventListener('settings:change', event => {
    const category = event.detail?.category;
    if (category === 'eventSpotlightScale' || category === 'eventSpotlight') placePreview();
    if (category === 'eventSpotlight' && !enabled()) reset();
    if ((category === 'eventSpotlightScale' || category === 'eventSpotlight') && showingItem) {
      const target = layoutFor(showingItem);
      if (target) place(target);
    }
  });
  window.addEventListener('resize', () => {
    placePreview();
    if (!showingItem) return;
    const target = layoutFor(showingItem);
    if (target) place(target);
  });
  let lastWatch = watching();
  document.addEventListener('page:activated', () => {
    if (lastWatch !== watching()) reset();
    lastWatch = watching();
    window.evSpotlightStopPreview();
  });
  // 숨겨진 점수판은 다시 표시한 다음 프레임에서 테마별 높이가 결정된다.
  // 설정 변경이나 점수판 크기 변경은 새 경기 이벤트가 아니다. 알림을 다시 재생하지 않고 현재 표시 중인 알림만 옮기거나 종료한다.
  function refreshWatchAlert() {
    if (!watching()) return;
    if (!enabled()) reset();
    else if (host && !host.hidden) place(activeLayout());
  }
  new ResizeObserver(refreshWatchAlert).observe(document.getElementById('boardStageWrap'));
  document.addEventListener('settings:change', e => {
    if (watching() && e.detail.category?.startsWith('watch')) requestAnimationFrame(refreshWatchAlert);
  });
  document.addEventListener('visibilitychange', () => {
    // 이미 표시한 행은 다시 재생하지 않고, 아직 표시하지 않은 행만 복귀할 때 이어서 보여 준다.
    if (document.hidden) clearDisplay();
    showNext();
  });
  document.addEventListener('goal:end', showNext);
})();
