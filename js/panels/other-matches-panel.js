// [타구장 소식: 함께 띄운 다른 점수판의 경기 (Iter 12)]
// 1. 패널에 자세히 보고 있는 경기를 뺀 나머지 점수판을 모으고, 경기 한 줄(번호/팀/점수/시간)과 점수 머리를 만든다.
//    같이보기(js/watch/others.js)도 이 함수들을 쓴다.
// 2. 카메라 뷰와 대시보드 뷰의 [data-other-matches-panel]에 가로 한 줄의 경기 목록과 이벤트를 그린다.
//    목록에서 경기를 고르면 볼 이벤트만 바뀌고 점수판 선택은 그대로다.
// 3. 카메라 뷰의 표시 순서와 자동 전환은 stat-cycle.js, 대시보드 뷰의 전환 버튼은 scoreaxis-standings-panel.js가 맡는다.
// 점수판이 하나면 버튼도 패널도 나타나지 않는다.
(() => {
  const SELECTOR = '[data-other-matches-panel]';
  const MIN_NAME_PX = 9;
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  /** 패널이 보여 주는 점수판. 빈 점수판이나 수동 점수판을 골라도 패널은 직전 경기를 유지한다. */
  const shownBoard = () => boards.includes(panelOwner) ? panelOwner : selectedBoard();
  const list = () => boards.length < 2 ? [] : boards.filter(board => board !== shownBoard() && !window.boardEditing?.isUnused(board));
  /** 이벤트를 볼 수 있는 경기인지. 수동 점수판은 점수만 보여 준다. */
  const isFixture = board => !board.state.manualMode && !!board.poll.data;
  /** 자동 전환에 넣을 경기. 시작 전이거나 아직 이벤트가 없는 경기는 목록에만 둔다. */
  const playing = () => list().filter(board => isFixture(board) && board.poll.data.events?.length);
  const available = () => list().some(isFixture);
  const eventData = board => withBoard(board,() => buildEffectiveFixtureData(board.poll.data));

  /** 줄 하나에 적을 값. 이 값이 그대로면 화면을 다시 만들지 않는다. */
  function describe(board) {
    return withBoard(board,() => {
      const info = isFixture(board) ? board.poll.data.matchInfo : null;
      const status = info ? window.describeBoardStatus(board) : {text:'',live:false};
      const pk = info && state.pkScore?.home != null && state.pkScore?.away != null ? state.pkScore : null;
      const home = scoreboardTeamLabel('home',1), away = scoreboardTeamLabel('away',1);
      // 점수판에 풀네임을 고정해도 좁은 경기 목록에서는 단축명을 쓸 수 있다. 직접 입력한 이름과 닉네임은 유지한다.
      const shortName = (side,name) => name === info?.[`${side}TeamName`] ? info[`${side}TeamNameShort`] : '';
      return {
        id:board.id, fixture:isFixture(board), home, away,
        homeShort:shortName('home',home), awayShort:shortName('away',away),
        homeLogo:state.homeLogo || '', awayLogo:state.awayLogo || '',
        score:info?.status === 'NS' ? 'vs' : state.homeScore+':'+state.awayScore,
        time:status.text, live:status.live, pk:pk ? '승부차기 '+pk.home+':'+pk.away : ''
      };
    });
  }

  /**
   * 번호, 홈, 점수, 원정, 시간을 적은 버튼 한 줄.
   * @param {object} info describe() 결과
   * @param {boolean} current 강조할 경기인지
   * @param {((id:number)=>void)|null} pick 눌렀을 때 할 일. null이면 누를 수 없다.
   * @param {string} action 툴팁에 덧붙이는, 눌렀을 때 바뀌는 것. 같은 모양의 목록이 하는 일이 서로 다르다.
   */
  function createRow(info, current, pick, action = '이벤트만 보기') {
    const row = make('button','wt-match-row');
    row.type = 'button';
    row.dataset.board = info.id;
    row.disabled = !pick;
    row.title = [info.id+'번',info.home,info.score,info.away,info.pk || info.time].filter(Boolean).join(' ') + (pick ? ' - '+action : '');
    if (current) row.setAttribute('aria-current','true');
    // 두 칸 배치에서는 점수를 팀별로 위아래에 놓으므로 나눠 넣는다.
    const score = make('b','wt-match-score');
    score.append(...info.score.split(/(:)/).map(part => make('span','',part)));
    row.append(make('span','wt-match-number',info.id),make('span','wt-match-name is-home',info.home),
      score,make('span','wt-match-name',info.away),
      make('span','wt-match-time'+(info.live ? ' is-live' : ''),info.time));
    for (const name of row.querySelectorAll('.wt-match-name')) {
      const short = name.classList.contains('is-home') ? info.homeShort : info.awayShort;
      if (short && short.length < name.textContent.length) {
        name.dataset.fullName = name.textContent;
        name.dataset.shortName = short;
      }
    }
    if (pick) row.onclick = () => pick(info.id);
    return row;
  }

  const overflows = names => names.some(name => name.scrollWidth > name.clientWidth);
  function shrink(names, minimum) {
    let size = parseFloat(getComputedStyle(names[0]).fontSize);
    while (overflows(names) && size > minimum) {
      size = Math.max(minimum,size-.5);
      for (const name of names) name.style.fontSize = size+'px';
    }
  }
  /** 팀 이름을 말줄임 없이 넣는다. 자간을 좁히고, 두 이름이 폭을 나눠 쓰는 배치로 바꾼 뒤 글자를 줄인다. 앞 단계일수록 점수가 줄끼리 맞는다. */
  function fitRow(row) {
    const names = [...row.querySelectorAll('.wt-match-name')];
    const alternatives = names.filter(name => name.dataset.shortName && row.closest('#wt-bottom'));
    for (const name of alternatives) name.textContent = name.dataset.fullName;
    fitRowNames(row,names,alternatives.length ? 12 : MIN_NAME_PX);
    // 같이보기의 한 줄짜리 목록에서 12px로도 넘칠 때만 단축명으로 바꿔 기본 크기부터 다시 맞춘다.
    if (alternatives.length && overflows(names)) {
      for (const name of alternatives) name.textContent = name.dataset.shortName;
      fitRowNames(row,names,MIN_NAME_PX);
    }
  }
  function fitRowNames(row,names,minimum) {
    row.classList.remove('is-tight','is-free');
    for (const name of names) name.style.removeProperty('font-size');
    if (!names[0].clientWidth || !overflows(names)) return;
    row.classList.add('is-tight');
    if (!overflows(names)) return;
    // 두 팀을 위아래로 놓은 칸은 이름이 이미 남는 폭을 다 쓴다.
    if (!row.closest('.is-cells')) row.classList.add('is-free');
    shrink(names,minimum);
  }

  function createTeam(name, short, logo) {
    const team = make('div','wt-other-team');
    const box = make('span','wt-other-logo');
    if (logo) {
      const img = make('img','');
      img.alt = '';
      box.append(img);
      LogoTrim.render(img,logo);
    }
    const label = make('span','wt-other-name',name);
    label.dataset.fullName = name;
    if (short && short.length < name.length) label.dataset.shortName = short;
    team.append(box,label);
    return team;
  }

  /** 시작 전 경기의 시각(HH:MM)처럼 긴 값이 있으면 시간 칸을 넓힌다. */
  const hasKickoff = infos => infos.some(info => info.time.length > 3);

  /** 보는 경기의 로고·점수와 경기 목록. 다른 경기가 하나뿐이면 목록이 위의 점수와 같은 내용이라 만들지 않는다. */
  function createSummary(infos, viewId, pick) {
    const current = infos.find(info => info.id === viewId);
    const match = make('div','wt-other-match');
    const middle = make('div','wt-other-score',current.score);
    middle.append(make('small',current.live ? 'is-live' : '',[current.time,current.pk].filter(Boolean).join(' · ')));
    match.append(createTeam(current.home,current.homeShort,current.homeLogo),middle,createTeam(current.away,current.awayShort,current.awayLogo));
    if (infos.length < 2) return [match];
    const rows = make('div','wt-other-list');
    rows.classList.toggle('has-kickoff',hasKickoff(infos));
    rows.append(...infos.map(info => createRow(info,info.id === viewId,info.fixture ? pick : null)));
    return [match,rows];
  }

  // ─── 카메라 뷰 / 대시보드 뷰 패널 ───────────────────────────────────────────

  let viewBoard = null; // 이벤트를 보고 있는 점수판. 번호는 점수판을 지우면 바뀌므로 객체로 기억한다.
  let revision = 0;    // 설정, 닉네임, 필터처럼 점수판 값에 없는 변화
  let fontRevision = 0;
  let wasAvailable = false;
  let frame = null;

  function viewed() {
    const fixtures = list().filter(isFixture);
    return fixtures.find(board => board === viewBoard) || playing()[0] || fixtures[0] || null;
  }

  function pick(id) {
    viewBoard = boards.find(board => board.id === id) || null;
    render();
    window.lpStatOtherMatchPicked?.();
  }

  /** 다음 경기로 넘긴다. 마지막 경기였으면 다음에 처음부터 보도록 되돌리고 false를 돌려준다(stat-cycle.js 자동 전환). */
  function next() {
    const matches = playing();
    const index = matches.indexOf(viewed());
    const following = (index < 0 ? null : matches[index+1]) || null;
    viewBoard = following;
    if (following) render();
    return !!following;
  }

  // 전환 중 좁은 폭에서 줄인 글자가 남지 않도록 목록 내용과 별도로 실제 표시 폭을 확인한다.
  function fitEvents(target) {
    const events = target.querySelector('.ev-list');
    if (!events?.clientWidth) return;
    const key = [events.clientWidth, evGetBaseFontSize(), fontRevision].join(':');
    if (events._fitKey === key) return;
    window.evRefitPanelRows(target);
    events._fitKey = key;
  }

  /** 이벤트 목록. 내용이 그대로면 읽던 위치와 페이지를 유지하도록 다시 만들지 않는다. */
  function renderEvents(target, board) {
    const items = window.evCreateBoardRows(board,eventData(board));
    const rows = items.map(item => item.create());
    // 모양이 같아도 가리키는 이벤트가 바뀌었으면 다시 만든다. 이전 줄은 바뀌기 전 이벤트를 수정하거나 숨긴다.
    const html = board.id+rows.map((row,index) => (items[index].event?._hideSig || '')+row.outerHTML).join('');
    if (target._html === html) return fitEvents(target);
    target._html = html;
    const previous = target.dataset.eventBoard === String(board.id) ? target.querySelector('.ev-list')?.scrollTop || 0 : 0;
    target.dataset.eventBoard = board.id; // 이벤트를 누르면 이 점수판의 경기를 고친다(event-hide.js)
    if (!rows.length) {
      const started = !['NS','TBD','PST'].includes(board.poll.data.matchInfo?.status);
      target.replaceChildren(make('div','ev-empty',started ? '이벤트가 없습니다' : '경기 시작 전입니다'));
    } else {
      const events = make('div','ev-list');
      events.append(...rows);
      target.replaceChildren(events);
      fitEvents(target);
      events.scrollTop = previous;
    }
    target.dispatchEvent(new CustomEvent('others-panel:rendered',{bubbles:true}));
  }

  /** 보이는 패널만 그린다. 숨은 패널은 표시될 때 다시 불린다. */
  function render() {
    const board = viewed();
    if (!board) return;
    const infos = list().map(describe);
    for (const panel of document.querySelectorAll(SELECTOR)) {
      if (!panel.offsetWidth) continue;
      const key = JSON.stringify([revision,board.id,infos,panel.clientWidth,panel.clientHeight]);
      if (panel._key === key && panel._data === board.poll.data) continue;
      if (!panel.firstChild) {
        const bar = make('div','ev-title-bar');
        if (panel.closest('.lp-events-s')) bar.append(window.createSmallPanelModeButtons('others',window._eventsLastData));
        const title = make('div','ev-title','타구장 소식');
        bindPanelFontTitle(title,'eventNameSize');
        bar.append(title);
        panel.append(bar,make('div','om-list'),make('div','om-events'));
      }
      const tabs = panel.querySelector('.om-list');
      if (panel._key !== key) {
        const focused = tabs.contains(document.activeElement) && document.activeElement.dataset.board;
        // 경기가 둘 이상이면 팀을 위아래로 적은 칸을 나란히 놓고, 하나면 한 줄로 적는다.
        tabs.classList.toggle('is-cells',infos.length > 1);
        tabs.classList.toggle('has-kickoff',hasKickoff(infos));
        tabs.replaceChildren(...infos.map(info => createRow(info,infos.length > 1 && info.id === board.id,info.fixture ? pick : null)));
        tabs.querySelectorAll('.wt-match-row').forEach(fitRow);
        if (focused) tabs.querySelector('[data-board="'+focused+'"]')?.focus({preventScroll:true});
      }
      renderEvents(panel.querySelector('.om-events'),board);
      panel._key = key;
      panel._data = board.poll.data;
    }
  }

  /** 다른 경기가 생기거나 없어지면 전환 버튼을 맞추고, 볼 경기가 없어진 패널은 원래 패널로 되돌린다. */
  function sync() {
    const now = available();
    if (now !== wasAvailable) {
      wasAvailable = now;
      document.querySelectorAll('[data-small-panel-mode="others"]').forEach(button => { button.style.display = now ? '' : 'none'; });
      if (!now && window._hthState?.mode === 'others') window.hthSetMode('events');
      if (!now && window._lpStatCycle?.mode === 'others') window.lpStatUpdateVisibility();
      window.lpStatUpdateBtn?.();
      window.lpStatUpdatePauseBtn?.();
    }
    if (now) render();
  }
  function schedule() {
    if (window.__POPOUT_MODE__) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(sync);
  }
  const refresh = () => { revision++; schedule(); };

  for (const name of ['board:selected','boards:change','boards:list','page:activated']) document.addEventListener(name,schedule);
  for (const name of ['settings:change','team-nicknames:change','theme:colors-changed','events-panel:rendered']) document.addEventListener(name,refresh);
  document.fonts?.addEventListener('loadingdone',() => { fontRevision++; refresh(); });
  document.addEventListener('DOMContentLoaded',() => {
    const observer = new ResizeObserver(schedule);
    document.querySelectorAll(SELECTOR).forEach(panel => observer.observe(panel));
  });

  window.OtherMatches = {make,shownBoard,list,isFixture,playing,available,eventData,describe,createRow,fitRow,hasKickoff,createSummary,render,next,restart:() => { viewBoard = null; }};
  /** 다른 점수판의 경기 응답이나 점수가 바뀌었을 때(fixture.js, render.js). */
  window.syncOtherMatches = schedule;
})();
