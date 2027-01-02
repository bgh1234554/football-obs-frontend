/**
 * [점수판 목록과 경기 ID 입력 창의 점수판 고르기 (Iter 12 D-5c)]
 * 점수판이 2개 이상일 때만 보인다. 하나면 메뉴와 입력 창이 원래 모습 그대로다.
 *
 * 처리 흐름:
 *  1. 메뉴 목록: 점수판마다 번호, 팀, 점수, 진행 상태, 경기 ID를 한 줄씩 적는다. 누르면 선택, X는 삭제.
 *     경기 ID 복사, 마지막 조회 상태와 새로고침 버튼(#fixture-inline-wrap)은 하나뿐인 요소를 선택된 줄 안으로 옮겨 쓴다.
 *  2. 경기 ID 입력 창: 입력칸 위에 점수판 미리보기를 놓는다. 고르면 그 점수판이 선택되므로,
 *     불러오기/최근 선택값/최근 경기 목록/비우기가 따로 대상을 넘기지 않아도 고른 점수판에 적용된다.
 *
 * 선택과 삭제는 board-editing.js가 한다. 이 파일은 표시만 맡고, render()가 부를 때 내용이 바뀐 경우에만 다시 만든다.
 */
(function () {
  const list = document.getElementById('boardList');
  const picker = document.getElementById('boardPicker');
  const overlay = document.getElementById('fixture-overlay');
  if (!list || !picker || !window.boardEditing) return;
  const editing = window.boardEditing;
  const pollStrip = document.getElementById('fixture-inline-wrap');

  const PREVIEW_W = 226;   // 미리보기 그림이 들어갈 크기(px)
  const PREVIEW_H = 44;
  const REMOVE_SPACE = 24; // 줄에 마우스를 올렸을 때 X가 차지하는 폭(px)
  // API 상태값 중 숫자 대신 글로 적는 것. 나머지는 경과 시간을 적는다.
  const STATUS_TEXT = { HT: 'HT', FT: 'FT', BT: '휴식', PSO: '승부차기', INT: '중단', SUSP: '중단', PST: '연기', CANC: '취소', ABD: '취소' };
  const LIVE_STATUS = new Set(['1H', '2H', 'ET1', 'ET2', 'PSO']);

  /** 목록 아랫줄에 적을 진행 상태. @returns {{ text: string, live: boolean }} */
  function describeStatus(board) {
    if (board.state.manualMode) return { text: '수동 입력', live: false };
    const info = board.poll.data?.matchInfo;
    if (!info) return { text: board.poll.cacheId ? '조회 중' : '', live: false };
    let text = STATUS_TEXT[info.status];
    if (!text && info.status === 'NS') {
      const kickoff = info.kickoffAt ? new Date(info.kickoffAt) : null;
      text = kickoff && !isNaN(kickoff) ? kickoff.toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit' }) : '예정';
    }
    if (!text) text = info.elapsed ? `${info.elapsed}${info.extra ? `+${info.extra}` : ''}'` : info.status || '';
    return { text, live: LIVE_STATUS.has(info.status) };
  }

  window.describeBoardStatus = describeStatus; // 같이보기의 다른 경기 점수 목록(js/watch/others.js)도 같은 말을 쓴다

  /** 같이보기는 메뉴 칸이 좁아 단축명을 쓴다. 점수판 메뉴에서 풀네임을 켜거나 껐으면 점수판과 같은 이름을 쓴다. */
  function teamNames() {
    const name = document.body.classList.contains('watch-active') || state.boardLongNames?.teamName ? side => scoreboardTeamLabel(side, 1) : scoreboardTeamDisplayName;
    return { home: name('home'), away: name('away') };
  }

  /** 목록과 미리보기에 적을 값. 이 값이 그대로면 화면을 다시 만들지 않는다. */
  function describe(board) {
    return withBoard(board, () => ({
      id: board.id, slot: editing.isSlot(board), selected: board === selectedBoard(), multi: editing.isMulti(board),
      ...teamNames(),
      score: `${state.homeScore} : ${state.awayScore}`, theme: board.theme.current,
      fixtureId: state.manualMode ? '' : board.poll.cacheId || '', status: describeStatus(board),
    }));
  }

  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text != null) node.textContent = text;
    if (tag === 'button') node.type = 'button';
    return node;
  };

  // ── 메뉴 목록 ─────────────────────────────────────────────────────────

  function createRow(board, info) {
    const row = make('div', 'board-row');
    row._board = board;
    row.classList.toggle('is-selected', info.selected);
    row.classList.toggle('is-multi-selected', info.multi);
    row.classList.toggle('is-slot', info.slot);
    const main = make('button', 'board-row-main');
    main.setAttribute('aria-current', String(info.selected));
    const title = make('span', 'board-row-title');
    if (info.slot) title.append(make('span', 'board-row-team', '빈 점수판'));
    else {
      // 팀을 위아래로 놓을 때 점수도 팀별로 나눠 놓을 수 있게 조각으로 넣는다.
      const score = make('b', 'board-row-score');
      score.append(...info.score.split(/( : )/).map(part => make('span', '', part)));
      title.append(make('span', 'board-row-team', info.home), score, make('span', 'board-row-team', info.away));
    }
    main.append(make('span', 'board-row-number', info.id), title);
    row.append(main);
    if (!info.slot) {
      const sub = make('span', 'board-row-sub');
      if (info.status.text) sub.append(make('span', info.status.live ? 'is-live' : '', info.status.text));
      if (info.fixtureId) { // 선택된 줄은 아래 조회 상태 칸에 같은 것이 있어 CSS로 숨긴다. 조회 상태 칸이 없는 같이보기 하단 메뉴에서만 보인다.
        // 선택과 별개로 어느 줄에서든 바로 복사한다. 버튼 안에 버튼을 둘 수 없어 선택 버튼 밖에 놓는다.
        const copy = make('button', 'fixture-id-copy', info.fixtureId);
        copy.append(document.querySelector('#fixture-copy-btn svg').cloneNode(true));
        copy.title = '경기 ID 복사';
        copy.setAttribute('aria-label', `경기 ID ${info.fixtureId} 복사`);
        copy.addEventListener('click', () => copyFixtureId(info.fixtureId));
        // 선택을 바꾸지 않고 이 경기만 다시 조회한다. 클릭과 대기 숫자 표시는 fixture.js가 맡는다.
        const refresh = make('button', 'lp-force-refresh-btn board-row-refresh');
        refresh.dataset.boardId = info.id;
        refresh.setAttribute('aria-label', `${info.id}번 경기 새로고침`);
        sub.append(copy, refresh);
      }
      row.append(sub);
      main.title = `${info.home} ${info.score} ${info.away}`;
    }
    main.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey) editing.toggleMulti(board);
      else editing.pick(board);
    });
    const remove = make('button', 'board-row-remove', '×');
    remove.setAttribute('aria-label', `${info.id}번 점수판 지우기`);
    remove.addEventListener('click', () => editing.remove([board]));
    row.append(remove);
    return row;
  }

  /**
   * 두 팀 이름이 한 줄에 다 들어가지 않는 줄은 말줄임 대신 팀을 위아래로 놓는다. X가 나타날 때 비켜 주는 폭까지 있어야 한 줄로 둔다.
   * 같이보기의 하단 메뉴는 줄 높이가 낮아 한 줄을 유지한다.
   */
  function fitTeamNames() {
    const single = document.body.matches('.watch-active:not(.wt-menu-top)');
    const titles = [...list.querySelectorAll('.board-row:not(.is-slot) .board-row-title')];
    titles.forEach(title => title.classList.remove('is-stacked'));
    if (single || !list.clientWidth) return;
    const long = titles.filter(title => {
      const width = [...title.children].reduce((sum, part) => sum + part.scrollWidth, 0) + 10; // 사이 간격 5px 두 개
      return width > title.parentElement.clientWidth - 41 - REMOVE_SPACE; // 41: 번호 18, 간격 7, 좌우 여백 16
    });
    long.forEach(title => title.classList.add('is-stacked'));
  }

  // ── 경기 ID 입력 창 ───────────────────────────────────────────────────

  /** 점수판을 복제해 상자에 맞게 줄인 그림. 점수판 칸이 아니므로 ID를 빼고 조작할 수 없게 한다. */
  function drawPreview(box, board) {
    const copy = board.root.cloneNode(true);
    [copy, ...copy.querySelectorAll('[id]')].forEach(node => node.removeAttribute('id'));
    copy.querySelectorAll('.flash-update').forEach(node => node.classList.remove('flash-update'));
    copy.querySelectorAll('.gt, .clock-editor, .clock-hover-controls, .note-inline-editor').forEach(node => node.remove());
    copy.inert = true;
    Object.assign(copy.style, { zoom: 1, translate: 'none', transform: 'none' });
    box.replaceChildren(copy);
    const rects = ['board', 'homeNoteSide', 'awayNoteSide'].map(part => boardPartIn(copy, part)).filter(node => node?.offsetWidth)
      .map(node => node.getBoundingClientRect());
    if (!rects.length) { box.replaceChildren(); return; }
    const base = copy.getBoundingClientRect();
    const left = Math.min(...rects.map(rect => rect.left)), right = Math.max(...rects.map(rect => rect.right));
    const top = Math.min(...rects.map(rect => rect.top)), bottom = Math.max(...rects.map(rect => rect.bottom));
    // 창이 화면 배율로 확대돼 있을 수 있어 실제 배율로 나눠 배치 단위로 바꾼다.
    const surface = box.getBoundingClientRect().width / box.offsetWidth || 1;
    const width = (right - left) / surface, height = (bottom - top) / surface;
    const scale = Math.min(PREVIEW_W / width, PREVIEW_H / height);
    const x = (box.offsetWidth - width * scale) / 2 - (left - base.left) / surface * scale;
    const y = (box.offsetHeight - height * scale) / 2 - (top - base.top) / surface * scale;
    copy.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  }

  function createCard(board, info) {
    const card = make('button', 'board-pick');
    card._board = board;
    card.classList.toggle('is-selected', info.selected);
    card.classList.toggle('is-slot', info.slot);
    card.setAttribute('aria-pressed', String(info.selected));
    card.append(make('span', 'board-row-number', info.id));
    if (info.slot) card.append(make('span', 'board-pick-empty', '빈 점수판'));
    else card.append(make('span', 'board-pick-preview'), make('span', 'board-pick-name', `${info.home} vs ${info.away}`));
    card.addEventListener('click', () => { editing.pick(board); focusInput(); });
    return card;
  }

  function focusInput() { document.getElementById('main-fixture-input')?.focus(); }

  function renderPicker(infos) {
    const cards = boards.map((board, index) => createCard(board, infos[index]));
    if (boards.length < MAX_BOARDS && !infos.some(info => info.slot)) {
      const addCard = make('button', 'board-pick is-slot is-add', '+ 새 점수판 추가');
      addCard.addEventListener('click', () => { editing.add(); focusInput(); });
      cards.push(addCard);
    }
    picker.querySelector('.board-picker-cards').replaceChildren(...cards);
    boards.forEach((board, index) => {
      const box = cards[index].querySelector('.board-pick-preview');
      if (box) drawPreview(box, board);
    });
  }

  // ── 갱신 ──────────────────────────────────────────────────────────────

  /** 조회 상태 줄을 선택된 줄 안에 둔다. 점수판이 하나일 때는 목록 카드 아래가 원래 자리다. */
  function placePollStrip(multiple) {
    const target = multiple && list.querySelector('.board-row.is-selected') || list.parentElement;
    if (pollStrip.parentElement !== target) target.append(pollStrip);
  }

  const ROW_CONTROLS = ['board-row-main', 'fixture-id-copy', 'board-row-refresh', 'board-row-remove'];
  /** 줄마다 버튼 수가 달라 순서로 찾으면 다른 버튼으로 옮겨 가므로, 같은 점수판의 같은 버튼을 찾는다. 지운 점수판이면 그 자리의 줄을 쓴다. */
  function focusRestorer() {
    const active = document.activeElement;
    if (!list.contains(active)) return () => {};
    if (pollStrip.contains(active)) return () => active.focus({ preventScroll: true });
    const row = active.closest('.board-row');
    const index = [...list.children].indexOf(row);
    const control = ROW_CONTROLS.find(name => active.classList.contains(name));
    return rows => {
      const next = rows.find(item => item._board === row?._board) || rows[Math.min(index, rows.length - 1)];
      [control, 'board-row-main'].map(name => next?.querySelector(`.${name}`))
        .find(button => button && !button.disabled && button.getClientRects().length)?.focus({ preventScroll: true });
    };
  }

  let listKey = '';
  let pickerKey = '';
  /** 바뀐 내용이 있으면 목록과(열려 있을 때) 미리보기를 다시 만든다. 다시 만들어도 키보드 초점은 같은 자리에 둔다. */
  function sync() {
    window.syncScheduleNumbers?.();
    if (editing.isSwapping()) return; // 끄는 줄이 사라지지 않게 놓을 때까지 미룬다(board-swap.js).
    const multiple = boards.length > 1;
    list.hidden = picker.hidden = !multiple;
    if (!multiple) {
      placePollStrip(false); // 목록을 비우기 전에 먼저 빼낸다.
      list.replaceChildren();
      picker.querySelector('.board-picker-cards').replaceChildren();
      listKey = pickerKey = '';
      return;
    }
    const infos = boards.map(describe);
    const key = JSON.stringify(infos);
    if (key !== listKey) {
      listKey = key;
      const restoreFocus = focusRestorer();
      const rows = boards.map((board, index) => createRow(board, infos[index]));
      list.parentElement.append(pollStrip); // 조회 상태 줄은 다시 만들지 않으므로 지워질 줄에서 먼저 빼낸다.
      list.replaceChildren(...rows);
      fitTeamNames();
      placePollStrip(true);
      window.syncForceRefreshButtons?.();
      restoreFocus(rows);
    }
    placePollStrip(true);
    if (!overlay.classList.contains('open')) { pickerKey = ''; return; }
    if (key !== pickerKey) { pickerKey = key; renderPicker(infos); }
  }

  document.addEventListener('board:selected', sync);
  // 글이 같은 두 점수판이 자리를 바꿔도 줄이 가리키는 점수판은 달라지므로 항상 다시 만든다.
  document.addEventListener('boards:change', () => { listKey = pickerKey = ''; sync(); });
  document.addEventListener('page:activated', sync);
  // 메뉴를 처음 표시하거나 폭이 바뀌면, 또는 글꼴이 늦게 들어오면 이름이 들어가는지 다시 잰다.
  let fittedWidth = 0;
  new ResizeObserver(() => {
    if (list.clientWidth === fittedWidth) return;
    fittedWidth = list.clientWidth;
    fitTeamNames();
  }).observe(list);
  document.fonts?.addEventListener('loadingdone', fitTeamNames);
  window.syncBoardList = sync;
  sync();
})();
